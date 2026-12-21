// Crash recovery, activation races and release gates (second audit round).
// Each test simulates a failure the code must survive: a crash between steps, a provider that
// can't be reached, two payments racing for one seat, missing provider data.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
import { app, setupDb, teardownDb, newUser } from "./helpers.js";
import env, { assertProductionConfig } from "../config/env.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import WebhookEvent from "../models/webhookEvent.model.js";
import { availableProviders } from "../services/payments/index.js";
import { expireStalePayments, markPaymentFailed, markPaymentPaid, recoverPayments } from "../services/orders.js";
import { reconcilePayments } from "../services/reconciliation.js";

before(setupDb);
after(teardownDb);

const teamProject = async (client, { budget = 100000, roles, supervisor } = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Recovery test project",
    description: "A project used to check crash recovery and seat races.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: budget,
    isTeam: true,
    roles: roles || [
      { title: "Developer", budget: 50000 },
      { title: "Designer", budget: 40000 },
    ],
    ...(supervisor ? { supervisor } : {}),
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const propose = async (seller, project, body) => {
  const r = await seller.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "Experienced, available, motivated.", ...body });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const hire = async (client, proposalId) => {
  const r = await client.agent.post(`/api/proposals/${proposalId}/accept`).send({ provider: "mock" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

test("a crash after the payment was marked paid is resumed on the next attempt", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const dev = await newUser({ seller: true });
  const p = await propose(dev, project, { roleId: project.roles[0]._id, hourlyPrice: 50000 });
  const h = await hire(client, p._id);
  // the crash state of the old code: payment paid, order never activated
  await Payment.updateOne({ _id: h.paymentId }, { status: "paid", paidAt: new Date() });
  assert.equal((await Order.findById(h.orderId)).status, "pending_payment");
  await recoverPayments();
  const order = await Order.findById(h.orderId);
  assert.equal(order.status, "active");
  assert.equal(order.paymentStatus, "held");
  const proj = await Project.findById(project._id);
  assert.equal(proj.roles[0].freelancerId, dev.user._id);
  // running recovery again changes nothing
  await recoverPayments();
  assert.equal((await Order.countDocuments({ projectId: project._id, status: "active" })), 1);
});

const signChargily = (body) => crypto.createHmac("sha256", env.CHARGILY_SECRET_KEY).update(body).digest("hex");

test("a webhook recorded but never processed (crash) is processed when the provider retries", async () => {
  env.CHARGILY_SECRET_KEY = "test_sk_recovery";
  try {
    const client = await newUser();
    const project = await teamProject(client);
    const dev = await newUser({ seller: true });
    const p = await propose(dev, project, { roleId: project.roles[0]._id, hourlyPrice: 50000 });
    const h = await hire(client, p._id);
    await Payment.updateOne({ _id: h.paymentId }, { provider: "chargily", providerRef: "chk_rec", chargedAmount: 50000, chargedCurrency: "DZD" });
    await Order.updateOne({ _id: h.orderId }, { paymentMethod: "chargily" });
    // crash state: the event was stored as being processed a while ago, nothing else happened
    await WebhookEvent.create({ provider: "chargily", eventId: "evt_crash", type: "checkout.paid", status: "processing", lockedUntil: new Date(Date.now() - 60000) });
    const raw = JSON.stringify({ id: "evt_crash", type: "checkout.paid", data: { id: "chk_rec", amount: 50000, currency: "dzd", status: "paid", metadata: { paymentId: h.paymentId } } });
    const r = await request(app).post("/api/payments/webhook/chargily").set("signature", signChargily(raw)).set("content-type", "application/json").send(raw);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.notEqual(r.body.duplicate, true);
    assert.equal((await Order.findById(h.orderId)).status, "active");
    assert.equal((await WebhookEvent.findOne({ eventId: "evt_crash" })).status, "processed");
    // a true duplicate after success is ignored
    const again = await request(app).post("/api/payments/webhook/chargily").set("signature", signChargily(raw)).set("content-type", "application/json").send(raw);
    assert.equal(again.body.duplicate, true);
  } finally {
    env.CHARGILY_SECRET_KEY = "";
  }
});

test("missing amount, currency or reference from the provider sends the payment to review", async () => {
  env.CHARGILY_SECRET_KEY = "test_sk_missing";
  try {
    const client = await newUser();
    const project = await teamProject(client);
    const dev = await newUser({ seller: true });
    const p = await propose(dev, project, { roleId: project.roles[0]._id, hourlyPrice: 50000 });
    const h = await hire(client, p._id);
    await Payment.updateOne({ _id: h.paymentId }, { provider: "chargily", providerRef: "chk_miss", chargedAmount: 50000, chargedCurrency: "DZD" });
    const raw = JSON.stringify({ id: "evt_miss", type: "checkout.paid", data: { id: "chk_miss", status: "paid", metadata: { paymentId: h.paymentId } } });
    const r = await request(app).post("/api/payments/webhook/chargily").set("signature", signChargily(raw)).set("content-type", "application/json").send(raw);
    assert.equal(r.status, 200);
    assert.equal((await Payment.findById(h.paymentId)).status, "review");
    assert.equal((await Order.findById(h.orderId)).status, "pending_payment");
  } finally {
    env.CHARGILY_SECRET_KEY = "";
  }
});

test("an expired reservation keeps its budget while the checkout can't be closed", async () => {
  env.CHARGILY_SECRET_KEY = "test_sk_unreachable"; // the sandbox can't reach Chargily: closing fails
  try {
    const client = await newUser();
    const project = await teamProject(client, { budget: 90000 });
    const [dev, des] = project.roles;
    const a = await newUser({ seller: true });
    const b = await newUser({ seller: true });
    const pa = await propose(a, project, { roleId: dev._id, hourlyPrice: 50000 });
    const pb = await propose(b, project, { roleId: des._id, hourlyPrice: 40000 });
    const h = await hire(client, pa._id);
    await Payment.updateOne({ _id: h.paymentId }, { provider: "chargily", providerRef: "chk_open", chargedAmount: 50000, chargedCurrency: "DZD" });
    await Order.updateOne({ _id: h.orderId }, { reservedUntil: new Date(Date.now() - 1000), paymentMethod: "chargily" });
    await Project.updateOne({ _id: project._id }, { budget: 60000, fixedPrice: 60000 }); // only one hire fits now
    await expireStalePayments(); // provider unreachable: stays open
    assert.equal((await Order.findById(h.orderId)).status, "pending_payment");
    const s = (await request(app).get(`/api/projects/single/${project._id}`)).body.budgetSummary;
    assert.equal(s.pending, 50000, "the still-payable checkout keeps counting");
    const r = await client.agent.post(`/api/proposals/${pb._id}/accept`).send({ provider: "mock" });
    assert.equal(r.status, 400, JSON.stringify(r.body));
  } finally {
    env.CHARGILY_SECRET_KEY = "";
  }
});

test("two payments racing for the same seat: one is hired, the other is queued for refund", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const a = await newUser({ seller: true });
  const b = await newUser({ seller: true });
  const pa = await propose(a, project, { roleId: project.roles[0]._id, hourlyPrice: 45000 });
  const pb = await propose(b, project, { roleId: project.roles[0]._id, hourlyPrice: 48000 });
  const ha = await hire(client, pa._id);
  // simulate a second checkout for the same seat that escaped the hire checks (e.g. created
  // before a reservation expired and still payable)
  const ob = await Order.create({
    type: "project", buyerId: client.user._id, sellerId: b.user._id, projectId: project._id, proposalId: pb._id,
    seat: { kind: "work", roleId: project.roles[0]._id }, title: "x", price: 48000, platformFee: 4800, sellerEarning: 43200,
    paymentMethod: "mock", reservedUntil: new Date(Date.now() + 3600000),
  });
  const pay2 = await Payment.create({ buyerId: client.user._id, orderIds: [String(ob._id)], provider: "mock", amount: 48000 });
  await Order.updateOne({ _id: ob._id }, { paymentId: String(pay2._id) });
  await Promise.all([markPaymentPaid(ha.paymentId), markPaymentPaid(pay2._id)]);
  const orders = await Order.find({ projectId: project._id });
  assert.equal(orders.filter((o) => o.status === "active").length, 1);
  const loser = orders.find((o) => o.status !== "active");
  assert.equal(loser.paymentStatus, "refund_pending");
  const proj = await Project.findById(project._id);
  assert.ok([a.user._id, b.user._id].includes(proj.roles[0].freelancerId));
});

test("activation never commits the client beyond the budget", async () => {
  const client = await newUser();
  const project = await teamProject(client, { budget: 90000 });
  const a = await newUser({ seller: true });
  const b = await newUser({ seller: true });
  const pa = await propose(a, project, { roleId: project.roles[0]._id, hourlyPrice: 50000 });
  const pb = await propose(b, project, { roleId: project.roles[1]._id, hourlyPrice: 40000 });
  const ha = await hire(client, pa._id);
  const hb = await hire(client, pb._id);
  await Project.updateOne({ _id: project._id }, { budget: 60000, fixedPrice: 60000 }); // edited behind our back
  await markPaymentPaid(ha.paymentId);
  await markPaymentPaid(hb.paymentId);
  const active = await Order.find({ projectId: project._id, status: "active" });
  assert.equal(active.length, 1);
  assert.ok(active[0].price <= 60000);
});

test("a crash while cancelling leaves the order and its stock together", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const prod = await store.agent.post("/api/products").send({ title: "Copper tray", description: "Hand hammered", category: "Home", price: 4000, stock: 2, images: ["https://example.com/t.png"] });
  const buyer = await newUser();
  const co = await buyer.agent.post("/api/orders/checkout").send({
    type: "product", items: [{ productId: prod.body._id, qty: 2 }], provider: "mock",
    shippingAddress: { fullName: "Buyer Name", phone: "0550000000", address: "1 rue", city: "Oran", state: "Oran" },
  });
  assert.equal(co.status, 201);
  assert.equal((await Product.findById(prod.body._id)).stock, 0);
  const original = Product.updateOne;
  Product.updateOne = () => {
    throw new Error("simulated crash");
  };
  try {
    await assert.rejects(markPaymentFailed(co.body.paymentId));
  } finally {
    Product.updateOne = original;
  }
  // nothing half-done: either still pending with stock held, or cancelled with stock back
  const order = await Order.findById(co.body.orderIds[0]);
  const stock = (await Product.findById(prod.body._id)).stock;
  assert.ok((order.status === "pending_payment" && stock === 0) || (order.status === "cancelled" && stock === 2), `${order.status} / ${stock}`);
  await Payment.updateOne({ _id: co.body.paymentId }, { status: "pending" });
  await markPaymentFailed(co.body.paymentId);
  assert.equal((await Product.findById(prod.body._id)).stock, 2);
});

test("a pending supervisor payment is not counted twice", async () => {
  const client = await newUser();
  const project = await teamProject(client, {
    budget: 100000,
    roles: [
      { title: "Developer", budget: 50000 },
      { title: "Designer", budget: 40000 },
    ],
    supervisor: { enabled: true, feePercent: 10 },
  });
  const sup = await newUser({ supervisor: true });
  const dev = await newUser({ seller: true });
  const des = await newUser({ seller: true });
  const ps = await propose(sup, project, { kind: "supervisor" });
  const pd = await propose(dev, project, { roleId: project.roles[0]._id, hourlyPrice: 50000 });
  const pe = await propose(des, project, { roleId: project.roles[1]._id, hourlyPrice: 40000 });
  await hire(client, ps._id); // pending supervisor payment: 10000
  const s = (await request(app).get(`/api/projects/single/${project._id}`)).body.budgetSummary;
  assert.equal(s.pending, 10000);
  assert.equal(s.reserved, 0, "the fee is now pending, not also reserved");
  assert.equal(s.remaining, 90000);
  await hire(client, pd._id);
  await hire(client, pe._id); // fits exactly: 10000 + 50000 + 40000
});

test("live payment providers stay off until the commercial launch is approved", () => {
  const saved = { ...env };
  try {
    env.isProd = true;
    env.CHARGILY_SECRET_KEY = "live_sk_x";
    env.CHARGILY_MODE = "live";
    env.ENABLE_MOCK_PAYMENTS = false;
    env.LIVE_PAYMENTS_APPROVED = false;
    assert.ok(!availableProviders().includes("chargily"), "live key alone doesn't enable payments");
    env.CHARGILY_MODE = "test";
    assert.ok(availableProviders().includes("chargily"), "test mode is fine");
    env.CHARGILY_MODE = "live";
    env.LIVE_PAYMENTS_APPROVED = true;
    env.LIVE_PAYMENT_PROVIDERS = ["chargily"];
    assert.ok(availableProviders().includes("chargily"));
    // demo data and real money are mutually exclusive
    env.JWT_KEY = "x".repeat(40);
    process.env.MONGO = "mongodb://u:p@mongo/f?replicaSet=rs0";
    env.DEMO_MODE = true;
    assert.throws(() => assertProductionConfig(), /DEMO_MODE/);
  } finally {
    Object.assign(env, saved);
    delete process.env.MONGO;
  }
});

test("payment reconciliation reports inconsistencies for admins", async () => {
  const client = await newUser();
  const seller = await newUser({ seller: true });
  // paid payment whose order never started
  const o1 = await Order.create({ type: "gig", buyerId: client.user._id, sellerId: seller.user._id, title: "a", price: 1000, platformFee: 100, sellerEarning: 900, paymentMethod: "mock" });
  const p1 = await Payment.create({ buyerId: client.user._id, orderIds: [String(o1._id)], provider: "mock", amount: 1000, status: "paid" });
  // completed order released without a ledger earning
  const o2 = await Order.create({ type: "gig", buyerId: client.user._id, sellerId: seller.user._id, title: "b", price: 2000, platformFee: 200, sellerEarning: 1800, paymentMethod: "mock", status: "completed", paymentStatus: "released" });
  // fees that don't add up
  const o3 = await Order.create({ type: "gig", buyerId: client.user._id, sellerId: seller.user._id, title: "c", price: 3000, platformFee: 100, sellerEarning: 100, paymentMethod: "mock", status: "active", paymentStatus: "held" });
  const report = await reconcilePayments();
  const kinds = report.exceptions.map((e) => `${e.kind}:${e.ref}`);
  assert.ok(kinds.includes(`paid_not_fulfilled:${p1._id}`), kinds.join(","));
  assert.ok(kinds.includes(`released_without_earning:${o2._id}`), kinds.join(","));
  assert.ok(kinds.includes(`fee_split_mismatch:${o3._id}`), kinds.join(","));
  const admin = await newUser({ admin: true });
  const r = await admin.agent.get("/api/admin/reconciliation");
  assert.equal(r.status, 200);
  assert.ok(r.body.exceptions.length >= 3);
  assert.equal((await client.agent.get("/api/admin/reconciliation")).status, 403);
});

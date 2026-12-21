// Financial integrity: concurrency, idempotency, refunds, webhooks and inventory.
// Each test reproduces a risk found in the audit (docs/audit/CURRENT_STATE.md).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import env, { assertProductionConfig } from "../config/env.js";
import User from "../models/user.model.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import Product from "../models/product.model.js";
import Transaction from "../models/transaction.model.js";
import Project from "../models/project.model.js";
import { expireStalePayments, markPaymentPaid } from "../services/orders.js";
import { reconcileWallets } from "../services/ledger.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId, outcome = "success") => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome });

const paidGigOrder = async () => {
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload())).body;
  const co = (await buyer.agent.post("/api/orders/checkout").send({ type: "gig", gigId: gig._id, provider: "mock" })).body;
  assert.equal((await pay(buyer.agent, co.paymentId)).status, 200);
  return { seller, buyer, gig, orderId: String(co.orderIds[0]), paymentId: co.paymentId };
};

const teamProject = async (client, { budget = 100000, roles } = {}) => {
  const r = await client.agent.post("/api/projects").send({
    title: "Team project for budget tests",
    description: "A project used to check that hires never exceed the budget.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: budget,
    isTeam: true,
    roles: roles || [
      { title: "Developer", skills: ["React"], budget: 60000 },
      { title: "Designer", skills: ["Figma"], budget: 40000 },
    ],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const propose = async (seller, project, roleId, price) => {
  const r = await seller.agent
    .post("/api/proposals")
    .send({ projectId: project._id, roleId, coverLetter: "I have done this many times before.", hourlyPrice: price });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

test("money is stored in whole dinars", async () => {
  const { orderId } = await paidGigOrder();
  const o = await Order.findById(orderId);
  assert.ok(Number.isInteger(o.price) && Number.isInteger(o.platformFee) && Number.isInteger(o.sellerEarning));
  assert.equal(o.platformFee + o.sellerEarning, o.price);
});

test("concurrent completion credits the seller exactly once", async () => {
  const { seller, buyer, orderId } = await paidGigOrder();
  const results = await Promise.all(Array.from({ length: 5 }, () => buyer.agent.post(`/api/orders/${orderId}/complete`)));
  assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join(","));
  const order = await Order.findById(orderId);
  const u = await User.findById(seller.user._id);
  assert.equal(u.balance, order.sellerEarning);
  assert.equal(await Transaction.countDocuments({ orderId, type: "earning" }), 1);
  const drift = await reconcileWallets({ userIds: [seller.user._id] });
  assert.deepEqual(drift, []);
});

test("concurrent withdrawals never overdraw and the ledger matches the balance", async () => {
  const { seller, buyer, orderId } = await paidGigOrder();
  await buyer.agent.post(`/api/orders/${orderId}/complete`);
  await seller.agent.put("/api/wallet/payout-method").send({ method: "ccp", accountName: "Seller Name", accountNumber: "0012345678" });
  const balance = (await User.findById(seller.user._id)).balance; // 4500
  const results = await Promise.all(Array.from({ length: 4 }, () => seller.agent.post("/api/wallet/withdrawals").send({ amount: 2000 })));
  const ok = results.filter((r) => r.status === 201).length;
  assert.equal(ok, Math.floor(balance / 2000));
  const u = await User.findById(seller.user._id);
  assert.ok(u.balance >= 0);
  assert.deepEqual(await reconcileWallets({ userIds: [seller.user._id] }), []);
});

test("concurrent hires cannot exceed the project budget", async () => {
  const client = await newUser();
  const project = await teamProject(client, {
    budget: 100000,
    roles: [
      { title: "Developer", budget: 60000 },
      { title: "Designer", budget: 40000 },
    ],
  });
  const [dev, des] = project.roles;
  const a = await newUser({ seller: true });
  const b = await newUser({ seller: true });
  const pa = await propose(a, project, dev._id, 60000);
  const pb = await propose(b, project, des._id, 40000);
  // shrink the budget so that only one of the two hires fits
  await Project.updateOne({ _id: project._id }, { budget: 70000, fixedPrice: 70000 });
  const results = await Promise.all([
    client.agent.post(`/api/proposals/${pa._id}/accept`).send({ provider: "mock" }),
    client.agent.post(`/api/proposals/${pb._id}/accept`).send({ provider: "mock" }),
  ]);
  const created = results.filter((r) => r.status === 201);
  assert.equal(created.length, 1, results.map((r) => `${r.status} ${r.body.message || ""}`).join(" | "));
  const reserved = await Order.find({ projectId: project._id, status: { $nin: ["cancelled"] } });
  assert.ok(reserved.reduce((s, o) => s + o.price, 0) <= 70000);
});

test("an unpaid hire reserves its budget until it is paid or expires", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const [dev, des] = project.roles;
  const a = await newUser({ seller: true });
  const b = await newUser({ seller: true });
  const pa = await propose(a, project, dev._id, 60000);
  const pb = await propose(b, project, des._id, 40000);
  const first = await client.agent.post(`/api/proposals/${pa._id}/accept`).send({ provider: "mock" });
  assert.equal(first.status, 201);
  // the client lowers the budget below what is already reserved: refused
  const lower = await client.agent.put(`/api/projects/${project._id}`).send({
    budget: 50000,
    fixedPrice: 50000,
    roles: JSON.stringify([
      { _id: dev._id, title: "Developer", budget: 30000 },
      { _id: des._id, title: "Designer", budget: 20000 },
    ]),
  });
  assert.equal(lower.status, 400, JSON.stringify(lower.body));
  assert.match(lower.body.message, /already committed/);

  const s = await request(app).get(`/api/projects/single/${project._id}`);
  assert.equal(s.body.budgetSummary.pending, 60000);
  assert.equal(s.body.budgetSummary.remaining, 40000);

  // the reservation expires: the checkout is closed and the money is free again
  await Order.updateOne({ _id: first.body.orderId }, { reservedUntil: new Date(Date.now() - 1000) });
  await expireStalePayments();
  assert.equal((await Order.findById(first.body.orderId)).status, "cancelled");
  assert.equal((await Payment.findById(first.body.paymentId)).status, "expired");
  // the provider still reports the expired checkout as paid: recorded, nobody hired, refund queued
  const late = await markPaymentPaid(first.body.paymentId, {}, { fromProvider: true });
  assert.equal(late.status, "paid");
  assert.equal(late.needsRefund, true);
  assert.equal((await Order.findById(first.body.orderId)).paymentStatus, "refund_pending");
  // a test-payment click on the closed checkout does nothing
  assert.equal((await pay(client.agent, first.body.paymentId)).body.status, "paid");
  const second = await client.agent.post(`/api/proposals/${pb._id}/accept`).send({ provider: "mock" });
  assert.equal(second.status, 201);
});

test("re-hiring a seat closes the earlier checkout instead of leaving it payable", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const [dev] = project.roles;
  const a = await newUser({ seller: true });
  const b = await newUser({ seller: true });
  const pa = await propose(a, project, dev._id, 50000);
  const pb = await propose(b, project, dev._id, 55000);
  const first = (await client.agent.post(`/api/proposals/${pa._id}/accept`).send({ provider: "mock" })).body;
  const second = await client.agent.post(`/api/proposals/${pb._id}/accept`).send({ provider: "mock" });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal((await Payment.findById(first.paymentId)).status, "canceled");
  // paying the old checkout no longer works
  const old = await pay(client.agent, first.paymentId);
  assert.equal(old.body.status, "canceled");
  assert.equal((await Order.findById(first.orderId)).status, "cancelled");
});

test("a late payment for a cancelled order is flagged for refund, not silently kept", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const a = await newUser({ seller: true });
  const pa = await propose(a, project, project.roles[0]._id, 50000);
  const first = (await client.agent.post(`/api/proposals/${pa._id}/accept`).send({ provider: "mock" })).body;
  // simulate a provider that confirmed the payment after we cancelled the order
  await Order.updateOne({ _id: first.orderId }, { status: "cancelled" });
  const p = await markPaymentPaid(first.paymentId, {}, { fromProvider: true });
  assert.equal(p.status, "paid");
  assert.equal(p.needsRefund, true);
  const order = await Order.findById(first.orderId);
  assert.equal(order.status, "cancelled");
  assert.equal(order.paymentStatus, "refund_pending");
});

test("role budgets are hard limits", async () => {
  const client = await newUser();
  const project = await teamProject(client);
  const a = await newUser({ seller: true });
  const p = await propose(a, project, project.roles[1]._id, 45000); // designer role budget is 40000
  const r = await client.agent.post(`/api/proposals/${p._id}/accept`).send({ provider: "mock" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /Designer/);
});

test("a project with a supervisor seat completes only once the supervisor is hired or removed", async () => {
  const client = await newUser();
  const dev = await newUser({ seller: true });
  const created = await client.agent.post("/api/projects").send({
    title: "Single freelancer with supervisor",
    description: "One freelancer plus an optional supervisor for quality control.",
    category: "Programming & Tech",
    budgetType: "fixed",
    fixedPrice: 50000,
    supervisor: { enabled: true, feePercent: 10 },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const p = await dev.agent.post("/api/proposals").send({ projectId: created.body._id, coverLetter: "I can deliver this in a week.", hourlyPrice: 40000 });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const h = (await client.agent.post(`/api/proposals/${p.body._id}/accept`).send({ provider: "mock" })).body;
  await pay(client.agent, h.paymentId);
  await dev.agent.post(`/api/orders/${h.orderId}/deliver`).send({ message: "Done" });
  await client.agent.post(`/api/orders/${h.orderId}/complete`);
  assert.equal((await Project.findById(created.body._id)).status, "in_progress");
  // work has started: the empty seat is not dropped by editing the project...
  const off = await client.agent.put(`/api/projects/${created.body._id}`).send({ supervisor: JSON.stringify({ enabled: false }) });
  assert.equal(off.status, 400, JSON.stringify(off.body));
  assert.equal(off.body.details?.code, "SEAT_REMOVAL_NEEDS_SCOPE_CHANGE");
  assert.equal((await Project.findById(created.body._id)).status, "in_progress");
  // ...but by a scope change the client approves, which completes the project
  const sc = await client.agent.post(`/api/workspace/${created.body._id}/scope`).send({ title: "No supervisor after all", action: { kind: "remove_supervisor" } });
  assert.equal(sc.status, 201, JSON.stringify(sc.body));
  const ok = await client.agent.post(`/api/workspace/${created.body._id}/scope/${sc.body._id}/decide`).send({ decision: "approve" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const done = await Project.findById(created.body._id);
  assert.equal(done.supervisor.enabled, false);
  assert.equal(done.status, "completed");
});

test("refunds: test payments refund at once, failed provider refunds stay pending", async () => {
  const { seller, buyer, orderId } = await paidGigOrder();
  const admin = await newUser({ admin: true });
  const r = await seller.agent.post(`/api/orders/${orderId}/cancel`).send({ reason: "Can't do it" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "refunded");
  assert.equal(r.body.refund.status, "succeeded");
  // a double cancel does nothing
  assert.equal((await seller.agent.post(`/api/orders/${orderId}/cancel`).send({})).status, 400);

  // A Chargily-paid order has no refund API: it waits for an admin to refund and confirm it
  const second = await paidGigOrder();
  await Order.updateOne({ _id: second.orderId }, { paymentMethod: "chargily" });
  await Payment.updateOne({ _id: second.paymentId }, { provider: "chargily" });
  const c = await second.seller.agent.post(`/api/orders/${second.orderId}/cancel`).send({ reason: "Sick" });
  assert.equal(c.status, 200);
  assert.equal(c.body.status, "refund_pending");
  assert.equal(c.body.paymentStatus, "refund_pending");
  assert.equal(c.body.refund.status, "manual_required");
  const confirm = await admin.agent.post(`/api/admin/orders/${second.orderId}/refund`).send({ reference: "CHG-REF-123", note: "Refunded from the Chargily dashboard" });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal(confirm.body.status, "refunded");
  assert.equal(confirm.body.refund.reference, "CHG-REF-123");
  void buyer;
});

const signChargily = (body) => crypto.createHmac("sha256", env.CHARGILY_SECRET_KEY).update(body).digest("hex");

test("chargily webhooks: amount check, replay protection", async () => {
  env.CHARGILY_SECRET_KEY = "test_sk_webhook_secret";
  try {
    const seller = await newUser({ seller: true });
    const buyer = await newUser();
    const gig = (await seller.agent.post("/api/gigs").send(gigPayload())).body;
    const order = await Order.create({
      type: "gig", buyerId: buyer.user._id, sellerId: seller.user._id, gigId: gig._id, title: "x", price: 5000,
      platformFee: 500, sellerEarning: 4500, paymentMethod: "chargily",
    });
    const payment = await Payment.create({
      buyerId: buyer.user._id, orderIds: [String(order._id)], provider: "chargily", amount: 5000,
      chargedAmount: 5000, chargedCurrency: "DZD", providerRef: "chk_1",
    });
    const send = (event) => {
      const raw = JSON.stringify(event);
      return request(app).post("/api/payments/webhook/chargily").set("signature", signChargily(raw)).set("content-type", "application/json").send(raw);
    };
    const evt = (id, amount) => ({ id, type: "checkout.paid", data: { id: "chk_1", amount, currency: "dzd", status: "paid", metadata: { paymentId: String(payment._id) } } });

    // bad signature
    const bad = await request(app).post("/api/payments/webhook/chargily").set("signature", "00").set("content-type", "application/json").send(JSON.stringify(evt("e0", 5000)));
    assert.equal(bad.status, 403);
    // wrong amount: not activated, flagged for review
    assert.equal((await send(evt("e1", 50))).status, 200);
    assert.equal((await Payment.findById(payment._id)).status, "review");
    assert.equal((await Order.findById(order._id)).status, "pending_payment");

    await Payment.updateOne({ _id: payment._id }, { status: "pending" });
    assert.equal((await send(evt("e2", 5000))).status, 200);
    assert.equal((await Payment.findById(payment._id)).status, "paid");
    assert.equal((await Order.findById(order._id)).status, "active");
    // replay of the same event is ignored
    const replay = await send(evt("e2", 5000));
    assert.equal(replay.status, 200);
    assert.equal(replay.body.duplicate, true);
  } finally {
    env.CHARGILY_SECRET_KEY = "";
  }
});

test("inventory: concurrent checkouts can't oversell, failed payments put stock back", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const p = await store.agent.post("/api/products").send({ title: "Handmade karakou", description: "Embroidered", category: "Fashion", price: 9000, stock: 1, images: ["https://example.com/k.png"] });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const address = { fullName: "Buyer Name", phone: "0550000000", address: "12 rue Didouche", city: "Algiers", state: "Algiers" };
  const buyers = await Promise.all([newUser(), newUser(), newUser()]);
  const results = await Promise.all(
    buyers.map((b) => b.agent.post("/api/orders/checkout").send({ type: "product", items: [{ productId: p.body._id, qty: 1 }], shippingAddress: address, provider: "mock" }))
  );
  const ok = results.filter((r) => r.status === 201);
  assert.equal(ok.length, 1, results.map((r) => `${r.status} ${r.body.message || ""}`).join(" | "));
  assert.equal((await Product.findById(p.body._id)).stock, 0);
  // the buyer's payment fails: the item goes back on sale
  const winner = buyers[results.indexOf(ok[0])];
  await pay(winner.agent, ok[0].body.paymentId, "fail");
  assert.equal((await Product.findById(p.body._id)).stock, 1);
});

test("production refuses unsafe settings", () => {
  const saved = { isProd: env.isProd, mock: env.ENABLE_MOCK_PAYMENTS, jwt: env.JWT_KEY, mongo: process.env.MONGO, smtp: env.SMTP_HOST, scan: env.MALWARE_SCAN };
  try {
    env.isProd = true;
    env.MALWARE_SCAN = "clamav"; // uploads must be scanned in production (malware.test.js)
    env.JWT_KEY = "x".repeat(40);
    process.env.MONGO = "mongodb://user:pass@mongo:27017/freelyslah?replicaSet=rs0";
    env.SMTP_HOST = "smtp.example.com";
    env.ENABLE_MOCK_PAYMENTS = true;
    assert.throws(() => assertProductionConfig(), /ENABLE_MOCK_PAYMENTS/);
    env.ENABLE_MOCK_PAYMENTS = false;
    assert.doesNotThrow(() => assertProductionConfig());
    // Email verification is on by default, so production needs a mail server
    env.SMTP_HOST = "";
    assert.throws(() => assertProductionConfig(), /SMTP_HOST/);
  } finally {
    env.isProd = saved.isProd;
    env.MALWARE_SCAN = saved.scan;
    env.SMTP_HOST = saved.smtp;
    env.ENABLE_MOCK_PAYMENTS = saved.mock;
    env.JWT_KEY = saved.jwt;
    if (saved.mongo === undefined) delete process.env.MONGO;
    else process.env.MONGO = saved.mongo;
  }
});

test("a dispute can't reopen an order that was just completed and paid out", async () => {
  // Before the fix, 18 of 20 concurrent runs paid the seller and then reopened the order as
  // disputed, from where an admin refund would have paid the same money a second time.
  const buyer = await newUser();
  const seller = await newUser({ seller: true });
  for (let i = 0; i < 10; i++) {
    const o = await Order.create({
      buyerId: buyer.user._id,
      sellerId: seller.user._id,
      title: `race ${i}`,
      price: 1000,
      sellerEarning: 900,
      platformFee: 100,
      paymentMethod: "mock",
      status: "delivered",
      paymentStatus: "held",
    });
    const [done, dispute] = await Promise.all([
      buyer.agent.post(`/api/orders/${o._id}/complete`),
      seller.agent.post(`/api/orders/${o._id}/dispute`).send({ reason: "The client is not responding at all" }),
    ]);
    const after = await Order.findById(o._id);
    const credited = await Transaction.exists({ key: `earning:${o._id}` });
    if (credited) {
      assert.equal(after.status, "completed");
      assert.equal(dispute.status, 409);
    } else {
      assert.equal(after.status, "disputed");
      assert.equal(done.status, 400);
    }
  }
});

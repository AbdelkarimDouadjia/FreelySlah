// Returns before completion with partial refunds, and platform fees on cash-on-delivery orders.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import Transaction from "../models/transaction.model.js";
import User from "../models/user.model.js";
import { calcFees } from "../services/orders.js";
import { reconcilePayments } from "../services/reconciliation.js";

before(setupDb);
after(teardownDb);

const address = { fullName: "Buyer Name", phone: "0550000000", address: "12 rue Didouche", city: "Algiers", state: "Algiers" };
const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });

/** A store with two products (3000 and 1000 DZD, 500 DZD shipping) and a paid, shipped order: 2 × A + 1 × B. */
const shippedOrder = async ({ provider = "mock", shippingFee = 500 } = {}) => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const mk = async (title, price) =>
    (await store.agent.post("/api/products").send({ title, description: "Handmade", category: "Home", price, stock: 5, shippingFee, images: ["https://example.com/p.png"] })).body;
  const a = await mk("Copper tray", 3000);
  const b = await mk("Clay cup", 1000);
  const co = await buyer.agent.post("/api/orders/checkout").send({
    type: "product",
    items: [
      { productId: a._id, qty: 2 },
      { productId: b._id, qty: 1 },
    ],
    shippingAddress: address,
    provider,
  });
  assert.equal(co.status, 201, JSON.stringify(co.body));
  const id = String(co.body.orderIds[0]);
  if (provider !== "cod") assert.equal((await pay(buyer.agent, co.body.paymentId)).status, 200);
  assert.equal((await store.agent.post(`/api/orders/${id}/shipment`).send({ status: "shipped" })).status, 200);
  return { store, buyer, a, b, id, price: 2 * 3000 + 1000 + shippingFee };
};

const stock = async (p) => (await Product.findById(p._id)).stock;
const clean = async () => {
  const r = await reconcilePayments();
  assert.deepEqual(r.exceptions, [], JSON.stringify(r.exceptions));
  return r;
};

test("return: request → approve → ship back → receive restocks and refunds part; the seller earns on what was kept", async () => {
  const { store, buyer, a, b, id, price } = await shippedOrder();
  const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);

  const r = await ret(buyer, "", { items: [{ index: 0, qty: 1 }], reason: "One tray arrived dented" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.returnRequest.status, "requested");
  assert.equal(r.body.returnRequest.amount, 3000, "the item's price, not the shipping");

  // while a return is open the buyer can't confirm, and can't open a second one
  assert.equal((await buyer.agent.post(`/api/orders/${id}/complete`)).status, 400);
  assert.equal((await ret(buyer, "", { items: [{ index: 1, qty: 1 }], reason: "Changed my mind" })).status, 409);
  // roles and order of steps
  assert.equal((await ret(buyer, "/approve")).status, 403);
  assert.equal((await ret(buyer, "/shipped")).status, 400, "not accepted yet");
  assert.equal((await ret(store, "/received")).status, 400, "nothing sent back yet");

  assert.equal((await ret(store, "/approve", { note: "Sorry about that" })).status, 200);
  assert.equal((await ret(buyer, "/shipped", { trackingNumber: "YAL-RET-1" })).status, 200);
  assert.equal(await stock(a), 3);

  const got = await ret(store, "/received");
  assert.equal(got.status, 200, JSON.stringify(got.body));
  assert.equal(got.body.returnRequest.status, "received");
  assert.equal(got.body.refundedAmount, 3000);
  assert.equal(got.body.partialRefunds.length, 1);
  assert.equal(got.body.partialRefunds[0].status, "succeeded", "test payments refund at once");
  assert.equal(got.body.items[0].returnedQty, 1);
  assert.equal(got.body.status, "delivered", "the rest of the order goes on");
  const fees = calcFees(price - 3000);
  assert.equal(got.body.platformFee, fees.platformFee);
  assert.equal(got.body.sellerEarning, fees.sellerEarning);
  assert.equal(got.body.platformFee + got.body.sellerEarning + got.body.refundedAmount, price);
  assert.equal(await stock(a), 4, "the returned tray is back on sale");
  assert.equal(await stock(b), 4);

  // receiving twice does nothing
  assert.equal((await ret(store, "/received")).status, 400);

  const done = await buyer.agent.post(`/api/orders/${id}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const earning = await Transaction.findOne({ orderId: id, type: "earning" });
  assert.equal(earning.amount, fees.sellerEarning);
  assert.equal((await User.findById(store.user._id)).balance, fees.sellerEarning);
  const rec = await clean();
  assert.ok(rec.totals.refunded >= 3000);
});

test("return: refused with a reason, wrong quantities and unshipped or COD orders are refused", async () => {
  const { store, buyer, id } = await shippedOrder();
  const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);
  assert.equal((await ret(buyer, "", { items: [{ index: 0, qty: 3 }], reason: "Too many" })).status, 400, "only 2 bought");
  assert.equal((await ret(buyer, "", { items: [{ index: 7, qty: 1 }], reason: "Not mine" })).status, 400);
  assert.equal((await ret(buyer, "", { items: [{ index: 0, qty: 1 }, { index: 0, qty: 1 }], reason: "Twice" })).status, 400);
  assert.equal((await ret(buyer, "", { items: [], reason: "Nothing" })).status, 400);
  assert.equal((await ret(store, "", { items: [{ index: 0, qty: 1 }], reason: "Seller can't" })).status, 403);

  assert.equal((await ret(buyer, "", { items: [{ index: 1, qty: 1 }], reason: "Wrong colour" })).status, 200);
  assert.equal((await ret(store, "/refuse")).status, 400, "a refusal needs a reason");
  const no = await ret(store, "/refuse", { note: "The cup was used" });
  assert.equal(no.status, 200);
  assert.equal(no.body.returnRequest.status, "refused");
  assert.equal(no.body.refundedAmount, 0);
  // the buyer can confirm again (or open a dispute)
  assert.equal((await buyer.agent.post(`/api/orders/${id}/complete`)).status, 200);

  // cash on delivery: refused at the door, not returned
  const cod = await shippedOrder({ provider: "cod" });
  const r = await cod.buyer.agent.post(`/api/orders/${cod.id}/return`).send({ items: [{ index: 0, qty: 1 }], reason: "Changed my mind" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /Cash-on-delivery/);
});

test("return: concurrent receipts refund once", async () => {
  const { store, buyer, a, id } = await shippedOrder();
  const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);
  await ret(buyer, "", { items: [{ index: 0, qty: 2 }], reason: "Both dented" });
  await ret(store, "/approve");
  await ret(buyer, "/shipped");
  const both = await Promise.all([ret(store, "/received"), ret(store, "/received"), ret(store, "/received")]);
  assert.equal(both.filter((r) => r.status === 200).length, 1, both.map((r) => r.status).join(","));
  const o = await Order.findById(id);
  assert.equal(o.partialRefunds.length, 1);
  assert.equal(o.refundedAmount, 6000);
  assert.equal(o.items[0].returnedQty, 2);
  assert.equal(await stock(a), 5);
  await clean();
});

test("return: everything back completes the order with the shipping fee, or nothing to credit", async () => {
  for (const shippingFee of [500, 0]) {
    const { store, buyer, id, price } = await shippedOrder({ shippingFee });
    const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);
    await ret(buyer, "", { items: [{ index: 0, qty: 2 }, { index: 1, qty: 1 }], reason: "Wrong order" });
    await ret(store, "/approve");
    await ret(buyer, "/shipped");
    const got = await ret(store, "/received");
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.equal(got.body.status, "completed", "nothing left to confirm");
    assert.equal(got.body.refundedAmount, price - shippingFee);
    const earning = await Transaction.findOne({ orderId: id, type: "earning" });
    if (shippingFee) assert.equal(earning.amount, calcFees(shippingFee).sellerEarning);
    else assert.equal(earning, null, "a zero earning isn't posted");
  }
  await clean();
});

test("return then full refund: the admin refunds only what is left, stock returns once", async () => {
  const { store, buyer, a, b, id, price } = await shippedOrder();
  const admin = await newUser({ admin: true });
  const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);
  await ret(buyer, "", { items: [{ index: 0, qty: 1 }], reason: "Dented" });
  await ret(store, "/approve");
  await ret(buyer, "/shipped");
  await ret(store, "/received");
  assert.equal(await stock(a), 4);
  // then the buyer disputes the rest and the admin refunds it
  assert.equal((await buyer.agent.post(`/api/orders/${id}/dispute`).send({ reason: "The cup is broken too, and the other tray" })).status, 200);
  const r = await admin.agent.post(`/api/admin/orders/${id}/resolve`).send({ action: "refund", note: "Damaged in transit" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "refunded");
  assert.equal(r.body.refund.amount, price - 3000, "only what is still in escrow");
  assert.equal(await stock(a), 5);
  assert.equal(await stock(b), 5);
  const rec = await clean();
  assert.ok(rec.totals.refunded >= price);
});

test("return: a Chargily partial refund waits for an admin, who records it", async () => {
  const { store, buyer, id } = await shippedOrder();
  const admin = await newUser({ admin: true });
  await Order.updateOne({ _id: id }, { paymentMethod: "chargily" });
  const ret = (who, path, body = {}) => who.agent.post(`/api/orders/${id}/return${path}`).send(body);
  await ret(buyer, "", { items: [{ index: 1, qty: 1 }], reason: "Wrong colour" });
  await ret(store, "/approve");
  await ret(buyer, "/shipped");
  const got = await ret(store, "/received");
  const part = got.body.partialRefunds[0];
  assert.equal(part.status, "manual_required");
  const waiting = await reconcilePayments();
  assert.ok(waiting.exceptions.some((e) => e.kind === "refund_waiting" && e.ref === id));

  assert.equal((await admin.agent.post(`/api/admin/orders/${id}/refund`).send({ partialId: part._id })).status, 400, "a reference is required");
  const ok = await admin.agent.post(`/api/admin/orders/${id}/refund`).send({ partialId: part._id, reference: "CHG-PART-9" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.partialRefunds[0].status, "succeeded");
  assert.equal(ok.body.partialRefunds[0].reference, "CHG-PART-9");
  assert.equal(ok.body.status, "delivered", "the order itself goes on");
});

test("cash on delivery: the platform fee is charged to the seller's wallet, even below zero, and later earnings pay it off", async () => {
  const cod = await shippedOrder({ provider: "cod" });
  const done = await cod.buyer.agent.post(`/api/orders/${cod.id}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.paymentStatus, "cod_collected");
  const fee = calcFees(cod.price).platformFee;
  const entry = await Transaction.findOne({ orderId: cod.id, type: "cod_fee" });
  assert.equal(entry.amount, -fee);
  assert.equal((await User.findById(cod.store.user._id)).balance, -fee);

  // a negative balance can't be withdrawn
  await cod.store.agent.put("/api/wallet/payout-method").send({ method: "ccp", accountName: "Store Owner", accountNumber: "0012345678 90" });
  const w = await cod.store.agent.post("/api/wallet/withdrawals").send({ amount: 1000 });
  assert.equal(w.status, 400, JSON.stringify(w.body));

  // the same store then sells a prepaid order: the earning pays the fee off first
  const buyer = await newUser();
  const co = await buyer.agent.post("/api/orders/checkout").send({ type: "product", items: [{ productId: cod.a._id, qty: 1 }], shippingAddress: address, provider: "mock" });
  await pay(buyer.agent, co.body.paymentId);
  const id = co.body.orderIds[0];
  await cod.store.agent.post(`/api/orders/${id}/shipment`).send({ status: "shipped" });
  assert.equal((await buyer.agent.post(`/api/orders/${id}/complete`)).status, 200);
  const earning = calcFees(3500).sellerEarning;
  assert.equal((await User.findById(cod.store.user._id)).balance, earning - fee);
  const rec = await clean();
  assert.ok(rec.totals.codFeesCharged >= fee);

  // a collected cash order without its fee is reported
  await Transaction.deleteOne({ _id: entry._id });
  await User.updateOne({ _id: cod.store.user._id }, { $inc: { balance: fee } });
  const broken = await reconcilePayments();
  assert.ok(broken.exceptions.some((e) => e.kind === "cod_fee_missing" && e.ref === cod.id));
});

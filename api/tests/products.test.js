// Product variants (own stock and price), and parcel tracking with failed deliveries.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser } from "./helpers.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import { reconcileWallets } from "../services/ledger.js";

before(setupDb);
after(teardownDb);

const address = { fullName: "Buyer Name", phone: "0550000000", address: "12 rue Didouche", city: "Algiers", state: "Algiers" };
const pay = (agent, paymentId, outcome = "success") => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome });

const shirt = async (store, variants) => {
  const r = await store.agent.post("/api/products").send({
    title: "Embroidered shirt",
    description: "Hand embroidered",
    category: "Fashion",
    price: 3000,
    stock: 99,
    images: ["https://example.com/s.png"],
    variants,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const buy = (buyer, items, provider = "mock") =>
  buyer.agent.post("/api/orders/checkout").send({ type: "product", items, shippingAddress: address, provider });

const variantStock = async (productId) => {
  const p = await Product.findById(productId).lean();
  return { total: p.stock, ...Object.fromEntries(p.variants.map((v) => [v.label, v.stock])) };
};

test("variants: own stock and price, stock is their sum, edits keep the ids", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const p = await shirt(store, [
    { label: "Red / M", stock: 2 },
    { label: "Blue / L", stock: 3, price: 3500 },
  ]);
  assert.equal(p.stock, 5, "the product's stock is the variants' sum, not the 99 sent");
  assert.equal(p.variants.length, 2);

  // nonsense is refused
  for (const variants of [[{ label: "" }], [{ label: "A" }, { label: "a" }], [{ label: "A", stock: -1 }], [{ label: "A", stock: 1.5 }], [{ label: "A", price: -3 }]]) {
    const r = await store.agent.put(`/api/products/${p._id}`).send({ variants });
    assert.equal(r.status, 400, JSON.stringify(variants));
  }

  // an edit keeps known ids (orders point at them); a made-up id becomes a new variant
  const red = p.variants[0];
  const r = await store.agent.put(`/api/products/${p._id}`).send({
    variants: [{ ...red, stock: 4 }, { _id: "64b000000000000000000000", label: "Green / S", stock: 1 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.variants[0]._id, red._id);
  assert.notEqual(r.body.variants[1]._id, "64b000000000000000000000");
  assert.equal(r.body.stock, 5);
});

test("variants: checkout needs a valid variant and charges its price", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const p = await shirt(store, [
    { label: "Red / M", stock: 2 },
    { label: "Blue / L", stock: 3, price: 3500 },
  ]);
  const plain = (await store.agent.post("/api/products").send({ title: "Mug", description: "Clay mug", category: "Home", price: 800, stock: 5, images: ["https://example.com/m.png"] })).body;
  const [red, blue] = p.variants;

  assert.equal((await buy(buyer, [{ productId: p._id, qty: 1 }])).status, 400, "a variant must be chosen");
  assert.equal((await buy(buyer, [{ productId: p._id, variantId: "64b000000000000000000000", qty: 1 }])).status, 400);
  assert.equal((await buy(buyer, [{ productId: plain._id, variantId: red._id, qty: 1 }])).status, 400, "no variants on a plain product");
  const short = await buy(buyer, [{ productId: p._id, variantId: red._id, qty: 3 }]);
  assert.equal(short.status, 400);
  assert.match(short.body.message, /Only 2 left in stock for "Embroidered shirt \(Red \/ M\)"/);

  const co = await buy(buyer, [
    { productId: p._id, variantId: blue._id, qty: 2 },
    { productId: p._id, variantId: red._id, qty: 1 },
    { productId: plain._id, qty: 1 },
  ]);
  assert.equal(co.status, 201, JSON.stringify(co.body));
  const order = await Order.findById(co.body.orderIds[0]).lean();
  assert.equal(order.price, 3500 * 2 + 3000 + 800 + (order.shippingFee || 0));
  assert.deepEqual(order.items.map((i) => i.variantLabel), ["Blue / L", "Red / M", ""]);
  assert.deepEqual(await variantStock(p._id), { total: 2, "Red / M": 1, "Blue / L": 1 });
  assert.equal((await Product.findById(plain._id)).stock, 4);

  // the payment fails: each variant gets its own units back
  await pay(buyer.agent, co.body.paymentId, "fail");
  assert.deepEqual(await variantStock(p._id), { total: 5, "Red / M": 2, "Blue / L": 3 });
  assert.equal((await Product.findById(plain._id)).stock, 5);
});

test("variants: concurrent checkouts can't oversell the last unit of a variant", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const p = await shirt(store, [
    { label: "Red / M", stock: 1 },
    { label: "Blue / L", stock: 5 },
  ]);
  const buyers = await Promise.all([newUser(), newUser(), newUser(), newUser()]);
  const results = await Promise.all(buyers.map((b) => buy(b, [{ productId: p._id, variantId: p.variants[0]._id, qty: 1 }])));
  const ok = results.filter((r) => r.status === 201);
  assert.equal(ok.length, 1, results.map((r) => `${r.status} ${r.body.message || ""}`).join(" | "));
  assert.deepEqual(await variantStock(p._id), { total: 5, "Red / M": 0, "Blue / L": 5 });
});

test("variants: a seller cancelling a paid order refunds it and restocks the variant", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const p = await shirt(store, [{ label: "Red / M", stock: 2 }]);
  const co = (await buy(buyer, [{ productId: p._id, variantId: p.variants[0]._id, qty: 2 }])).body;
  assert.equal((await pay(buyer.agent, co.paymentId)).status, 200);
  assert.equal((await variantStock(p._id))["Red / M"], 0);
  const r = await store.agent.post(`/api/orders/${co.orderIds[0]}/cancel`).send({ reason: "Out of fabric" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "refunded");
  assert.deepEqual(await variantStock(p._id), { total: 2, "Red / M": 2 });
});

test("shipment: allowed steps only, shipping delivers the order, buyer and others can't move it", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const p = await shirt(store, [{ label: "Red / M", stock: 3 }]);
  const co = (await buy(buyer, [{ productId: p._id, variantId: p.variants[0]._id, qty: 1 }])).body;
  const id = co.orderIds[0];
  const ship = (who, body) => who.agent.post(`/api/orders/${id}/shipment`).send(body);

  assert.equal((await ship(store, { status: "preparing" })).status, 400, "unpaid orders aren't shipped");
  await pay(buyer.agent, co.paymentId);
  assert.equal((await ship(buyer, { status: "shipped" })).status, 403, "only the seller");
  assert.equal((await ship(store, { status: "delivered" })).status, 400, "can't skip shipping");
  assert.equal((await ship(store, { status: "teleported" })).status, 400);

  assert.equal((await ship(store, { status: "preparing" })).status, 200);
  const shipped = await ship(store, { status: "shipped", carrier: "Yalidine", trackingNumber: "YAL-123", note: "Left the shop" });
  assert.equal(shipped.status, 200, JSON.stringify(shipped.body));
  assert.equal(shipped.body.status, "delivered", "shipping is the delivery: the buyer confirms reception");
  assert.equal(shipped.body.shipment.trackingNumber, "YAL-123");
  assert.equal((await ship(store, { status: "preparing" })).status, 400, "no going back");

  // two updates at once from the same state: one wins
  const both = await Promise.all([ship(store, { status: "in_transit" }), ship(store, { status: "out_for_delivery" })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);

  const done = await ship(store, { status: "delivered" });
  assert.equal(done.status, 200);
  assert.deepEqual(done.body.shipment.events.map((e) => e.status).slice(0, 2), ["preparing", "shipped"]);
  assert.equal(done.body.shipment.events.length, 4);
  assert.equal((await ship(store, { status: "returned_to_sender" })).status, 400, "delivered is final");

  assert.equal((await buyer.agent.post(`/api/orders/${id}/complete`)).status, 200);
  assert.equal((await ship(store, { status: "delivered" })).status, 400, "completed orders are closed");
});

test("shipment: the old deliver action also marks the parcel shipped", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const p = await shirt(store, [{ label: "Red / M", stock: 3 }]);
  const co = (await buy(buyer, [{ productId: p._id, variantId: p.variants[0]._id, qty: 1 }])).body;
  await pay(buyer.agent, co.paymentId);
  const r = await store.agent.post(`/api/orders/${co.orderIds[0]}/deliver`).send({ message: "Sent by Yalidine" });
  assert.equal(r.status, 200);
  assert.equal(r.body.shipment.status, "shipped");
  assert.equal(r.body.shipment.events[0].note, "Sent by Yalidine");
});

test("shipment: a returned parcel cancels a COD order and refunds a prepaid one, restocking both", async () => {
  const store = await newUser({ seller: true, freelancerType: "product" });
  const buyer = await newUser();
  const p = await shirt(store, [{ label: "Red / M", stock: 4 }]);
  const variantId = p.variants[0]._id;

  // cash on delivery: the buyer was never there to pay
  const cod = (await buy(buyer, [{ productId: p._id, variantId, qty: 2 }], "cod")).body;
  const codId = cod.orderIds[0];
  assert.equal((await Order.findById(codId)).paymentStatus, "cod_pending");
  for (const status of ["shipped", "out_for_delivery", "delivery_failed", "returned_to_sender"]) {
    const r = await store.agent.post(`/api/orders/${codId}/shipment`).send({ status, note: status === "returned_to_sender" ? "Nobody answered the phone" : "" });
    assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.body)}`);
  }
  const codOrder = await Order.findById(codId).lean();
  assert.equal(codOrder.status, "cancelled");
  assert.equal(codOrder.shipment.status, "returned_to_sender");

  // prepaid: the money goes back
  const pre = (await buy(buyer, [{ productId: p._id, variantId, qty: 1 }])).body;
  await pay(buyer.agent, pre.paymentId);
  for (const status of ["shipped", "returned_to_sender"]) {
    assert.equal((await store.agent.post(`/api/orders/${pre.orderIds[0]}/shipment`).send({ status })).status, 200);
  }
  const preOrder = await Order.findById(pre.orderIds[0]).lean();
  assert.equal(preOrder.status, "refunded");
  assert.equal(preOrder.paymentStatus, "refunded");

  assert.deepEqual(await variantStock(p._id), { total: 4, "Red / M": 4 });
  const sales = (await Product.findById(p._id)).sales || 0;
  assert.ok(sales >= 0, "sales never go negative");
  assert.deepEqual(await reconcileWallets({ userIds: [store.user._id] }), []);
});

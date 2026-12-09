import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import Order from "../models/order.model.js";
import Quote from "../models/quote.model.js";
import { MAX_VERSIONS } from "../controllers/quote.controller.js";

before(setupDb);
after(teardownDb);

const pay = (agent, paymentId) => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome: "success" });
const LINES = [
  { label: "Logo design", amount: 20000 },
  { label: "Brand guide", amount: 10000 },
];

/** A seller, a client who wrote to them, and a custom offer for one of the seller's services. */
const offer = async (extra = {}) => {
  const s = await newUser({ seller: true });
  const c = await newUser();
  const gig = (await s.agent.post("/api/gigs").send(gigPayload({ title: `Branding ${Date.now()}` }))).body;
  assert.equal((await c.agent.post("/api/conversations").send({ to: s.user._id })).status, 201);
  const r = await s.agent.post("/api/quotes").send({ gigId: gig._id, buyerId: c.user._id, items: LINES, deliveryDays: 10, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { s, c, gig, q: r.body };
};

test("custom offers: only for the seller's own service, only to someone they talk with", async () => {
  const { s, c, gig, q } = await offer();
  assert.deepEqual([q.bookingId, q.price, q.version, q.buyerId], [null, 30000, 1, String(c.user._id)]);
  // Not to a stranger, not for someone else's service, not to themselves
  const stranger = await newUser();
  const noTalk = await s.agent.post("/api/quotes").send({ gigId: gig._id, buyerId: stranger.user._id, items: LINES, deliveryDays: 5 });
  assert.equal(noTalk.status, 400);
  assert.equal(noTalk.body.details?.code, "NO_CONVERSATION");
  const other = await newUser({ seller: true });
  await c.agent.post("/api/conversations").send({ to: other.user._id });
  assert.equal((await other.agent.post("/api/quotes").send({ gigId: gig._id, buyerId: c.user._id, items: LINES, deliveryDays: 5 })).status, 404);
  assert.equal((await s.agent.post("/api/quotes").send({ gigId: gig._id, buyerId: s.user._id, items: LINES, deliveryDays: 5 })).status, 400);
  // Several offers to the same client may be open at once (different work)
  const second = await s.agent.post("/api/quotes").send({ gigId: gig._id, buyerId: c.user._id, items: [{ label: "Business cards", amount: 4000 }], deliveryDays: 3 });
  assert.equal(second.status, 201);
  assert.equal((await c.agent.get("/api/quotes")).body.length, 2);
  void q;
});

test("negotiation: counter, refuse, counter again, accept: the client pays the agreed price", async () => {
  const { s, c, q } = await offer();
  // Only the client counters; the same terms are not a counter-offer
  assert.equal((await s.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 25000 })).status, 403);
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 30000, deliveryDays: 10 })).status, 400);
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 0 })).status, 400);

  const c1 = await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 24000, deliveryDays: 14, note: "My budget is tight" });
  assert.equal(c1.status, 200, JSON.stringify(c1.body));
  assert.deepEqual([c1.body.status, c1.body.counter.price, c1.body.counter.deliveryDays], ["countered", 24000, 14]);
  // While countered: no second counter, no acceptance by the client, the seller decides
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 20000 })).status, 409);
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/accept`).send({ provider: "mock" })).status, 409);
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/counter/accept`)).status, 403);

  const refused = await s.agent.post(`/api/quotes/${q._id}/counter/refuse`).send({ reason: "The brand guide takes time" });
  assert.equal(refused.status, 200);
  assert.deepEqual([refused.body.status, refused.body.counter.answer, refused.body.price], ["sent", "refused", 30000]);

  await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 27000, deliveryDays: 12 });
  const v2 = await s.agent.post(`/api/quotes/${q._id}/counter/accept`);
  assert.equal(v2.status, 201, JSON.stringify(v2.body));
  assert.deepEqual(
    [v2.body.version, v2.body.price, v2.body.adjustment, v2.body.deliveryDays, v2.body.fromCounter, v2.body.subtotal],
    [2, 27000, -3000, 12, true, 30000]
  );
  const v1 = await Quote.findById(q._id).lean();
  assert.deepEqual([v1.status, v1.counter.answer], ["superseded", "accepted"]);

  const acc = await c.agent.post(`/api/quotes/${v2.body._id}/accept`).send({ provider: "mock" });
  assert.equal(acc.status, 201);
  await pay(c.agent, acc.body.paymentId);
  const o = await Order.findById(acc.body.orderId).lean();
  assert.deepEqual([o.price, o.status, o.tier.deliveryDays], [27000, "active", 12]);
  assert.equal((await Quote.findById(v2.body._id)).status, "paid");
});

test("negotiation: the seller may answer a counter with a new version of their own; it ends after a set number of versions", async () => {
  const { s, c, q } = await offer();
  await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 20000 });
  const v2 = await s.agent.post(`/api/quotes/${q._id}/revise`).send({ items: [{ label: "Logo design", amount: 20000 }, { label: "Brand guide (short)", amount: 5000 }], deliveryDays: 8 });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.price, 25000);
  assert.equal((await Quote.findById(q._id)).counter.answer, "refused");
  // Withdrawing works on a countered quote too
  await c.agent.post(`/api/quotes/${v2.body._id}/counter`).send({ price: 22000 });
  assert.equal((await s.agent.post(`/api/quotes/${v2.body._id}/withdraw`)).status, 200);

  // The cap
  const { s: s2, c: c2, q: q2 } = await offer();
  await Quote.updateOne({ _id: q2._id }, { version: MAX_VERSIONS });
  assert.equal((await c2.agent.post(`/api/quotes/${q2._id}/counter`).send({ price: 1000 })).status, 400);
  assert.equal((await s2.agent.post(`/api/quotes/${q2._id}/revise`).send({ items: LINES, deliveryDays: 3 })).status, 400);
  // The client can still accept or decline
  assert.equal((await c2.agent.post(`/api/quotes/${q2._id}/decline`)).status, 200);
});

test("negotiation: an expired quote cannot be countered; answering a counter twice at once gives one new version", async () => {
  const { s, c, q } = await offer();
  await Quote.updateOne({ _id: q._id }, { validUntil: new Date(Date.now() - 1000) });
  assert.equal((await c.agent.post(`/api/quotes/${q._id}/counter`).send({ price: 1000 })).status, 409);
  assert.equal((await Quote.findById(q._id)).status, "expired");

  const { s: s2, c: c2, q: q2 } = await offer();
  await c2.agent.post(`/api/quotes/${q2._id}/counter`).send({ price: 25000 });
  const [a, b] = await Promise.all([
    s2.agent.post(`/api/quotes/${q2._id}/counter/accept`),
    s2.agent.post(`/api/quotes/${q2._id}/revise`).send({ items: LINES, deliveryDays: 4 }),
  ]);
  assert.equal([a.status, b.status].filter((x) => x === 201).length, 1, `${a.status} ${b.status}`);
  assert.equal(await Quote.countDocuments({ thread: q2._id, status: { $in: ["sent", "countered", "accepted"] } }), 1);
  void s;
});

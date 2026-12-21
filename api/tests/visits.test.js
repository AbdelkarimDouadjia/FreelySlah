import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import Booking from "../models/booking.model.js";
import Order from "../models/order.model.js";
import Quote from "../models/quote.model.js";
import { settleVisits } from "../services/visits.js";
import { cancelPendingOrders } from "../services/orders.js";

before(setupDb);
after(teardownDb);

const DAY = 86_400_000;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const FEE = 5000; // first package of gigPayload: the visit fee
const pay = (agent, paymentId, outcome = "success") => agent.post(`/api/payments/${paymentId}/mock`).send({ outcome });

const tradesman = async ({ quote = true } = {}) => {
  const s = await newUser({ seller: true });
  const r = await s.agent.post("/api/gigs").send(
    gigPayload({ title: `Electrician ${Date.now()}`, priceOnQuote: quote, booking: { enabled: true, days: EVERY_DAY, leadHours: 0 } })
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...s, gig: r.body };
};
const freeTimes = async (gigId) =>
  (await request(app).get(`/api/bookings/slots?gigId=${gigId}&days=5&from=${new Date(Date.now() + DAY).toISOString()}`)).body.slots;

/** A paid visit request, waiting for the seller. */
const paidVisit = async (s, n = 0) => {
  const buyer = await newUser();
  const slot = (await freeTimes(s.gig._id))[n];
  const r = await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start, provider: "mock" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await pay(buyer.agent, r.body.paymentId)).status, 200);
  return { buyer, id: r.body._id, orderId: r.body.orderId };
};
const state = async (id) => {
  const b = await Booking.findById(id).lean();
  const o = await Order.findById(b.orderId).lean();
  return { b, o };
};
const balance = async (agent) => (await agent.get("/api/wallet")).body.balance;

test("a visit is paid into escrow with the request; the seller confirms only once it is paid", async () => {
  const s = await tradesman();
  const buyer = await newUser();
  const [slot, other] = await freeTimes(s.gig._id);
  assert.equal((await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start })).status, 400); // no provider

  const r = await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start, provider: "mock" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual([r.body.kind, r.body.fee, r.body.payment], ["visit", FEE, "pending"]);
  assert.ok(r.body.redirectUrl);
  // Unpaid: the time is held only for the payment window, and the seller cannot confirm yet
  let { b, o } = await state(r.body._id);
  assert.deepEqual([o.status, o.price, o.bookingId], ["pending_payment", FEE, String(b._id)]);
  assert.ok(+b.expiresAt <= +o.reservedUntil);
  assert.equal((await s.agent.post(`/api/bookings/${b._id}/confirm`)).status, 400);
  assert.ok(!(await freeTimes(s.gig._id)).some((x) => x.start === slot.start));

  assert.equal((await pay(buyer.agent, r.body.paymentId)).status, 200);
  ({ b, o } = await state(r.body._id));
  assert.deepEqual([b.payment, o.status, o.paymentStatus], ["paid", "active", "held"]);
  assert.ok(+b.expiresAt > Date.now() + 2 * 3600_000, "the request now waits 48 h (or until the start)");
  assert.equal((await s.agent.post(`/api/bookings/${b._id}/confirm`)).status, 200);

  // The visit took place: the fee goes to the seller
  await Booking.updateOne({ _id: b._id }, { start: new Date(Date.now() - 60_000) });
  const done = await buyer.agent.post(`/api/bookings/${b._id}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual([done.body.payment, done.body.settled], ["released", true]);
  ({ o } = await state(r.body._id));
  assert.deepEqual([o.status, o.paymentStatus], ["completed", "released"]);
  assert.equal(await balance(s.agent), FEE * 0.9);
  // Free appointments on the same seller's other services are unaffected
  assert.ok((await freeTimes(s.gig._id)).some((x) => x.start === other.start));
});

test("who keeps the fee: refunds and releases for each way a visit ends", async () => {
  const s = await tradesman();
  const cases = [];
  // Seller declines -> refund
  let v = await paidVisit(s, 0);
  assert.equal((await s.agent.post(`/api/bookings/${v.id}/decline`)).status, 200);
  cases.push(["declined", v.id, "refunded"]);
  // Client cancels early -> refund
  v = await paidVisit(s, 1);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  assert.equal((await v.buyer.agent.post(`/api/bookings/${v.id}/cancel`)).status, 200);
  cases.push(["client early", v.id, "refunded"]);
  // Client cancels less than 24 h before -> released to the seller
  v = await paidVisit(s, 2);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  await Booking.updateOne({ _id: v.id }, { start: new Date(Date.now() + 3 * 3600_000), end: new Date(Date.now() + 4 * 3600_000) });
  assert.equal((await v.buyer.agent.post(`/api/bookings/${v.id}/cancel`)).status, 200);
  cases.push(["client late", v.id, "released"]);
  // Seller cancels, even late -> refund
  v = await paidVisit(s, 3);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  await Booking.updateOne({ _id: v.id }, { start: new Date(Date.now() + 3 * 3600_000), end: new Date(Date.now() + 4 * 3600_000) });
  assert.equal((await s.agent.post(`/api/bookings/${v.id}/cancel`)).status, 200);
  cases.push(["seller late", v.id, "refunded"]);
  // The seller did not come -> refund; the client did not come -> released
  v = await paidVisit(s, 4);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  await Booking.updateOne({ _id: v.id }, { start: new Date(Date.now() - 20 * 60_000) });
  assert.equal((await v.buyer.agent.post(`/api/bookings/${v.id}/no-show`)).status, 200);
  cases.push(["seller absent", v.id, "refunded"]);
  v = await paidVisit(s, 5);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  await Booking.updateOne({ _id: v.id }, { start: new Date(Date.now() - 20 * 60_000) });
  assert.equal((await s.agent.post(`/api/bookings/${v.id}/no-show`)).status, 200);
  cases.push(["client absent", v.id, "released"]);

  for (const [name, id, want] of cases) {
    const { b, o } = await state(id);
    assert.equal(b.payment, want, name);
    assert.equal(b.settled, true, name);
    assert.equal(o.status, want === "refunded" ? "refunded" : "completed", name);
  }
  assert.equal(await balance(s.agent), 2 * FEE * 0.9);
});

test("a fee paid after the request expired is refunded, and the time stays free", async () => {
  const s = await tradesman();
  const buyer = await newUser();
  const [slot] = await freeTimes(s.gig._id);
  const r = await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start, provider: "mock" });
  // The payment window closed before the money arrived
  await Booking.updateOne({ _id: r.body._id }, { expiresAt: new Date(Date.now() - 1000) });
  const other = await newUser();
  const taken = await other.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start, provider: "mock" });
  assert.equal(taken.status, 201, "the time was free again");
  assert.equal((await pay(buyer.agent, r.body.paymentId)).status, 200);
  const o = await Order.findById(r.body.orderId).lean();
  assert.deepEqual([o.status, o.paymentStatus], ["cancelled", "refund_pending"]);
  assert.match(o.refund.reason, /expired or was cancelled/);
  // The expired request is settled with no money kept
  await buyer.agent.get("/api/bookings");
  const b = await Booking.findById(r.body._id).lean();
  assert.equal(b.status, "expired");
  assert.equal(b.settled, true);
});

test("a final visit whose fee was not settled (crash) is caught up by the sweep", async () => {
  const s = await tradesman();
  const v = await paidVisit(s);
  // The booking was declined, but the process stopped before the refund
  await Booking.updateOne({ _id: v.id }, { status: "declined", settled: false });
  assert.equal((await state(v.id)).o.status, "active");
  assert.equal(await settleVisits(), 1);
  const { b, o } = await state(v.id);
  assert.deepEqual([b.payment, b.settled, o.status], ["refunded", true, "refunded"]);
  assert.equal(await settleVisits(), 0, "nothing left to do");
});

/** A confirmed free appointment between a seller and a client. */
const appointment = async () => {
  const s = await tradesman({ quote: false });
  const buyer = await newUser();
  const [slot] = await freeTimes(s.gig._id);
  const r = await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start });
  await s.agent.post(`/api/bookings/${r.body._id}/confirm`);
  return { s, buyer, id: r.body._id };
};
const lines = [
  { label: "Replace the switchboard", amount: 18000 },
  { label: "Labour", amount: 7000 },
];

test("quotes: versions, one open at a time, accept creates an escrow order, payment marks it paid", async () => {
  const { s, buyer, id } = await appointment();
  assert.equal((await buyer.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3 })).status, 404);
  assert.equal((await s.agent.post("/api/quotes").send({ bookingId: id, items: [], deliveryDays: 3 })).status, 400);
  const q1 = await s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3, note: "Parts included" });
  assert.equal(q1.status, 201, JSON.stringify(q1.body));
  assert.deepEqual([q1.body.subtotal, q1.body.price, q1.body.version], [25000, 25000, 1]);
  const again = await s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3 });
  assert.equal(again.status, 409);

  // The client cannot revise; the seller revises: v1 is superseded
  assert.equal((await buyer.agent.post(`/api/quotes/${q1.body._id}/revise`).send({ items: lines, deliveryDays: 2 })).status, 403);
  const q2 = await s.agent.post(`/api/quotes/${q1.body._id}/revise`).send({ items: [{ label: "Replace the switchboard", amount: 20000 }], deliveryDays: 2 });
  assert.equal(q2.status, 201);
  assert.deepEqual([q2.body.version, q2.body.thread, q2.body.price], [2, q1.body._id, 20000]);
  assert.equal((await buyer.agent.post(`/api/quotes/${q1.body._id}/accept`).send({ provider: "mock" })).status, 409);
  const thread = (await buyer.agent.get(`/api/quotes/${q2.body._id}`)).body;
  assert.deepEqual(thread.versions.map((v) => v.status), ["superseded", "sent"]);

  // The seller cannot accept; the client accepts v2 and pays
  assert.equal((await s.agent.post(`/api/quotes/${q2.body._id}/accept`).send({ provider: "mock" })).status, 403);
  const acc = await buyer.agent.post(`/api/quotes/${q2.body._id}/accept`).send({ provider: "mock" });
  assert.equal(acc.status, 201, JSON.stringify(acc.body));
  let o = await Order.findById(acc.body.orderId).lean();
  assert.deepEqual([o.status, o.price, o.quoteId, o.tier.deliveryDays], ["pending_payment", 20000, q2.body._id, 2]);
  assert.equal((await Quote.findById(q2.body._id)).status, "accepted");
  // While accepted, the seller can no longer revise or withdraw it
  assert.equal((await s.agent.post(`/api/quotes/${q2.body._id}/revise`).send({ items: lines, deliveryDays: 2 })).status, 400);
  assert.equal((await s.agent.post(`/api/quotes/${q2.body._id}/withdraw`)).status, 400);
  assert.equal((await pay(buyer.agent, acc.body.paymentId)).status, 200);
  o = await Order.findById(acc.body.orderId).lean();
  assert.deepEqual([o.status, o.paymentStatus], ["active", "held"]);
  assert.equal((await Quote.findById(q2.body._id)).status, "paid");
  const mine = (await buyer.agent.get("/api/quotes")).body;
  assert.equal(mine.find((q) => q._id === q2.body._id).myRole, "buyer");
});

test("quotes: an abandoned payment reopens the quote; declined, withdrawn and expired quotes cannot be accepted", async () => {
  const { s, buyer, id } = await appointment();
  const q = (await s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3 })).body;
  const acc = (await buyer.agent.post(`/api/quotes/${q._id}/accept`).send({ provider: "mock" })).body;
  await cancelPendingOrders([acc.orderId]); // the payment window closed
  const reopened = (await buyer.agent.get(`/api/quotes/${q._id}`)).body;
  assert.deepEqual([reopened.status, reopened.orderId], ["sent", null]);

  const dec = await buyer.agent.post(`/api/quotes/${q._id}/decline`).send({ reason: "Too expensive" });
  assert.equal(dec.status, 200);
  assert.equal((await buyer.agent.post(`/api/quotes/${q._id}/accept`).send({ provider: "mock" })).status, 409);

  const q2 = (await s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3 })).body;
  assert.equal((await buyer.agent.post(`/api/quotes/${q2._id}/withdraw`)).status, 403);
  assert.equal((await s.agent.post(`/api/quotes/${q2._id}/withdraw`)).status, 200);
  const q3 = (await s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3, validDays: 1 })).body;
  await Quote.updateOne({ _id: q3._id }, { validUntil: new Date(Date.now() - 1000) });
  assert.equal((await buyer.agent.post(`/api/quotes/${q3._id}/accept`).send({ provider: "mock" })).status, 409);
  assert.equal((await Quote.findById(q3._id)).status, "expired");
  // A stranger sees nothing
  const stranger = await newUser();
  assert.equal((await stranger.agent.get(`/api/quotes/${q3._id}`)).status, 404);
});

test("quotes: the visit fee is deducted once, only when it was paid", async () => {
  const s = await tradesman();
  const v = await paidVisit(s);
  await s.agent.post(`/api/bookings/${v.id}/confirm`);
  const q = await s.agent.post("/api/quotes").send({ bookingId: v.id, items: lines, deliveryDays: 3, creditVisit: true });
  assert.equal(q.status, 201, JSON.stringify(q.body));
  assert.deepEqual([q.body.subtotal, q.body.visitCredit, q.body.price], [25000, FEE, 25000 - FEE]);
  const acc = (await v.buyer.agent.post(`/api/quotes/${q.body._id}/accept`).send({ provider: "mock" })).body;
  await pay(v.buyer.agent, acc.paymentId);
  // A second quote for the same visit cannot deduct the fee again
  const second = await s.agent.post("/api/quotes").send({ bookingId: v.id, items: lines, deliveryDays: 3, creditVisit: true });
  assert.equal(second.status, 400);
  // A refunded visit gives no credit
  const s2 = await tradesman();
  const v2 = await paidVisit(s2);
  await s2.agent.post(`/api/bookings/${v2.id}/confirm`);
  await Booking.updateOne({ _id: v2.id }, { payment: "refunded" });
  const none = await s2.agent.post("/api/quotes").send({ bookingId: v2.id, items: lines, deliveryDays: 3, creditVisit: true });
  assert.equal(none.body.visitCredit, 0);
});

test("quotes: concurrent sends give one open quote; accept and revise at once, exactly one wins", async () => {
  const { s, buyer, id } = await appointment();
  const both = await Promise.all([1, 2].map(() => s.agent.post("/api/quotes").send({ bookingId: id, items: lines, deliveryDays: 3 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await Quote.countDocuments({ bookingId: id, status: { $in: ["sent", "accepted"] } }), 1);
  const q = both.find((r) => r.status === 201).body;
  const [a, r] = await Promise.all([
    buyer.agent.post(`/api/quotes/${q._id}/accept`).send({ provider: "mock" }),
    s.agent.post(`/api/quotes/${q._id}/revise`).send({ items: lines, deliveryDays: 9 }),
  ]);
  const wins = [a.status === 201, r.status === 201].filter(Boolean).length;
  assert.equal(wins, 1, `accept ${a.status}, revise ${r.status}`);
  assert.equal(await Quote.countDocuments({ thread: q._id, status: { $in: ["sent", "accepted"] } }), 1);
  assert.equal(await Order.countDocuments({ quoteId: { $in: (await Quote.find({ thread: q._id })).map((x) => String(x._id)) } }), a.status === 201 ? 1 : 0);
});

test("agreeing a new time does not confirm a visit that is not paid yet; paying still activates it", async () => {
  const s = await tradesman();
  const buyer = await newUser();
  const [slot, , later] = await freeTimes(s.gig._id);
  const r = await buyer.agent.post("/api/bookings").send({ gigId: s.gig._id, start: slot.start, provider: "mock" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body._id;

  const proposed = await buyer.agent.post(`/api/bookings/${id}/reschedule`).send({ start: later.start });
  assert.equal(proposed.status, 200, JSON.stringify(proposed.body));
  const accepted = await s.agent.post(`/api/bookings/${id}/reschedule/accept`);
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  let { b } = await state(id);
  assert.equal(+b.start, +new Date(later.start), "the new time is kept");
  assert.deepEqual([b.status, b.payment], ["requested", "pending"], "but an unpaid visit is not confirmed");
  assert.ok(b.expiresAt, "and it still expires if the client never pays");

  assert.equal((await pay(buyer.agent, r.body.paymentId)).status, 200);
  let o;
  ({ b, o } = await state(id));
  assert.deepEqual([b.payment, o.status], ["paid", "active"], "the payment activates the visit, no refund is queued");
  assert.equal((await s.agent.post(`/api/bookings/${id}/confirm`)).status, 200);
});

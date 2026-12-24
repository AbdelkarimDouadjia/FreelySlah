import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload } from "./helpers.js";
import User from "../models/user.model.js";
import Booking from "../models/booking.model.js";
import Gig from "../models/gig.model.js";
import Notification from "../models/notification.model.js";
import { freeSlots, remindBookings } from "../services/booking.js";
import { bookingCalendar } from "../services/calendar.js";

before(setupDb);
after(teardownDb);

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const seller = async ({ state = "Algiers", booking = {}, gig = {} } = {}) => {
  const s = await newUser({ seller: true });
  await User.findByIdAndUpdate(s.user._id, { state });
  const r = await s.agent.post("/api/gigs").send(
    gigPayload({ title: `Consultation ${Date.now()}`, booking: { enabled: true, days: EVERY_DAY, leadHours: 0, ...booking }, ...gig })
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...s, gig: r.body };
};

const slots = async (gigId, q = "") => (await request(app).get(`/api/bookings/slots?gigId=${gigId}&days=3${q}`)).body;
const book = (agent, gigId, start, extra = {}) => agent.post("/api/bookings").send({ gigId, start, ...extra });

test("booking settings are validated and merged; slots are in Algerian time (UTC+1)", async () => {
  const s = await seller({ booking: { from: "09:00", to: "12:00", slotMinutes: 60 } });
  assert.equal(s.gig.booking.enabled, true);
  const bad = await s.agent.put(`/api/gigs/${s.gig._id}`).send({ booking: { enabled: true, from: "9h" } });
  assert.equal(bad.status, 400);
  const tooShort = await s.agent.put(`/api/gigs/${s.gig._id}`).send({ booking: { enabled: true, from: "10:00", to: "10:30" } });
  assert.equal(tooShort.status, 400);
  // A partial update keeps the other settings
  const part = await s.agent.put(`/api/gigs/${s.gig._id}`).send({ booking: { enabled: true, slotMinutes: 90 } });
  assert.equal(part.status, 200, JSON.stringify(part.body));
  assert.deepEqual([part.body.booking.from, part.body.booking.to, part.body.booking.slotMinutes], ["09:00", "12:00", 90]);
  await s.agent.put(`/api/gigs/${s.gig._id}`).send({ booking: { enabled: true, slotMinutes: 60 } });

  const r = await slots(s.gig._id);
  assert.equal(r.enabled, true);
  assert.equal(r.timeZone, "Africa/Algiers");
  // 09:00, 10:00, 11:00 local = 08:00, 09:00, 10:00 UTC
  for (const sl of r.slots) assert.ok([8, 9, 10].includes(new Date(sl.start).getUTCHours()), sl.start);
  // Full days ahead have exactly 3 slots
  const perDay = new Map();
  for (const sl of r.slots) perDay.set(sl.start.slice(0, 10), (perDay.get(sl.start.slice(0, 10)) || 0) + 1);
  assert.ok([...perDay.values()].some((n) => n === 3));
  assert.ok(r.slots.every((sl) => new Date(sl.start) > new Date()));

  // Disabled: no slots, and no bookings
  const off = await seller({ booking: { enabled: false } });
  assert.deepEqual(await slots(off.gig._id), { enabled: false, slots: [] });
  const buyer = await newUser();
  const refused = await book(buyer.agent, off.gig._id, new Date(Date.now() + 2 * DAY).toISOString());
  assert.equal(refused.status, 400);
});

test("only working days, lead time, horizon and declared absences give slots", async () => {
  const now = new Date("2027-01-06T10:00:00Z"); // a Wednesday, 11:00 in Algiers
  const s = await seller({ booking: { days: [0, 1, 2, 3, 4], from: "09:00", to: "11:00", slotMinutes: 60, leadHours: 24, horizonDays: 7 } });
  const gig = await Gig.findById(s.gig._id);
  let list = await freeSlots(gig, { from: now, now });
  const days = new Set(list.map((x) => new Date(+x.start + HOUR).getUTCDay()));
  assert.ok(!days.has(5) && !days.has(6), "no Friday or Saturday slots");
  assert.ok(list.every((x) => +x.start >= +now + DAY), "lead time respected");
  assert.ok(list.every((x) => +x.start < +now + 7 * DAY), "horizon respected");
  // Thursday 7 Jan 09:00 local is under 24 h away; Thursday 10:00 local (= 09:00 UTC) is 23 h: also out
  assert.ok(!list.some((x) => x.start.toISOString() === "2027-01-07T08:00:00.000Z"));
  assert.ok(list.some((x) => x.start.toISOString() === "2027-01-10T08:00:00.000Z")); // Sunday 09:00 local

  await User.findByIdAndUpdate(s.user._id, { "workPlan.absences": [{ from: new Date("2027-01-10T00:00:00Z"), to: new Date("2027-01-11T00:00:00Z") }] });
  list = await freeSlots(gig, { from: now, now });
  assert.ok(!list.some((x) => x.start.toISOString().startsWith("2027-01-10")), "absence removes the day");
});

test("book, confirm, a taken slot is refused, and the seller's other gigs share the calendar", async () => {
  const s = await seller();
  const other = (await s.agent.post("/api/gigs").send(gigPayload({ title: "Second service", booking: { enabled: true, days: EVERY_DAY, leadHours: 0 } }))).body;
  const a = await newUser();
  const b = await newUser();
  const [slot] = (await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots;
  const r = await book(a.agent, s.gig._id, slot.start, { note: "About my shop" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.status, "requested");
  assert.ok(new Date(r.body.expiresAt) <= new Date(slot.start));

  // Held while requested: gone from both gigs' slots; another client gets 409
  assert.ok(!(await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots.some((x) => x.start === slot.start));
  assert.ok(!(await slots(other._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots.some((x) => x.start === slot.start));
  const clash = await book(b.agent, other._id, slot.start);
  assert.equal(clash.status, 409);
  assert.equal(clash.body.details?.code, "SLOT_TAKEN");
  // A time that is not a slot boundary is refused
  const odd = await book(b.agent, s.gig._id, new Date(+new Date(slot.start) + 15 * 60_000).toISOString());
  assert.equal(odd.status, 409);

  // Roles: the client cannot confirm; a stranger cannot see it; the seller cannot book themselves
  assert.equal((await a.agent.post(`/api/bookings/${r.body._id}/confirm`)).status, 403);
  assert.equal((await b.agent.post(`/api/bookings/${r.body._id}/confirm`)).status, 404);
  assert.equal((await book(s.agent, s.gig._id, slot.start)).status, 400);

  const ok = await s.agent.post(`/api/bookings/${r.body._id}/confirm`);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.status, "confirmed");
  assert.equal((await s.agent.post(`/api/bookings/${r.body._id}/confirm`)).status, 400);

  const mine = (await a.agent.get("/api/bookings")).body;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].myRole, "buyer");
  assert.equal(mine[0].gig.title, s.gig.title);
  const theirs = (await s.agent.get("/api/bookings?as=seller")).body;
  assert.equal(theirs[0].myRole, "seller");
});

test("concurrent requests for the same time: exactly one wins", async () => {
  const s = await seller();
  const buyers = await Promise.all([1, 2, 3, 4, 5].map(() => newUser()));
  const [slot] = (await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots;
  const res = await Promise.all(buyers.map((u) => book(u.agent, s.gig._id, slot.start)));
  const codes = res.map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 409, 409, 409, 409], JSON.stringify(res.map((r) => r.body)));
  assert.equal(await Booking.countDocuments({ sellerId: String(s.user._id), start: new Date(slot.start) }), 1);
});

test("an unanswered request expires and frees its slot", async () => {
  const s = await seller();
  const a = await newUser();
  const b = await newUser();
  const [slot] = (await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots;
  const r = await book(a.agent, s.gig._id, slot.start);
  await Booking.updateOne({ _id: r.body._id }, { expiresAt: new Date(Date.now() - 1000) });
  // The slot is free again, the seller can no longer confirm, and the list shows it expired
  const again = await book(b.agent, s.gig._id, slot.start);
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal((await s.agent.post(`/api/bookings/${r.body._id}/confirm`)).status, 400);
  const mine = (await a.agent.get("/api/bookings")).body;
  assert.equal(mine[0].status, "expired");
});

test("rescheduling: proposed by one side, held, accepted or rejected by the other", async () => {
  const s = await seller();
  const a = await newUser();
  const c = await newUser();
  const free = (await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots;
  const [first, second, third] = free;
  const r = await book(a.agent, s.gig._id, first.start);
  await s.agent.post(`/api/bookings/${r.body._id}/confirm`);

  const p = await a.agent.post(`/api/bookings/${r.body._id}/reschedule`).send({ start: second.start });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.pendingChange.by, "buyer");
  // The proposed time is held; the proposer cannot accept their own proposal; one proposal at a time
  assert.equal((await book(c.agent, s.gig._id, second.start)).status, 409);
  assert.equal((await a.agent.post(`/api/bookings/${r.body._id}/reschedule/accept`)).status, 403);
  assert.equal((await a.agent.post(`/api/bookings/${r.body._id}/reschedule`).send({ start: third.start })).status, 409);

  const acc = await s.agent.post(`/api/bookings/${r.body._id}/reschedule/accept`);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(acc.body.start, second.start);
  assert.equal(acc.body.pendingChange, null);
  // The old time is free again
  assert.equal((await book(c.agent, s.gig._id, first.start)).status, 201);

  // Seller proposes, client rejects: nothing moves
  const p2 = await s.agent.post(`/api/bookings/${r.body._id}/reschedule`).send({ start: third.start });
  assert.equal(p2.status, 200);
  const rej = await a.agent.post(`/api/bookings/${r.body._id}/reschedule/reject`);
  assert.equal(rej.status, 200);
  assert.equal(rej.body.start, second.start);
  assert.ok(rej.body.history.map((h) => h.action).join(",").includes("reschedule_rejected"));
  // Proposing a taken time is refused
  const taken = await s.agent.post(`/api/bookings/${r.body._id}/reschedule`).send({ start: first.start });
  assert.equal(taken.status, 409);
});

test("cancelling (late flag), done and no-show after the start", async () => {
  const s = await seller();
  const a = await newUser();
  const free = (await slots(s.gig._id, "&from=" + new Date(Date.now() + 2 * DAY).toISOString())).slots;
  const r1 = await book(a.agent, s.gig._id, free[0].start);
  // The seller declines requests rather than cancelling them
  assert.equal((await s.agent.post(`/api/bookings/${r1.body._id}/cancel`)).status, 400);
  await s.agent.post(`/api/bookings/${r1.body._id}/confirm`);
  const early = await a.agent.post(`/api/bookings/${r1.body._id}/cancel`).send({ reason: "Changed plans" });
  assert.equal(early.status, 200);
  assert.deepEqual([early.body.status, early.body.cancelledBy, early.body.lateCancel], ["cancelled", "buyer", false]);

  // Late: a confirmed booking less than 24 h away
  const r2 = await book(a.agent, s.gig._id, free[1].start);
  await s.agent.post(`/api/bookings/${r2.body._id}/confirm`);
  await Booking.updateOne({ _id: r2.body._id }, { start: new Date(Date.now() + 3 * HOUR), end: new Date(Date.now() + 4 * HOUR) });
  const late = await s.agent.post(`/api/bookings/${r2.body._id}/cancel`);
  assert.deepEqual([late.body.cancelledBy, late.body.lateCancel], ["seller", true]);

  // Done and no-show only after the start
  const r3 = await book(a.agent, s.gig._id, free[2].start);
  await s.agent.post(`/api/bookings/${r3.body._id}/confirm`);
  assert.equal((await s.agent.post(`/api/bookings/${r3.body._id}/complete`)).status, 400);
  assert.equal((await s.agent.post(`/api/bookings/${r3.body._id}/no-show`)).status, 400);
  await Booking.updateOne({ _id: r3.body._id }, { start: new Date(Date.now() - 20 * 60_000), end: new Date(Date.now() + 40 * 60_000) });
  assert.equal((await a.agent.post(`/api/bookings/${r3.body._id}/cancel`)).status, 400);
  const ns = await s.agent.post(`/api/bookings/${r3.body._id}/no-show`);
  assert.equal(ns.status, 200);
  assert.deepEqual([ns.body.status, ns.body.absent], ["no_show", "buyer"]);

  const r4 = await book(a.agent, s.gig._id, free[3].start);
  await s.agent.post(`/api/bookings/${r4.body._id}/confirm`);
  await Booking.updateOne({ _id: r4.body._id }, { start: new Date(Date.now() - 60_000) });
  const done = await a.agent.post(`/api/bookings/${r4.body._id}/complete`);
  assert.equal(done.body.status, "completed");
});

test("where: remote-only and on-site-only services, and the travel radius", async () => {
  const s = await seller({ state: "Blida", gig: { category: "Construction & Crafts", subCategory: "Plumbing", serviceRadiusKm: 60 } });
  assert.equal(s.gig.serviceMode, "onsite");
  const a = await newUser();
  const free = (await slots(s.gig._id, "&from=" + new Date(Date.now() + DAY).toISOString())).slots;
  assert.equal((await book(a.agent, s.gig._id, free[0].start, { where: { mode: "remote" } })).status, 400);
  assert.equal((await book(a.agent, s.gig._id, free[0].start, { where: { mode: "onsite" } })).status, 400); // no wilaya
  const far = await book(a.agent, s.gig._id, free[0].start, { where: { mode: "onsite", wilaya: "Oran" } });
  assert.equal(far.status, 400);
  assert.equal(far.body.details?.code, "OUT_OF_AREA");
  const near = await book(a.agent, s.gig._id, free[0].start, { where: { mode: "onsite", wilaya: "alger", note: "Bab Ezzouar" } });
  assert.equal(near.status, 201, JSON.stringify(near.body));
  assert.deepEqual([near.body.where.mode, near.body.where.wilaya], ["onsite", "Algiers"]);
});

test("notifications give the time of an appointment as it is in Algeria", async () => {
  const s = await seller();
  const c = await newUser();
  const start = (await slots(s.gig._id)).slots[0].start;
  assert.equal((await book(c.agent, s.gig._id, start)).status, 201);
  const [y, m, d] = new Date(+new Date(start) + HOUR).toISOString().slice(0, 10).split("-");
  const time = new Date(+new Date(start) + HOUR).toISOString().slice(11, 16);
  const n = await Notification.findOne({ userId: String(s.user._id), title: "New appointment request" });
  assert.ok(n.message.includes(`${d}/${m}/${y} ${time}.`), n.message);
});

/** A confirmed appointment `hours` from now, agreed long enough ago to be reminded. */
const confirmed = async (hours) => {
  const s = await seller();
  const buyer = await newUser();
  const start = new Date(Date.now() + hours * HOUR);
  const b = await Booking.create({ gigId: s.gig._id, sellerId: s.user._id, buyerId: buyer.user._id, start, end: new Date(+start + HOUR), durationMin: 60, status: "confirmed", agreedAt: new Date(Date.now() - 5 * HOUR), where: { mode: "onsite", wilaya: "Blida", note: "12, rue des Frères; porte 3" }, history: [{ at: new Date(), by: "seller", action: "confirmed", start }] });
  const reminders = (u) => Notification.countDocuments({ userId: u.user._id, title: /^Reminder: appointment on/ });
  return { s, buyer, b, reminders };
};

test("both sides are reminded once in the last 24 hours, even when two servers look at once", async () => {
  await Booking.deleteMany({});
  const soon = await confirmed(20);
  const far = await confirmed(40);
  const r = await Promise.all([remindBookings(), remindBookings()]);
  assert.equal(r[0] + r[1], 1);
  assert.equal(await remindBookings(), 0);
  assert.deepEqual([await soon.reminders(soon.buyer), await soon.reminders(soon.s), await far.reminders(far.buyer)], [1, 1, 0]);
  assert.equal(await remindBookings(new Date(Date.now() + 17 * HOUR)), 1, "the other one, when its day comes");
});

test("no reminder for what was cancelled, has started or was agreed a moment ago", async () => {
  await Booking.deleteMany({});
  const [gone, started, fresh] = [await confirmed(10), await confirmed(-0.5), await confirmed(5)];
  await gone.buyer.agent.post(`/api/bookings/${gone.b._id}/cancel`).send({ reason: "I am ill" }).expect(200);
  await Booking.updateOne({ _id: fresh.b._id }, { agreedAt: new Date() });
  assert.equal(await remindBookings(), 0);
  assert.equal(await started.reminders(started.buyer), 0);
  assert.equal(await remindBookings(new Date(Date.now() + 3 * HOUR)), 1, "later, for the fresh one");
});

test("a reminder that could not be written is tried again, for both sides", async (t) => {
  await Booking.deleteMany({});
  const [broken, fine] = [await confirmed(10), await confirmed(12)];
  const create = Notification.create.bind(Notification);
  const mock = t.mock.method(Notification, "create", (docs, ...rest) => {
    if (String(docs[0].userId) === String(broken.buyer.user._id)) throw new Error("write failed");
    return create(docs, ...rest);
  });
  await assert.rejects(remindBookings(), /write failed/);
  assert.deepEqual([await broken.reminders(broken.buyer), await fine.reminders(fine.buyer)], [0, 1], "one failure does not stop the others");
  mock.mock.restore();
  assert.equal(await remindBookings(), 1);
  assert.deepEqual([await broken.reminders(broken.buyer), await broken.reminders(broken.s), await fine.reminders(fine.buyer)], [1, 1, 1]);
});

test("the reminder waits after an agreement, not after any other change", async () => {
  await Booking.deleteMany({});
  const { s, buyer, b } = await confirmed(1.5);
  await Booking.updateOne({ _id: b._id }, { $inc: { quoteSeq: 1 } }); // a quote was sent: updatedAt is now
  assert.equal(await remindBookings(), 1);
  const asked = await Booking.create({ gigId: s.gig._id, sellerId: s.user._id, buyerId: buyer.user._id, start: new Date(Date.now() + 5 * HOUR), end: new Date(Date.now() + 6 * HOUR), durationMin: 60 });
  await s.agent.post(`/api/bookings/${asked._id}/confirm`).expect(200);
  assert.ok((await Booking.findById(asked._id)).agreedAt);
  assert.equal(await remindBookings(), 0, "just confirmed");
});

test("the calendar file is only for the two sides, and the address only for the seller", async () => {
  const { s, buyer, b } = await confirmed(30);
  const url = `/api/bookings/${b._id}/calendar.ics`;
  await request(app).get(url).expect(401);
  await (await newUser()).agent.get(url).expect(404);
  const mine = await s.agent.get(url).expect(200);
  assert.match(mine.headers["content-type"], /^text\/calendar/);
  const unfolded = mine.text.replaceAll("\r\n ", "");
  assert.match(unfolded, /LOCATION:12\\, rue des Frères\\; porte 3\\, Blida\r\n/);
  assert.match(unfolded, new RegExp(`DTSTART:${b.start.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`));
  assert.equal(unfolded.match(/BEGIN:VALARM/g).length, 2);
  assert.doesNotMatch((await buyer.agent.get(url).expect(200)).text.replaceAll("\r\n ", ""), /rue des/);
  await Booking.updateOne({ _id: b._id }, { status: "cancelled" });
  await s.agent.get(url).expect(400);
});

test("a calendar line can't be broken by a title, and long Arabic lines are folded between letters", () => {
  const start = new Date("2027-01-10T08:00:00Z");
  const file = bookingCalendar({ _id: "1", start, end: start, status: "confirmed" }, { title: `x\r\nBEGIN:VEVENT ${"إصلاح السباكة ".repeat(12)}`, person: "Amina" });
  assert.equal(file.match(/^BEGIN:VEVENT/gm).length, 1);
  for (const line of file.split("\r\n")) {
    assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.ok(!line.includes("\uFFFD"));
  }
});

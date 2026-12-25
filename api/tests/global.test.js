// ISO country validation and discovery, IANA time zones, and time-zone-aware appointments.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, gigPayload, PASSWORD } from "./helpers.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Booking from "../models/booking.model.js";
import Notification from "../models/notification.model.js";
import { resolveCountry } from "../config/countries.js";
import { resolveTimeZone, zonedWallTimeToUtc, formatInTimeZone } from "../config/timezones.js";
import { freeSlots, remindBookings } from "../services/booking.js";

before(setupDb);
after(teardownDb);

test("country resolver accepts ISO codes and English, French and Arabic names, and rejects nonsense", () => {
  assert.deepEqual(resolveCountry("DZ"), { code: "DZ", name: "Algeria" });
  assert.deepEqual(resolveCountry("fr"), { code: "FR", name: "France" });
  assert.deepEqual(resolveCountry("UK"), { code: "GB", name: "United Kingdom" });
  assert.deepEqual(resolveCountry("الجزائر"), { code: "DZ", name: "Algeria" });
  assert.deepEqual(resolveCountry("Royaume-Uni"), { code: "GB", name: "United Kingdom" });
  assert.equal(resolveCountry("Narnia"), null);
  assert.equal(resolveCountry("N/A"), null);
});

test("time zone helper validates IANA zones and handles daylight saving transitions", () => {
  assert.equal(resolveTimeZone("europe/paris"), "Europe/Paris");
  assert.equal(resolveTimeZone("Africa/Algiers"), "Africa/Algiers");
  assert.equal(resolveTimeZone("UTC"), "UTC");
  assert.equal(resolveTimeZone("Mars/Olympus"), null);
  assert.equal(resolveTimeZone("not a zone"), null);

  // Europe/Paris: winter is UTC+1 (09:00 local = 08:00 UTC), summer is UTC+2 (09:00 local = 07:00 UTC)
  assert.equal(new Date(zonedWallTimeToUtc(2027, 1, 15, 9, 0, "Europe/Paris")).toISOString(), "2027-01-15T08:00:00.000Z");
  assert.equal(new Date(zonedWallTimeToUtc(2027, 7, 15, 9, 0, "Europe/Paris")).toISOString(), "2027-07-15T07:00:00.000Z");
  // Spring-forward skipped hour in Paris (2027-03-28 02:30 never exists)
  assert.equal(zonedWallTimeToUtc(2027, 3, 28, 2, 30, "Europe/Paris"), null);
  // Formatted output names non-default zones unambiguously
  assert.equal(formatInTimeZone("2027-01-15T08:00:00Z", "Africa/Algiers"), "15/01/2027 09:00");
  assert.match(formatInTimeZone("2027-01-15T08:00:00Z", "America/New_York"), /^15\/01\/2027 03:00 \(America\/New_York, UTC-5\)$/);
});

test("register and profile update validate country, ISO code, time zone and international phone", async () => {
  const email = `intl_${Date.now()}@test.example`;
  const badCountry = await request(app).post("/api/auth/register").send({ fname: "Lina", lname: "Paris", email, password: PASSWORD, country: "Atlantis" });
  assert.equal(badCountry.status, 400);
  const badTz = await request(app).post("/api/auth/register").send({ fname: "Lina", lname: "Paris", email, password: PASSWORD, country: "FR", timezone: "Fake/Zone" });
  assert.equal(badTz.status, 400);

  const ok = await request(app).post("/api/auth/register").send({ fname: "Lina", lname: "Paris", email, password: PASSWORD, country: "FR", timezone: "europe/paris" });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.country, "France");
  assert.equal(ok.body.countryCode, "FR");
  assert.equal(ok.body.timezone, "Europe/Paris");

  const u = await newUser({ seller: true });
  assert.equal((await u.agent.put(`/api/users/${u.user._id}`).send({ country: "Unknownland" })).status, 400);
  assert.equal((await u.agent.put(`/api/users/${u.user._id}`).send({ timezone: "Bad/Zone" })).status, 400);
  assert.equal((await u.agent.put(`/api/users/${u.user._id}`).send({ phone: "123" })).status, 400);

  const updated = await u.agent.put(`/api/users/${u.user._id}`).send({
    countryCode: "GB",
    city: "London",
    timezone: "Europe/London",
    phone: "+44 20 7946 0958",
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.country, "United Kingdom");
  assert.equal(updated.body.countryCode, "GB");
  assert.equal(updated.body.timezone, "Europe/London");
  assert.equal(updated.body.phone, "+44 20 7946 0958");
});

test("talent and service discovery filter by ISO code or country name, matching legacy records too", async () => {
  const fr = await newUser({ seller: true });
  await fr.agent.put(`/api/users/${fr.user._id}`).send({ country: "France", city: "Lyon", profileTitle: "React Engineer" });
  const frGig = (await fr.agent.post("/api/gigs").send(gigPayload({ title: "Remote React consultation", serviceMode: "remote" }))).body;

  // Legacy record without countryCode still matches ?country=DE
  const de = await newUser({ seller: true });
  await User.updateOne({ _id: de.user._id }, { $set: { country: "Germany", profileTitle: "Backend Dev" }, $unset: { countryCode: 1 } });

  const byCode = (await request(app).get("/api/users?country=FR")).body;
  assert.ok(byCode.some((x) => String(x._id) === String(fr.user._id)));
  assert.ok(!byCode.some((x) => String(x._id) === String(de.user._id)));

  const legacyMatch = (await request(app).get("/api/users?country=DE")).body;
  assert.ok(legacyMatch.some((x) => String(x._id) === String(de.user._id)));

  const gigsInFr = (await request(app).get("/api/gigs?country=FR")).body;
  assert.ok(gigsInFr.some((g) => String(g._id) === String(frGig._id)));
  const gigsInJp = (await request(app).get("/api/gigs?country=JP")).body;
  assert.ok(!gigsInJp.some((g) => String(g._id) === String(frGig._id)));
});

test("remote appointments schedule in the seller's IANA time zone and remind each side in their own zone", async () => {
  const seller = await newUser({ seller: true });
  await seller.agent.put(`/api/users/${seller.user._id}`).send({ countryCode: "US", timezone: "America/New_York" });
  const gigRes = await seller.agent.post("/api/gigs").send(
    gigPayload({
      title: "Remote architecture review",
      serviceMode: "remote",
      booking: { enabled: true, days: [1, 2, 3, 4, 5], from: "09:00", to: "11:00", slotMinutes: 60, leadHours: 0 },
    })
  );
  assert.equal(gigRes.status, 201, JSON.stringify(gigRes.body));
  const gig = await Gig.findById(gigRes.body._id);

  // Summer date in New York (EDT = UTC-4): 09:00 local = 13:00 UTC, 10:00 local = 14:00 UTC
  const summerNow = new Date("2027-07-06T00:00:00Z"); // Tuesday
  const summerSlots = await freeSlots(gig, { from: summerNow, days: 2, now: summerNow });
  assert.ok(summerSlots.some((s) => s.start.toISOString() === "2027-07-06T13:00:00.000Z"), JSON.stringify(summerSlots));
  assert.ok(summerSlots.some((s) => s.start.toISOString() === "2027-07-06T14:00:00.000Z"));

  // Winter date in New York (EST = UTC-5): 09:00 local = 14:00 UTC
  const winterNow = new Date("2027-01-12T00:00:00Z"); // Tuesday
  const winterSlots = await freeSlots(gig, { from: winterNow, days: 2, now: winterNow });
  assert.ok(winterSlots.some((s) => s.start.toISOString() === "2027-01-12T14:00:00.000Z"), JSON.stringify(winterSlots));

  const apiSlots = (await request(app).get(`/api/bookings/slots?gigId=${gig._id}&days=3`)).body;
  assert.equal(apiSlots.timeZone, "America/New_York");

  // Reminders use each participant's own time zone for remote bookings
  await Booking.deleteMany({});
  const buyer = await newUser();
  await buyer.agent.put(`/api/users/${buyer.user._id}`).send({ countryCode: "FR", timezone: "Europe/Paris" });
  const start = new Date("2027-01-12T14:00:00Z"); // 09:00 New York, 15:00 Paris
  await Booking.create({
    gigId: String(gig._id),
    sellerId: String(seller.user._id),
    buyerId: String(buyer.user._id),
    start,
    end: new Date(+start + 3600_000),
    durationMin: 60,
    where: { mode: "remote" },
    status: "confirmed",
    agreedAt: new Date(+start - 48 * 3600_000),
  });
  const count = await remindBookings(new Date(+start - 6 * 3600_000));
  assert.equal(count, 1);
  const sellerNote = await Notification.findOne({ userId: String(seller.user._id), title: /^Reminder:/ }).lean();
  const buyerNote = await Notification.findOne({ userId: String(buyer.user._id), title: /^Reminder:/ }).lean();
  assert.match(sellerNote.title, /12\/01\/2027 09:00 \(America\/New_York, UTC-5\)/);
  assert.match(buyerNote.title, /12\/01\/2027 15:00 \(Europe\/Paris, UTC\+1\)/);
});

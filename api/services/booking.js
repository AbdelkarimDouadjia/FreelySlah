// Appointments with a seller: free slots, booking without double booking, rescheduling.
//
// Time zone: slots are computed in the seller's IANA time zone (defaulting to Africa/Algiers, and
// always Africa/Algiers for on-site Algerian services) and stored in UTC.
import Booking from "../models/booking.model.js";
import Gig from "../models/gig.model.js";
import User from "../models/user.model.js";
import Notification from "../models/notification.model.js";
import { withTransaction } from "./db.js";
import { emitToUser } from "./socket.js";
import createError from "../utils/createError.js";
import { DEFAULT_TIME_ZONE, addCalendarDays, formatInTimeZone, resolveTimeZone, zonedParts, zonedWallTimeToUtc } from "../config/timezones.js";

export const TZ_OFFSET_MIN = 60; // Africa/Algiers default (kept for callers)
export const REQUEST_TTL_HOURS = 48; // an unanswered request frees its slot after this
export const LATE_CANCEL_HOURS = 24; // cancelling a confirmed booking closer than this is "late"
export const NO_SHOW_GRACE_MIN = 15; // a no-show can be reported this long after the start
const MIN = 60_000;
const DAY = 86_400_000;

/** The IANA time zone in which a service's booking hours are interpreted. */
export const sellerTimeZone = (seller, gig = null) =>
  gig?.serviceMode === "onsite" ? DEFAULT_TIME_ZONE : resolveTimeZone(seller?.timezone) || DEFAULT_TIME_ZONE;

const hm = (s, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? ""));
  if (!m) return fallback;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 24 * 60 ? v : fallback;
};

/** The gig's booking settings, cleaned. Returns null when booking is off. */
export const bookingRules = (gig) => {
  const b = gig?.booking;
  if (!b?.enabled) return null;
  const from = hm(b.from, 9 * 60);
  const to = hm(b.to, 17 * 60);
  const days = [...new Set((b.days || []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  return {
    days,
    from,
    to,
    slotMinutes: b.slotMinutes || 60,
    leadHours: b.leadHours ?? 12,
    horizonDays: b.horizonDays || 30,
  };
};

/** Clean booking settings sent by a seller (gig create/update). Throws 400 on nonsense. */
export const cleanBookingSettings = (b) => {
  if (b == null || typeof b !== "object") throw createError(400, "Invalid booking settings.");
  const out = { enabled: b.enabled === true || b.enabled === "true" };
  if (b.days !== undefined) {
    if (!Array.isArray(b.days)) throw createError(400, "Booking days must be a list of weekdays (0 = Sunday).");
    out.days = [...new Set(b.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  }
  for (const k of ["from", "to"]) if (b[k] !== undefined) {
    if (hm(b[k], null) == null) throw createError(400, `Booking hours must look like 09:00 (${k}).`);
    out[k] = b[k];
  }
  for (const [k, lo, hi] of [["slotMinutes", 15, 480], ["leadHours", 0, 168], ["horizonDays", 1, 90]]) {
    if (b[k] === undefined) continue;
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < lo || n > hi) throw createError(400, `Booking ${k} must be between ${lo} and ${hi}.`);
    out[k] = Math.round(n);
  }
  const from = hm(out.from ?? b.from ?? "09:00", 0);
  const to = hm(out.to ?? b.to ?? "17:00", 0);
  if (out.enabled && to - from < (out.slotMinutes ?? 60)) throw createError(400, "The booking hours must hold at least one slot.");
  return out;
};

/** Bookings that hold a time: confirmed, or requested and not yet expired; plus proposed new times. */
export const busyFilter = (sellerId, now = new Date()) => ({
  sellerId: String(sellerId),
  $or: [{ status: "confirmed" }, { status: "requested", expiresAt: { $gt: now } }],
});

const busyIntervals = (bookings, { except = null } = {}) => {
  const out = [];
  for (const b of bookings) {
    if (except && String(b._id) === String(except)) continue;
    out.push([+b.start, +b.end]);
    if (b.pendingChange?.start) out.push([+b.pendingChange.start, +b.pendingChange.end]);
  }
  return out;
};

const overlaps = (s, e, list) => list.some(([a, b]) => s < b && e > a);

/**
 * Every bookable start for the gig between `from` and the end of the horizon (or `days` days),
 * as [{ start, end }] in UTC. Excludes the seller's declared absences and times already held.
 * `except` ignores one booking (when moving it).
 */
export const freeSlots = async (gig, { from = new Date(), days = null, now = new Date(), session = null, except = null } = {}) => {
  const rules = bookingRules(gig);
  if (!rules) return [];
  const earliest = +now + rules.leadHours * 3600_000;
  const horizonEnd = +now + rules.horizonDays * DAY;
  const start = Math.max(+new Date(from), earliest);
  const end = Math.min(days ? +new Date(from) + days * DAY : horizonEnd, horizonEnd);
  if (end <= start) return [];

  const [seller, held] = await Promise.all([
    User.findById(gig.userId).select("workPlan timezone").session(session).lean(),
    Booking.find({
      $and: [
        busyFilter(gig.userId, now),
        // Its current time or its proposed new time falls in the window
        {
          $or: [
            { end: { $gt: new Date(start) }, start: { $lt: new Date(end + DAY) } },
            { "pendingChange.end": { $gt: new Date(start) }, "pendingChange.start": { $lt: new Date(end + DAY) } },
          ],
        },
      ],
    })
      .select("start end pendingChange")
      .session(session)
      .lean(),
  ]);
  const busy = busyIntervals(held, { except });
  for (const a of seller?.workPlan?.absences || []) busy.push([+new Date(a.from), +new Date(a.to)]);

  const tz = sellerTimeZone(seller, gig);
  const slots = [];
  // Walk local calendar days in the seller's IANA time zone (handles DST transitions accurately)
  const first = zonedParts(start, tz);
  for (let d = 0; d <= 95; d++) {
    const day = addCalendarDays(first.year, first.month, first.day, d);
    const dayStart = zonedWallTimeToUtc(day.year, day.month, day.day, 0, 0, tz) ?? zonedWallTimeToUtc(day.year, day.month, day.day, 3, 0, tz);
    if (dayStart != null && dayStart >= end) break;
    if (!rules.days.includes(day.weekday)) continue;
    for (let m = rules.from; m + rules.slotMinutes <= rules.to; m += rules.slotMinutes) {
      const s = zonedWallTimeToUtc(day.year, day.month, day.day, Math.floor(m / 60), m % 60, tz);
      if (s == null) continue;
      const e = s + rules.slotMinutes * MIN;
      if (s < start || s >= end) continue;
      if (overlaps(s, e, busy)) continue;
      slots.push({ start: new Date(s), end: new Date(e) });
    }
  }
  return slots;
};

/**
 * Inside a transaction: take the seller's lock, then check that [start, end) is still one of the
 * gig's free slots. Two clients booking the same time at once conflict on the lock; the second
 * sees the first one's booking and gets 409.
 */
export const claimSlot = async (gig, start, { session, now = new Date(), except = null } = {}) => {
  await User.updateOne({ _id: gig.userId }, { $inc: { capacitySeq: 1 } }, { session });
  const t = +new Date(start);
  if (!Number.isFinite(t)) throw createError(400, "Choose a valid time.");
  const day = await freeSlots(gig, { from: new Date(t), days: 1, now, session, except });
  const slot = day.find((s) => +s.start === t);
  if (!slot) {
    throw createError(409, "This time is no longer available. Choose another one.", { code: "SLOT_TAKEN" });
  }
  return slot;
};

/** Mark unanswered requests past their expiry as expired (lazy; also run by maintenance). */
export const expireBookings = async (filter = {}, now = new Date()) => {
  const r = await Booking.updateMany(
    { ...filter, status: "requested", expiresAt: { $lte: now } },
    { $set: { status: "expired" }, $push: { history: { at: now, by: "system", action: "expired" } } }
  );
  // A proposed new time that was never answered, for a meeting that has started, is dropped
  await Booking.updateMany(
    { ...filter, status: "confirmed", "pendingChange.start": { $ne: null }, start: { $lte: now } },
    { $set: { pendingChange: null }, $push: { history: { at: now, by: "system", action: "change_dropped" } } }
  );
  return r.modifiedCount;
};

/** "27/12/2026 14:00", in the recipient's time zone (default Africa/Algiers). */
export const localTime = (d, timeZone = DEFAULT_TIME_ZONE) => formatInTimeZone(d, timeZone);

export const REMIND_BEFORE_HOURS = 24;
const JUST_AGREED_MS = 2 * 3600_000;
const nameOf = (u) => u?.displayName || u?.fname || "";

/**
 * Remind both sides of a confirmed appointment in its last 24 hours, once per agreed time. A time agreed in the
 * last two hours needs no reminder yet. Late runs (the server was asleep) catch up until the start.
 * The mark and the two notifications are written together or not at all, so a failure is tried again on the
 * next run and nobody is reminded twice. Returns how many appointments were reminded.
 */
export const remindBookings = async (now = new Date()) => {
  const due = { status: "confirmed", remindedAt: null, start: { $gt: now, $lte: new Date(+now + REMIND_BEFORE_HOURS * 3600_000) }, agreedAt: { $not: { $gt: new Date(+now - JUST_AGREED_MS) } } };
  let done = 0;
  let failure = null;
  for (const { _id } of await Booking.find(due).select("_id").sort({ start: 1 }).lean()) {
    try {
      const sent = await withTransaction(async (session) => {
        // checked again: it may have been cancelled, moved or reminded by another server meanwhile
        const b = await Booking.findOneAndUpdate({ ...due, _id }, { $set: { remindedAt: now } }, { returnDocument: "after", timestamps: false, session }).lean();
        if (!b) return null;
        const gig = await Gig.findById(b.gigId).select("title").session(session).lean();
        const buyer = await User.findById(b.buyerId).select("fname displayName timezone").session(session).lean();
        const seller = await User.findById(b.sellerId).select("fname displayName timezone").session(session).lean();
        const tzFor = (u) => (b.where?.mode === "onsite" ? DEFAULT_TIME_ZONE : resolveTimeZone(u?.timezone) || DEFAULT_TIME_ZONE);
        const reminder = (userId, recipient, person) => ({ userId, type: "order", title: `Reminder: appointment on ${localTime(b.start, tzFor(recipient))}`, message: `Your appointment for "${gig?.title || ""}" with ${nameOf(person)}.`, link: "/appointments" });
        return Notification.create([reminder(b.buyerId, buyer, seller), reminder(b.sellerId, seller, buyer)], { session, ordered: true });
      });
      if (!sent) continue;
      for (const n of sent) emitToUser(n.userId, "notification:new", n);
      done += 1;
    } catch (err) {
      failure = err; // the others still get theirs
    }
  }
  if (failure) throw failure; // the job is recorded as failed
  return done;
};

export const roleIn = (booking, userId) =>
  String(booking.sellerId) === String(userId) ? "seller" : String(booking.buyerId) === String(userId) ? "buyer" : null;

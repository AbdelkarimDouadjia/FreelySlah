import Booking from "../models/booking.model.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import { calcFees, cancelPendingOrders, reservationEnd, startPayment } from "../services/orders.js";
import { settleVisit, settleVisits } from "../services/visits.js";
import { roundMoney } from "../utils/helpers.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";
import { withTransaction } from "../services/db.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import { bookingCalendar } from "../services/calendar.js";
import User from "../models/user.model.js";
import { canonicalWilaya, distanceKm } from "../config/geo.js";
import {
  LATE_CANCEL_HOURS,
  NO_SHOW_GRACE_MIN,
  REQUEST_TTL_HOURS,
  bookingRules,
  claimSlot,
  expireBookings,
  freeSlots,
  localTime,
  roleIn,
  sellerTimeZone,
} from "../services/booking.js";
import { DEFAULT_TIME_ZONE, resolveTimeZone } from "../config/timezones.js";

const LINK = "/appointments";
const other = (role) => (role === "seller" ? "buyer" : "seller");
const fmt = (d, tz) => localTime(d, tz);
const recipientZone = async (booking, userId) => {
  if (booking.where?.mode === "onsite") return DEFAULT_TIME_ZONE;
  const u = await User.findById(userId).select("timezone").lean();
  return resolveTimeZone(u?.timezone) || DEFAULT_TIME_ZONE;
};

const loadGig = async (id, session = null) => {
  assertId(id, "Gig");
  const gig = await Gig.findById(id).session(session);
  if (!gig || !gig.isActive) throw createError(404, "Gig not found!");
  return gig;
};

// GET /bookings/slots?gigId=…&from=ISO&days=7  (public: free times only, never who holds the others)
export const getSlots = asyncHandler(async (req, res) => {
  const gig = await loadGig(req.query.gigId);
  const rules = bookingRules(gig);
  if (!rules) return res.status(200).json({ enabled: false, slots: [] });
  const from = req.query.from ? new Date(req.query.from) : new Date();
  if (Number.isNaN(+from)) throw createError(400, "Invalid start date.");
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), rules.horizonDays);
  const [seller, slots] = await Promise.all([
    User.findById(gig.userId).select("timezone").lean(),
    freeSlots(gig, { from, days }),
  ]);
  res.status(200).json({ enabled: true, timeZone: sellerTimeZone(seller, gig), slotMinutes: rules.slotMinutes, slots });
});

/** Where the appointment happens, checked against the service: remote, or on site within reach. */
const placeFor = (gig, where = {}) => {
  const mode = where.mode || (gig.serviceMode === "onsite" ? "onsite" : "remote");
  if (!["remote", "onsite"].includes(mode)) throw createError(400, "Choose remote or on site.");
  if (mode === "remote" && gig.serviceMode === "onsite") throw createError(400, "This service is only done on site.");
  if (mode === "onsite" && gig.serviceMode === "remote") throw createError(400, "This service is only done remotely.");
  const note = String(where.note || "").slice(0, 500);
  if (mode === "remote") return { mode, wilaya: "", note };
  const wilaya = canonicalWilaya(where.wilaya);
  if (!wilaya) throw createError(400, "Choose the wilaya where the appointment takes place.");
  const km = distanceKm(gig.location, wilaya);
  const reach = gig.serviceRadiusKm ?? 50;
  if (km != null && km > reach) {
    throw createError(400, `This seller travels up to ${reach} km; ${wilaya} is about ${km} km away.`, { code: "OUT_OF_AREA", km, reach });
  }
  return { mode, wilaya, note };
};

/**
 * A service priced on quote (gig.priceOnQuote) books paid inspection visits: its first package's
 * price is the visit fee, paid into escrow with the request. Other services book free appointments.
 */
export const visitFee = (gig) => (gig.priceOnQuote ? roundMoney(gig.pricingTiers?.[0]?.price || 0) : 0);

// POST /bookings { gigId, start, where: { mode, wilaya, note }, note, provider (visits) }
export const createBooking = asyncHandler(async (req, res) => {
  const gig = await loadGig(req.body.gigId);
  if (!bookingRules(gig)) throw createError(400, "This service does not take appointments.");
  if (gig.userId === req.userId) throw createError(400, "You cannot book your own service.");
  const where = placeFor(gig, req.body.where);
  const fee = visitFee(gig);
  if (fee > 0 && !req.body.provider) throw createError(400, "Choose how to pay the visit fee.");
  const now = new Date();
  const { booking, order } = await withTransaction(async (session) => {
    const slot = await claimSlot(gig, req.body.start, { session, now });
    let order = null;
    if (fee > 0) {
      [order] = await Order.create(
        [
          {
            type: "gig",
            buyerId: req.userId,
            sellerId: gig.userId,
            gigId: String(gig._id),
            tier: { title: "Inspection visit", deliveryDays: 1, revisions: 0, price: fee },
            title: `Visit: ${gig.title}`.slice(0, 200),
            img: gig.serviceImages?.[gig.coverImage || 0] || gig.serviceImages?.[0],
            price: fee,
            ...calcFees(fee),
            paymentMethod: req.body.provider,
            reservedUntil: reservationEnd(),
          },
        ],
        { session }
      );
    }
    const [b] = await Booking.create(
      [
        {
          gigId: String(gig._id),
          sellerId: gig.userId,
          buyerId: req.userId,
          kind: fee > 0 ? "visit" : "appointment",
          start: slot.start,
          end: slot.end,
          durationMin: (slot.end - slot.start) / 60_000,
          where,
          note: String(req.body.note || "").slice(0, 1000),
          // An unpaid visit holds the time only while its payment window is open
          expiresAt: order
            ? new Date(Math.min(+order.reservedUntil, +slot.start))
            : new Date(Math.min(+now + REQUEST_TTL_HOURS * 3600_000, +slot.start)),
          fee,
          orderId: order ? String(order._id) : null,
          payment: order ? "pending" : "none",
          history: [{ at: now, by: "buyer", action: "requested", start: slot.start }],
        },
      ],
      { session }
    );
    if (order) await Order.updateOne({ _id: order._id }, { bookingId: String(b._id) }, { session });
    return { booking: b, order };
  });
  if (order) {
    order.bookingId = String(booking._id);
    let started;
    try {
      started = await startPayment({ buyerId: req.userId, orders: [order], provider: req.body.provider, description: `FreelySlah – visit: ${gig.title}` });
    } catch (err) {
      // No payment, no visit: free the time at once
      await cancelPendingOrders([order._id]);
      await Booking.updateOne({ _id: booking._id }, { status: "expired", settled: true, payment: "none" });
      throw err;
    }
    // The seller hears about the visit once it is paid (the request is then theirs to answer)
    return res.status(201).json({ ...booking.toObject(), paymentId: started.payment._id, redirectUrl: started.redirectUrl });
  }
  const sellerTz = await recipientZone(booking, gig.userId);
  await notify(gig.userId, {
    type: "order",
    title: "New appointment request",
    message: `${gig.title}: ${fmt(booking.start, sellerTz)}. Confirm or decline it within ${REQUEST_TTL_HOURS} h.`,
    link: LINK,
  });
  res.status(201).json(booking);
});

// GET /bookings?as=buyer|seller&status=…
export const listBookings = asyncHandler(async (req, res) => {
  const mine = { $or: [{ buyerId: req.userId }, { sellerId: req.userId }] };
  await expireBookings(mine);
  await settleVisits({ filter: mine });
  const filter =
    req.query.as === "buyer" ? { buyerId: req.userId } : req.query.as === "seller" ? { sellerId: req.userId } : { ...mine };
  if (req.query.status) filter.status = { $in: String(req.query.status).split(",") };
  const list = await Booking.find(filter).sort({ start: 1 }).limit(200).lean();
  const gigs = await Gig.find({ _id: { $in: [...new Set(list.map((b) => b.gigId))] } }).select("title serviceMode").lean();
  const titles = new Map(gigs.map((g) => [String(g._id), g]));
  let out = list.map((b) => ({ ...b, gig: titles.get(b.gigId) || null, myRole: roleIn(b, req.userId) }));
  out = await attachUsers(out, { field: "buyerId", as: "buyer" });
  out = await attachUsers(out, { field: "sellerId", as: "seller" });
  out = out.map((b) => ({
    ...b,
    timeZone: b.where?.mode === "onsite" ? DEFAULT_TIME_ZONE : sellerTimeZone(b.seller, b.gig),
  }));
  res.status(200).json(out);
});

// GET /bookings/:id/calendar.ics: the appointment for the phone's own calendar
export const getCalendar = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Booking");
  const b = await Booking.findById(req.params.id).lean();
  const role = b && roleIn(b, req.userId);
  if (!role) throw createError(404, "Appointment not found.");
  must(b.status === "confirmed", `This appointment is ${b.status}.`);
  const [gig, person] = await Promise.all([
    Gig.findById(b.gigId).select("title").lean(),
    User.findById(role === "seller" ? b.buyerId : b.sellerId).select("fname displayName").lean(),
  ]);
  const place = b.where?.mode === "onsite" ? [role === "seller" && b.where.note, b.where.wilaya].filter(Boolean).join(", ") : "";
  res.set({ "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="freelyslah-${b._id}.ics"`, "Cache-Control": "private, no-store" });
  res.send(bookingCalendar(b, { title: gig?.title || "FreelySlah", person: person?.displayName || person?.fname, place }));
});

/**
 * Change one booking the caller is part of, in a transaction, after re-reading it under the
 * seller's lock: `fn(booking, role, session)` changes it or throws.
 */
const act = (action, fn, { message }) =>
  asyncHandler(async (req, res) => {
    assertId(req.params.id, "Booking");
    const now = new Date();
    await expireBookings({ _id: req.params.id }, now);
    let role;
    const booking = await withTransaction(async (session) => {
      const b = await Booking.findById(req.params.id).session(session);
      if (!b) throw createError(404, "Appointment not found.");
      role = roleIn(b, req.userId);
      if (!role) throw createError(404, "Appointment not found.");
      await fn(b, role, { session, now, req });
      b.history.push({ at: now, by: role, action, start: b.start });
      await b.save({ session });
      return b;
    });
    const settled = await settleVisit(booking);
    const gig = await Gig.findById(booking.gigId).select("title").lean();
    const to = role === "seller" ? booking.buyerId : booking.sellerId;
    const tz = await recipientZone(booking, to);
    const text = message(booking, role, tz);
    if (text) await notify(to, { type: "order", title: `Appointment: ${gig?.title || ""}`.trim(), message: text, link: LINK });
    res.status(200).json(settled || booking);
  });

const must = (cond, msg, status = 400) => {
  if (!cond) throw createError(status, msg);
};

export const confirmBooking = act(
  "confirmed",
  async (b, role, { session, now }) => {
    must(role === "seller", "Only the seller confirms an appointment.", 403);
    must(b.status === "requested", `This appointment is ${b.status}.`);
    must(b.payment !== "pending", "The client has not paid the visit fee yet.");
    must(b.start > now, "This time has passed.");
    b.status = "confirmed";
    b.agreedAt = now;
    b.expiresAt = null;
    void session;
  },
  { message: (b, _role, tz) => `Confirmed for ${fmt(b.start, tz)}.` }
);

export const declineBooking = act(
  "declined",
  async (b, role, { req }) => {
    must(role === "seller", "Only the seller declines a request.", 403);
    must(b.status === "requested", `This appointment is ${b.status}.`);
    b.status = "declined";
    b.reason = String(req.body.reason || "").slice(0, 500);
    b.pendingChange = null;
  },
  { message: (b, _role, tz) => `Your request for ${fmt(b.start, tz)} was declined.${b.reason ? ` ${b.reason}` : ""}` }
);

export const cancelBooking = act(
  "cancelled",
  async (b, role, { now, req }) => {
    must(["requested", "confirmed"].includes(b.status), `This appointment is ${b.status}.`);
    must(b.status === "confirmed" || role === "buyer", "Decline the request instead.");
    must(b.start > now, "This appointment has started; report it as done or as a no-show instead.");
    b.lateCancel = b.status === "confirmed" && +b.start - +now < LATE_CANCEL_HOURS * 3600_000;
    b.status = "cancelled";
    b.cancelledBy = role;
    b.reason = String(req.body.reason || "").slice(0, 500);
    b.pendingChange = null;
  },
  { message: (b, _role, tz) => `The appointment of ${fmt(b.start, tz)} was cancelled${b.lateCancel ? " less than 24 h before" : ""}.` }
);

// POST /bookings/:id/reschedule { start }: propose another free slot; the other side answers
export const proposeReschedule = act(
  "reschedule_proposed",
  async (b, role, { session, now, req }) => {
    must(["requested", "confirmed"].includes(b.status), `This appointment is ${b.status}.`);
    must(b.start > now, "This appointment has started.");
    must(!b.pendingChange?.start, "Another time is already proposed; answer or withdraw it first.", 409);
    const gig = await Gig.findById(b.gigId).session(session);
    must(gig && bookingRules(gig), "This service no longer takes appointments.");
    const slot = await claimSlot(gig, req.body.start, { session, now, except: b._id });
    must(+slot.start !== +b.start, "That is the current time.");
    b.pendingChange = { start: slot.start, end: slot.end, by: role, at: now };
  },
  { message: (b, _role, tz) => `A new time is proposed: ${fmt(b.pendingChange.start, tz)} instead of ${fmt(b.start, tz)}.` }
);

// POST /bookings/:id/reschedule/accept  (the other side)
export const acceptReschedule = act(
  "rescheduled",
  async (b, role, { session, now }) => {
    must(b.pendingChange?.start, "No new time is proposed.");
    must(b.pendingChange.by !== role, "The other side answers your proposal.", 403);
    must(["requested", "confirmed"].includes(b.status), `This appointment is ${b.status}.`);
    must(b.pendingChange.start > now, "The proposed time has passed.");
    const gig = await Gig.findById(b.gigId).session(session);
    must(gig && bookingRules(gig), "This service no longer takes appointments.");
    // The proposed slot was held by this booking; re-check it under the lock, ignoring the booking itself
    const slot = await claimSlot(gig, b.pendingChange.start, { session, now, except: b._id });
    b.start = slot.start;
    b.end = slot.end;
    b.pendingChange = null;
    b.agreedAt = now;
    b.remindedAt = null; // the new time gets its own reminder
    // The seller proposing or accepting a time is a confirmation, except for a visit still waiting
    // for its fee: like confirmBooking, it stays requested (with its expiry) until the client pays.
    if (b.status === "requested" && b.payment !== "pending") {
      b.status = "confirmed";
      b.expiresAt = null;
    }
  },
  { message: (b, _role, tz) => `New time agreed: ${fmt(b.start, tz)}.` }
);

// POST /bookings/:id/reschedule/reject  (the other side rejects, or the proposer withdraws)
export const rejectReschedule = act(
  "reschedule_rejected",
  async (b) => {
    must(b.pendingChange?.start, "No new time is proposed.");
    b.pendingChange = null;
  },
  { message: (b, _role, tz) => `The proposed new time was not kept; the appointment stays at ${fmt(b.start, tz)}.` }
);

export const completeBooking = act(
  "completed",
  async (b, role, { now }) => {
    must(b.status === "confirmed", `This appointment is ${b.status}.`);
    must(b.start <= now, "An appointment is done after it starts.");
    b.status = "completed";
    b.pendingChange = null;
    void role;
  },
  { message: () => "The appointment is marked as done." }
);

// POST /bookings/:id/no-show: the caller reports that the other side did not come
export const reportNoShow = act(
  "no_show",
  async (b, role, { now }) => {
    must(b.status === "confirmed", `This appointment is ${b.status}.`);
    must(+now >= +b.start + NO_SHOW_GRACE_MIN * 60_000, `A no-show can be reported ${NO_SHOW_GRACE_MIN} minutes after the start.`);
    b.status = "no_show";
    b.absent = other(role);
    b.pendingChange = null;
  },
  { message: () => "You were reported absent from the appointment. Contact support if this is wrong." }
);

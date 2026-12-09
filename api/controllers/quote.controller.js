import Booking from "../models/booking.model.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import Quote from "../models/quote.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, roundMoney } from "../utils/helpers.js";
import { withTransaction } from "../services/db.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import { calcFees, cancelPendingOrders, reservationEnd, startPayment } from "../services/orders.js";

const DAY = 86_400_000;
const LINK = "/appointments?tab=quotes";
const OPEN = ["sent", "accepted"];

/**
 * Bring quotes up to date (lazy): a sent quote past its date expires; an accepted quote whose
 * payment was abandoned (order cancelled unpaid) is open again, or expired if its date passed.
 */
export const refreshQuotes = async (filter = {}) => {
  const now = new Date();
  await Quote.updateMany({ ...filter, status: "sent", validUntil: { $lte: now } }, { $set: { status: "expired" } });
  const accepted = await Quote.find({ ...filter, status: "accepted" }).select("orderId validUntil").lean();
  for (const q of accepted) {
    const o = q.orderId ? await Order.findById(q.orderId).select("status paymentStatus").lean() : null;
    if (o && !(o.status === "cancelled" && o.paymentStatus === "unpaid")) continue;
    await Quote.updateOne(
      { _id: q._id, status: "accepted", orderId: q.orderId },
      { $set: { status: q.validUntil > now ? "sent" : "expired", orderId: null } }
    );
  }
};

/** Validate the seller's lines and work out the price. */
const priced = (body, booking) => {
  const items = (Array.isArray(body.items) ? body.items : []).map((i) => ({
    label: String(i?.label || "").trim().slice(0, 200),
    amount: roundMoney(Number(i?.amount)),
  }));
  if (!items.length || items.length > 30) throw createError(400, "A quote has 1 to 30 lines.");
  if (items.some((i) => !i.label || !Number.isFinite(i.amount) || i.amount < 0)) {
    throw createError(400, "Each line needs a label and an amount of 0 or more.");
  }
  const subtotal = items.reduce((s, i) => s + i.amount, 0);
  // The visit fee the client already paid can be deducted, never more than once per visit and
  // only when the fee was really paid (held or released, not refunded)
  const credit = body.creditVisit && booking?.fee > 0 && ["paid", "released"].includes(booking.payment) ? booking.fee : 0;
  const price = subtotal - credit;
  if (price < 1) throw createError(400, "The quote total, after the visit fee, must be more than 0.");
  const deliveryDays = Math.round(Number(body.deliveryDays));
  if (!(deliveryDays >= 1 && deliveryDays <= 365)) throw createError(400, "Delivery takes 1 to 365 days.");
  const validDays = body.validDays === undefined ? 7 : Math.round(Number(body.validDays));
  if (!(validDays >= 1 && validDays <= 30)) throw createError(400, "A quote stays valid 1 to 30 days.");
  return {
    items,
    subtotal,
    visitCredit: credit,
    price,
    deliveryDays,
    validUntil: new Date(Date.now() + validDays * DAY),
    note: String(body.note || "").slice(0, 2000),
  };
};

const load = async (id, userId) => {
  assertId(id, "Quote");
  await refreshQuotes({ _id: id });
  const q = await Quote.findById(id);
  if (!q || (q.sellerId !== String(userId) && q.buyerId !== String(userId))) throw createError(404, "Quote not found.");
  return q;
};

// POST /quotes { bookingId, items:[{label, amount}], deliveryDays, validDays, note, creditVisit }
export const createQuote = asyncHandler(async (req, res) => {
  assertId(req.body.bookingId, "Appointment");
  const booking = await Booking.findById(req.body.bookingId);
  if (!booking || booking.sellerId !== String(req.userId)) throw createError(404, "Appointment not found.");
  if (!["confirmed", "completed"].includes(booking.status)) throw createError(400, "Quote after a confirmed appointment or visit.");
  const gig = await Gig.findById(booking.gigId);
  if (!gig?.isActive) throw createError(400, "This service is paused.");
  const terms = priced(req.body, booking);
  // A visit's fee is deducted at most once: by the first quote of the thread that used it
  if (terms.visitCredit && (await Quote.exists({ bookingId: String(booking._id), visitCredit: { $gt: 0 }, status: "paid" }))) {
    throw createError(400, "The visit fee was already deducted from a paid quote.");
  }
  let quote;
  try {
    quote = await withTransaction(async (session) => {
      // Lock the appointment: two quotes sent at the same moment conflict here
      await Booking.updateOne({ _id: booking._id }, { $inc: { quoteSeq: 1 } }, { session });
      const thread = await Quote.exists({ bookingId: String(booking._id), status: { $in: OPEN } }).session(session);
      if (thread) throw createError(409, "A quote for this appointment is already open. Revise it instead.", { code: "QUOTE_OPEN" });
      const q = new Quote({
        gigId: booking.gigId,
        sellerId: booking.sellerId,
        buyerId: booking.buyerId,
        bookingId: String(booking._id),
        ...terms,
      });
      q.thread = String(q._id);
      await q.save({ session });
      return q;
    });
  } catch (err) {
    if (err.code === 11000) throw createError(409, "A quote for this appointment is already open. Revise it instead.", { code: "QUOTE_OPEN" });
    throw err;
  }
  await notify(quote.buyerId, { type: "order", title: "New quote", message: `${gig.title}: ${quote.price} DZD`, link: LINK });
  res.status(201).json(quote);
});

// POST /quotes/:id/revise  (seller): a new version replaces the open one
export const reviseQuote = asyncHandler(async (req, res) => {
  const old = await load(req.params.id, req.userId);
  if (old.sellerId !== String(req.userId)) throw createError(403, "Only the seller revises a quote.");
  if (old.status !== "sent") throw createError(400, `This quote is ${old.status}; it can no longer be revised.`);
  const booking = old.bookingId ? await Booking.findById(old.bookingId) : null;
  const terms = priced(req.body, booking);
  const quote = await withTransaction(async (session) => {
    // Only the open version moves on; a client accepting it at the same moment wins or loses as a whole
    const claimed = await Quote.findOneAndUpdate({ _id: old._id, status: "sent" }, { $set: { status: "superseded" } }, { session, returnDocument: "after" });
    if (!claimed) throw createError(409, "The client answered this quote at the same time. Reload it.");
    const [q] = await Quote.create(
      [{ gigId: old.gigId, sellerId: old.sellerId, buyerId: old.buyerId, bookingId: old.bookingId, thread: old.thread, version: old.version + 1, ...terms }],
      { session }
    );
    return q;
  });
  await notify(quote.buyerId, { type: "order", title: "Quote revised", message: `Version ${quote.version}: ${quote.price} DZD`, link: LINK });
  res.status(201).json(quote);
});

const answer = (to, { who, message }) =>
  asyncHandler(async (req, res) => {
    const q = await load(req.params.id, req.userId);
    const role = q.sellerId === String(req.userId) ? "seller" : "buyer";
    if (role !== who) throw createError(403, who === "buyer" ? "Only the client answers a quote." : "Only the seller withdraws a quote.");
    const done = await Quote.findOneAndUpdate(
      { _id: q._id, status: "sent" },
      { $set: { status: to, answeredAt: new Date(), reason: String(req.body.reason || "").slice(0, 500) } },
      { returnDocument: "after" }
    );
    if (!done) throw createError(400, `This quote is ${q.status}.`);
    await notify(role === "buyer" ? done.sellerId : done.buyerId, { type: "order", title: message, message: done.reason || "", link: LINK });
    res.status(200).json(done);
  });

export const declineQuote = answer("declined", { who: "buyer", message: "Quote declined" });
export const withdrawQuote = answer("withdrawn", { who: "seller", message: "Quote withdrawn" });

// POST /quotes/:id/accept { provider }  (client): creates the escrow order and starts the payment
export const acceptQuote = asyncHandler(async (req, res) => {
  const q = await load(req.params.id, req.userId);
  if (q.buyerId !== String(req.userId)) throw createError(403, "Only the client accepts a quote.");
  if (!req.body.provider) throw createError(400, "Choose how to pay.");
  const gig = await Gig.findById(q.gigId);
  if (!gig?.isActive) throw createError(400, "This service is paused.");
  const order = await withTransaction(async (session) => {
    const claimed = await Quote.findOneAndUpdate(
      { _id: q._id, status: "sent", validUntil: { $gt: new Date() } },
      { $set: { status: "accepted", answeredAt: new Date() } },
      { session, returnDocument: "after" }
    );
    if (!claimed) throw createError(409, "This quote changed or expired. Reload it.", { code: "QUOTE_CHANGED" });
    const [o] = await Order.create(
      [
        {
          type: "gig",
          buyerId: q.buyerId,
          sellerId: q.sellerId,
          gigId: q.gigId,
          quoteId: String(q._id),
          tier: { title: `Quote v${q.version}`, deliveryDays: q.deliveryDays, revisions: 1, price: q.price },
          requirementsAnswers: q.items.map((i) => ({ question: i.label, answer: `${i.amount} DZD` })),
          title: gig.title,
          img: gig.serviceImages?.[gig.coverImage || 0] || gig.serviceImages?.[0],
          price: q.price,
          ...calcFees(q.price),
          paymentMethod: req.body.provider,
          reservedUntil: reservationEnd(),
        },
      ],
      { session }
    );
    await Quote.updateOne({ _id: q._id }, { $set: { orderId: String(o._id) } }, { session });
    return o;
  });
  try {
    const { payment, redirectUrl } = await startPayment({
      buyerId: req.userId,
      orders: [order],
      provider: req.body.provider,
      description: `FreelySlah – ${gig.title} (quote v${q.version})`,
    });
    res.status(201).json({ orderId: order._id, paymentId: payment._id, redirectUrl });
  } catch (err) {
    await cancelPendingOrders([order._id]);
    await refreshQuotes({ _id: q._id });
    throw err;
  }
});

// GET /quotes  (mine, as client or seller), GET /quotes/:id
export const listQuotes = asyncHandler(async (req, res) => {
  const mine = { $or: [{ buyerId: String(req.userId) }, { sellerId: String(req.userId) }] };
  await refreshQuotes(mine);
  const filter = req.query.bookingId ? { ...mine, bookingId: String(req.query.bookingId) } : mine;
  const list = await Quote.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  const gigs = await Gig.find({ _id: { $in: [...new Set(list.map((q) => q.gigId))] } }).select("title").lean();
  const titles = new Map(gigs.map((g) => [String(g._id), g.title]));
  let out = list.map((q) => ({ ...q, gigTitle: titles.get(q.gigId) || "", myRole: q.sellerId === String(req.userId) ? "seller" : "buyer" }));
  out = await attachUsers(out, { field: "buyerId", as: "buyer" });
  out = await attachUsers(out, { field: "sellerId", as: "seller" });
  res.status(200).json(out);
});

export const getQuote = asyncHandler(async (req, res) => {
  const q = await load(req.params.id, req.userId);
  const versions = await Quote.find({ thread: q.thread }).sort({ version: 1 }).lean();
  res.status(200).json({ ...q.toObject(), versions });
});

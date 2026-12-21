import Booking from "../models/booking.model.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import Quote, { OPEN_QUOTE } from "../models/quote.model.js";
import Conversation from "../models/conversation.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, roundMoney } from "../utils/helpers.js";
import { withTransaction } from "../services/db.js";
import { notify } from "../services/notify.js";
import { attachUsers } from "../services/users.js";
import { calcFees, cancelPendingOrders, reservationEnd, startPayment } from "../services/orders.js";

const DAY = 86_400_000;
const LINK = "/appointments?tab=quotes";
const OPEN = OPEN_QUOTE;
export const MAX_VERSIONS = 10; // a negotiation ends after this many versions

/**
 * Bring quotes up to date (lazy): a sent quote past its date expires; an accepted quote whose
 * payment was abandoned (order cancelled unpaid) is open again, or expired if its date passed.
 */
export const refreshQuotes = async (filter = {}) => {
  const now = new Date();
  await Quote.updateMany({ ...filter, status: { $in: ["sent", "countered"] }, validUntil: { $lte: now } }, { $set: { status: "expired" } });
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

/**
 * POST /quotes
 *   after an appointment or visit: { bookingId, items:[{label, amount}], deliveryDays, validDays, note, creditVisit }
 *   custom offer from a conversation: { gigId, buyerId, items, deliveryDays, validDays, note }
 */
export const createQuote = asyncHandler(async (req, res) => {
  let booking = null;
  let gig;
  let buyerId;
  if (req.body.bookingId) {
    assertId(req.body.bookingId, "Appointment");
    booking = await Booking.findById(req.body.bookingId);
    if (!booking || booking.sellerId !== String(req.userId)) throw createError(404, "Appointment not found.");
    if (!["confirmed", "completed"].includes(booking.status)) throw createError(400, "Quote after a confirmed appointment or visit.");
    gig = await Gig.findById(booking.gigId);
    buyerId = booking.buyerId;
  } else {
    // A custom offer: for one of the seller's own services, to someone they already talk with
    assertId(req.body.gigId, "Gig");
    assertId(req.body.buyerId, "Client");
    gig = await Gig.findById(req.body.gigId);
    if (!gig || gig.userId !== String(req.userId)) throw createError(404, "Gig not found!");
    buyerId = String(req.body.buyerId);
    if (buyerId === String(req.userId)) throw createError(400, "You cannot send an offer to yourself.");
    const talk = await Conversation.exists({ id: Conversation.idFor(req.userId, buyerId), isGroup: { $ne: true } });
    if (!talk) throw createError(400, "Send a custom offer to a client you have a conversation with.", { code: "NO_CONVERSATION" });
  }
  if (!gig?.isActive) throw createError(400, "This service is paused.");
  const terms = priced(req.body, booking);
  // A visit's fee is deducted at most once: by the first quote of the thread that used it
  if (terms.visitCredit && (await Quote.exists({ bookingId: String(booking._id), visitCredit: { $gt: 0 }, status: "paid" }))) {
    throw createError(400, "The visit fee was already deducted from a paid quote.");
  }
  let quote;
  try {
    quote = await withTransaction(async (session) => {
      if (booking) {
        // Lock the appointment: two quotes sent at the same moment conflict here
        await Booking.updateOne({ _id: booking._id }, { $inc: { quoteSeq: 1 } }, { session });
        const thread = await Quote.exists({ bookingId: String(booking._id), status: { $in: OPEN } }).session(session);
        if (thread) throw createError(409, "A quote for this appointment is already open. Revise it instead.", { code: "QUOTE_OPEN" });
      }
      const q = new Quote({ gigId: String(gig._id), sellerId: String(req.userId), buyerId, bookingId: booking ? String(booking._id) : null, ...terms });
      q.thread = String(q._id);
      await q.save({ session });
      return q;
    });
  } catch (err) {
    if (err.code === 11000) throw createError(409, "A quote for this appointment is already open. Revise it instead.", { code: "QUOTE_OPEN" });
    throw err;
  }
  await notify(quote.buyerId, {
    type: "order",
    title: booking ? "New quote" : "New custom offer",
    message: `${gig.title}: ${quote.price} DZD`,
    link: LINK,
  });
  res.status(201).json(quote);
});

// POST /quotes/:id/revise  (seller): a new version replaces the open one
export const reviseQuote = asyncHandler(async (req, res) => {
  const old = await load(req.params.id, req.userId);
  if (old.sellerId !== String(req.userId)) throw createError(403, "Only the seller revises a quote.");
  if (!["sent", "countered"].includes(old.status)) throw createError(400, `This quote is ${old.status}; it can no longer be revised.`);
  if (old.version >= MAX_VERSIONS) throw createError(400, `This negotiation reached ${MAX_VERSIONS} versions. Send a new quote instead.`);
  const booking = old.bookingId ? await Booking.findById(old.bookingId) : null;
  const terms = priced(req.body, booking);
  const quote = await withTransaction(async (session) => {
    // Only the open version moves on; a client accepting it at the same moment wins or loses as a whole
    const claimed = await Quote.findOneAndUpdate(
      { _id: old._id, status: old.status },
      { $set: { status: "superseded", ...(old.status === "countered" && { "counter.answer": "refused" }) } },
      { session, returnDocument: "after" }
    );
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

const answer = (to, { who, message, from = ["sent"] }) =>
  asyncHandler(async (req, res) => {
    const q = await load(req.params.id, req.userId);
    const role = q.sellerId === String(req.userId) ? "seller" : "buyer";
    if (role !== who) throw createError(403, who === "buyer" ? "Only the client answers a quote." : "Only the seller withdraws a quote.");
    const done = await Quote.findOneAndUpdate(
      { _id: q._id, status: { $in: from } },
      { $set: { status: to, answeredAt: new Date(), reason: String(req.body.reason || "").slice(0, 500) } },
      { returnDocument: "after" }
    );
    if (!done) throw createError(400, `This quote is ${q.status}.`);
    await notify(role === "buyer" ? done.sellerId : done.buyerId, { type: "order", title: message, message: done.reason || "", link: LINK });
    res.status(200).json(done);
  });

export const declineQuote = answer("declined", { who: "buyer", message: "Quote declined" });
export const withdrawQuote = answer("withdrawn", { who: "seller", message: "Quote withdrawn", from: ["sent", "countered"] });

// POST /quotes/:id/counter { price, deliveryDays, note }  (client): propose other terms
export const counterQuote = asyncHandler(async (req, res) => {
  const q = await load(req.params.id, req.userId);
  if (q.buyerId !== String(req.userId)) throw createError(403, "Only the client makes a counter-offer.");
  if (q.version >= MAX_VERSIONS) throw createError(400, `This negotiation reached ${MAX_VERSIONS} versions. Accept or decline it.`);
  const price = roundMoney(Number(req.body.price));
  if (!(price >= 1)) throw createError(400, "Propose a price of at least 1 DZD.");
  if (price === q.price && Number(req.body.deliveryDays ?? q.deliveryDays) === q.deliveryDays) {
    throw createError(400, "That is the quote as it is: accept it instead.");
  }
  const deliveryDays = Math.round(Number(req.body.deliveryDays ?? q.deliveryDays));
  if (!(deliveryDays >= 1 && deliveryDays <= 365)) throw createError(400, "Delivery takes 1 to 365 days.");
  const done = await Quote.findOneAndUpdate(
    { _id: q._id, status: "sent", validUntil: { $gt: new Date() } },
    { $set: { status: "countered", counter: { price, deliveryDays, note: String(req.body.note || "").slice(0, 1000), at: new Date(), answer: "" } } },
    { returnDocument: "after" }
  );
  if (!done) throw createError(409, "This quote changed or expired. Reload it.", { code: "QUOTE_CHANGED" });
  await notify(done.sellerId, { type: "order", title: "Counter-offer", message: `${price} DZD, ${deliveryDays} days`, link: LINK });
  res.status(200).json(done);
});

// POST /quotes/:id/counter/accept  (seller): a new version on the client's terms
export const acceptCounter = asyncHandler(async (req, res) => {
  const old = await load(req.params.id, req.userId);
  if (old.sellerId !== String(req.userId)) throw createError(403, "Only the seller answers a counter-offer.");
  if (old.status !== "countered" || !old.counter) throw createError(400, `This quote is ${old.status}.`);
  const { price, deliveryDays, note } = old.counter;
  const quote = await withTransaction(async (session) => {
    const claimed = await Quote.findOneAndUpdate(
      { _id: old._id, status: "countered" },
      { $set: { status: "superseded", "counter.answer": "accepted" } },
      { session, returnDocument: "after" }
    );
    if (!claimed) throw createError(409, "This quote changed at the same time. Reload it.");
    const [q] = await Quote.create(
      [
        {
          gigId: old.gigId,
          sellerId: old.sellerId,
          buyerId: old.buyerId,
          bookingId: old.bookingId,
          thread: old.thread,
          version: old.version + 1,
          items: old.items,
          subtotal: old.subtotal,
          visitCredit: old.visitCredit,
          // The lines stay as quoted; the agreed difference is shown as an adjustment
          adjustment: price - (old.subtotal - old.visitCredit),
          price,
          deliveryDays,
          validUntil: new Date(Date.now() + 7 * DAY),
          note: [old.note, note && `Client: ${note}`].filter(Boolean).join("\n").slice(0, 2000),
          fromCounter: true,
        },
      ],
      { session }
    );
    return q;
  });
  await notify(quote.buyerId, { type: "order", title: "Counter-offer accepted", message: `${quote.price} DZD: you can now pay it.`, link: LINK });
  res.status(201).json(quote);
});

// POST /quotes/:id/counter/refuse  (seller): the quote stays as it was, open to the client
export const refuseCounter = asyncHandler(async (req, res) => {
  const q = await load(req.params.id, req.userId);
  if (q.sellerId !== String(req.userId)) throw createError(403, "Only the seller answers a counter-offer.");
  const done = await Quote.findOneAndUpdate(
    { _id: q._id, status: "countered" },
    { $set: { status: "sent", "counter.answer": "refused", reason: String(req.body.reason || "").slice(0, 500) } },
    { returnDocument: "after" }
  );
  if (!done) throw createError(400, `This quote is ${q.status}.`);
  await notify(done.buyerId, { type: "order", title: "Counter-offer refused", message: done.reason || "The quote stays as it was.", link: LINK });
  res.status(200).json(done);
});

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

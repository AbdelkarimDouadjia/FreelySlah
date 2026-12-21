// Booking and quote bookkeeping that the order engine calls inside its payment transaction.
// DB-only (no notifications, no provider calls) and free of imports from services/orders.js.
import Booking from "../models/booking.model.js";
import Quote from "../models/quote.model.js";
import { REQUEST_TTL_HOURS } from "./booking.js";

/**
 * A visit fee was paid. The request now waits for the seller (48 h, never past the start).
 * Returns a reason when the request can no longer use the money (expired, cancelled, past): the
 * caller refunds it.
 */
export const startVisit = async (order, session) => {
  const now = new Date();
  const b = await Booking.findOne({ _id: order.bookingId }).session(session);
  if (!b) return "the visit no longer exists";
  if (b.status !== "requested" || b.payment !== "pending" || b.start <= now || (b.expiresAt && b.expiresAt <= now)) {
    return "the visit request had already expired or was cancelled";
  }
  b.payment = "paid";
  b.expiresAt = new Date(Math.min(+now + REQUEST_TTL_HOURS * 3600_000, +b.start));
  b.history.push({ at: now, by: "buyer", action: "paid", start: b.start });
  await b.save({ session });
  return null;
};

/** The order of an accepted quote was paid. */
export const onQuotePaid = async (order, session) => {
  await Quote.updateOne({ _id: order.quoteId, status: "accepted", orderId: String(order._id) }, { $set: { status: "paid" } }, { session });
};

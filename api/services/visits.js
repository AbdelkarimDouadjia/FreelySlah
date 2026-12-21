// Paid inspection visits: what happens to the visit fee once the visit is decided.
//
// The fee is an ordinary escrow order. When the booking reaches a final state, the fee is either
// refunded to the client or released to the seller:
//
//   refund : declined, expired, cancelled by the seller, cancelled by the client 24 h or more
//            before, the seller did not come
//   release: the visit took place, the client cancelled less than 24 h before, the client did
//            not come
//
// Settling runs after the booking change is committed, and again from the maintenance sweep for
// any final booking not yet marked settled, so a crash in between is caught up. completeOrder and
// refundOrder only act on an order in the right state, so running twice changes nothing.
import Booking from "../models/booking.model.js";
import Order from "../models/order.model.js";
import { cancelPendingOrders, completeOrder, refundOrder } from "./orders.js";

const FINAL = ["declined", "expired", "cancelled", "completed", "no_show"];

/** "refund" | "release" | null for a booking in a final state. */
export const feeOutcome = (b) => {
  if (!FINAL.includes(b.status)) return null;
  if (b.status === "completed") return "release";
  if (b.status === "no_show") return b.absent === "buyer" ? "release" : "refund";
  if (b.status === "cancelled") return b.cancelledBy === "buyer" && b.lateCancel ? "release" : "refund";
  return "refund"; // declined, expired
};

const REASONS = {
  declined: "The seller declined the visit.",
  expired: "The visit request was not confirmed in time.",
  cancelled: "The visit was cancelled.",
  no_show: "The seller did not come to the visit.",
};

export const settleVisit = async (booking) => {
  if (!booking.orderId || booking.settled) return booking;
  const outcome = feeOutcome(booking);
  if (!outcome) return booking;
  const order = await Order.findById(booking.orderId);
  let payment = booking.payment;
  if (order) {
    if (order.status === "pending_payment") {
      await cancelPendingOrders([order._id]);
      payment = "none";
    } else if (["active", "delivered"].includes(order.status)) {
      if (outcome === "release") {
        await completeOrder(order, { by: "system" });
        payment = "released";
      } else {
        await refundOrder(order, { by: "system", reason: REASONS[booking.status] || "" });
        payment = "refunded";
      }
    } else if (order.status === "completed") payment = "released";
    else if (["refund_pending", "refunded"].includes(order.status)) payment = "refunded";
    else if (order.status === "disputed") return booking; // an admin decides; the sweep looks again later
    else if (order.status === "cancelled") payment = order.paymentStatus === "unpaid" ? "none" : "refunded";
  }
  return Booking.findOneAndUpdate({ _id: booking._id, settled: false }, { $set: { settled: true, payment } }, { returnDocument: "after" });
};

/** Maintenance: settle final visits whose fee is still open (crash between the two steps). */
export const settleVisits = async ({ limit = 100, filter = {} } = {}) => {
  const open = await Booking.find({ ...filter, orderId: { $ne: null }, settled: false, status: { $in: FINAL } }).limit(limit);
  let n = 0;
  for (const b of open) {
    try {
      await settleVisit(b);
      n += 1;
    } catch (err) {
      console.warn("[visits] settle failed", String(b._id), err.message);
    }
  }
  return n;
};

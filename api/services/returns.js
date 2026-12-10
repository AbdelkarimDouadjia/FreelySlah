// Returns before completion, and the partial refunds they lead to.
//
// A buyer of a prepaid product order that has been shipped can send some items back:
//   requested → approved (or refused) → shipped_back → received
// When the seller receives them, the units go back to stock and their price is refunded from
// escrow (the shipping fee is not). The fee split is recomputed on what stays in escrow, so
//   platformFee + sellerEarning + refundedAmount === price
// holds at every step, and the seller is paid only for what the buyer kept. When every item
// came back, the order completes with what is left (the shipping fee) for the seller.
import Order, { OPEN_RETURN } from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import createError from "../utils/createError.js";
import { roundMoney } from "../utils/helpers.js";
import { withTransaction } from "./db.js";
import { notify, notifyAdmins } from "./notify.js";
import { putBackStock } from "./stock.js";
import { calcFees, completeOrder } from "./orders.js";
import { stripe } from "./payments/index.js";

const link = (order) => `/orders/${order._id}`;

/** The value of the units asked back, checked against what is left of each line. */
export const returnAmount = (order, items) => {
  if (!items.length) throw createError(400, "Choose at least one item to return.");
  const seen = new Set();
  let amount = 0;
  for (const { index, qty } of items) {
    const line = order.items[index];
    if (!line) throw createError(400, "This item is not in the order.");
    if (seen.has(index)) throw createError(400, "Each item can be listed once.");
    seen.add(index);
    const left = line.qty - (line.returnedQty || 0);
    if (qty > left) throw createError(400, `Only ${left} of "${line.title}" can still be returned.`);
    amount += line.price * qty;
  }
  return roundMoney(amount);
};

/** Buyer asks to return items. One return at a time; only while the order waits for confirmation. */
export const requestReturn = async (order, { items, reason }) => {
  if (order.type !== "product") throw createError(400, "Only product orders can be returned.");
  if (order.paymentStatus !== "held") {
    throw createError(400, order.paymentStatus === "cod_pending" ? "Cash-on-delivery orders are refused at the door, not returned." : "This order can't be returned.");
  }
  if (order.status !== "delivered") throw createError(400, "Items can be returned once the order has been shipped, before you confirm it.");
  const amount = returnAmount(order, items);
  const next = await Order.findOneAndUpdate(
    { _id: order._id, status: "delivered", paymentStatus: "held", "returnRequest.status": { $nin: OPEN_RETURN } },
    { $set: { returnRequest: { status: "requested", items, amount, reason, requestedAt: new Date() } } },
    { returnDocument: "after" }
  );
  if (!next) throw createError(409, "A return is already open on this order, or the order changed. Reload the page.");
  notify(order.sellerId, { type: "order", title: "Return requested", message: `"${order.title}": ${reason}`.slice(0, 300), link: link(order) });
  return next;
};

/** Move the return from one state to the next, only if it is still in the state we read. */
const step = async (order, from, set, message) => {
  const next = await Order.findOneAndUpdate(
    { _id: order._id, status: "delivered", "returnRequest.status": from },
    { $set: set },
    { returnDocument: "after" }
  );
  if (!next) throw createError(409, message || "This return changed meanwhile. Reload the page.");
  return next;
};

export const answerReturn = async (order, { approve, note }) => {
  if (order.returnRequest?.status !== "requested") throw createError(400, "There is no return waiting for your answer.");
  if (!approve && !note) throw createError(400, "Tell the buyer why you refuse the return.");
  const next = await step(order, "requested", {
    "returnRequest.status": approve ? "approved" : "refused",
    "returnRequest.sellerNote": note || "",
    "returnRequest.answeredAt": new Date(),
  });
  notify(order.buyerId, {
    type: "order",
    title: approve ? "Return accepted" : "Return refused",
    message: approve
      ? `Send the items of "${order.title}" back to the seller, then mark them as sent.${note ? ` ${note}` : ""}`
      : `The seller refused the return of "${order.title}": ${note}. You can still open a dispute.`,
    link: link(order),
  });
  return next;
};

export const markReturnShipped = async (order, { trackingNumber }) => {
  if (order.returnRequest?.status !== "approved") throw createError(400, "The seller hasn't accepted this return yet.");
  const next = await step(order, "approved", {
    "returnRequest.status": "shipped_back",
    "returnRequest.trackingNumber": trackingNumber || "",
    "returnRequest.shippedAt": new Date(),
  });
  notify(order.sellerId, {
    type: "order",
    title: "Return on its way",
    message: `The buyer sent back items of "${order.title}"${trackingNumber ? ` (tracking ${trackingNumber})` : ""}.`,
    link: link(order),
  });
  return next;
};

/**
 * Seller received the items: restock them and refund their price from escrow, in one
 * transaction with the new fee split. The money is then sent back (or queued for an admin).
 */
export const receiveReturn = async (order) => {
  if (order.returnRequest?.status !== "shipped_back") throw createError(400, "The buyer hasn't sent the items back yet.");
  const { updated, refundId } = await withTransaction(async (session) => {
    const cur = await Order.findOne({ _id: order._id, status: "delivered", paymentStatus: "held", "returnRequest.status": "shipped_back" }).session(session);
    if (!cur) throw createError(409, "This return changed meanwhile. Reload the page.");
    const amount = returnAmount(cur, cur.returnRequest.items); // re-checked against what is left
    const refunded = roundMoney((cur.refundedAmount || 0) + amount);
    if (refunded > cur.price) throw createError(400, "The refund would exceed what was paid.");
    for (const { index, qty } of cur.returnRequest.items) {
      const line = cur.items[index];
      line.returnedQty = (line.returnedQty || 0) + qty;
      await putBackStock({ productId: line.productId, variantId: line.variantId, qty }, session, { sales: -qty });
    }
    const n = cur.partialRefunds.length + 1;
    cur.partialRefunds.push({
      status: "requested",
      amount,
      provider: cur.paymentMethod,
      reason: `Returned items: ${cur.returnRequest.reason || ""}`.slice(0, 500),
      requestedBy: "seller",
      requestedAt: new Date(),
      key: `refund-${cur._id}-part${n}`,
    });
    cur.refundedAmount = refunded;
    Object.assign(cur, calcFees(roundMoney(cur.price - refunded)));
    cur.returnRequest.status = "received";
    cur.returnRequest.receivedAt = new Date();
    await cur.save({ session });
    return { updated: cur, refundId: cur.partialRefunds[cur.partialRefunds.length - 1]._id };
  });

  await executePartialRefund(updated, refundId);
  notify(updated.buyerId, {
    type: "order",
    title: "Return received",
    message: `The seller received the items of "${updated.title}". ${updated.returnRequest.amount} DZD will be refunded.`,
    link: link(updated),
  });
  // Everything came back: the order ends, with what is left (shipping) for the seller
  const all = updated.items.every((i) => (i.returnedQty || 0) >= i.qty);
  if (all) await completeOrder(updated, { by: "system" }).catch(() => {});
  return Order.findById(updated._id);
};

const setPart = (orderId, refundId, fields) =>
  Order.findOneAndUpdate(
    { _id: orderId, "partialRefunds._id": refundId },
    { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`partialRefunds.$.${k}`, v])) },
    { returnDocument: "after" }
  );

/** Send a partial refund through the provider when it can, otherwise queue it for an admin. */
export const executePartialRefund = async (order, refundId) => {
  const part = order.partialRefunds.id(refundId);
  if (!part || part.status === "succeeded") return order;
  const done = (fields) => setPart(order._id, refundId, { status: "succeeded", completedAt: new Date(), ...fields });
  if (part.provider === "mock") return done({ completedBy: "system" });
  if (part.provider === "stripe") {
    try {
      const payment = await Payment.findById(order.paymentId);
      const r = await stripe.refund(payment?.providerPaymentId, part.amount, part.key);
      if (r.status === "succeeded") return done({ providerRefundId: r.id, completedBy: "stripe" });
      if (["pending", "requires_action"].includes(r.status)) return setPart(order._id, refundId, { status: "pending", providerRefundId: r.id });
      throw new Error(`Stripe refund ${r.status}`);
    } catch (err) {
      await notifyAdmins({ title: "Stripe partial refund failed", message: `${order.title}: ${err.message}`, link: "/admin?tab=orders" });
      return setPart(order._id, refundId, { status: "failed", error: String(err.message).slice(0, 500) });
    }
  }
  await notifyAdmins({
    title: "Manual refund needed",
    message: `Refund ${part.amount} DZD (${part.provider}) for returned items of "${order.title}", then record it in the admin panel.`,
    link: "/admin?tab=orders",
  });
  return setPart(order._id, refundId, { status: "manual_required" });
};

/** Admin: record a manual partial refund, check a pending Stripe one, or retry. */
export const settlePartialRefund = async (order, refundId, { action, reference = "", by }) => {
  const part = order.partialRefunds.id(refundId);
  if (!part) throw createError(404, "Refund not found");
  if (part.status === "succeeded") throw createError(400, "This refund is already done.");
  if (action === "confirm") {
    if (!reference.trim()) throw createError(400, "Enter the refund reference (transfer or provider id).");
    const next = await setPart(order._id, refundId, { status: "succeeded", reference: reference.trim(), completedBy: by, completedAt: new Date() });
    notify(order.buyerId, { type: "order", title: "Refund sent", message: `${part.amount} DZD for returned items of "${order.title}" was refunded.`, link: link(order) });
    return next;
  }
  if (action === "check" && part.providerRefundId && part.provider === "stripe") {
    const r = await stripe.retrieveRefund(part.providerRefundId);
    if (r.status === "succeeded") return setPart(order._id, refundId, { status: "succeeded", completedBy: "stripe", completedAt: new Date() });
    if (["failed", "canceled"].includes(r.status)) return setPart(order._id, refundId, { status: "failed", error: `Stripe refund ${r.status}` });
    return order;
  }
  return executePartialRefund(order, refundId);
};

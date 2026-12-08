import crypto from "node:crypto";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import { roundMoney } from "../utils/helpers.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import { notify } from "./notify.js";
import { withTransaction } from "./db.js";
import { postEntry } from "./ledger.js";
import { syncTeamChat } from "./teamChat.js";
import { chargily, stripe, assertProvider, resultUrls } from "./payments/index.js";

export const calcFees = (price) => {
  const platformFee = roundMoney((Number(price) * env.PLATFORM_FEE_PERCENT) / 100);
  return { platformFee, sellerEarning: roundMoney(Number(price) - platformFee) };
};

export const newInvoiceNumber = () => {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `FS-${ymd}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

const orderLink = (order) => `/orders/${order._id}`;

/**
 * Create the Payment for a set of freshly created orders and start the provider flow.
 * Returns { payment, redirectUrl }.
 */
export const startPayment = async ({ buyerId, orders, provider, description, forProducts = false }) => {
  assertProvider(provider, { forProducts });
  const amount = roundMoney(orders.reduce((s, o) => s + o.price, 0));
  const payment = await Payment.create({
    buyerId,
    orderIds: orders.map((o) => String(o._id)),
    provider,
    amount,
    currency: env.CURRENCY,
  });
  await Order.updateMany({ _id: { $in: orders.map((o) => o._id) } }, { paymentId: String(payment._id) });

  const { successUrl, failureUrl } = resultUrls(payment);

  if (provider === "cod") {
    await activateOrders(payment, { cod: true });
    return { payment, redirectUrl: successUrl };
  }

  if (provider === "mock") {
    payment.checkoutUrl = `${env.FRONTEND_URL}/payment/mock?paymentId=${payment._id}`;
    await payment.save();
    return { payment, redirectUrl: payment.checkoutUrl };
  }

  try {
    const impl = provider === "chargily" ? chargily : stripe;
    const result = await impl.createCheckout({
      payment,
      description,
      successUrl,
      failureUrl,
      webhookUrl: `${env.API_PUBLIC_URL}/api/payments/webhook/chargily`,
      expiresAt: orders[0]?.reservedUntil,
    });
    Object.assign(payment, result);
    await payment.save();
    return { payment, redirectUrl: result.checkoutUrl };
  } catch (err) {
    payment.status = "failed";
    await payment.save();
    await cancelPendingOrders(payment.orderIds);
    throw createError(err.status || 502, `Could not start the payment: ${err.message}`);
  }
};

/** When an unpaid order stops holding its budget or stock. */
export const reservationEnd = () => new Date(Date.now() + env.RESERVATION_MINUTES * 60000);

/** Reserve stock for product lines; throws 400 when there isn't enough. Run inside a transaction. */
export const reserveStock = async (items, session = null) => {
  const done = [];
  for (const item of items) {
    const ok = await Product.findOneAndUpdate(
      { _id: item.productId, isActive: true, stock: { $gte: item.qty } },
      { $inc: { stock: -item.qty } },
      { new: true, session }
    );
    if (!ok) {
      if (!session) for (const d of done) await Product.updateOne({ _id: d.productId }, { $inc: { stock: d.qty } });
      const p = await Product.findById(item.productId).select("stock title").session(session);
      throw createError(400, `Only ${Math.max(0, p?.stock || 0)} left in stock for "${p?.title || item.title}".`);
    }
    done.push(item);
  }
};

const releaseStock = (order, session = null) =>
  Promise.all(
    (order.items || []).map((i) => Product.updateOne({ _id: i.productId }, { $inc: { stock: i.qty } }, { session }))
  );

/** Cancel unpaid orders (each one once) and give back the stock they reserved. */
export const cancelPendingOrders = async (orderIds, session = null) => {
  const cancelled = [];
  for (const id of orderIds) {
    const order = await Order.findOneAndUpdate(
      { _id: id, status: "pending_payment" },
      { status: "cancelled", cancelledAt: new Date() },
      { new: true, session }
    );
    if (!order) continue;
    if (order.type === "product") await releaseStock(order, session);
    cancelled.push(order);
  }
  return cancelled;
};

/**
 * A project is completed when every hired seat delivered: all its paid orders are completed and,
 * for a team, every role is filled.
 */
export const maybeCompleteProject = async (projectId) => {
  const project = await Project.findById(projectId);
  if (!project) return;
  const open = await Order.exists({ type: "project", projectId: String(projectId), status: { $in: ["active", "delivered", "disputed"] } });
  const unfilled =
    (project.isTeam ? project.roles.some((r) => !r.freelancerId) : !project.hiredFreelancerId) ||
    (project.supervisor?.enabled && !project.supervisor?.userId);
  if (!open && !unfilled && project.status !== "completed") {
    project.status = "completed";
    await project.save();
  }
};

/** A refunded hire frees its seat again so the client can hire someone else. */
const releaseSeat = async (order) => {
  const project = await Project.findById(order.projectId);
  if (!project) return;
  const id = String(order._id);
  if (project.supervisor?.orderId === id) {
    project.supervisor.userId = null;
    project.supervisor.orderId = null;
  }
  for (const r of project.roles) {
    if (r.orderId === id) {
      r.freelancerId = null;
      r.orderId = null;
    }
  }
  if (!project.isTeam && project.hiredFreelancerId === order.sellerId) project.hiredFreelancerId = null;
  const stillActive = await Order.exists({ type: "project", projectId: String(project._id), status: { $in: ["active", "delivered", "disputed", "completed"] } });
  project.status = stillActive ? "in_progress" : "open";
  await project.save();
  await syncTeamChat(project);
};

/** Side effects that happen once an order is paid (or accepted as cash on delivery). */
const applyOrderStart = async (order) => {
  if (order.type === "product") {
    // stock was reserved at checkout; only count the sale
    for (const item of order.items) await Product.updateOne({ _id: item.productId }, { $inc: { sales: item.qty } });
  }
  if (order.type === "project" && order.proposalId) {
    const proposal = await Proposal.findByIdAndUpdate(
      order.proposalId,
      { status: "accepted", orderId: String(order._id) },
      { new: true }
    );
    const project = await Project.findById(order.projectId);
    if (!project || !proposal) return;

    // Fill the seat this proposal was for: supervisor, a team role, or the single freelancer
    let competitors = { kind: proposal.kind };
    if (proposal.kind === "supervisor") {
      project.supervisor.userId = order.sellerId;
      project.supervisor.orderId = String(order._id);
    } else if (project.isTeam && proposal.roleId) {
      const role = project.roles.id(proposal.roleId);
      if (role) {
        role.freelancerId = order.sellerId;
        role.orderId = String(order._id);
      }
      competitors = { kind: "work", roleId: proposal.roleId };
    } else {
      project.hiredFreelancerId = order.sellerId;
    }
    project.status = "in_progress";
    await project.save();

    // Other pending proposals for the same seat are declined
    const others = await Proposal.find({
      projectId: order.projectId,
      _id: { $ne: order.proposalId },
      status: "pending",
      ...competitors,
    });
    for (const p of others) {
      p.status = "rejected";
      await p.save();
      notify(p.sellerId, {
        type: "proposal",
        title: "Proposal not selected",
        message: `The client hired someone else for "${order.title}".`,
        link: `/project/${order.projectId}`,
      });
    }
    // A freelancer hired for one role can't be hired for another
    if (project.isTeam && proposal.kind === "work") {
      await Proposal.updateMany(
        { projectId: order.projectId, sellerId: order.sellerId, kind: "work", status: "pending" },
        { status: "withdrawn" }
      );
    }
    await syncTeamChat(project);
    notify(proposal.sellerId, {
      type: "proposal",
      title: "You're hired! 🎉",
      message: `Your proposal for "${order.title}" was accepted and funded.`,
      link: orderLink(order),
    });
  }
};

/**
 * Mark the orders of a payment as active. Each order is claimed with a conditional update, so a
 * repeated webhook can't start an order twice. Orders that were cancelled before the money arrived
 * are not revived: the payment is flagged for refund instead.
 */
const activateOrders = async (payment, { cod = false } = {}) => {
  const activated = [];
  const late = [];
  for (const id of payment.orderIds) {
    const current = await Order.findById(id);
    if (!current) continue;
    const days = current.tier?.deliveryDays || (current.type === "product" ? 5 : 7);
    const order = await Order.findOneAndUpdate(
      { _id: id, status: "pending_payment" },
      {
        $set: {
          status: "active",
          paymentStatus: cod ? "cod_pending" : "held",
          ...(cod ? {} : { paidAt: new Date() }),
          dueDate: new Date(Date.now() + days * 86400000),
          invoiceNumber: current.invoiceNumber || newInvoiceNumber(),
        },
        $unset: { reservedUntil: 1 },
      },
      { new: true }
    );
    if (order) {
      activated.push(order);
      continue;
    }
    if (!cod && current.status === "cancelled" && current.paymentStatus === "unpaid") late.push(current);
  }

  for (const order of activated) {
    await applyOrderStart(order);
    notify(order.sellerId, {
      type: "order",
      title: cod ? "New cash-on-delivery order" : "New paid order",
      message: `${order.title} — ${order.price} DZD`,
      link: orderLink(order),
    });
    notify(order.buyerId, {
      type: "payment",
      title: cod ? "Order placed" : "Payment received",
      message: cod
        ? `Your order "${order.title}" was placed. Pay on delivery.`
        : `Your payment for "${order.title}" is held safely until you confirm delivery.`,
      link: orderLink(order),
    });
  }

  if (late.length) await flagLatePayment(payment, late);
  return activated;
};

/** Money arrived for orders that no longer exist: record it and queue a refund for an admin. */
const flagLatePayment = async (payment, orders) => {
  await Payment.updateOne({ _id: payment._id }, { needsRefund: true });
  for (const o of orders) {
    await Order.updateOne(
      { _id: o._id, paymentStatus: "unpaid" },
      {
        paymentStatus: "refund_pending",
        paidAt: new Date(),
        refund: {
          status: "requested",
          amount: o.price,
          provider: payment.provider,
          reason: "Payment arrived after the order was cancelled",
          requestedBy: "system",
          requestedAt: new Date(),
        },
      }
    );
  }
  await notifyAdmins({
    title: "Late payment needs a refund",
    message: `${payment.amount} DZD was paid (${payment.provider}) for cancelled orders. Refund the buyer.`,
    link: "/admin?tab=orders&status=refund_pending",
  });
  notify(payment.buyerId, {
    type: "payment",
    title: "Your payment will be refunded",
    message: "Your payment arrived after the order was cancelled. We will refund it.",
    link: "/orders",
  });
};

const notifyAdmins = async (n) => {
  const admins = await User.find({ role: "admin" }).select("_id");
  admins.forEach((a) => notify(a._id, { type: "system", ...n }));
};

/** Check what the provider reports against what we asked for. Returns a reason when they differ. */
export const paymentMismatch = (payment, { amount, currency, providerRef } = {}) => {
  if (providerRef && payment.providerRef && providerRef !== payment.providerRef) return `reference ${providerRef} ≠ ${payment.providerRef}`;
  if (amount !== undefined && amount !== null && payment.chargedAmount !== undefined && Number(amount) !== Number(payment.chargedAmount)) {
    return `amount ${amount} ≠ ${payment.chargedAmount}`;
  }
  if (currency && payment.chargedCurrency && String(currency).toUpperCase() !== String(payment.chargedCurrency).toUpperCase()) {
    return `currency ${currency} ≠ ${payment.chargedCurrency}`;
  }
  return null;
};

/** Hold a payment for an admin instead of activating anything. */
export const markPaymentReview = async (paymentId, reason) => {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { status: "review", reviewReason: reason },
    { new: true }
  );
  if (payment) {
    await notifyAdmins({ title: "Payment needs review", message: `Payment ${paymentId}: ${reason}`, link: "/admin?tab=payments&status=review" });
  }
  return payment || Payment.findById(paymentId);
};

/**
 * Mark a payment as paid (webhook, status check or test payment). Idempotent and race-safe.
 * A payment we had already closed (expired/canceled/failed) that the provider still reports as
 * paid is recorded as paid and flagged for refund.
 */
export const markPaymentPaid = async (paymentId, extra = {}, { fromProvider = false } = {}) => {
  let payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { status: "paid", paidAt: new Date(), ...extra },
    { new: true }
  );
  if (!payment && fromProvider) {
    payment = await Payment.findOneAndUpdate(
      { _id: paymentId, status: { $in: ["expired", "canceled", "failed"] } },
      { status: "paid", paidAt: new Date(), ...extra },
      { new: true }
    );
  }
  if (!payment) return Payment.findById(paymentId); // already processed
  await activateOrders(payment);
  return Payment.findById(paymentId);
};

export const markPaymentFailed = async (paymentId, status = "failed") => {
  const payment = await Payment.findOneAndUpdate({ _id: paymentId, status: "pending" }, { status }, { new: true });
  if (!payment) return Payment.findById(paymentId);
  await cancelPendingOrders(payment.orderIds);
  return payment;
};

const providerImpl = (payment) => (payment.provider === "chargily" ? chargily : payment.provider === "stripe" ? stripe : null);

/**
 * Close a pending checkout so it can't be paid any more, then cancel its orders.
 * If the provider can't close it (for example it was paid a moment ago) we re-check its status and
 * refuse rather than leave a payable checkout behind.
 */
export const closePayment = async (payment, status = "canceled") => {
  if (payment.status !== "pending") return payment;
  const impl = providerImpl(payment);
  if (impl && payment.providerRef) {
    try {
      await impl.expireCheckout(payment.providerRef);
    } catch (err) {
      const synced = await syncPayment(payment).catch(() => payment);
      if (synced.status !== "pending") return synced;
      throw createError(409, `The earlier payment couldn't be closed (${err.message}). Try again in a minute.`);
    }
  }
  return markPaymentFailed(payment._id, status);
};

/** Close unpaid orders whose reservation ran out, so their budget and stock are free again. */
export const expireStalePayments = async () => {
  const stale = await Order.find({ status: "pending_payment", reservedUntil: { $lte: new Date() } }).select("paymentId").lean();
  const paymentIds = [...new Set(stale.map((o) => o.paymentId).filter(Boolean))];
  let closed = 0;
  for (const id of paymentIds) {
    const payment = await Payment.findById(id);
    if (!payment) continue;
    try {
      const result = await closePayment(payment, "expired");
      if (result.status !== "pending") closed += 1;
    } catch (err) {
      console.warn("[payments] could not expire payment", id, err.message);
    }
  }
  // orders whose payment never started
  const orphans = stale.filter((o) => !o.paymentId).map((o) => o._id);
  if (orphans.length) closed += (await cancelPendingOrders(orphans)).length;
  return closed;
};

/** Ask the provider for the latest status of a pending payment and apply it. */
export const syncPayment = async (payment) => {
  if (payment.status !== "pending" || !payment.providerRef) return payment;
  const impl = payment.provider === "chargily" ? chargily : payment.provider === "stripe" ? stripe : null;
  if (!impl) return payment;
  const { status, providerPaymentId, amount, currency } = await impl.fetchStatus(payment.providerRef);
  if (status === "paid") {
    const mismatch = paymentMismatch(payment, { amount, currency });
    if (mismatch) return markPaymentReview(payment._id, mismatch);
    return markPaymentPaid(payment._id, providerPaymentId ? { providerPaymentId } : {}, { fromProvider: true });
  }
  if (["failed", "canceled", "expired"].includes(status)) return markPaymentFailed(payment._id, status);
  return payment;
};

export const creditWallet = (userId, amount, { type, key, orderId, withdrawalId, description }, session = null) =>
  postEntry({ userId, amount, type, key, orderId, withdrawalId, description }, session);

const OPEN = ["active", "delivered", "disputed"];

const resolveDispute = (order, resolution, by) => {
  if (order.dispute?.openedAt && !order.dispute.resolvedAt) {
    order.dispute.resolution = resolution;
    order.dispute.resolvedAt = new Date();
    order.dispute.resolvedBy = by;
  }
};

/**
 * Buyer confirms delivery (or admin releases a dispute): release escrow to the seller.
 * The status change and the ledger credit happen in one transaction, and the order is claimed with
 * a conditional update, so concurrent requests credit the seller exactly once.
 */
export const completeOrder = async (order, { by = "buyer" } = {}) => {
  const done = await withTransaction(async (session) => {
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, status: { $in: OPEN } },
      { $set: { status: "completed", isCompleted: true, completedAt: new Date(), progress: 100 } },
      { new: true, session }
    );
    if (!claimed) return null;
    resolveDispute(claimed, "released_to_seller", by);
    if (claimed.paymentStatus === "held") {
      claimed.paymentStatus = "released";
      await creditWallet(
        claimed.sellerId,
        claimed.sellerEarning,
        { type: "earning", key: `earning:${claimed._id}`, orderId: String(claimed._id), description: `Earning for "${claimed.title}"` },
        session
      );
    } else if (claimed.paymentStatus === "cod_pending") {
      claimed.paymentStatus = "cod_collected";
    }
    await claimed.save({ session });
    return claimed;
  });
  if (!done) {
    const now = await Order.findById(order._id).select("status");
    throw createError(400, `An order that is ${now?.status || order.status} cannot be completed.`);
  }

  if (done.type === "gig" && done.gigId) await Gig.updateOne({ _id: done.gigId }, { $inc: { sales: 1 } });
  if (done.type === "project" && done.projectId) await maybeCompleteProject(done.projectId);

  notify(done.sellerId, {
    type: "order",
    title: "Order completed",
    message:
      done.paymentStatus === "released"
        ? `${done.sellerEarning} DZD for "${done.title}" was added to your balance.`
        : `"${done.title}" was marked as completed.`,
    link: orderLink(done),
  });
  if (by !== "buyer") {
    notify(done.buyerId, {
      type: "order",
      title: "Order completed",
      message: `"${done.title}" was completed and the payment was released to the seller.`,
      link: orderLink(done),
    });
  }
  return done;
};

/**
 * Refund the buyer (admin dispute resolution or seller cancellation).
 * Unpaid / cash-on-delivery orders are simply cancelled. For paid orders the decision and the
 * money are tracked separately: the order goes to refund_pending and only becomes refunded once
 * the provider confirms the refund or an admin records a manual one.
 */
export const refundOrder = async (order, { by = "admin", reason = "" } = {}) => {
  const decided = await withTransaction(async (session) => {
    const cur = await Order.findOne({ _id: order._id, status: { $in: OPEN } }).session(session);
    if (!cur) return null;
    const wasHeld = cur.paymentStatus === "held";
    const update = wasHeld
      ? {
          status: "refund_pending",
          paymentStatus: "refund_pending",
          cancelledAt: new Date(),
          refund: { status: "requested", amount: cur.price, provider: cur.paymentMethod, reason, requestedBy: by, requestedAt: new Date() },
        }
      : { status: "cancelled", cancelledAt: new Date() };
    // optimistic lock: only if nobody changed the order since we read it
    const claimed = await Order.findOneAndUpdate(
      { _id: cur._id, status: cur.status, paymentStatus: cur.paymentStatus },
      { $set: update },
      { new: true, session }
    );
    if (!claimed) throw createError(409, "This order changed at the same time. Reload and try again.");
    resolveDispute(claimed, "refunded_to_buyer", by);
    await claimed.save({ session });
    if (claimed.type === "product") {
      for (const item of claimed.items) {
        await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.qty, sales: -item.qty } }, { session });
      }
    }
    return claimed;
  });
  if (!decided) {
    const now = await Order.findById(order._id).select("status");
    throw createError(400, `An order that is ${now?.status || order.status} cannot be refunded.`);
  }
  if (decided.type === "project" && decided.projectId) await releaseSeat(decided);

  const result = decided.status === "refund_pending" ? await executeRefund(decided) : decided;
  const refunded = result.status === "refunded";
  const waiting = result.status === "refund_pending";
  notify(result.buyerId, {
    type: "order",
    title: waiting ? "Refund on its way" : refunded ? "Order refunded" : "Order cancelled",
    message: refunded
      ? `${result.price} DZD for "${result.title}" was refunded. ${reason}`.trim()
      : waiting
        ? `You will be refunded ${result.price} DZD for "${result.title}". ${reason}`.trim()
        : `"${result.title}" was cancelled. ${reason}`.trim(),
    link: orderLink(result),
  });
  notify(result.sellerId, {
    type: "order",
    title: result.status === "cancelled" ? "Order cancelled" : "Order refunded",
    message: `"${result.title}" was ${result.status === "cancelled" ? "cancelled" : "refunded to the buyer"}. ${reason}`.trim(),
    link: orderLink(result),
  });
  return result;
};

const finishRefund = (orderId, set) =>
  Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: "refund_pending" },
    {
      $set: {
        ...(set.succeeded ? { paymentStatus: "refunded", "refund.completedAt": new Date() } : {}),
        ...Object.fromEntries(Object.entries(set.fields || {}).map(([k, v]) => [`refund.${k}`, v])),
      },
    },
    { new: true }
  ).then(async (o) => {
    // a cancelled order that was paid late keeps its status; a refund_pending order becomes refunded
    if (o && set.succeeded && o.status === "refund_pending") {
      return Order.findOneAndUpdate({ _id: o._id, status: "refund_pending" }, { status: "refunded" }, { new: true });
    }
    return o;
  });

/**
 * Send the money back through the provider when it can, otherwise queue it for an admin.
 * - test payments: nothing to move, refunded at once
 * - Stripe: refund API with an idempotency key; failures stay pending with the error
 * - Chargily: no refund API, so an admin refunds outside the platform and records it
 */
export const executeRefund = async (order) => {
  const provider = order.refund?.provider || order.paymentMethod;
  if (provider === "mock") {
    return finishRefund(order._id, { succeeded: true, fields: { status: "succeeded", completedBy: "system" } });
  }
  if (provider === "stripe") {
    try {
      const payment = await Payment.findById(order.paymentId);
      const whole = payment && payment.orderIds.length === 1;
      const r = await stripe.refund(payment?.providerPaymentId, whole ? undefined : order.price, `refund-${order._id}`);
      if (r.status === "succeeded") {
        if (whole) await Payment.updateOne({ _id: payment._id }, { status: "refunded" });
        return finishRefund(order._id, { succeeded: true, fields: { status: "succeeded", providerRefundId: r.id, completedBy: "stripe" } });
      }
      if (["pending", "requires_action"].includes(r.status)) {
        return finishRefund(order._id, { fields: { status: "pending", providerRefundId: r.id } });
      }
      throw new Error(`Stripe refund ${r.status}`);
    } catch (err) {
      await notifyAdmins({ title: "Stripe refund failed", message: `${order.title}: ${err.message}`, link: "/admin?tab=orders&status=refund_pending" });
      return finishRefund(order._id, { fields: { status: "failed", error: String(err.message).slice(0, 500) } });
    }
  }
  await notifyAdmins({
    title: "Manual refund needed",
    message: `Refund ${order.price} DZD (${provider}) for "${order.title}", then record it in the admin panel.`,
    link: "/admin?tab=orders&status=refund_pending",
  });
  return finishRefund(order._id, { fields: { status: "manual_required" } });
};

/** Admin: retry a provider refund, check a pending Stripe refund, or record a manual refund. */
export const settleRefund = async (order, { action, reference = "", note = "", by }) => {
  if (order.paymentStatus !== "refund_pending") throw createError(400, "This order has no refund waiting.");
  if (action === "confirm") {
    if (!reference.trim()) throw createError(400, "Enter the refund reference (transfer or provider id).");
    const done = await finishRefund(order._id, {
      succeeded: true,
      fields: { status: "succeeded", reference: reference.trim(), completedBy: by, ...(note ? { reason: note } : {}) },
    });
    const payment = order.paymentId && (await Payment.findById(order.paymentId));
    if (payment?.needsRefund) {
      const open = await Order.exists({ _id: { $in: payment.orderIds }, paymentStatus: "refund_pending" });
      if (!open) await Payment.updateOne({ _id: payment._id }, { needsRefund: false });
    }
    notify(order.buyerId, { type: "order", title: "Refund sent", message: `${order.price} DZD for "${order.title}" was refunded.`, link: orderLink(order) });
    return done;
  }
  if (action === "check" && order.refund?.providerRefundId && (order.refund.provider || order.paymentMethod) === "stripe") {
    const r = await stripe.retrieveRefund(order.refund.providerRefundId);
    if (r.status === "succeeded") return finishRefund(order._id, { succeeded: true, fields: { status: "succeeded", completedBy: "stripe" } });
    if (["failed", "canceled"].includes(r.status)) return finishRefund(order._id, { fields: { status: "failed", error: `Stripe refund ${r.status}` } });
    return order;
  }
  return executeRefund(order); // retry
};

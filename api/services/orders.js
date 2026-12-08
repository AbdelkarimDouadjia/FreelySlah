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
import Transaction from "../models/transaction.model.js";
import { notify } from "./notify.js";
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
    });
    Object.assign(payment, result);
    await payment.save();
    return { payment, redirectUrl: result.checkoutUrl };
  } catch (err) {
    payment.status = "failed";
    await payment.save();
    await Order.updateMany(
      { _id: { $in: payment.orderIds }, status: "pending_payment" },
      { status: "cancelled", cancelledAt: new Date() }
    );
    throw createError(err.status || 502, `Could not start the payment: ${err.message}`);
  }
};

/**
 * A project is completed when every hired seat delivered: all its paid orders are completed and,
 * for a team, every role is filled.
 */
const maybeCompleteProject = async (projectId) => {
  const project = await Project.findById(projectId);
  if (!project) return;
  const open = await Order.exists({ type: "project", projectId: String(projectId), status: { $in: ["active", "delivered", "disputed"] } });
  const unfilled = project.isTeam ? project.roles.some((r) => !r.freelancerId) : !project.hiredFreelancerId;
  if (!open && !unfilled) {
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
    for (const item of order.items) {
      await Product.updateOne({ _id: item.productId }, { $inc: { stock: -item.qty, sales: item.qty } });
      await Product.updateOne({ _id: item.productId, stock: { $lt: 0 } }, { stock: 0 });
    }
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

/** Mark orders of a payment as active. Idempotent. */
const activateOrders = async (payment, { cod = false } = {}) => {
  const orders = await Order.find({ _id: { $in: payment.orderIds }, status: "pending_payment" });
  for (const order of orders) {
    const days = order.tier?.deliveryDays || (order.type === "product" ? 5 : 7);
    order.status = "active";
    order.paymentStatus = cod ? "cod_pending" : "held";
    order.paidAt = cod ? undefined : new Date();
    order.dueDate = new Date(Date.now() + days * 86400000);
    order.invoiceNumber = order.invoiceNumber || newInvoiceNumber();
    await order.save();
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
  return orders;
};

/** Mark a payment as paid (webhook, verify or mock). Idempotent and race-safe. */
export const markPaymentPaid = async (paymentId, extra = {}) => {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { status: "paid", paidAt: new Date(), ...extra },
    { new: true }
  );
  if (!payment) return Payment.findById(paymentId); // already processed
  await activateOrders(payment);
  return payment;
};

export const markPaymentFailed = async (paymentId, status = "failed") => {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { status },
    { new: true }
  );
  if (!payment) return Payment.findById(paymentId);
  await Order.updateMany(
    { _id: { $in: payment.orderIds }, status: "pending_payment" },
    { status: "cancelled", cancelledAt: new Date() }
  );
  return payment;
};

/** Ask the provider for the latest status of a pending payment and apply it. */
export const syncPayment = async (payment) => {
  if (payment.status !== "pending" || !payment.providerRef) return payment;
  const impl = payment.provider === "chargily" ? chargily : payment.provider === "stripe" ? stripe : null;
  if (!impl) return payment;
  const { status, providerPaymentId } = await impl.fetchStatus(payment.providerRef);
  if (status === "paid") return markPaymentPaid(payment._id, providerPaymentId ? { providerPaymentId } : {});
  if (["failed", "canceled", "expired"].includes(status)) return markPaymentFailed(payment._id, status);
  return payment;
};

const credit = async (userId, amount, { type, orderId, withdrawalId, description }) => {
  const user = await User.findByIdAndUpdate(
    userId,
    { $inc: { balance: amount, ...(type === "earning" ? { totalEarned: amount } : {}) } },
    { new: true }
  );
  await Transaction.create({
    userId: String(userId),
    type,
    amount,
    orderId,
    withdrawalId,
    description,
    balanceAfter: user?.balance,
  });
  return user;
};
export { credit as creditWallet };

/** Buyer confirms delivery (or admin releases a dispute): release escrow to the seller. */
export const completeOrder = async (order, { by = "buyer" } = {}) => {
  if (!["active", "delivered", "disputed"].includes(order.status)) {
    throw createError(400, `An order that is ${order.status} cannot be completed.`);
  }
  order.status = "completed";
  order.isCompleted = true;
  order.completedAt = new Date();
  order.progress = 100;
  if (order.dispute?.openedAt && !order.dispute.resolvedAt) {
    order.dispute.resolution = "released_to_seller";
    order.dispute.resolvedAt = new Date();
    order.dispute.resolvedBy = by;
  }

  if (order.paymentStatus === "held") {
    order.paymentStatus = "released";
    await credit(order.sellerId, order.sellerEarning, {
      type: "earning",
      orderId: String(order._id),
      description: `Earning for "${order.title}"`,
    });
  } else if (order.paymentStatus === "cod_pending") {
    order.paymentStatus = "cod_collected";
  }
  await order.save();

  if (order.type === "gig" && order.gigId) await Gig.updateOne({ _id: order.gigId }, { $inc: { sales: 1 } });
  if (order.type === "project" && order.projectId) await maybeCompleteProject(order.projectId);

  notify(order.sellerId, {
    type: "order",
    title: "Order completed",
    message:
      order.paymentStatus === "released"
        ? `${order.sellerEarning} DZD for "${order.title}" was added to your balance.`
        : `"${order.title}" was marked as completed.`,
    link: orderLink(order),
  });
  if (by !== "buyer") {
    notify(order.buyerId, {
      type: "order",
      title: "Order completed",
      message: `"${order.title}" was completed and the payment was released to the seller.`,
      link: orderLink(order),
    });
  }
  return order;
};

/** Refund the buyer (admin dispute resolution or seller cancellation). */
export const refundOrder = async (order, { by = "admin", reason = "" } = {}) => {
  if (["completed", "refunded", "cancelled"].includes(order.status)) {
    throw createError(400, `An order that is ${order.status} cannot be refunded.`);
  }
  const wasHeld = order.paymentStatus === "held";
  order.status = wasHeld ? "refunded" : "cancelled";
  order.paymentStatus = wasHeld ? "refunded" : order.paymentStatus;
  order.cancelledAt = new Date();
  if (order.dispute?.openedAt && !order.dispute.resolvedAt) {
    order.dispute.resolution = "refunded_to_buyer";
    order.dispute.resolvedAt = new Date();
    order.dispute.resolvedBy = by;
  }
  await order.save();

  if (order.type === "product") {
    for (const item of order.items) {
      await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.qty, sales: -item.qty } });
    }
  }
  if (order.type === "project" && order.projectId) await releaseSeat(order);

  // Automatic refund for Stripe when the payment covered only this order
  if (wasHeld && order.paymentMethod === "stripe" && order.paymentId) {
    try {
      const payment = await Payment.findById(order.paymentId);
      if (payment?.providerPaymentId) {
        await stripe.refund(payment.providerPaymentId, payment.orderIds.length > 1 ? order.price : undefined);
        if (payment.orderIds.length === 1) await Payment.updateOne({ _id: payment._id }, { status: "refunded" });
      }
    } catch (err) {
      console.error("[refund] stripe refund failed, refund manually:", err.message);
    }
  }

  notify(order.buyerId, {
    type: "order",
    title: wasHeld ? "Order refunded" : "Order cancelled",
    message: wasHeld
      ? `You will be refunded ${order.price} DZD for "${order.title}". ${reason}`.trim()
      : `"${order.title}" was cancelled. ${reason}`.trim(),
    link: orderLink(order),
  });
  notify(order.sellerId, {
    type: "order",
    title: wasHeld ? "Order refunded" : "Order cancelled",
    message: `"${order.title}" was ${wasHeld ? "refunded to the buyer" : "cancelled"}. ${reason}`.trim(),
    link: orderLink(order),
  });
  return order;
};

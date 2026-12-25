import crypto from "node:crypto";
import { Task } from "../models/workspace.model.js";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import { roundMoney } from "../utils/helpers.js";
import Order, { OPEN_RETURN } from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import { notify, notifyAdmins } from "./notify.js";
import { withTransaction } from "./db.js";
import { postEntry } from "./ledger.js";
import { syncTeamChat } from "./teamChat.js";
import Contract from "../models/contract.model.js";
import { onMemberLeft } from "./workspace.js";
import { contractUse, hasOpenContracts, onMilestoneOrderCancelled, onMilestoneOrderRefunded, settleContract } from "./contractHooks.js";
import { chargily, stripe, assertProvider, resultUrls } from "./payments/index.js";
import { reserveCapacity } from "./availability.js";
import { onQuotePaid, startVisit } from "./bookingHooks.js";
import { putBackStock, stockLeft, takeStock } from "./stock.js";
import { agentAtWork, roleIsOpen } from "./agents/seats.js";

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
    await activateCod(payment);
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
    if (!(await takeStock(item, session))) {
      if (!session) for (const d of done) await putBackStock(d);
      const { left, title } = await stockLeft(item, session);
      throw createError(400, `Only ${left} left in stock for "${title || item.title}".`);
    }
    done.push(item);
  }
};

const releaseStock = async (order, session = null) => {
  for (const i of order.items || []) await putBackStock(i, session);
};

/**
 * Cancel unpaid orders and give back the stock they reserved. Each order's cancellation and its
 * stock return are one transaction, so a crash can't leave a cancelled order with stock still held.
 * Pass a session to join an outer transaction instead.
 */
export const cancelPendingOrders = async (orderIds, session = null) => {
  const cancelOne = async (id, s) => {
    const order = await Order.findOneAndUpdate(
      { _id: id, status: "pending_payment" },
      { status: "cancelled", cancelledAt: new Date() },
      { returnDocument: "after", session: s }
    );
    if (order?.type === "product") await releaseStock(order, s);
    if (order?.contractId) await onMilestoneOrderCancelled(order, s);
    return order;
  };
  const cancelled = [];
  for (const id of orderIds) {
    const order = session ? await cancelOne(id, session) : await withTransaction((s) => cancelOne(id, s));
    if (order) cancelled.push(order);
  }
  return cancelled;
};

/**
 * A project is completed when every hired seat delivered: all its paid orders are completed and,
 * for a team, every role is filled (a role held by an agent needs a result the client accepted).
 */
export const maybeCompleteProject = async (projectId) => {
  const project = await Project.findById(projectId);
  if (!project) return;
  // A refund still on its way back is open money: the project completes once it has arrived
  const open =
    (await Order.exists({
      type: "project",
      projectId: String(projectId),
      $or: [{ status: { $in: ["active", "delivered", "disputed", "refund_pending"] } }, { paymentStatus: "refund_pending" }],
    })) || (await hasOpenContracts(projectId));
  const accepted = !!project.acceptance?.at;
  const unfilled =
    !accepted &&
    ((project.isTeam ? project.roles.some((r) => roleIsOpen(r) || agentAtWork(r)) : !project.hiredFreelancerId) ||
      (project.supervisor?.enabled && !project.supervisor?.userId));
  // A project whose work is tracked in the workspace is complete only once the client signed it
  // off: paid-out orders alone don't mean the work was accepted.
  const awaitingSignOff = !accepted && (await Task.exists({ projectId: String(projectId), status: { $ne: "cancelled" } }));
  if (!open && !unfilled && !awaitingSignOff && project.status !== "completed") {
    project.status = "completed";
    await project.save();
  }
};

/** A refunded hire frees its seat again so the client can hire someone else. DB only. */
const releaseSeat = async (order, session = null) => {
  const project = await Project.findById(order.projectId).session(session);
  if (!project) return null;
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
  const stillActive = await Order.exists({
    type: "project",
    projectId: String(project._id),
    status: { $in: ["active", "delivered", "disputed", "completed"] },
  }).session(session);
  project.status = stillActive ? "in_progress" : "open";
  await project.save({ session });
  return project;
};

const COMMITTED = ["active", "delivered", "completed", "disputed"];

/** Which seat a project order fills (older orders have no `seat`: derive it from the proposal). */
const seatOf = (order, proposal) =>
  order.seat?.kind ? order.seat : { kind: proposal?.kind || "work", roleId: proposal?.roleId || null };

/**
 * Start a paid project hire inside the activation transaction: fill the seat and accept the
 * proposal, but only if the seat is still free and the hire still fits the budget and the role's
 * budget. The project document is locked (hireSeq) for the rest of the transaction, so two payments
 * racing for one project are applied one after the other. Returns a reason when the hire can't start.
 */
const startProjectHire = async (order, session, effects) => {
  const project = await Project.findOneAndUpdate({ _id: order.projectId }, { $inc: { hireSeq: 1, workRev: 1 } }, { returnDocument: "after", session });
  if (!project) return "the project no longer exists";

  // Milestone funding: only the first payment of a contract starts the hire
  let contract = null;
  if (order.contractId) {
    contract = await Contract.findById(order.contractId).session(session);
    if (!contract) return "the contract no longer exists";
    const m = contract.milestones.id(order.milestoneId);
    if (!m || m.cancelled) return "this milestone was cancelled";
    if (String(m.orderId) !== String(order._id)) return "this milestone was funded by another payment";
    if (contract.status === "active") {
      effects.push(() =>
        notify(contract.freelancerId, {
          type: "order",
          title: "Milestone funded",
          message: `"${m.title}" (${order.price} DZD) is funded. You can start working on it.`,
          link: orderLink(order),
        })
      );
      return null;
    }
    if (contract.status !== "pending") return `the contract is ${contract.status}`;
  }
  // What this hire commits: the whole agreed contract, or the single order
  const hirePrice = contract ? contract.amount : order.price;

  const proposal = order.proposalId ? await Proposal.findById(order.proposalId).session(session) : null;
  const seat = seatOf(order, proposal);
  const role = seat.kind === "work" && project.isTeam ? project.roles.id(seat.roleId) : null;

  if (seat.kind === "supervisor") {
    if (!project.supervisor?.enabled) return "the project no longer has a supervisor seat";
    if (project.supervisor.userId) return "the supervisor seat was already filled";
  } else if (project.isTeam) {
    if (!role) return "the role no longer exists";
    if (role.freelancerId || role.agent) return `the ${role.title} role was already filled`;
    if (role.budget && hirePrice > role.budget) return `the ${role.title} role budget is ${role.budget} DZD`;
  } else if (project.hiredFreelancerId) {
    return "a freelancer was already hired";
  }
  if (project.budget) {
    const others = await Order.find({
      type: "project",
      projectId: String(project._id),
      status: { $in: COMMITTED },
      _id: { $ne: order._id },
      contractId: null,
    })
      .select("price")
      .session(session)
      .lean();
    const contracts = await contractUse(project._id, session, { excludeContractId: contract?._id });
    const committed = others.reduce((sum, o) => sum + o.price, 0) + contracts.committed;
    const supervisorHeld = project.supervisor?.enabled && !project.supervisor.userId && seat.kind !== "supervisor" ? project.supervisorFee || 0 : 0;
    if (committed + supervisorHeld + hirePrice > project.budget) {
      return `the project budget (${project.budget} DZD) is already committed`;
    }
  }
  // The freelancer's time was held for this hire until the reservation ended. A payment that comes
  // later finds it only if nobody else took it meanwhile (same rule as the budget above).
  if (order.reservedUntil && order.reservedUntil <= new Date()) {
    try {
      await reserveCapacity(order.sellerId, contract?.plan?.start ? contract.plan : order.plan, {
        session,
        exclude: { orderId: order._id, contractId: contract?._id },
      });
    } catch (err) {
      if (err.status === 409) return "the freelancer's time was taken by another hire after this reservation expired";
      throw err;
    }
  }

  if (seat.kind === "supervisor") {
    project.supervisor.userId = order.sellerId;
    project.supervisor.orderId = String(order._id);
  } else if (role) {
    role.freelancerId = order.sellerId;
    role.orderId = String(order._id);
  } else {
    project.hiredFreelancerId = order.sellerId;
  }
  project.status = "in_progress";
  await project.save({ session });
  if (contract) {
    contract.status = "active";
    contract.startedAt = new Date();
    contract.rev += 1;
    await contract.save({ session });
  }

  if (proposal) {
    proposal.status = "accepted";
    proposal.orderId = String(order._id);
    await proposal.save({ session });
    // other pending proposals for the same seat are declined
    const competitors = await Proposal.find({
      projectId: order.projectId,
      _id: { $ne: proposal._id },
      status: "pending",
      kind: seat.kind,
      ...(role ? { roleId: String(role._id) } : {}),
    }).session(session);
    for (const p of competitors) {
      p.status = "rejected";
      await p.save({ session });
      effects.push(() =>
        notify(p.sellerId, {
          type: "proposal",
          title: "Proposal not selected",
          message: `The client hired someone else for "${order.title}".`,
          link: `/project/${order.projectId}`,
        })
      );
    }
    // a freelancer hired for one role can't be hired for another
    if (project.isTeam && seat.kind === "work") {
      await Proposal.updateMany(
        { projectId: order.projectId, sellerId: order.sellerId, kind: "work", status: "pending" },
        { status: "withdrawn" },
        { session }
      );
    }
    effects.push(() =>
      notify(proposal.sellerId, {
        type: "proposal",
        title: "You're hired! 🎉",
        message: `Your proposal for "${order.title}" was accepted and funded.`,
        link: orderLink(order),
      })
    );
  }
  effects.push(() => syncTeamChat(project));
  return null;
};

/** Paid money that can't start any work: keep the record and queue a refund. DB only. */
const queueRefund = (orderId, { provider, price, reason }, session) =>
  Order.updateOne(
    { _id: orderId, paymentStatus: "unpaid" },
    {
      status: "cancelled",
      cancelledAt: new Date(),
      paymentStatus: "refund_pending",
      paidAt: new Date(),
      refund: { status: "requested", amount: price, provider, reason, requestedBy: "system", requestedAt: new Date() },
    },
    { session }
  );

/**
 * Apply a payment to its orders, in the caller's transaction. Each order is claimed with a
 * conditional update, so running this twice (retry, recovery) never starts an order twice.
 * Orders that can't start (cancelled before the money came, seat taken, budget used up) are queued
 * for refund. Returns the notification side effects to run after the commit.
 */
const applyPayment = async (payment, session, { cod = false } = {}) => {
  const effects = [];
  let refunds = 0;
  for (const id of payment.orderIds) {
    const order = await Order.findOne({ _id: id }).session(session);
    if (!order) continue;
    if (order.status !== "pending_payment") {
      if (!cod && order.status === "cancelled" && order.paymentStatus === "unpaid") {
        await queueRefund(order._id, { provider: payment.provider, price: order.price, reason: "Payment arrived after the order was cancelled" }, session);
        refunds += 1;
      }
      continue;
    }
    if (order.type === "project") {
      const blocked = await startProjectHire(order, session, effects);
      if (blocked) {
        await queueRefund(order._id, { provider: payment.provider, price: order.price, reason: `Paid, but ${blocked}` }, session);
        await Order.updateOne({ _id: order._id }, { status: "cancelled" }, { session }); // was pending_payment
        if (order.contractId) await onMilestoneOrderCancelled(order, session);
        refunds += 1;
        continue;
      }
    }
    if (order.bookingId) {
      // A visit fee paid after its request expired or was cancelled can't hold the time any more
      const blocked = await startVisit(order, session);
      if (blocked) {
        await queueRefund(order._id, { provider: payment.provider, price: order.price, reason: `Paid, but ${blocked}` }, session);
        refunds += 1;
        continue;
      }
    }
    if (order.quoteId) await onQuotePaid(order, session);
    if (order.type === "product") {
      for (const item of order.items) await Product.updateOne({ _id: item.productId }, { $inc: { sales: item.qty } }, { session }); // sales only: stock was taken at checkout
    }
    const days = order.tier?.deliveryDays || (order.type === "product" ? 5 : 7);
    order.status = "active";
    order.paymentStatus = cod ? "cod_pending" : "held";
    if (!cod) order.paidAt = new Date();
    if (!(order.contractId && order.dueDate)) order.dueDate = new Date(Date.now() + days * 86400000);
    order.invoiceNumber = order.invoiceNumber || newInvoiceNumber();
    order.reservedUntil = undefined;
    await order.save({ session });
    effects.push(() => {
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
    });
  }
  if (refunds) {
    await Payment.updateOne({ _id: payment._id }, { needsRefund: true }, { session });
    effects.push(async () => {
      await notifyAdmins({
        title: "Paid order needs a refund",
        message: `A ${payment.provider} payment of ${payment.amount} DZD couldn't start all its orders (${refunds}). Refund the buyer.`,
        link: "/admin?tab=orders&status=refund_pending",
      });
      notify(payment.buyerId, {
        type: "payment",
        title: "Your payment will be refunded",
        message: "Part of your payment couldn't be used (the order was cancelled or the seat was already filled). We will refund it.",
        link: "/orders",
      });
    });
  }
  await Payment.updateOne({ _id: payment._id }, { fulfilledAt: new Date() }, { session });
  return effects;
};

const runEffects = async (effects) => {
  for (const fx of effects) {
    try {
      await fx();
    } catch (err) {
      console.warn("[orders] side effect failed:", err.message);
    }
  }
};

/** Cash on delivery: the orders start right away, nothing is paid online. */
const activateCod = async (payment) => {
  const effects = await withTransaction((session) => applyPayment(payment, session, { cod: true }));
  await runEffects(effects);
};


/**
 * Check what the provider reports against what we asked for. Provider-funded payments must report
 * the amount, the currency and the checkout reference; anything missing or different is a reason
 * to hold the payment for review.
 */
export const paymentMismatch = (payment, { amount, currency, providerRef } = {}) => {
  if (amount === undefined || amount === null || amount === "") return "the provider didn't report an amount";
  if (!currency) return "the provider didn't report a currency";
  if (!providerRef) return "the provider didn't report a checkout reference";
  if (payment.providerRef && providerRef !== payment.providerRef) return `reference ${providerRef} ≠ ${payment.providerRef}`;
  if (payment.chargedAmount === undefined || payment.chargedAmount === null) return "no expected amount recorded for this payment";
  if (Number(amount) !== Number(payment.chargedAmount)) return `amount ${amount} ≠ ${payment.chargedAmount}`;
  if (payment.chargedCurrency && String(currency).toUpperCase() !== String(payment.chargedCurrency).toUpperCase()) {
    return `currency ${currency} ≠ ${payment.chargedCurrency}`;
  }
  return null;
};

/** Hold a payment for an admin instead of activating anything. */
export const markPaymentReview = async (paymentId, reason) => {
  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { status: "review", reviewReason: reason },
    { returnDocument: "after" }
  );
  if (payment) {
    await notifyAdmins({ title: "Payment needs review", message: `Payment ${paymentId}: ${reason}`, link: "/admin?tab=reconciliation" });
  }
  return payment || Payment.findById(paymentId);
};

/**
 * Mark a payment as paid and start its orders — one transaction, so a crash leaves either nothing
 * or everything done. Safe to call again: an already-paid payment whose activation never finished
 * (fulfilledAt unset, e.g. from before this change) is resumed; a finished one is left alone.
 * A payment we had already closed (expired/canceled/failed) that the provider still reports as
 * paid is recorded as paid; its cancelled orders are queued for refund.
 */
export const markPaymentPaid = async (paymentId, extra = {}, { fromProvider = false } = {}) => {
  const effects = await withTransaction(async (session) => {
    const claimable = [{ status: "pending" }, { status: "paid", fulfilledAt: null }];
    if (fromProvider) claimable.push({ status: { $in: ["expired", "canceled", "failed"] } });
    const payment = await Payment.findOneAndUpdate(
      { _id: paymentId, $or: claimable },
      { $set: { status: "paid", ...extra } },
      { returnDocument: "after", session }
    );
    if (!payment) return [];
    if (!payment.paidAt) await Payment.updateOne({ _id: payment._id }, { paidAt: new Date() }, { session });
    return applyPayment(payment, session);
  });
  await runEffects(effects);
  return Payment.findById(paymentId);
};

/** Finish payments that were marked paid but whose activation was interrupted. */
export const recoverPayments = async ({ limit = 100 } = {}) => {
  const stuck = await Payment.find({ status: "paid", fulfilledAt: null }).select("_id").limit(limit).lean();
  for (const p of stuck) {
    try {
      await markPaymentPaid(p._id);
    } catch (err) {
      console.warn("[payments] recovery failed for", String(p._id), err.message);
    }
  }
  return stuck.length;
};

/** Payment failed / expired / was cancelled: close it and release its orders, in one transaction. */
export const markPaymentFailed = async (paymentId, status = "failed") => {
  const payment = await withTransaction(async (session) => {
    const p = await Payment.findOneAndUpdate({ _id: paymentId, status: "pending" }, { status }, { returnDocument: "after", session });
    if (p) await cancelPendingOrders(p.orderIds, session);
    return p;
  });
  return payment || Payment.findById(paymentId);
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

/**
 * Close unpaid orders whose reservation ran out. Their budget and stock are only released once the
 * checkout is closed at the provider (or the provider says it failed): an unpaid order that is
 * still pending_payment keeps counting against the budget and keeps its stock.
 */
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
    // we asked the provider about this exact checkout, so the reference is the one we stored
    const mismatch = paymentMismatch(payment, { amount, currency, providerRef: payment.providerRef });
    if (mismatch) return markPaymentReview(payment._id, mismatch);
    return markPaymentPaid(payment._id, providerPaymentId ? { providerPaymentId } : {}, { fromProvider: true });
  }
  if (["failed", "canceled", "expired"].includes(status)) return markPaymentFailed(payment._id, status);
  return payment;
};

/** Ask the provider about payments that have been pending for a while (missed webhooks). */
export const syncStalePayments = async ({ olderThanMinutes = 10, limit = 50 } = {}) => {
  const before = new Date(Date.now() - olderThanMinutes * 60000);
  const pending = await Payment.find({ status: "pending", providerRef: { $exists: true, $ne: null }, createdAt: { $lte: before } })
    .limit(limit);
  for (const p of pending) await syncPayment(p).catch((err) => console.warn("[payments] status check failed", String(p._id), err.message));
  return pending.length;
};

/** The background job: recover interrupted activations, catch missed webhooks, expire reservations. */
export const paymentMaintenance = async () => {
  await recoverPayments();
  await syncStalePayments();
  await expireStalePayments();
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
  // Only an admin ruling releases a disputed order. The buyer's "accept" must not win a race
  // against a dispute opened a moment earlier and pay out an order that is under dispute.
  const from = by.startsWith("admin") ? OPEN : ["active", "delivered"];
  const done = await withTransaction(async (session) => {
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, status: { $in: from } },
      { $set: { status: "completed", isCompleted: true, completedAt: new Date(), progress: 100 } },
      { returnDocument: "after", session }
    );
    if (!claimed) return null;
    resolveDispute(claimed, "released_to_seller", by);
    if (claimed.paymentStatus === "held") {
      claimed.paymentStatus = "released";
      // nothing to credit when returns refunded everything the seller would have earned
      if (claimed.sellerEarning > 0) {
        await creditWallet(
          claimed.sellerId,
          claimed.sellerEarning,
          { type: "earning", key: `earning:${claimed._id}`, orderId: String(claimed._id), description: `Earning for "${claimed.title}"` },
          session
        );
      }
    } else if (claimed.paymentStatus === "cod_pending") {
      claimed.paymentStatus = "cod_collected";
      // The seller collected the whole price in cash: the platform fee is owed from their
      // wallet. It may take the balance below zero; later earnings pay it off first.
      if (claimed.platformFee > 0) {
        await postEntry(
          {
            userId: claimed.sellerId,
            amount: -claimed.platformFee,
            type: "cod_fee",
            key: `cod_fee:${claimed._id}`,
            orderId: String(claimed._id),
            description: `Platform fee on the cash order "${claimed.title}"`,
          },
          session,
          { allowNegative: true }
        );
      }
    }
    await claimed.save({ session });
    if (claimed.contractId) await settleContract(claimed.contractId, session);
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
        : done.paymentStatus === "cod_collected" && done.platformFee > 0
          ? `"${done.title}" was completed. The ${done.platformFee} DZD platform fee on this cash order was taken from your balance.`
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
    // what is still in escrow: the price less what returns already refunded
    const amount = roundMoney(cur.price - (cur.refundedAmount || 0));
    const update = wasHeld
      ? {
          status: "refund_pending",
          paymentStatus: "refund_pending",
          cancelledAt: new Date(),
          refund: { status: "requested", amount, provider: cur.paymentMethod, reason, requestedBy: by, requestedAt: new Date() },
        }
      : { status: "cancelled", cancelledAt: new Date() };
    // an open return ends with the order
    if (OPEN_RETURN.includes(cur.returnRequest?.status)) update["returnRequest.status"] = "cancelled";
    // optimistic lock: only if nobody changed the order since we read it
    const claimed = await Order.findOneAndUpdate(
      { _id: cur._id, status: cur.status, paymentStatus: cur.paymentStatus },
      { $set: update },
      { returnDocument: "after", session }
    );
    if (!claimed) throw createError(409, "This order changed at the same time. Reload and try again.");
    resolveDispute(claimed, "refunded_to_buyer", by);
    await claimed.save({ session });
    if (claimed.type === "product") {
      // units already returned went back to stock when they arrived
      for (const item of claimed.items) {
        const qty = item.qty - (item.returnedQty || 0);
        if (qty > 0) await putBackStock({ ...item.toObject(), qty }, session, { sales: -qty });
      }
    }
    // A refunded milestone doesn't free the seat: the contract continues until someone ends it
    if (claimed.contractId) await onMilestoneOrderRefunded(claimed, session);
    else if (claimed.type === "project" && claimed.projectId) await releaseSeat(claimed, session);
    // an acceptance checking at this moment must fail and re-read (see projectLifecycle.js)
    if (claimed.projectId) await Project.updateOne({ _id: claimed.projectId }, { $inc: { workRev: 1 } }, { session });
    return claimed;
  });
  if (!decided) {
    const now = await Order.findById(order._id).select("status");
    throw createError(400, `An order that is ${now?.status || order.status} cannot be refunded.`);
  }
  if (decided.type === "project" && decided.projectId) {
    const project = await Project.findById(decided.projectId);
    if (project) await syncTeamChat(project).catch(() => {});
    if (project && !decided.contractId) await onMemberLeft(project, decided.sellerId).catch(() => {});
  }

  const result = decided.status === "refund_pending" ? await executeRefund(decided) : decided;
  const refunded = result.status === "refunded";
  const waiting = result.status === "refund_pending";
  notify(result.buyerId, {
    type: "order",
    title: waiting ? "Refund on its way" : refunded ? "Order refunded" : "Order cancelled",
    message: refunded
      ? `${result.refund?.amount ?? result.price} DZD for "${result.title}" was refunded. ${reason}`.trim()
      : waiting
        ? `You will be refunded ${result.refund?.amount ?? result.price} DZD for "${result.title}". ${reason}`.trim()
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
    { returnDocument: "after" }
  ).then(async (o) => {
    // a cancelled order that was paid late keeps its status; a refund_pending order becomes refunded
    let out = o;
    if (o && set.succeeded && o.status === "refund_pending") {
      out = await Order.findOneAndUpdate({ _id: o._id, status: "refund_pending" }, { status: "refunded" }, { returnDocument: "after" });
    }
    // the refund was the last open thing on an accepted project
    if (out && set.succeeded && out.type === "project" && out.projectId) await maybeCompleteProject(out.projectId);
    return out;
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
      const amount = order.refund?.amount ?? order.price;
      const whole = payment && payment.orderIds.length === 1 && amount === payment.amount;
      const r = await stripe.refund(payment, whole ? undefined : amount, `refund-${order._id}`);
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
    message: `Refund ${order.refund?.amount ?? order.price} DZD (${provider}) for "${order.title}", then record it in the admin panel.`,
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
    notify(order.buyerId, { type: "order", title: "Refund sent", message: `${order.refund?.amount ?? order.price} DZD for "${order.title}" was refunded.`, link: orderLink(order) });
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

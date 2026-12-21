// Milestone contracts: funding, amendments, cancellation and ending.
// Money moves only through orders (see services/orders.js). Here we decide which
// order to create or refund, under the same per-project lock as hiring.
import { z } from "zod";
import { workChange } from "./projectLifecycle.js";
import Contract from "../models/contract.model.js";
import Order from "../models/order.model.js";
import Project from "../models/project.model.js";
import Payment from "../models/payment.model.js";
import createError from "../utils/createError.js";
import { roundMoney, validate } from "../utils/helpers.js";
import { withTransaction } from "./db.js";
import { notify } from "./notify.js";
import { syncTeamChat } from "./teamChat.js";
import { onMemberLeft } from "./workspace.js";
import { budgetUse } from "./projectBudget.js";
import { recomputeAmount, releaseContractSeat } from "./contractHooks.js";
import { calcFees, closePayment, refundOrder, reservationEnd, startPayment } from "./orders.js";

export const MIN_MILESTONE = 100; // DZD
export const MAX_MILESTONES = 20;

const dueDate = z.coerce
  .date()
  .optional()
  .nullable()
  .refine((d) => !d || d.getTime() > Date.now() - 24 * 3600 * 1000, "A due date can't be in the past");

export const milestoneInput = z.object({
  title: z.string().trim().min(2, "Give each milestone a title").max(160),
  scope: z.string().trim().max(4000).optional().default(""),
  deliverable: z.string().trim().max(1000).optional().default(""),
  amount: z.coerce.number().int("Amounts are whole dinars").min(MIN_MILESTONE, `Each milestone is at least ${MIN_MILESTONE} DZD`),
  dueDate,
});

/** Check a milestone plan against the agreed price. */
export const validatePlan = (milestones, price) => {
  const plan = validate(z.array(milestoneInput).min(1).max(MAX_MILESTONES), milestones);
  const total = plan.reduce((s, m) => s + m.amount, 0);
  if (total !== roundMoney(price)) {
    throw createError(400, `The milestones add up to ${total} DZD but the agreed price is ${roundMoney(price)} DZD.`);
  }
  return plan;
};

// ---------- state ----------

export const MILESTONE_STATES = [
  "draft",
  "awaiting_funding",
  "in_progress",
  "changes_requested",
  "submitted",
  "disputed",
  "released",
  "refund_pending",
  "refunded",
  "cancelled",
];

/** Derive a milestone's state from its funding order. */
export const milestoneState = (m, order) => {
  if (order) {
    if (order.paymentStatus === "refund_pending" || order.status === "refund_pending") return "refund_pending";
    if (order.status === "refunded" || order.paymentStatus === "refunded") return "refunded";
  }
  if (m.cancelled) return "cancelled";
  if (!order || (order.status === "cancelled" && order.paymentStatus === "unpaid")) return "draft";
  switch (order.status) {
    case "pending_payment":
      return "awaiting_funding";
    case "active":
      return order.lastRevisionAt && (!order.deliveredAt || order.lastRevisionAt >= order.deliveredAt) ? "changes_requested" : "in_progress";
    case "delivered":
      return "submitted";
    case "disputed":
      return "disputed";
    case "completed":
      return "released";
    default:
      return "cancelled";
  }
};

const FUNDED_OPEN = ["in_progress", "changes_requested", "submitted", "disputed"];

/** A contract with each milestone's derived state and order summary. */
export const contractView = async (contract) => {
  const c = contract.toObject ? contract.toObject() : contract;
  const ids = c.milestones.map((m) => m.orderId).filter(Boolean);
  const orders = await Order.find({ _id: { $in: ids } })
    .select("status paymentStatus price deliveries deliveredAt revisionCount lastRevisionAt completedAt dispute paymentId")
    .lean();
  const byId = Object.fromEntries(orders.map((o) => [String(o._id), o]));
  const now = Date.now();
  const milestones = c.milestones.map((m) => {
    const order = m.orderId ? byId[String(m.orderId)] : null;
    const state = milestoneState(m, order);
    return {
      ...m,
      state,
      overdue: !!m.dueDate && new Date(m.dueDate).getTime() < now && ["draft", "awaiting_funding", "in_progress", "changes_requested"].includes(state),
      order: order && {
        _id: order._id,
        status: order.status,
        paymentStatus: order.paymentStatus,
        deliveries: order.deliveries?.length || 0,
        lastDelivery: order.deliveries?.at(-1) || null,
        revisionCount: order.revisionCount || 0,
        dispute: order.dispute?.openedAt ? order.dispute : null,
      },
    };
  });
  const total = (states) => milestones.filter((m) => states.includes(m.state)).reduce((s, m) => s + m.amount, 0);
  return {
    ...c,
    milestones,
    totals: {
      agreed: c.amount,
      released: total(["released"]),
      inEscrow: total(FUNDED_OPEN),
      awaitingFunding: total(["awaiting_funding"]),
      unfunded: total(["draft"]),
      refunded: total(["refund_pending", "refunded"]),
    },
    openAmendment: (c.amendments || []).find((a) => a.status === "proposed") || null,
  };
};

// ---------- access ----------

/** Load a contract and the caller's role on it: client, freelancer, supervisor (read-only) or admin. */
export const loadContract = async (id, req) => {
  const contract = await Contract.findById(id);
  if (!contract) throw createError(404, "Contract not found.");
  let role = null;
  if (contract.clientId === req.userId) role = "client";
  else if (contract.freelancerId === req.userId) role = "freelancer";
  else if (req.isAdmin) role = "admin";
  else {
    const project = await Project.findById(contract.projectId).select("supervisor").lean();
    if (project?.supervisor?.userId === req.userId) role = "supervisor";
  }
  if (!role) throw createError(403, "You don't have access to this contract.");
  return { contract, role };
};

const other = (contract, userId) => (contract.clientId === userId ? contract.freelancerId : contract.clientId);
const link = (contract) => `/project/${contract.projectId}?contract=${contract._id}`;

// ---------- hire with milestones ----------

/**
 * Create a contract and the order for its first milestone (inside acceptProposal's
 * transaction, which already checked the seat and the budget for `price`).
 */
export const createContractHire = async ({ project, proposal, seat, price, plan, buyerId, provider, title, timing = null }, session) => {
  const [contract] = await Contract.create(
    [
      {
        projectId: String(project._id),
        proposalId: String(proposal._id),
        clientId: buyerId,
        freelancerId: proposal.sellerId,
        seat,
        title,
        amount: roundMoney(price),
        status: "pending",
        milestones: plan,
        paymentMethod: provider,
        ...(timing && { plan: timing }),
      },
    ],
    { session }
  );
  const first = contract.milestones[0];
  const order = await createMilestoneOrder(contract, first, provider, session);
  first.orderId = String(order._id);
  await contract.save({ session });
  return { contract, order };
};

const createMilestoneOrder = async (contract, m, provider, session) => {
  const [order] = await Order.create(
    [
      {
        type: "project",
        buyerId: contract.clientId,
        sellerId: contract.freelancerId,
        projectId: contract.projectId,
        proposalId: contract.proposalId,
        contractId: String(contract._id),
        milestoneId: String(m._id),
        seat: contract.seat,
        title: `${contract.title} – ${m.title}`,
        price: m.amount,
        ...calcFees(m.amount),
        paymentMethod: provider || contract.paymentMethod || "chargily",
        tier: { title: `Milestone: ${m.title}`, price: m.amount },
        dueDate: m.dueDate || undefined,
        reservedUntil: reservationEnd(),
      },
    ],
    { session }
  );
  return order;
};

// ---------- funding ----------

export const fundMilestone = async ({ contractId, milestoneId, userId, provider }) => {
  const order = await withTransaction(async (session) => {
    // Lock the contract: two funding requests for the same milestone can't both pass
    const contract = await Contract.findOneAndUpdate({ _id: contractId }, { $inc: { rev: 1 } }, { returnDocument: "after", session });
    if (!contract) throw createError(404, "Contract not found.");
    if (contract.clientId !== userId) throw createError(403, "Only the client funds milestones.");
    if (contract.status !== "active") throw createError(400, `This contract is ${contract.status}.`);
    const m = contract.milestones.id(milestoneId);
    if (!m || m.cancelled) throw createError(404, "Milestone not found.");
    if (m.orderId) {
      const current = await Order.findById(m.orderId).select("status paymentStatus").session(session).lean();
      if (current && !(current.status === "cancelled" && current.paymentStatus === "unpaid")) {
        throw createError(409, current.status === "pending_payment" ? "A payment for this milestone is already in progress." : "This milestone is already funded.");
      }
    }
    const created = await createMilestoneOrder(contract, m, provider, session);
    m.orderId = String(created._id);
    await contract.save({ session });
    return created;
  });
  const { payment, redirectUrl } = await startPayment({
    buyerId: userId,
    orders: [order],
    provider: order.paymentMethod,
    description: `FreelySlah – ${order.title}`,
  });
  return { orderId: order._id, paymentId: payment._id, redirectUrl };
};

// ---------- amendments ----------

const amendmentInput = z
  .object({
    note: z.string().trim().max(2000).optional().default(""),
    add: z.array(milestoneInput).max(MAX_MILESTONES).optional().default([]),
    edit: z
      .array(
        z.object({
          milestoneId: z.string(),
          title: z.string().trim().min(2).max(160).optional(),
          scope: z.string().trim().max(4000).optional(),
          deliverable: z.string().trim().max(1000).optional(),
          amount: z.coerce.number().int().min(MIN_MILESTONE).optional(),
          dueDate,
        })
      )
      .optional()
      .default([]),
    cancel: z.array(z.string()).optional().default([]),
  })
  .refine((a) => a.add.length || a.edit.length || a.cancel.length, { message: "The amendment changes nothing." });

/** Milestones that may still change: drafts only (nothing funded). */
const draftIds = async (contract, session = null) => {
  const ids = contract.milestones.map((m) => m.orderId).filter(Boolean);
  const orders = await Order.find({ _id: { $in: ids } }).select("status paymentStatus").session(session).lean();
  const byId = Object.fromEntries(orders.map((o) => [String(o._id), o]));
  return new Set(
    contract.milestones.filter((m) => milestoneState(m, m.orderId ? byId[String(m.orderId)] : null) === "draft").map((m) => String(m._id))
  );
};

const amountAfter = (contract, a) => {
  const edits = Object.fromEntries(a.edit.map((e) => [e.milestoneId, e]));
  const cancelled = new Set(a.cancel);
  const kept = contract.milestones
    .filter((m) => !m.cancelled && !cancelled.has(String(m._id)))
    .reduce((s, m) => s + (edits[String(m._id)]?.amount ?? m.amount), 0);
  return kept + a.add.reduce((s, m) => s + m.amount, 0);
};

export const proposeAmendment = async ({ contract, userId, body }) => {
  if (![contract.clientId, contract.freelancerId].includes(userId)) throw createError(403, "Only the client or the freelancer can propose changes.");
  if (contract.status !== "active") throw createError(400, `This contract is ${contract.status}.`);
  if (contract.amendments.some((a) => a.status === "proposed")) throw createError(409, "Another change is already waiting for an answer.");
  if (await Project.exists({ _id: contract.projectId, "acceptance.at": { $ne: null } })) {
    throw createError(409, "The project was accepted: its contracts can't be amended any more.", { code: "PROJECT_ACCEPTED" });
  }
  const a = validate(amendmentInput, body);
  const drafts = await draftIds(contract);
  for (const id of [...a.edit.map((e) => e.milestoneId), ...a.cancel]) {
    if (!drafts.has(String(id))) throw createError(400, "Only milestones that are not funded yet can be changed or cancelled.");
  }
  const after = amountAfter(contract, a);
  if (after <= 0) throw createError(400, "A contract needs at least one milestone. End the contract instead.");
  const live = contract.milestones.filter((m) => !m.cancelled).length - a.cancel.length + a.add.length;
  if (live > MAX_MILESTONES) throw createError(400, `A contract can have at most ${MAX_MILESTONES} milestones.`);
  // in one transaction with the project's work counter: no amendment can appear behind an acceptance
  const updated = await workChange(contract.projectId, async (session) => {
    const u = await Contract.findOneAndUpdate(
      { _id: contract._id, rev: contract.rev, amendments: { $not: { $elemMatch: { status: "proposed" } } } },
      { $push: { amendments: { ...a, proposedBy: userId, amountBefore: contract.amount, amountAfter: after } }, $inc: { rev: 1 } },
      { returnDocument: "after", session }
    );
    if (!u) throw createError(409, "The contract changed meanwhile. Reload and try again.");
    return u;
  });
  notify(other(contract, userId), {
    type: "order",
    title: "Contract change proposed",
    message: `A change to "${contract.title}" is waiting for your answer${after !== contract.amount ? ` (total ${contract.amount} → ${after} DZD)` : ""}.`,
    link: link(contract),
  });
  return updated;
};

export const decideAmendment = async ({ contractId, amendmentId, userId, decision, reason = "" }) => {
  const result = await withTransaction(async (session) => {
    const contract = await Contract.findById(contractId).session(session);
    if (!contract) throw createError(404, "Contract not found.");
    const a = contract.amendments.id(amendmentId);
    if (!a || a.status !== "proposed") throw createError(409, "This change is no longer waiting for an answer.");
    if (decision === "withdraw") {
      if (a.proposedBy !== userId) throw createError(403, "Only the person who proposed it can withdraw it.");
    } else {
      if (![contract.clientId, contract.freelancerId].includes(userId) || a.proposedBy === userId) {
        throw createError(403, "The other party answers this change.");
      }
    }
    if (decision !== "accept") {
      a.status = decision === "withdraw" ? "withdrawn" : "rejected";
      a.decidedBy = userId;
      a.decidedAt = new Date();
      a.reason = reason;
      contract.rev += 1;
      await contract.save({ session });
      return contract;
    }
    if (contract.status !== "active") throw createError(400, `This contract is ${contract.status}.`);

    // Same lock as hiring: budget checks see every other hire and change on the project
    const project = await Project.findOneAndUpdate({ _id: contract.projectId }, { $inc: { hireSeq: 1, workRev: 1 } }, { returnDocument: "after", session });
    const drafts = await draftIds(contract, session);
    for (const id of [...a.edit.map((e) => e.milestoneId), ...a.cancel]) {
      if (!drafts.has(String(id))) throw createError(409, "A milestone in this change was funded meanwhile. Propose the change again.");
    }
    const after = amountAfter(contract, a);
    if (after > contract.amount) {
      if (contract.seat.kind === "supervisor") {
        throw createError(400, "The supervision fee is set by the project; change the supervisor percentage instead.");
      }
      const role = project.isTeam ? project.roles.id(contract.seat.roleId) : null;
      if (role?.budget && after > role.budget) {
        throw createError(400, `This change brings the contract to ${after} DZD, above the "${role.title}" role budget (${role.budget} DZD). Raise the role budget first.`);
      }
      if (project.budget) {
        const use = await budgetUse(project._id, session, { excludeContractId: contract._id });
        const held = project.supervisor?.enabled && !project.supervisor.userId ? Math.max(0, (project.supervisorFee || 0) - use.pendingSupervisor) : 0;
        const left = project.budget - use.committed - use.pending - held;
        if (after > left) {
          throw createError(400, `This change needs ${after} DZD but only ${left} DZD of the project budget is free for this contract.`);
        }
      }
    }
    for (const e of a.edit) {
      const m = contract.milestones.id(e.milestoneId);
      for (const k of ["title", "scope", "deliverable", "amount", "dueDate"]) if (e[k] !== undefined && e[k] !== null) m[k] = e[k];
    }
    for (const id of a.cancel) {
      const m = contract.milestones.id(id);
      m.cancelled = true;
      m.cancelledAt = new Date();
    }
    for (const m of a.add) contract.milestones.push(m);
    recomputeAmount(contract);
    a.status = "accepted";
    a.decidedBy = userId;
    a.decidedAt = new Date();
    contract.rev += 1;
    await contract.save({ session });
    return contract;
  });
  const a = result.amendments.id(amendmentId);
  notify(a.proposedBy, {
    type: "order",
    title: `Contract change ${a.status}`,
    message: `Your change to "${result.title}" was ${a.status}.${reason ? ` ${reason}` : ""}`,
    link: link(result),
  });
  return result;
};

// ---------- cancelling a funded milestone ----------

export const requestMilestoneCancel = async ({ contract, milestoneId, userId, reason }) => {
  const m = contract.milestones.id(milestoneId);
  if (!m || !m.orderId) throw createError(404, "Funded milestone not found.");
  const order = await Order.findById(m.orderId);
  if (order?.status !== "active") {
    throw createError(400, "Only a funded milestone that hasn't been submitted can be cancelled. Request changes or open a dispute instead.");
  }
  if (userId === contract.freelancerId) {
    // The freelancer gives the money back: refund at once
    return refundOrder(order, { by: "seller", reason: reason || "The freelancer cancelled this milestone." });
  }
  if (userId !== contract.clientId) throw createError(403, "Only the client or the freelancer can cancel a milestone.");
  const updated = await Contract.findOneAndUpdate(
    { _id: contract._id, "milestones._id": m._id },
    { $set: { "milestones.$.cancelRequest": { by: userId, reason, at: new Date() } }, $inc: { rev: 1 } },
    { returnDocument: "after" }
  );
  notify(contract.freelancerId, {
    type: "order",
    title: "Milestone cancellation requested",
    message: `The client asks to cancel "${m.title}" and get the ${m.amount} DZD back. Accept, or decline and the client can open a dispute.`,
    link: link(contract),
  });
  return updated;
};

export const answerMilestoneCancel = async ({ contract, milestoneId, userId, accept }) => {
  if (userId !== contract.freelancerId) throw createError(403, "The freelancer answers a cancellation request.");
  const m = contract.milestones.id(milestoneId);
  if (!m?.cancelRequest?.at || m.cancelRequest.declinedAt) throw createError(409, "There is no cancellation request waiting.");
  const order = await Order.findById(m.orderId);
  if (accept) {
    if (order?.status !== "active") throw createError(409, "This milestone changed meanwhile. Reload the page.");
    return refundOrder(order, { by: "seller", reason: m.cancelRequest.reason || "Cancelled at the client's request." });
  }
  await Contract.updateOne({ _id: contract._id, "milestones._id": m._id }, { $set: { "milestones.$.cancelRequest.declinedAt": new Date() }, $inc: { rev: 1 } });
  notify(contract.clientId, {
    type: "order",
    title: "Cancellation declined",
    message: `The freelancer declined to cancel "${m.title}". If you can't agree, open a dispute on the milestone.`,
    link: link(contract),
  });
  return Contract.findById(contract._id);
};

// ---------- ending a contract (and replacing the freelancer) ----------

export const endContract = async ({ contract, userId, reason }) => {
  if (![contract.clientId, contract.freelancerId].includes(userId)) throw createError(403, "Only the client or the freelancer can end the contract.");
  if (!["pending", "active"].includes(contract.status)) throw createError(400, `This contract is already ${contract.status}.`);

  // Close any checkout still open for this contract first, so it can't be paid after the end
  const unpaid = await Order.find({ contractId: String(contract._id), status: "pending_payment" });
  for (const o of unpaid) {
    const payment = o.paymentId && (await Payment.findById(o.paymentId));
    if (payment) {
      const closed = await closePayment(payment, "canceled");
      if (closed.status === "paid") throw createError(409, "A milestone payment just went through. Reload the page.");
    } else {
      await Order.updateOne({ _id: o._id, status: "pending_payment" }, { status: "cancelled", cancelledAt: new Date() });
    }
  }

  const ended = await withTransaction(async (session) => {
    const project = await Project.findOneAndUpdate({ _id: contract.projectId }, { $inc: { hireSeq: 1, workRev: 1 } }, { returnDocument: "after", session });
    const c = await Contract.findById(contract._id).session(session);
    if (c.status === "cancelled") return c; // the first payment was closed above
    if (!["pending", "active"].includes(c.status)) throw createError(409, `This contract is already ${c.status}.`);
    const ids = c.milestones.map((m) => m.orderId).filter(Boolean);
    const open = await Order.exists({ _id: { $in: ids }, status: { $in: ["pending_payment", "active", "delivered", "disputed"] } }).session(session);
    if (open) {
      throw createError(
        409,
        "Some milestones are funded and still open. Accept them, cancel them (refund) or open a dispute before ending the contract."
      );
    }
    const orders = await Order.find({ _id: { $in: ids } }).select("status paymentStatus").session(session).lean();
    const byId = Object.fromEntries(orders.map((o) => [String(o._id), o]));
    for (const m of c.milestones) {
      if (milestoneState(m, m.orderId ? byId[String(m.orderId)] : null) === "draft" && !m.cancelled) {
        m.cancelled = true;
        m.cancelledAt = new Date();
      }
    }
    recomputeAmount(c);
    for (const a of c.amendments) if (a.status === "proposed") a.status = "withdrawn";
    c.status = "ended";
    c.closedAt = new Date();
    c.closedBy = userId;
    c.closeReason = reason;
    c.rev += 1;
    await c.save({ session });
    releaseContractSeat(c, project);
    if (!project.acceptance?.at && (project.status === "in_progress" || project.status === "completed")) project.status = "in_progress";
    await project.save({ session });
    return c;
  });

  const project = await Project.findById(contract.projectId);
  if (project) await syncTeamChat(project).catch(() => {});
  if (project) await onMemberLeft(project, contract.freelancerId).catch(() => {});
  notify(other(contract, userId), {
    type: "order",
    title: "Contract ended",
    message: `"${contract.title}" was ended.${reason ? ` Reason: ${reason}` : ""} Paid milestones stay paid; unfunded ones were cancelled.`,
    link: link(contract),
  });
  return ended;
};

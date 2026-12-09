// One place that says where a project stands, so the workspace, the contracts and the money
// can't tell different stories.
//
// Two separate things are tracked, on purpose:
//   work  – the client's sign-off on the delivered work (workspace acceptance)
//   money – the state of every order and milestone (funded, delivered, released, disputed…)
// Acceptance never moves money: payments are still released per order or milestone, by the
// client, explicitly. But acceptance is refused while anything about the WORK is unfinished or
// contested, and the obligations that may legitimately stay open afterwards are listed.
//
// Acceptance is blocked by:
//   NO_TASKS            – nothing in the workspace to sign off
//   TASKS_OPEN          – tasks not done (to do, in progress, in review or blocked)
//   SCOPE_OPEN          – a proposed scope change not decided
//   AMENDMENT_OPEN      – a contract amendment not decided
//   PAYMENT_PENDING     – a hire or milestone payment still in progress
//   WORK_UNDELIVERED    – a freelancer's paid order or milestone not delivered yet
//   MILESTONE_UNFUNDED  – an agreed milestone never funded (fund it or cancel it by amendment)
//   CANCEL_REQUEST_OPEN – a request to cancel a funded milestone awaiting an answer
//   DISPUTE_OPEN        – an order or milestone in dispute
//
// May stay open after acceptance (listed in `pending`):
//   AWAITING_RELEASE    – delivered work whose payment the client hasn't released yet
//   SUPERVISOR_OPEN     – the supervisor's order (paid once, usually after the final report)
//   REFUND_PENDING      – a refund on its way back to the client
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import Contract from "../models/contract.model.js";
import { ScopeChange } from "../models/workspace.model.js";
import createError from "../utils/createError.js";
import { progress } from "./workspace.js";

const item = (code, message, extra = {}) => ({ code, message, ...extra });

/** The project's state, the reasons it can't be accepted yet and what stays open after. */
export const projectLifecycle = async (projectOrId) => {
  const project = projectOrId?._id ? projectOrId : await Project.findById(projectOrId).lean();
  if (!project) return null;
  const pid = String(project._id);
  const [p, scopeOpen, orders, contracts] = await Promise.all([
    progress(pid),
    ScopeChange.countDocuments({ projectId: pid, status: "proposed" }),
    Order.find({ type: "project", projectId: pid }).select("status paymentStatus seat contractId title sellerId").lean(),
    Contract.find({ projectId: pid, status: { $in: ["pending", "active"] } }).select("title milestones amendments status freelancerId").lean(),
  ]);

  const blockers = [];
  const pending = [];
  if (!p.total) blockers.push(item("NO_TASKS", "There are no tasks to accept yet."));
  const notDone = p.total - p.done;
  if (notDone > 0) blockers.push(item("TASKS_OPEN", `${notDone} task(s) are not done yet.`, { count: notDone }));
  if (scopeOpen) blockers.push(item("SCOPE_OPEN", "Decide the open scope changes first.", { count: scopeOpen }));

  const count = (pred) => orders.filter(pred).length;
  const isSupervisor = (o) => o.seat?.kind === "supervisor";
  const n = {
    pendingPayment: count((o) => o.status === "pending_payment"),
    undelivered: count((o) => o.status === "active" && !isSupervisor(o)),
    disputed: count((o) => o.status === "disputed"),
    delivered: count((o) => o.status === "delivered" && !isSupervisor(o)),
    supervisorOpen: count((o) => isSupervisor(o) && ["active", "delivered"].includes(o.status)),
    refundPending: count((o) => o.status === "refund_pending" || o.paymentStatus === "refund_pending"),
  };
  if (n.pendingPayment) blockers.push(item("PAYMENT_PENDING", "A payment is still in progress: finish it or cancel it first.", { count: n.pendingPayment }));
  if (n.undelivered) blockers.push(item("WORK_UNDELIVERED", `${n.undelivered} paid order(s) or milestone(s) haven't been delivered yet.`, { count: n.undelivered }));
  if (n.disputed) blockers.push(item("DISPUTE_OPEN", "A dispute is open: it must be resolved before the project is accepted.", { count: n.disputed }));

  const funding = new Map(orders.map((o) => [String(o._id), o]));
  let unfunded = 0;
  let amendments = 0;
  let cancelRequests = 0;
  for (const c of contracts) {
    amendments += (c.amendments || []).filter((a) => a.status === "proposed").length;
    for (const m of c.milestones || []) {
      if (m.cancelled) continue;
      const o = m.orderId ? funding.get(String(m.orderId)) : null;
      if (!o || (o.status === "cancelled" && o.paymentStatus === "unpaid")) unfunded += 1;
      if (m.cancelRequest?.at && !m.cancelRequest.declinedAt) cancelRequests += 1;
    }
  }
  if (amendments) blockers.push(item("AMENDMENT_OPEN", "Answer the proposed contract amendments first.", { count: amendments }));
  if (unfunded) blockers.push(item("MILESTONE_UNFUNDED", `${unfunded} agreed milestone(s) were never funded: fund them, or cancel them with an amendment.`, { count: unfunded }));
  if (cancelRequests) blockers.push(item("CANCEL_REQUEST_OPEN", "A milestone cancellation is waiting for an answer.", { count: cancelRequests }));

  if (n.delivered) {
    pending.push(item("AWAITING_RELEASE", "Delivered work is waiting for you to release its payment.", { count: n.delivered }));
  }
  if (n.supervisorOpen) pending.push(item("SUPERVISOR_OPEN", "The supervisor's order is still open; release it once their work is done.", { count: n.supervisorOpen }));
  if (n.refundPending) pending.push(item("REFUND_PENDING", "A refund is on its way back to you.", { count: n.refundPending }));

  const accepted = !!project.acceptance?.at;
  const hires = orders.filter((o) => !["cancelled"].includes(o.status)).length;
  const money = n.disputed
    ? "disputed"
    : n.pendingPayment || unfunded
      ? "awaiting_funding"
      : n.undelivered || orders.some((o) => isSupervisor(o) && o.status === "active")
        ? "in_escrow"
        : n.delivered || orders.some((o) => isSupervisor(o) && o.status === "delivered")
          ? "awaiting_release"
          : n.refundPending
            ? "refund_pending"
            : hires
              ? "settled"
              : "none";

  return {
    status: project.status,
    work: accepted ? "accepted" : blockers.length ? "in_progress" : "ready_for_acceptance",
    money,
    acceptance: project.acceptance?.at ? project.acceptance : null,
    canAccept: !accepted && blockers.length === 0,
    blockers: accepted ? [] : blockers,
    pending,
    progress: p,
  };
};

/**
 * Record a change to the project's work (a task created or reopened, a scope change or a
 * contract amendment proposed), refusing it once the project is accepted. Acceptance only
 * succeeds if this counter didn't move while it was checking, so the two can't interleave.
 */
export const touchWork = async (projectId) => {
  const updated = await Project.findOneAndUpdate(
    { _id: projectId, "acceptance.at": null },
    { $inc: { workRev: 1 } },
    { returnDocument: "after", projection: { workRev: 1 } }
  );
  return !!updated;
};

export const ACCEPTED_MESSAGE = "This project was accepted; its work can no longer change.";

/** Tasks created alongside a concurrent acceptance are rolled back. */
export const assertWorkOpen = async (projectId, rollback) => {
  if (await touchWork(projectId)) return;
  if (rollback) await rollback().catch(() => {});
  throw createError(409, ACCEPTED_MESSAGE, { code: "PROJECT_ACCEPTED" });
};

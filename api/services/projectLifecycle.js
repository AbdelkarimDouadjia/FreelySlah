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
//   ROLE_UNFILLED       – a role (or a solo project's freelancer) nobody is hired for: hire, or
//                         remove the role with a scope change the client approves
//   AGENT_WORK_OPEN     – a role held by an agent without a result the client accepted
//   SUPERVISOR_UNFILLED – a supervisor seat nobody holds: hire, or remove it the same way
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
import { withTransaction } from "./db.js";
import { agentAtWork, roleIsOpen } from "./agents/seats.js";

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
  if (notDone > 0) blockers.push(item("TASKS_OPEN", `Tasks not done yet: ${notDone}.`, { count: notDone }));
  if (scopeOpen) blockers.push(item("SCOPE_OPEN", "Decide the open scope changes first.", { count: scopeOpen }));
  const emptyRoles = project.isTeam ? (project.roles || []).filter(roleIsOpen) : project.hiredFreelancerId ? [] : [{ title: "freelancer" }];
  if (emptyRoles.length) {
    blockers.push(
      item("ROLE_UNFILLED", `Nobody is hired for: ${emptyRoles.map((r) => r.title).join(", ")}. Hire someone, or remove the role with a scope change you approve.`, {
        count: emptyRoles.length,
        roles: emptyRoles.map((r) => r.title),
      })
    );
  }
  const agentRoles = project.isTeam ? (project.roles || []).filter(agentAtWork) : [];
  if (agentRoles.length) {
    blockers.push(
      item("AGENT_WORK_OPEN", `No agent result accepted yet for: ${agentRoles.map((r) => r.title).join(", ")}. Run the agent and accept its result, or give the role back to people.`, {
        count: agentRoles.length,
        roles: agentRoles.map((r) => r.title),
      })
    );
  }
  if (project.supervisor?.enabled && !project.supervisor?.userId) {
    blockers.push(item("SUPERVISOR_UNFILLED", "The supervisor seat is empty. Hire a supervisor, or remove the seat with a scope change you approve."));
  }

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
  if (n.undelivered) blockers.push(item("WORK_UNDELIVERED", `Paid orders or milestones not delivered yet: ${n.undelivered}.`, { count: n.undelivered }));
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
  if (unfunded) blockers.push(item("MILESTONE_UNFUNDED", `Agreed milestones never funded: ${unfunded}. Fund them, or cancel them with an amendment.`, { count: unfunded }));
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
 * Change the project's work (create or reopen a task, propose a scope change or a contract
 * amendment, hire) in one transaction with a bump of the project's work counter, refused once
 * the project is accepted. Acceptance only succeeds if the counter didn't move while it was
 * checking, and both write the project document, so MongoDB serialises them: either the change
 * lands first and acceptance fails (409, reload, see the new blocker), or acceptance lands first
 * and the change is refused. Nothing is written and then undone, so a crash can't leave a change
 * that slipped past an acceptance.
 */
export const workChange = (projectId, fn) =>
  withTransaction(async (session) => {
    const r = await Project.updateOne({ _id: projectId, "acceptance.at": null }, { $inc: { workRev: 1 } }, { session });
    if (!r.matchedCount) throw createError(409, ACCEPTED_MESSAGE, { code: "PROJECT_ACCEPTED" });
    return fn(session);
  });

/**
 * Money events that stay possible after acceptance (a dispute, a refund) still move the counter,
 * in their own transaction, so an acceptance checking at that moment fails and re-reads.
 */
export const bumpRev = (projectId, session = null) => Project.updateOne({ _id: projectId }, { $inc: { workRev: 1 } }, { session });

export const ACCEPTED_MESSAGE = "This project was accepted; its work can no longer change.";

// Contract bookkeeping that the order engine calls inside its own transactions.
// DB-only (no notifications, no provider calls) and free of imports from
// services/orders.js, so there is no import cycle.
import Contract from "../models/contract.model.js";
import Order from "../models/order.model.js";

const sum = (xs) => xs.reduce((s, x) => s + (x || 0), 0);

/** The agreed amount is the sum of the milestones that are not cancelled. */
export const recomputeAmount = (contract) => {
  contract.amount = sum(contract.milestones.filter((m) => !m.cancelled).map((m) => m.amount));
  return contract.amount;
};

/**
 * What contracts hold of a project's budget. A contract commits its whole agreed
 * amount (funded or not) until it is cancelled; pending contracts (first payment
 * not arrived) are reported separately, like unpaid hires.
 */
export const contractUse = async (projectId, session = null, { excludeContractId = null } = {}) => {
  const contracts = await Contract.find({
    projectId: String(projectId),
    status: { $ne: "cancelled" },
    ...(excludeContractId && { _id: { $ne: excludeContractId } }),
  })
    .select("amount status seat")
    .session(session)
    .lean();
  const pending = contracts.filter((c) => c.status === "pending");
  return {
    committed: sum(contracts.filter((c) => c.status !== "pending").map((c) => c.amount)),
    pending: sum(pending.map((c) => c.amount)),
    pendingSupervisor: sum(pending.filter((c) => c.seat?.kind === "supervisor").map((c) => c.amount)),
  };
};

/** An unpaid milestone order was cancelled (failed, expired or closed). */
export const onMilestoneOrderCancelled = async (order, session) => {
  if (!order?.contractId) return;
  const contract = await Contract.findById(order.contractId).session(session);
  if (!contract) return;
  const m = contract.milestones.id(order.milestoneId);
  if (!m || String(m.orderId) !== String(order._id)) return;
  // The first payment never arrived: the hire didn't happen and the budget is free again.
  // A later milestone simply goes back to draft (its state is derived from the cancelled order).
  if (contract.status === "pending") {
    contract.status = "cancelled";
    contract.closedAt = new Date();
    contract.closeReason = "The first milestone was not paid.";
    contract.rev += 1;
    await contract.save({ session });
  }
};

/** A funded milestone was refunded: it no longer counts, and the contract may now be finished. */
export const onMilestoneOrderRefunded = async (order, session) => {
  if (!order?.contractId) return;
  const contract = await Contract.findById(order.contractId).session(session);
  if (!contract) return;
  const m = contract.milestones.id(order.milestoneId);
  if (!m || m.cancelled) return;
  m.cancelled = true;
  m.cancelledAt = new Date();
  recomputeAmount(contract);
  contract.rev += 1;
  await contract.save({ session });
  await settleContract(contract._id, session);
};

/**
 * Close an active contract once every remaining milestone was accepted and paid out
 * (and at least one was). Returns the contract when it just completed.
 */
export const settleContract = async (contractId, session = null) => {
  const contract = await Contract.findById(contractId).session(session);
  if (!contract || contract.status !== "active") return null;
  const live = contract.milestones.filter((m) => !m.cancelled);
  if (!live.length || live.some((m) => !m.orderId)) return null;
  const orders = await Order.find({ _id: { $in: live.map((m) => m.orderId) } }).select("status").session(session).lean();
  if (orders.length !== live.length || orders.some((o) => o.status !== "completed")) return null;
  contract.status = "completed";
  contract.closedAt = new Date();
  contract.rev += 1;
  await contract.save({ session });
  return contract;
};

/** Free the project seat a contract held (after it ended), so someone else can be hired. */
export const releaseContractSeat = (contract, project) => {
  const { kind, roleId } = contract.seat || {};
  if (kind === "supervisor") {
    if (project.supervisor?.userId === contract.freelancerId) {
      project.supervisor.userId = null;
      project.supervisor.orderId = null;
    }
  } else if (project.isTeam) {
    const role = project.roles.id(roleId);
    if (role && role.freelancerId === contract.freelancerId) {
      role.freelancerId = null;
      role.orderId = null;
    }
  } else if (project.hiredFreelancerId === contract.freelancerId) {
    project.hiredFreelancerId = null;
  }
};

export const hasOpenContracts = (projectId) => Contract.exists({ projectId: String(projectId), status: { $in: ["pending", "active"] } });

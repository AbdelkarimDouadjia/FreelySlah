// Budget control for projects: what the client has committed to hires and what is left.
import Order from "../models/order.model.js";
import { contractUse } from "./contractHooks.js";

const COMMITTED = ["active", "delivered", "completed", "disputed"];

const sum = (orders) => orders.reduce((s, o) => s + (o.price || 0), 0);

/**
 * committed = hires that are paid (or under way); pending = hires waiting for payment. A pending
 * hire counts until its checkout is closed (paid, failed, or closed by us at the provider): an
 * expired reservation whose checkout we couldn't close can still be paid, so it keeps its money.
 */
export const budgetUse = async (projectId, session = null, { excludeContractId = null } = {}) => {
  // Milestone orders are counted through their contract (which commits the whole agreed amount)
  const orders = await Order.find({
    type: "project",
    projectId: String(projectId),
    status: { $in: [...COMMITTED, "pending_payment"] },
    contractId: null,
  })
    .select("price status seat")
    .session(session)
    .lean();
  const pending = orders.filter((o) => o.status === "pending_payment");
  const contracts = await contractUse(projectId, session, { excludeContractId });
  return {
    committed: sum(orders.filter((o) => o.status !== "pending_payment")) + contracts.committed,
    pending: sum(pending) + contracts.pending,
    pendingSupervisor: sum(pending.filter((o) => o.seat?.kind === "supervisor")) + contracts.pendingSupervisor,
  };
};

export const committedFor = async (projectId, session = null) => {
  const { committed, pending } = await budgetUse(projectId, session);
  return committed + pending;
};

export const budgetSummary = async (project, session = null) => {
  if (!project.budget) return null;
  const { committed, pending, pendingSupervisor } = await budgetUse(project._id, session);
  const supervisorFee = project.supervisorFee || 0;
  // The supervisor's share stays reserved until a supervisor is hired. A supervisor hire waiting
  // for payment already counts in `pending`, so it isn't reserved a second time.
  const reserved = project.supervisor?.enabled && !project.supervisor?.userId ? Math.max(0, supervisorFee - pendingSupervisor) : 0;
  return {
    budget: project.budget,
    committed,
    pending,
    supervisorFee,
    reserved,
    remaining: Math.max(0, project.budget - committed - pending - reserved),
  };
};

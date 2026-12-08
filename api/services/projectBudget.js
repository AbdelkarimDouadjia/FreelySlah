// Budget control for projects: what the client has committed to hires and what is left.
import Order from "../models/order.model.js";

const COMMITTED = ["active", "delivered", "completed", "disputed"];

const sum = (orders) => orders.reduce((s, o) => s + (o.price || 0), 0);

/**
 * committed = hires that are paid (or under way); pending = hires waiting for payment whose
 * reservation hasn't expired. Both count against the budget, so two hires started at the same time
 * can't spend the same money.
 */
export const budgetUse = async (projectId, session = null) => {
  const orders = await Order.find({
    type: "project",
    projectId: String(projectId),
    $or: [{ status: { $in: COMMITTED } }, { status: "pending_payment", reservedUntil: { $gt: new Date() } }],
  })
    .select("price status")
    .session(session)
    .lean();
  return {
    committed: sum(orders.filter((o) => o.status !== "pending_payment")),
    pending: sum(orders.filter((o) => o.status === "pending_payment")),
  };
};

export const committedFor = async (projectId, session = null) => {
  const { committed, pending } = await budgetUse(projectId, session);
  return committed + pending;
};

export const budgetSummary = async (project, session = null) => {
  if (!project.budget) return null;
  const { committed, pending } = await budgetUse(project._id, session);
  const supervisorFee = project.supervisorFee || 0;
  // The supervisor's share stays reserved until a supervisor is hired
  const reserved = project.supervisor?.enabled && !project.supervisor?.userId ? supervisorFee : 0;
  return {
    budget: project.budget,
    committed,
    pending,
    supervisorFee,
    reserved,
    remaining: Math.max(0, project.budget - committed - pending - reserved),
  };
};

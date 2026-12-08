// Budget control for projects: what the client has committed to hires and what is left.
import Order from "../models/order.model.js";

const ACTIVE = ["active", "delivered", "completed", "disputed"];

export const committedFor = async (projectId) => {
  const orders = await Order.find({ type: "project", projectId: String(projectId), status: { $in: ACTIVE } })
    .select("price")
    .lean();
  return orders.reduce((sum, o) => sum + (o.price || 0), 0);
};

export const budgetSummary = async (project) => {
  if (!project.budget) return null;
  const committed = await committedFor(project._id);
  const supervisorFee = project.supervisorFee || 0;
  // The supervisor's share stays reserved until a supervisor is hired
  const reserved = project.supervisor?.enabled && !project.supervisor?.userId ? supervisorFee : 0;
  return {
    budget: project.budget,
    committed,
    supervisorFee,
    reserved,
    remaining: Math.max(0, project.budget - committed - reserved),
  };
};

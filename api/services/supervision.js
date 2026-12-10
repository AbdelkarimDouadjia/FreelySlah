// The supervisor (intermediary): an optional, independent, experienced professional hired by the
// client to manage a project. Here: conflict-of-interest checks and reputation.
import Order from "../models/order.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import Review from "../models/review.model.js";
import SupervisorReport from "../models/supervisorReport.model.js";
import createError from "../utils/createError.js";

const PAID = ["active", "delivered", "completed", "disputed", "refund_pending", "refunded"];

/**
 * Prior relationships between two users that a client should know about before trusting
 * one to judge the other: orders between them, and projects they worked on together.
 */
export const relationships = async (a, b, { excludeProjectId } = {}) => {
  if (!a || !b || a === b) return [];
  const out = [];
  const orders = await Order.countDocuments({
    $or: [
      { buyerId: a, sellerId: b },
      { buyerId: b, sellerId: a },
    ],
    status: { $in: PAID },
  });
  if (orders) out.push(`${orders} earlier paid order${orders > 1 ? "s" : ""} between them`);
  const memberOf = (id) => ({ $or: [{ userId: id }, { hiredFreelancerId: id }, { "roles.freelancerId": id }, { "supervisor.userId": id }] });
  const shared = await Project.countDocuments({
    $and: [memberOf(a), memberOf(b), ...(excludeProjectId ? [{ _id: { $ne: excludeProjectId } }] : [])],
  });
  if (shared) out.push(`worked together on ${shared} other project${shared > 1 ? "s" : ""}`);
  return out;
};

/**
 * One person can't hold two seats on the same project: the supervisor judges the workers'
 * deliveries, so they can't also be one of them.
 */
export const assertNoSeatConflict = async (project, userId, kind) => {
  const pid = String(project._id);
  if (kind === "supervisor") {
    const isWorker = project.hiredFreelancerId === userId || (project.roles || []).some((r) => r.freelancerId === userId);
    const applied = await Proposal.exists({ projectId: pid, sellerId: userId, kind: "work", status: { $in: ["pending", "accepted"] } });
    if (isWorker || applied) {
      throw createError(409, "You applied or were hired to work on this project, so you can't also supervise it.", { code: "CONFLICT_OF_INTEREST" });
    }
  } else {
    const applied = await Proposal.exists({ projectId: pid, sellerId: userId, kind: "supervisor", status: { $in: ["pending", "accepted"] } });
    if (project.supervisor?.userId === userId || applied) {
      throw createError(409, "You applied or were hired to supervise this project, so you can't also work on it.", { code: "CONFLICT_OF_INTEREST" });
    }
  }
};

// ---------- qualifications ----------

/**
 * A verified supervisor has at least one credential backing their supervisor profile that an
 * admin verified and that hasn't expired. Years of experience and listed certifications are what
 * the person declares; only this is checked.
 */
export const isQualified = (user, now = new Date()) =>
  (user?.supervisorQualifications || []).some((q) => !q.validUntil || new Date(q.validUntil) > now);

/** The same rule as a MongoDB filter on users. */
export const qualifiedFilter = (now = new Date()) => ({
  supervisorQualifications: { $elemMatch: { $or: [{ validUntil: null }, { validUntil: { $gt: now } }] } },
});

/** Refuse a supervisor the project requires to be verified. */
export const assertQualifiedFor = (project, user) => {
  if (project.supervisor?.requireVerified && !isQualified(user)) {
    throw createError(400, "This project requires a supervisor with a verified qualification.", { code: "SUPERVISOR_NOT_VERIFIED" });
  }
};

// ---------- reputation ----------

const bayes = (avg, count, prior = 4, weight = 3) => (count ? (avg * count + prior * weight) / (count + weight) : 0);

/** Track record of supervisors, for the directory and profiles (one query per collection). */
export const supervisorStats = async (userIds) => {
  const ids = userIds.map(String);
  const [orders, reviews, reports] = await Promise.all([
    Order.find({ sellerId: { $in: ids }, "seat.kind": "supervisor", status: { $in: PAID } })
      .select("sellerId projectId status dispute.openedAt")
      .lean(),
    Review.aggregate([
      { $match: { sellerId: { $in: ids }, itemType: "hire", role: "supervisor" } },
      { $group: { _id: "$sellerId", sum: { $sum: "$star" }, count: { $sum: 1 } } },
    ]),
    SupervisorReport.aggregate([{ $match: { supervisorId: { $in: ids } } }, { $group: { _id: "$supervisorId", count: { $sum: 1 } } }]),
  ]);
  const projectIds = [...new Set(orders.map((o) => o.projectId))];
  const projects = await Project.find({ _id: { $in: projectIds } }).select("status acceptance.at").lean();
  const projectById = new Map(projects.map((p) => [String(p._id), p]));
  const out = {};
  for (const id of ids) {
    const mine = orders.filter((o) => o.sellerId === id);
    const r = reviews.find((x) => x._id === id);
    const avg = r ? r.sum / r.count : 0;
    const completed = mine.filter((o) => o.status === "completed").length;
    const refunded = mine.filter((o) => ["refund_pending", "refunded"].includes(o.status)).length;
    const supervisedProjects = [...new Set(mine.map((o) => o.projectId))];
    const delivered = supervisedProjects.filter((p) => {
      const proj = projectById.get(p);
      return proj && (proj.status === "completed" || proj.acceptance?.at);
    }).length;
    out[id] = {
      projectsSupervised: supervisedProjects.length,
      projectsDelivered: delivered,
      active: mine.filter((o) => ["active", "delivered", "disputed"].includes(o.status)).length,
      completed,
      refunded,
      disputes: mine.filter((o) => o.dispute?.openedAt).length,
      completionRate: completed + refunded ? Math.round((completed / (completed + refunded)) * 100) : null,
      rating: r ? Math.round(avg * 10) / 10 : null,
      ratingCount: r?.count || 0,
      reports: reports.find((x) => x._id === id)?.count || 0,
      // Ranking: rating shrunk towards 4★ when there are few reviews, then experience
      score: Math.round((bayes(avg, r?.count || 0) * 20 + Math.min(completed, 10)) * 10) / 10,
    };
  }
  return out;
};

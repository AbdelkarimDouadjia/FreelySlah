// Team formation on a real project: turns the pending proposals for the open roles into candidates,
// scores them, and asks the solver (services/teamFormation.js) for the best teams that fit the money
// left. Applying an option only re-splits the role budgets; hiring still goes through the normal,
// paid, per-proposal flow, so no money moves here.
import Order from "../models/order.model.js";
import Contract from "../models/contract.model.js";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import createError from "../utils/createError.js";
import { roundMoney } from "../utils/helpers.js";
import { budgetSummary, committedFor } from "./projectBudget.js";
import { roleFit } from "./matching.js";
import { formScheduledTeams } from "./teamSchedule.js";
import { DAY, capacityFor, candidateTiming } from "./availability.js";
import { withTransaction } from "./db.js";

// Quality = 50 % fit to the role + 30 % reputation + 10 % experience + 10 % supervisor recommendation
export const QUALITY_WEIGHTS = { fit: 0.5, rating: 0.3, experience: 0.1, recommended: 0.1 };
export const PRIOR_MEAN = 3.5; // Bayesian average: a new freelancer starts at 3.5★ …
export const PRIOR_WEIGHT = 3; // … worth three reviews, so one 5★ review doesn't beat twenty 4.8★ ones
const EXPERIENCE_CAP = 20; // completed jobs beyond which experience stops adding

/** Quality 1–100 and its parts. `opts` exists for the sensitivity study (eval/team-sensitivity.js). */
export const qualityParts = ({ fit, ratingSum = 0, ratingCount = 0, completed = 0, recommended = false }, { weights = QUALITY_WEIGHTS, priorMean = PRIOR_MEAN, priorWeight = PRIOR_WEIGHT } = {}) => {
  const rating = (priorMean * priorWeight + ratingSum) / (priorWeight + ratingCount) / 5;
  const experience = Math.min(1, Math.log1p(completed) / Math.log1p(EXPERIENCE_CAP));
  const parts = { fit, rating, experience, recommended: recommended ? 1 : 0 };
  const score = Object.entries(weights).reduce((s, [k, w]) => s + w * parts[k], 0);
  return { quality: Math.max(1, Math.round(100 * score)), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 100) / 100])) };
};

export const priceOf = (project, p) =>
  roundMoney(p.totalPrice || (project.budgetType === "hourly" ? p.hourlyPrice * (p.estimatedHours || 1) : p.hourlyPrice));

/** Roles nobody holds and with no hire waiting for payment. */
export const openRoles = async (project, session = null) => {
  const pid = String(project._id);
  const [orders, contracts] = await Promise.all([
    Order.find({ type: "project", projectId: pid, status: "pending_payment", "seat.kind": "work" }).select("seat").session(session).lean(),
    Contract.find({ projectId: pid, status: "pending", "seat.kind": "work" }).select("seat").session(session).lean(),
  ]);
  const busy = new Set([...orders, ...contracts].map((x) => String(x.seat?.roleId)));
  return project.roles.filter((r) => !r.freelancerId && !busy.has(String(r._id)));
};

/** Money the open roles can share: what is free in the budget, and what the other roles' plans leave. */
export const moneyFor = async (project, open, session = null) => {
  const summary = await budgetSummary(project, session);
  const openIds = new Set(open.map((r) => String(r._id)));
  const otherPlans = project.roles.filter((r) => !openIds.has(String(r._id))).reduce((s, r) => s + r.budget, 0);
  return { summary, available: Math.max(0, Math.min(summary.remaining, project.budget - project.supervisorFee - otherPlans)) };
};

export const teamOptions = async (project) => {
  if (!project.isTeam) throw createError(400, "Team options are for team projects.");
  if (!project.budget) throw createError(400, "Set a total budget first.");
  const open = await openRoles(project);
  const { summary, available } = await moneyFor(project, open);
  if (!open.length) return { budget: available, summary, roles: [], options: [], infeasible: null, candidates: [] };

  const proposals = await Proposal.find({
    projectId: String(project._id),
    kind: "work",
    status: "pending",
    roleId: { $in: open.map((r) => String(r._id)) },
  }).lean();
  const sellerIds = [...new Set(proposals.map((p) => p.sellerId))];
  const [users, done] = await Promise.all([
    User.find({ _id: { $in: sellerIds }, isSuspended: { $ne: true } }).select(USER_CARD_FIELDS).lean(),
    Order.aggregate([{ $match: { sellerId: { $in: sellerIds }, status: "completed" } }, { $group: { _id: "$sellerId", n: { $sum: 1 } } }]),
  ]);
  const userBy = new Map(users.map((u) => [String(u._id), u]));
  const doneBy = new Map(done.map((d) => [d._id, d.n]));
  const fits = new Map();
  for (const r of open) fits.set(String(r._id), await roleFit(project, r._id, proposals.filter((p) => p.roleId === String(r._id)).map((p) => p.sellerId)));

  const candidates = [];
  for (const p of proposals) {
    const u = userBy.get(p.sellerId);
    if (!u) continue;
    const f = fits.get(p.roleId).get(p.sellerId) || { fit: 0, matchedSkills: [], trades: [] };
    const recommended = Boolean(p.recommendation?.by && p.recommendation.by === project.supervisor?.userId);
    const { quality, parts } = qualityParts({ fit: f.fit, ratingSum: u.ratingSum, ratingCount: u.ratingCount, completed: doneBy.get(p.sellerId) || 0, recommended });
    candidates.push({
      id: String(p._id),
      roleId: p.roleId,
      freelancerId: p.sellerId,
      price: priceOf(project, p),
      quality,
      parts,
      matchedSkills: f.matchedSkills,
      completed: doneBy.get(p.sellerId) || 0,
      freelancer: u,
    });
  }
  // Time: day 0 is today or the project's start date; the deadline is the last day work may happen
  const today = new Date(new Date().toISOString().slice(0, 10));
  const day0 = project.startDate && project.startDate > today ? new Date(new Date(project.startDate).toISOString().slice(0, 10)) : today;
  const deadline = project.deadline ? Math.floor((new Date(project.deadline).getTime() - day0.getTime()) / DAY) + 1 : Infinity;
  const capacity = await capacityFor(sellerIds, { from: day0 });
  for (const c of candidates) {
    const p = proposals.find((x) => String(x._id) === c.id);
    const cap = capacity.get(c.freelancerId);
    const timing = candidateTiming({ plan: p.plan, hours: project.budgetType === "hourly" ? p.estimatedHours : null, capacity: cap, day0 });
    Object.assign(c, {
      release: timing.release,
      duration: timing.duration,
      absences: timing.absences,
      risk: timing.risk,
      schedulable: timing.schedulable,
      timing: { basis: timing.basis, issues: timing.issues, blocked: timing.blocked, weeklyHours: timing.weeklyHours ?? null },
      // Kept apart on purpose: what they declared, what hires already hold, what is only estimated
      capacity: { declared: cap.declared, confirmed: cap.confirmed, tentative: cap.tentative, estimated: cap.estimated, free: cap.free, status: cap.status },
    });
  }
  // Fully booked candidates can't be hired: shown, never put in a team
  const usable = candidates.filter((c) => !c.timing.blocked);
  const deps = new Set(open.map((r) => String(r._id)));
  const roles = open.map((r) => ({
    id: String(r._id),
    title: r.title,
    plannedBudget: r.budget,
    skills: r.skills,
    // A prerequisite already held by a hired freelancer is not part of this choice
    dependsOn: (r.dependsOn || []).filter((d) => deps.has(String(d))),
  }));
  const result = formScheduledTeams({ roles, candidates: usable, budget: available, deadline });
  const date = (d) => (d == null ? null : new Date(day0.getTime() + d * DAY).toISOString().slice(0, 10));
  for (const o of result.options) {
    o.finishDate = o.finish == null ? null : date(o.finish - 1);
    for (const p of o.picks) Object.assign(p, { startDate: date(p.start), finishDate: p.finish == null ? null : date(p.finish - 1) });
  }
  for (const r of result.infeasible?.remedies || []) if (r.finish != null) r.finishDate = date(r.finish - 1);
  for (const r of result.infeasible?.reasons || []) if (r.earliestFinish != null && Number.isFinite(r.earliestFinish)) r.earliestFinishDate = date(r.earliestFinish - 1);
  return {
    ...result,
    day0: date(0),
    deadlineDate: project.deadline ? new Date(project.deadline).toISOString().slice(0, 10) : null,
    summary,
    roles,
    candidates: candidates.map(({ absences, ...c }) => c),
  };
};

/**
 * Re-splits the budget so the chosen proposals fit their roles: each picked role's budget becomes the
 * picked price. Other open roles keep their plan when it still fits, otherwise share what is left in
 * proportion to their plans. Filled roles are never touched. Returns the project and the changes.
 */
export const applyTeam = async (project, picks) => {
  if (!project.isTeam || !project.budget) throw createError(400, "Team options are for team projects with a budget.");
  if (!Array.isArray(picks) || !picks.length) throw createError(400, "Choose at least one proposal.");
  const changes = [];
  await withTransaction(async (session) => {
    // Same per-project lock as hiring and editing
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1, workRev: 1 } }, { session });
    const fresh = await Project.findById(project._id).session(session);
    const open = await openRoles(fresh, session);
    const openIds = new Set(open.map((r) => String(r._id)));
    const chosen = new Map();
    const people = new Set();
    for (const pick of picks) {
      const proposal = await Proposal.findById(pick.proposalId).session(session);
      if (!proposal || proposal.projectId !== String(fresh._id) || proposal.kind !== "work" || proposal.status !== "pending") {
        throw createError(400, "One of the chosen proposals is no longer available. Refresh the options.");
      }
      if (!openIds.has(proposal.roleId)) throw createError(400, "One of the chosen roles is already filled or being hired.");
      if (chosen.has(proposal.roleId)) throw createError(400, "Choose one proposal per role.");
      if (people.has(proposal.sellerId)) throw createError(400, "A freelancer can hold only one role.");
      chosen.set(proposal.roleId, priceOf(fresh, proposal));
      people.add(proposal.sellerId);
    }
    const { available } = await moneyFor(fresh, open, session);
    const pickedTotal = [...chosen.values()].reduce((s, x) => s + x, 0);
    if (pickedTotal > available) throw createError(400, `These proposals cost ${pickedTotal} DZD but only ${available} DZD is free for the open roles.`);
    const others = open.filter((r) => !chosen.has(String(r._id)));
    const othersPlan = others.reduce((s, r) => s + r.budget, 0);
    const left = available - pickedTotal;
    const scale = othersPlan > left ? left / othersPlan : 1;
    for (const r of open) {
      const to = chosen.has(String(r._id)) ? chosen.get(String(r._id)) : Math.floor(r.budget * scale);
      if (to !== r.budget) changes.push({ roleId: String(r._id), title: r.title, from: r.budget, to });
      r.budget = Math.max(1, to);
    }
    const planned = fresh.roles.reduce((s, r) => s + r.budget, 0) + fresh.supervisorFee;
    if (planned > fresh.budget) throw createError(400, "Too little is left for the other open roles. Remove a role or raise the budget first.");
    const used = await committedFor(fresh._id, session);
    if (fresh.budget < used) throw createError(400, "The budget no longer covers what is committed.");
    await fresh.save({ session });
    project = fresh;
  });
  return { project, changes };
};

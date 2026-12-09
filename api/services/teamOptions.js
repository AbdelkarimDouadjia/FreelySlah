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
import { DAY, capacityFor, candidateTiming, hirePlan, prerequisiteStatus } from "./availability.js";
import { scheduleTeam } from "./teamSchedule.js";
import { notify } from "./notify.js";
import { withTransaction } from "./db.js";

// Quality = 50 % fit to the role + 30 % reputation + 10 % experience + 10 % supervisor recommendation
export const QUALITY_WEIGHTS = { fit: 0.5, rating: 0.3, experience: 0.1, recommended: 0.1 };
export const PRIOR_MEAN = 3.5; // Bayesian average: a new freelancer starts at 3.5★ …
export const PRIOR_WEIGHT = 3; // … worth three reviews, so one 5★ review doesn't beat twenty 4.8★ ones
const EXPERIENCE_CAP = 20;
const normalise = (w) => {
  const t = Object.values(w).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v / t]));
};
/**
 * Ranking policies the client can choose. "standard" is the default and unchanged. "no_experience"
 * drops the experience term (the others keep their proportions): in the sensitivity study it lifted
 * newcomers' selection most at the smallest quality cost (synthetic data, see docs/TEAM_FORMATION.md).
 */
export const QUALITY_POLICIES = {
  standard: QUALITY_WEIGHTS,
  no_experience: normalise({ ...QUALITY_WEIGHTS, experience: 0 }),
};
/** No completed job and no review on the platform. */
export const isNewcomer = ({ completed = 0, ratingCount = 0 }) => !completed && !ratingCount; // completed jobs beyond which experience stops adding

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

/** Calendar for scheduling a project: day 0 is today or its start date; the deadline day is inclusive. */
export const projectCalendar = (project, now = new Date()) => {
  const today = new Date(now.toISOString().slice(0, 10));
  const day0 = project.startDate && project.startDate > today ? new Date(new Date(project.startDate).toISOString().slice(0, 10)) : today;
  const deadline = project.deadline ? Math.floor((new Date(project.deadline).getTime() - day0.getTime()) / DAY) + 1 : Infinity;
  const date = (d) => (d == null ? null : new Date(day0.getTime() + d * DAY).toISOString().slice(0, 10));
  return { today, day0, deadline, date };
};

/**
 * Everything the scheduler needs about time for these proposals: each one's timing (capacity,
 * declared plan) and the roles with their dependencies. A prerequisite role that is already hired
 * is not part of the choice but still constrains it: its planned end becomes the earliest start of
 * the roles waiting for it, and when that end is unknown, overdue or disputed no date is promised.
 */
export const timeContext = async (project, open, proposals, { session = null } = {}) => {
  const { day0, deadline, date } = projectCalendar(project);
  const openIds = new Set(open.map((r) => String(r._id)));
  const known = new Set(project.roles.map((r) => String(r._id)));
  const hiredDeps = [...new Set(open.flatMap((r) => (r.dependsOn || []).map(String)).filter((d) => known.has(d) && !openIds.has(d)))];
  const status = await prerequisiteStatus(project, hiredDeps, { session });
  const gates = new Map();
  for (const r of open) {
    const gate = { release: 0, issues: [], waitsFor: [] };
    for (const d of (r.dependsOn || []).map(String)) {
      const s = status.get(d);
      if (!s || s.state === "done") continue;
      if (s.state === "planned") {
        const day = Math.max(0, Math.ceil((s.end.getTime() - day0.getTime()) / DAY));
        gate.release = Math.max(gate.release, day);
        gate.waitsFor.push({ roleId: d, title: s.title, state: s.state, endDate: date(day - 1), tentative: Boolean(s.tentative) });
      } else {
        gate.issues.push(`prerequisite_${s.state === "open" ? "unknown" : s.state}`);
        gate.waitsFor.push({ roleId: d, title: s.title, state: s.state });
      }
    }
    gates.set(String(r._id), gate);
  }
  const sellerIds = [...new Set(proposals.map((p) => p.sellerId))];
  const capacity = await capacityFor(sellerIds, { from: day0, session });
  const timingFor = (p) => {
    const cap = capacity.get(p.sellerId);
    const t = candidateTiming({ plan: p.plan, hours: project.budgetType === "hourly" ? p.estimatedHours : null, capacity: cap, day0 });
    const gate = gates.get(String(p.roleId)) || { release: 0, issues: [], waitsFor: [] };
    const out = {
      ...t,
      issues: [...(t.issues || []), ...gate.issues],
      waitsFor: gate.waitsFor,
      capacity: { declared: cap.declared, confirmed: cap.confirmed, tentative: cap.tentative, estimated: cap.estimated, free: cap.free, status: cap.status },
    };
    if (out.schedulable) {
      out.release = Math.max(t.release, gate.release);
      if (gate.issues.length) out.schedulable = false;
    }
    return out;
  };
  const roles = open.map((r) => ({
    id: String(r._id),
    title: r.title,
    plannedBudget: r.budget,
    skills: r.skills,
    // Hired prerequisites are folded into the candidates' earliest start above
    dependsOn: (r.dependsOn || []).map(String).filter((d) => openIds.has(d)),
  }));
  const prerequisites = [...status.entries()].map(([roleId, s]) => ({ roleId, title: s.title, state: s.state, endDate: s.end ? date(Math.ceil((s.end.getTime() - day0.getTime()) / DAY) - 1) : null }));
  return { day0, deadline, date, roles, timingFor, prerequisites };
};

export const teamOptions = async (project, { policy = "standard" } = {}) => {
  const weights = QUALITY_POLICIES[policy];
  if (!weights) throw createError(400, `Unknown ranking policy. Use one of: ${Object.keys(QUALITY_POLICIES).join(", ")}.`);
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
    const completed = doneBy.get(p.sellerId) || 0;
    const { quality, parts } = qualityParts({ fit: f.fit, ratingSum: u.ratingSum, ratingCount: u.ratingCount, completed, recommended }, { weights });
    candidates.push({
      id: String(p._id),
      roleId: p.roleId,
      freelancerId: p.sellerId,
      price: priceOf(project, p),
      quality,
      parts,
      matchedSkills: f.matchedSkills,
      completed,
      newcomer: isNewcomer({ completed, ratingCount: u.ratingCount || 0 }),
      freelancer: u,
    });
  }
  const time = await timeContext(project, open, proposals);
  for (const c of candidates) {
    const t = time.timingFor(proposals.find((x) => String(x._id) === c.id));
    Object.assign(c, {
      release: t.release,
      duration: t.duration,
      absences: t.absences,
      risk: t.risk,
      schedulable: t.schedulable,
      timing: { basis: t.basis, issues: t.issues, blocked: t.blocked, weeklyHours: t.weeklyHours ?? null, waitsFor: t.waitsFor },
      // Kept apart on purpose: what they declared, what hires already hold, what is only estimated
      capacity: t.capacity,
    });
  }
  // Fully booked candidates can't be hired: shown, never put in a team
  const usable = candidates.filter((c) => !c.timing.blocked);
  const { roles, deadline, date } = time;
  const result = formScheduledTeams({ roles, candidates: usable, budget: available, deadline });
  for (const o of result.options) {
    o.finishDate = o.finish == null ? null : date(o.finish - 1);
    for (const p of o.picks) Object.assign(p, { startDate: date(p.start), finishDate: p.finish == null ? null : date(p.finish - 1) });
  }
  for (const r of result.infeasible?.remedies || []) if (r.finish != null) r.finishDate = date(r.finish - 1);
  for (const r of result.infeasible?.reasons || []) if (r.earliestFinish != null && Number.isFinite(r.earliestFinish)) r.earliestFinishDate = date(r.earliestFinish - 1);
  return {
    ...result,
    day0: date(0),
    policy,
    policies: Object.keys(QUALITY_POLICIES),
    prerequisites: time.prerequisites,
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
  let schedules = [];
  await withTransaction(async (session) => {
    changes.length = 0; // a retried transaction starts over
    // Same per-project lock as hiring and editing
    await Project.updateOne({ _id: project._id }, { $inc: { hireSeq: 1, workRev: 1 } }, { session });
    const fresh = await Project.findById(project._id).session(session);
    const open = await openRoles(fresh, session);
    const openIds = new Set(open.map((r) => String(r._id)));
    const chosen = new Map();
    const people = new Set();
    const docs = [];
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
      docs.push(proposal);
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
    schedules = await fixSchedules(fresh, open, docs, session);
    project = fresh;
  });
  for (const x of schedules.filter((x) => x.status === "proposed" && x.changed)) {
    notify(x.sellerId, {
      type: "proposal",
      title: "Please confirm a new schedule",
      message: `The client chose your proposal for "${x.title}" with ${x.start} – ${x.lastDay}, ${x.weeklyHours ?? "?"} h a week. They can hire you once you agree.`,
      link: `/project/${project._id}`,
    });
  }
  return { project, changes, schedules: schedules.map(({ sellerId, changed, ...x }) => x) };
};

const ymd = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

/**
 * Inside applyTeam's transaction: schedule the chosen proposals together and store each one's slot
 * on the proposal. A slot equal to what the freelancer offered is agreed at once; any other (later or
 * earlier start, a different length, other weekly hours) waits for the freelancer's agreement.
 */
const fixSchedules = async (project, open, docs, session) => {
  const time = await timeContext(project, open, docs, { session });
  const timing = new Map(docs.map((p) => [String(p._id), time.timingFor(p)]));
  const { byRole } = scheduleTeam(
    time.roles,
    docs.map((p) => ({ roleId: p.roleId, ...timing.get(String(p._id)) }))
  );
  const at = (d) => new Date(time.day0.getTime() + d * DAY);
  const dayOf = (d) => Math.floor((new Date(d).getTime() - time.day0.getTime()) / DAY);
  const out = [];
  for (const p of docs) {
    const t = timing.get(String(p._id));
    const slot = byRole[String(p.roleId)];
    const title = project.roles.id(p.roleId)?.title || "";
    const prev = p.schedule || {};
    if (!slot || slot.start == null || !Number.isFinite(slot.finish)) {
      // No date can be promised (unknown capacity, a prerequisite with no end, one not chosen)
      const changed = prev.status !== "none";
      if (changed) p.schedule = { status: "none", rev: (prev.rev || 0) + 1 };
      await p.save({ session });
      out.push({ proposalId: String(p._id), roleId: p.roleId, title, sellerId: p.sellerId, status: "none", issues: t.issues || [], changed });
      continue;
    }
    const start = at(slot.start);
    const end = at(slot.finish);
    const weeklyHours = t.weeklyHours ?? null;
    const offered = hirePlan(p, { from: time.day0, hours: project.budgetType === "hourly" ? p.estimatedHours : null, workPlan: t.capacity.declared });
    const changes = [];
    const s0 = dayOf(offered.start);
    if (slot.start > s0) changes.push("later_start");
    if (slot.start < s0) changes.push("earlier_start");
    if (!offered.end) changes.push("dates_set");
    else if (slot.finish - slot.start !== dayOf(offered.end) - s0) changes.push(slot.finish - slot.start > dayOf(offered.end) - s0 ? "longer" : "shorter");
    if (weeklyHours !== (offered.weeklyHours ?? null)) changes.push(weeklyHours != null && offered.weeklyHours != null && weeklyHours < offered.weeklyHours ? "fewer_hours" : "other_hours");
    const same = prev.status === "agreed" && +prev.start === +start && +prev.end === +end && (prev.weeklyHours ?? null) === weeklyHours;
    if (!same) {
      p.schedule = {
        status: changes.length ? "proposed" : "agreed",
        start,
        end,
        weeklyHours,
        durationDays: slot.finish - slot.start,
        asOffered: !changes.length,
        changes,
        rev: (prev.rev || 0) + 1,
        proposedAt: new Date(),
        respondedAt: null,
      };
    }
    await p.save({ session });
    out.push({
      proposalId: String(p._id),
      roleId: p.roleId,
      title,
      sellerId: p.sellerId,
      status: p.schedule.status,
      start: ymd(start),
      lastDay: ymd(at(slot.finish - 1)),
      weeklyHours,
      changes: p.schedule.changes,
      pastDeadline: slot.finish > time.deadline,
      changed: !same,
    });
  }
  return out;
};

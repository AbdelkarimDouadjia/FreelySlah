// Freelancer availability and capacity.
//
// Three sources, never mixed up:
//   declared  – what the freelancer says on their profile (weekly hours, earliest start, maximum
//               number of jobs at once, absences) or in a proposal (start, duration, hours a week)
//   confirmed – hours a week reserved by hires: tentatively while the payment is pending (until the
//               order's reservedUntil), for real once paid, released when the work ends
//   estimated – active jobs that carry no plan (gig orders, older hires) are assumed to take
//               ESTIMATED_HOURS_PER_JOB hours a week; always reported as an estimate
// Missing information is unknown, never unlimited: a freelancer without declared weekly hours has
// no known free capacity, and the team optimizer never promises a date for them.
import Order from "../models/order.model.js";
import Contract from "../models/contract.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { AGENT_DAYS } from "./agents/seats.js";

export const DAY = 86_400_000;
export const ESTIMATED_HOURS_PER_JOB = 10;
export const MAX_WEEK_HOURS = 60; // nobody is scheduled beyond this, whatever they declare
const RUNNING = ["active", "delivered", "disputed"];

// Timing risk used by the robust option: how much a duration may slip, by what it rests on
export const RISK = { declared: 0.1, withEstimates: 0.25, proposalOnly: 0.35 };

const overlaps = (c, from, to) => (!c.end || new Date(c.end) > from) && (!c.start || !to || new Date(c.start) < to);

/**
 * Pure. What a freelancer has free in a window, from their declared plan and their commitments.
 * commitments: [{ kind: "confirmed"|"tentative", weeklyHours|null, start, end }]. All commitments
 * overlapping the window are added up (a conservative reading: they may not overlap each other).
 */
export const summarizeCapacity = ({ workPlan = {}, commitments = [], from = new Date(), to = null }) => {
  const inWindow = commitments.filter((c) => overlaps(c, from, to));
  const part = (kind) => {
    const xs = inWindow.filter((c) => c.kind === kind && c.weeklyHours != null);
    return { weeklyHours: xs.reduce((s, c) => s + c.weeklyHours, 0), jobs: xs.length };
  };
  const unplanned = inWindow.filter((c) => c.weeklyHours == null);
  const confirmed = part("confirmed");
  const tentative = part("tentative");
  const estimated = { weeklyHours: unplanned.length * ESTIMATED_HOURS_PER_JOB, jobs: unplanned.length, perJob: ESTIMATED_HOURS_PER_JOB };
  const declared = {
    weeklyHours: workPlan?.weeklyHours ?? null,
    earliestStart: workPlan?.earliestStart ?? null,
    maxConcurrentJobs: workPlan?.maxConcurrentJobs ?? null,
    absences: (workPlan?.absences || []).map((a) => ({ from: a.from, to: a.to })),
  };
  const used = confirmed.weeklyHours + tentative.weeklyHours + estimated.weeklyHours;
  const jobs = inWindow.length;
  const free = declared.weeklyHours == null ? null : Math.max(0, Math.min(declared.weeklyHours, MAX_WEEK_HOURS) - used);
  const status =
    declared.maxConcurrentJobs != null && jobs >= declared.maxConcurrentJobs
      ? "max_jobs"
      : declared.weeklyHours == null
        ? "unknown"
        : free <= 0
          ? "full"
          : "ok";
  return { declared, confirmed, tentative, estimated, used, jobs, free, status };
};

/**
 * A freelancer's commitments now: paid running work (confirmed), hires waiting for a payment that
 * hasn't expired (tentative), and running work without a plan (estimated by summarizeCapacity).
 * exclude: { orderId, contractId } — the hire being checked, so it doesn't count against itself.
 */
export const loadCommitments = async (userIds, { session = null, exclude = {}, now = new Date() } = {}) => {
  const ids = [].concat(userIds).map(String);
  const [orders, contracts] = await Promise.all([
    Order.find({
      sellerId: { $in: ids },
      type: { $in: ["gig", "project"] },
      $or: [{ status: { $in: RUNNING } }, { status: "pending_payment", reservedUntil: { $gt: now } }],
    })
      .select("sellerId status plan contractId")
      .session(session)
      .lean(),
    Contract.find({ freelancerId: { $in: ids }, status: { $in: ["active", "pending"] } })
      .select("freelancerId status plan")
      .session(session)
      .lean(),
  ]);
  const by = new Map(ids.map((id) => [id, []]));
  const fromPlan = (x) => ({ weeklyHours: x.plan?.weeklyHours ?? null, start: x.plan?.start ?? null, end: x.plan?.end ?? null });
  // A pending contract holds capacity only while its first payment is still awaited in time
  const awaited = new Set(orders.filter((o) => o.contractId && o.status === "pending_payment").map((o) => o.contractId));
  for (const c of contracts) {
    if (String(c._id) === String(exclude.contractId || "")) continue;
    if (c.status === "pending" && !awaited.has(String(c._id))) continue;
    by.get(c.freelancerId)?.push({ kind: c.status === "active" ? "confirmed" : "tentative", ...fromPlan(c), ref: `contract:${c._id}` });
  }
  for (const o of orders) {
    if (o.contractId || String(o._id) === String(exclude.orderId || "")) continue; // contracts counted above
    by.get(o.sellerId)?.push({ kind: o.status === "pending_payment" ? "tentative" : "confirmed", ...fromPlan(o), ref: `order:${o._id}` });
  }
  return by;
};

/** Capacity of several freelancers for a window starting at `from`. */
export const capacityFor = async (userIds, { from = new Date(), to = null, session = null } = {}) => {
  const ids = [...new Set([].concat(userIds).map(String))];
  const [users, commitments] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("workPlan").session(session).lean(),
    loadCommitments(ids, { session }),
  ]);
  const plans = new Map(users.map((u) => [String(u._id), u.workPlan]));
  return new Map(ids.map((id) => [id, summarizeCapacity({ workPlan: plans.get(id), commitments: commitments.get(id), from, to })]));
};

const dayOf = (d, day0) => Math.floor((new Date(d).getTime() - day0.getTime()) / DAY);

/**
 * Pure. How a proposal fits in time, as the team optimizer needs it.
 * plan: the proposal's { startDate, durationDays, weeklyHours }; hours: total hours for hourly
 * projects (null for fixed price); capacity: summarizeCapacity(); day0: the project's first day.
 * Returns { schedulable, release, duration, absences, risk, weeklyHours, basis, issues, blocked }.
 */
export const candidateTiming = ({ plan = {}, hours = null, capacity, day0 }) => {
  const issues = [];
  const declared = capacity.declared;
  if (capacity.status === "max_jobs") return { schedulable: false, blocked: "max_jobs", basis: "declared", issues: ["max_jobs"] };
  let weekly = plan?.weeklyHours ?? null;
  let duration = plan?.durationDays ?? null;
  if (duration == null && hours > 0) {
    const w = weekly ?? declared.weeklyHours;
    if (w > 0) {
      duration = Math.ceil((hours / Math.min(w, MAX_WEEK_HOURS)) * 7);
      weekly = weekly ?? w;
    }
  }
  if (duration == null) return { schedulable: false, blocked: null, basis: "unknown", issues: ["no_schedule"] };
  if (weekly == null && hours > 0) weekly = Math.ceil((hours * 7) / duration);

  let basis;
  let risk;
  if (capacity.free == null) {
    // Only the proposal says how much time they have: plausible, unverified
    basis = "proposal_only";
    risk = RISK.proposalOnly;
    issues.push("capacity_unverified");
    if (weekly != null && weekly + capacity.used > MAX_WEEK_HOURS) return { schedulable: false, blocked: "full", basis, issues: [...issues, "full"] };
  } else {
    basis = capacity.estimated.jobs ? "declared_with_estimates" : "declared";
    risk = capacity.estimated.jobs ? RISK.withEstimates : RISK.declared;
    if (capacity.free <= 0) return { schedulable: false, blocked: "full", basis, issues: ["full"] };
    if (weekly != null && weekly > capacity.free) {
      // They can't give the hours they offered: the same work takes longer at what is free
      duration = Math.ceil((duration * weekly) / capacity.free);
      weekly = capacity.free;
      issues.push("stretched");
    }
  }
  const release = Math.max(0, declared.earliestStart ? dayOf(declared.earliestStart, day0) : 0, plan?.startDate ? dayOf(plan.startDate, day0) : 0);
  // Absences: `to` is the last day away (inclusive)
  const absences = (declared.absences || [])
    .map((a) => [dayOf(a.from, day0), dayOf(a.to, day0) + 1])
    .filter(([a, b]) => b > 0 && b > a)
    .map(([a, b]) => [Math.max(0, a), b]);
  return { schedulable: true, blocked: null, release, duration, absences, risk, weeklyHours: weekly, basis, issues };
};

/** The schedule a hire reserves: dates from the proposal's plan, starting no earlier than the day of `from`. */
export const hirePlan = (proposal, { from = new Date(), hours = null, workPlan = null } = {}) => {
  const p = proposal?.plan || {};
  // Whole days, like the team optimizer: work starts on a day, not at the minute of hiring
  const dayStart = (d) => Math.floor(new Date(d).getTime() / DAY) * DAY;
  const start = new Date(Math.max(dayStart(from), p.startDate ? dayStart(p.startDate) : 0, workPlan?.earliestStart ? dayStart(workPlan.earliestStart) : 0));
  let duration = p.durationDays ?? null;
  let weekly = p.weeklyHours ?? null;
  if (duration == null && hours > 0 && (weekly ?? workPlan?.weeklyHours) > 0) duration = Math.ceil((hours / (weekly ?? workPlan.weeklyHours)) * 7);
  if (weekly == null && hours > 0 && duration) weekly = Math.ceil((hours * 7) / duration);
  return { start, end: duration ? new Date(start.getTime() + duration * DAY) : null, weeklyHours: weekly };
};

/**
 * Inside a hire's transaction: take the freelancer's capacity lock, then refuse when the hire would
 * break a limit they declared (weekly hours, number of jobs at once). A freelancer who declared
 * nothing can still be hired — the client decides — and the result says the capacity is unverified.
 * Returns { checked: boolean, capacity }.
 */
export const reserveCapacity = async (freelancerId, plan, { session, exclude = {} } = {}) => {
  await User.updateOne({ _id: freelancerId }, { $inc: { capacitySeq: 1 } }, { session });
  const user = await User.findById(freelancerId).select("workPlan").session(session).lean();
  const commitments = (await loadCommitments(freelancerId, { session, exclude })).get(String(freelancerId));
  const from = plan?.start ? new Date(plan.start) : new Date();
  const capacity = summarizeCapacity({ workPlan: user?.workPlan, commitments, from, to: plan?.end ? new Date(plan.end) : null });
  const max = capacity.declared.maxConcurrentJobs;
  if (max != null && capacity.jobs >= max) {
    throw createError(409, `This freelancer already has ${capacity.jobs} job(s) at that time, the most they take at once.`, {
      code: "CAPACITY_MAX_JOBS",
      capacity: { jobs: capacity.jobs, max },
    });
  }
  if (capacity.free != null) {
    // A hire without planned hours is counted like any other unplanned job: the same estimate the
    // capacity summary uses for running work, so a hire and the summary never disagree
    const need = plan?.weeklyHours ?? ESTIMATED_HOURS_PER_JOB;
    if (need > capacity.free) {
      throw createError(409, `This freelancer has ${capacity.free} h a week free at that time and this job needs ${need} h.`, {
        code: "CAPACITY_FULL",
        capacity: { free: capacity.free, need, estimated: plan?.weeklyHours == null },
      });
    }
  }
  return { checked: capacity.free != null || max != null, capacity };
};

const DONE_ORDER = ["completed", "delivered"];
const LIVE_ORDER = ["pending_payment", "active", "delivered", "disputed", "completed"];

/**
 * A role held by an agent is done once the client accepted a result. Until then its end follows the
 * roles it waits for, plus the day planned for the client to run it and check the result.
 */
const agentRoleStatus = (role, states, now) => {
  if (role.agent.doneAt) return { state: "done" };
  const stuck = ["disputed", "overdue", "unknown", "open"].find((state) => states.some((s) => s.state === state));
  if (stuck) return { state: stuck, agent: true };
  const today = new Date(now.toISOString().slice(0, 10)).getTime();
  const from = Math.max(today, ...states.filter((s) => s.end).map((s) => s.end.getTime()));
  return { state: "planned", start: null, end: new Date(from + AGENT_DAYS * DAY), tentative: true, agent: true };
};

/**
 * When the work of hired roles that other roles depend on is expected to be finished.
 * roleIds: the prerequisite roles to look up. Returns Map roleId -> one of
 *   { state: "done" }                       – delivered or completed: no constraint
 *   { state: "planned", end, tentative }    – running (or awaiting payment) with a known end date
 *   { state: "unknown" | "overdue" | "disputed", ... } – no date can be promised after it
 *   { state: "open" }                       – nobody holds the role yet
 */
export const prerequisiteStatus = async (project, roleIds, { session = null, now = new Date() } = {}) => {
  const ids = [...new Set(roleIds.map(String))];
  if (!ids.length) return new Map();
  const pid = String(project._id);
  const roles = new Map((project.roles || []).map((r) => [String(r._id), r]));
  const held = (role) => Boolean(role?.agent) && !role.freelancerId;
  const before = (role) => (held(role) && !role.agent.doneAt ? (role.dependsOn || []).map(String).filter((d) => roles.has(d)) : []);
  // An agent's role depends on the ones before it: they are all looked up at once, and each is worked out once
  const wanted = new Set(ids);
  for (const id of wanted) for (const d of before(roles.get(id))) wanted.add(d);
  const [orders, contracts] = await Promise.all([
    Order.find({ projectId: pid, "seat.kind": "work", "seat.roleId": { $in: [...wanted] }, status: { $in: LIVE_ORDER } })
      .select("seat status plan contractId reservedUntil createdAt")
      .session(session)
      .lean(),
    Contract.find({ projectId: pid, "seat.kind": "work", "seat.roleId": { $in: [...wanted] }, status: { $in: ["pending", "active", "completed", "ended"] } })
      .select("seat status plan createdAt")
      .session(session)
      .lean(),
  ]);
  const hired = (roleId) => {
    const role = roles.get(roleId);
    const title = role?.title || null;
    const mine = (xs) => xs.filter((x) => String(x.seat?.roleId) === roleId).sort((a, b) => b.createdAt - a.createdAt);
    const contract = mine(contracts)[0];
    const contractOrders = contract ? mine(orders).filter((o) => String(o.contractId) === String(contract._id)) : [];
    const order = mine(orders).find((o) => !o.contractId && (o.status !== "pending_payment" || (o.reservedUntil && o.reservedUntil > now)));
    let hire = null;
    if (contract && (!order || contract.createdAt >= order.createdAt)) {
      if (["completed", "ended"].includes(contract.status)) hire = { state: "done" };
      else if (contractOrders.some((o) => o.status === "disputed")) hire = { state: "disputed" };
      else hire = { plan: contract.plan, tentative: contract.status === "pending" };
    } else if (order) {
      if (DONE_ORDER.includes(order.status)) hire = { state: "done" };
      else if (order.status === "disputed") hire = { state: "disputed" };
      else hire = { plan: order.plan, tentative: order.status === "pending_payment" };
    }
    if (!hire) return { state: role?.freelancerId ? "unknown" : "open", title };
    if (hire.state) return { ...hire, title };
    const end = hire.plan?.end ? new Date(hire.plan.end) : null;
    if (!end) return { state: "unknown", title };
    if (end <= now) return { state: "overdue", end, title };
    return { state: "planned", start: hire.plan?.start ? new Date(hire.plan.start) : null, end, tentative: hire.tentative, title };
  };
  const known = new Map();
  const statusOf = (roleId) => {
    if (!known.has(roleId)) {
      const role = roles.get(roleId);
      known.set(roleId, held(role) ? { ...agentRoleStatus(role, before(role).map(statusOf), now), title: role.title } : hired(roleId));
    }
    return known.get(roleId);
  };
  return new Map(ids.map((id) => [id, statusOf(id)]));
};

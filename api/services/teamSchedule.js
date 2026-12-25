// Scheduling-aware team formation: choose at most one candidate (a proposal) per open role so that the
// team fits the money left AND finishes by the deadline, given when each freelancer can start, how
// long they need, their absences, and the order in which roles depend on each other.
//
// Time is counted in whole days from the project's day 0. Each candidate carries:
//   release   – first day they can start (their own earliest start, their proposal's start date)
//   duration  – working days they need for the role
//   absences  – [[from, to), …] days they don't work (the work stops and resumes after)
//   risk      – 0..1, how much their timing may slip (unverified capacity is riskier)
//   schedulable – false when their availability is unknown: such a candidate is never treated as
//                 available at any time; they can only appear in options that need no schedule
// Roles carry dependsOn: [roleId] (finish-to-start). Distinct freelancers per role, so the earliest
// schedule of a chosen team is a longest-path pass and needs no resource levelling.
//
// The exact solver is a branch and bound in a topological order of the roles with cost, quality and
// finish-time bounds; the budget-only solver (teamFormation.js) is unchanged and is what this one
// reduces to with no deadline and no dependencies (checked in tests and in eval/run-schedule.js).
// Pure functions: no database.

const NODE_LIMIT = 2_000_000;
export const TIME_LIMIT_MS = 1000; // per solve: past this the best team found so far is returned, flagged unproven
const COVER = 1_000_000; // covering one more role beats any quality difference (partial teams)
export const ROBUST_BUDGET_SHARE = 0.9; // the robust option keeps 10 % of the money aside …
// … and must still finish when every freelancer's duration slips by their risk

export const OBJECTIVES = ["quality", "cost", "earliest", "balanced", "robust"];

const sortAbs = (absences = []) =>
  absences
    .filter((a) => Array.isArray(a) && a[1] > a[0])
    .map(([a, b]) => [a, b])
    .sort((x, y) => x[0] - y[0]);

/** First working day at or after `start`, and the day the work ends (exclusive), skipping absences. */
export const finishAt = (c, start) => {
  if (c.schedulable === false) return { start: null, finish: Infinity };
  let t = start;
  let remaining = c.duration || 0;
  let first = null;
  for (const [from, to] of c.absences || []) {
    if (to <= t) continue;
    if (from >= t + remaining) break;
    const work = Math.max(0, from - t);
    if (work > 0 && first === null) first = t;
    remaining -= work;
    t = Math.max(t, to);
  }
  if (first === null) first = t;
  return { start: first, finish: t + remaining };
};

/** A topological order of the roles (ties: fewer candidates first), or the roles on a cycle. */
export const topoOrder = (roles, sizeOf = () => 0) => {
  const ids = new Set(roles.map((r) => String(r.id)));
  const indeg = new Map(roles.map((r) => [String(r.id), 0]));
  const next = new Map(roles.map((r) => [String(r.id), []]));
  for (const r of roles) {
    for (const d of r.dependsOn || []) {
      if (!ids.has(String(d)) || String(d) === String(r.id)) continue;
      indeg.set(String(r.id), indeg.get(String(r.id)) + 1);
      next.get(String(d)).push(String(r.id));
    }
  }
  const byId = new Map(roles.map((r) => [String(r.id), r]));
  const ready = roles.filter((r) => !indeg.get(String(r.id)));
  const out = [];
  while (ready.length) {
    ready.sort((a, b) => sizeOf(a) - sizeOf(b) || String(a.id).localeCompare(String(b.id)));
    const r = ready.shift();
    out.push(r);
    for (const n of next.get(String(r.id))) {
      indeg.set(n, indeg.get(n) - 1);
      if (!indeg.get(n)) ready.push(byId.get(n));
    }
  }
  if (out.length !== roles.length) return { order: null, cycle: roles.filter((r) => indeg.get(String(r.id)) > 0).map((r) => String(r.id)) };
  return { order: out, cycle: null };
};

/** Dependencies restricted to the given roles (a dropped role no longer constrains the others). */
const depsWithin = (roles) => {
  const ids = new Set(roles.map((r) => String(r.id)));
  return new Map(roles.map((r) => [String(r.id), (r.dependsOn || []).map(String).filter((d) => ids.has(d) && d !== String(r.id))]));
};

/** Earliest schedule of a chosen team: { byRole: {roleId: {start, finish}}, makespan, critical }. */
export const scheduleTeam = (roles, picks) => {
  const deps = depsWithin(roles);
  const { order } = topoOrder(roles);
  const pick = new Map(picks.map((c) => [String(c.roleId), c]));
  const byRole = {};
  let makespan = 0;
  for (const r of order || []) {
    const c = pick.get(String(r.id));
    if (!c) continue;
    const ready = Math.max(0, ...deps.get(String(r.id)).map((d) => (byRole[d] ? byRole[d].finish : Infinity)));
    if (c.schedulable === false || !Number.isFinite(ready)) {
      byRole[String(r.id)] = { start: null, finish: Infinity };
      makespan = Infinity;
      continue;
    }
    const { start, finish } = finishAt(c, Math.max(c.release || 0, ready));
    byRole[String(r.id)] = { start, finish, waitedFor: ready > (c.release || 0) ? deps.get(String(r.id)).find((d) => byRole[d]?.finish === ready) || null : null };
    makespan = Math.max(makespan, finish);
  }
  // Critical path: from the last role to finish, back through what it waited for
  const critical = [];
  if (Number.isFinite(makespan) && picks.length) {
    let cur = Object.keys(byRole).find((k) => byRole[k].finish === makespan);
    while (cur) {
      critical.unshift(cur);
      cur = byRole[cur].waitedFor;
    }
  }
  return { byRole, makespan, critical };
};

const scoreFor = (objective, ref) => {
  switch (objective) {
    case "cost":
      return (q, cost, mk) => [-cost, q, -mk];
    case "earliest":
      return (q, cost, mk) => [-mk, q, -cost];
    case "balanced":
      // Each criterion scaled to 0..1 against a reference (best possible quality, the budget, the
      // deadline or the slowest plausible schedule); weights 1/2 quality, 1/4 money, 1/4 time
      return (q, cost, mk) => [
        0.5 * (q / ref.quality) + 0.25 * (1 - cost / ref.cost) + 0.25 * (1 - Math.min(mk, ref.time * 2) / ref.time),
        q,
        -cost,
      ];
    default:
      return (q, cost, mk) => [q, -cost, -mk];
  }
};
const cmp = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] > b[i] + 1e-9) return 1;
    if (a[i] < b[i] - 1e-9) return -1;
  }
  return 0;
};

/**
 * Removes candidates that another candidate of the same role is never worse than: price, quality,
 * and finish time whatever day the role becomes ready. Time is compared exactly:
 *   - a role with no prerequisite always becomes ready on day 0, so the finish is one number
 *     (absences included);
 *   - otherwise d finishes no later than c for every ready day t (max(r,t) + duration) exactly when
 *     d.duration ≤ c.duration and d.release + d.duration ≤ c.release + c.duration; this needs d to
 *     have no absences (an absence makes the finish depend on t).
 * Also, the better one's freelancer must have bid on no other role (taking them never blocks
 * another role). Risk is not compared: the solver's objectives don't use it (robust inflates the
 * durations before solving).
 */
const prune = (list, bids, fixedStart) => {
  const key = (c) => {
    if (c.schedulable === false) return [Infinity, Infinity];
    if (fixedStart) return [0, finishAt(c, c.release || 0).finish];
    return [c.duration || 0, (c.release || 0) + (c.duration || 0)];
  };
  const keys = new Map(list.map((c) => [c, key(c)]));
  const dominates = (d, c) => {
    if (d === c || bids.get(d.freelancerId) > 1 || (d.schedulable === false) !== (c.schedulable === false)) return false;
    if (!fixedStart && (d.absences || []).length) return false;
    const [dd, df] = keys.get(d);
    const [cd, cf] = keys.get(c);
    const noWorse = d.price <= c.price && d.quality >= c.quality && dd <= cd && df <= cf;
    if (!noWorse) return false;
    const same = d.price === c.price && d.quality === c.quality && dd === cd && df === cf;
    // Exact ties: keep one (the smaller id), unless the other one can't dominate (absences, shared bids)
    return !same || (!fixedStart && (c.absences || []).length > 0) || bids.get(c.freelancerId) > 1 || String(d.id) < String(c.id);
  };
  return list.filter((c) => !list.some((d) => dominates(d, c)));
};

/**
 * Exact solver with a schedule.
 * objective: quality (ties: cost, then finish) | cost | earliest (finish, then quality) | balanced.
 * deadline: last day (exclusive) by which every role must be finished; Infinity for none.
 * allowSkip: a role may stay empty (partial teams; quality objective only). A role whose
 * prerequisite stays empty can't be scheduled, so it stays empty too.
 * Returns { picks, cost, quality, covered, makespan, schedule, proven, nodes } or null. When the node
 * or time limit stops the search, the best team found so far comes back with proven: false (and null
 * means "none found", not "none exists").
 */
export const solveSchedule = ({ roles, candidates, budget = Infinity, deadline = Infinity, objective = "quality", allowSkip = false, timeLimitMs = TIME_LIMIT_MS, stats = {} }) => {
  const stopAt = Date.now() + timeLimitMs;
  const groups = new Map(roles.map((r) => [String(r.id), []]));
  for (const c of candidates) groups.get(String(c.roleId))?.push(c);
  const count = new Map();
  for (const c of candidates) count.set(c.freelancerId, (count.get(c.freelancerId) || 0) + 1);
  const { order: topo, cycle } = topoOrder(roles, (r) => groups.get(String(r.id)).length);
  if (!topo) throw Object.assign(new Error("The role dependencies form a cycle."), { code: "DEPENDENCY_CYCLE", cycle });
  const deps = depsWithin(roles);

  // Static earliest finish per role (any candidate, prerequisites at their own earliest): a lower
  // bound used to drop candidates that can't make the deadline and to bound the makespan
  const lb = new Map();
  const lists = new Map();
  for (const r of topo) {
    const id = String(r.id);
    const ready = Math.max(0, ...deps.get(id).map((d) => lb.get(d)));
    let list = groups.get(id).filter((c) => finishAt(c, Math.max(c.release || 0, ready)).finish <= deadline);
    list = prune(list, count, !deps.get(id).length);
    lists.set(id, list);
    lb.set(id, list.length ? Math.min(...list.map((c) => finishAt(c, Math.max(c.release || 0, ready)).finish)) : allowSkip ? 0 : Infinity);
  }
  if (!allowSkip && topo.some((r) => !lists.get(String(r.id)).length)) return null;

  const order = topo.map((r) => ({ role: r, id: String(r.id), list: lists.get(String(r.id)) }));
  const primary = { quality: (a, b) => b.quality - a.quality || a.price - b.price, cost: (a, b) => a.price - b.price || b.quality - a.quality };
  for (const o of order) {
    o.list = [...o.list].sort(
      primary[objective] ||
        ((a, b) => (a.release || 0) + (a.duration || 0) - ((b.release || 0) + (b.duration || 0)) || b.quality - a.quality || a.price - b.price)
    );
  }
  const n = order.length;
  const minCost = new Array(n + 1).fill(0);
  const maxQual = new Array(n + 1).fill(0);
  const lbMk = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const l = order[i].list;
    minCost[i] = minCost[i + 1] + (allowSkip || !l.length ? 0 : Math.min(...l.map((c) => c.price)));
    maxQual[i] = maxQual[i + 1] + (l.length ? Math.max(...l.map((c) => c.quality)) + (allowSkip ? COVER : 0) : 0);
    lbMk[i] = Math.max(lbMk[i + 1], allowSkip ? 0 : lb.get(order[i].id));
  }
  // Dynamic bounds at a node: for every unassigned role, only the candidates still possible (free,
  // affordable next to the cheapest choice of the other open roles, on time from the earliest their
  // prerequisites can finish) count. Gives the earliest finish, best quality and lowest price each
  // role can still reach; a role with no possible candidate closes the branch.
  const pos = new Map(order.map((o, i) => [o.id, i]));
  const roleMin = order.map((o) => (o.list.length ? Math.min(...o.list.map((c) => c.price)) : 0));
  const dyn = new Array(n).fill(0);
  const dynamicBound = (i, mk, cost) => {
    let worst = mk;
    let q = 0;
    let c = 0;
    const spare = budget - cost - minCost[i];
    for (let j = i; j < n; j++) {
      let ready = 0;
      for (const d of deps.get(order[j].id)) {
        const f = finish.has(d) ? finish.get(d) : pos.get(d) >= i ? dyn[pos.get(d)] : Infinity;
        if (f > ready) ready = f;
      }
      let end = Infinity;
      let bq = -Infinity;
      let bc = Infinity;
      for (const x of order[j].list) {
        if (used.has(x.freelancerId) || x.price - roleMin[j] > spare) continue;
        const from = Math.max(x.release || 0, ready);
        let f;
        if (x.schedulable === false) f = Infinity;
        else if (from + (x.duration || 0) > deadline) continue;
        else f = (x.absences || []).length ? finishAt(x, from).finish : from + (x.duration || 0);
        if (f > deadline) continue;
        if (f < end) end = f;
        if (x.quality > bq) bq = x.quality;
        if (x.price < bc) bc = x.price;
      }
      if (bq === -Infinity) return null;
      dyn[j] = end;
      if (end > worst) worst = end;
      q += bq;
      c += bc;
    }
    return { mk: worst, q, cost: c };
  };
  const finiteMax = (xs) => xs.filter(Number.isFinite).reduce((a, b) => Math.max(a, b), 0);
  const ref = {
    quality: Math.max(1, maxQual[0] - (allowSkip ? n * COVER : 0)),
    cost: Number.isFinite(budget) && budget > 0 ? budget : Math.max(1, order.reduce((s, o) => s + Math.max(0, ...o.list.map((c) => c.price)), 0)),
    time: Number.isFinite(deadline) ? Math.max(1, deadline) : Math.max(1, finiteMax(order.flatMap((o) => o.list.map((c) => (c.release || 0) + (c.duration || 0)))) * Math.max(1, n)),
  };
  const score = scoreFor(objective, ref);
  const total = (q, covered) => q + (allowSkip ? covered * COVER : 0);

  let best = null;
  let nodes = 0;
  let proven = true;
  const used = new Set();
  const picks = [];
  const finish = new Map();

  const dfs = (i, cost, q, covered, mk) => {
    if (++nodes > NODE_LIMIT || ((nodes & 1023) === 0 && Date.now() > stopAt)) {
      proven = false;
      return;
    }
    if (cost + minCost[i] > budget) return;
    let mkBound = Math.max(mk, lbMk[i]);
    let qBound = total(q, covered) + maxQual[i];
    let costBound = cost + minCost[i];
    if (!allowSkip && i < n) {
      const b = dynamicBound(i, mk, cost);
      if (!b) return;
      mkBound = Math.max(mkBound, b.mk);
      qBound = Math.min(qBound, q + b.q);
      costBound = Math.max(costBound, cost + b.cost);
      if (costBound > budget) return;
    }
    if (best && cmp(score(qBound, costBound, mkBound), best.score) <= 0) return;
    if (i === n) {
      const s = score(total(q, covered), cost, mk);
      if (!best || cmp(s, best.score) > 0) best = { score: s, cost, quality: q, covered, makespan: mk, picks: [...picks] };
      return;
    }
    const { id, list } = order[i];
    const pre = deps.get(id);
    const blocked = pre.some((d) => !finish.has(d));
    if (!blocked) {
      const ready = Math.max(0, ...pre.map((d) => finish.get(d)));
      for (const c of list) {
        if (used.has(c.freelancerId) || cost + c.price + minCost[i + 1] > budget) continue;
        const end = c.schedulable === false ? Infinity : finishAt(c, Math.max(c.release || 0, ready)).finish;
        if (end > deadline) continue;
        used.add(c.freelancerId);
        picks.push(c);
        finish.set(id, end);
        dfs(i + 1, cost + c.price, q + c.quality, covered + 1, Math.max(mk, end));
        finish.delete(id);
        picks.pop();
        used.delete(c.freelancerId);
        if (!proven) return;
      }
    }
    if (allowSkip) dfs(i + 1, cost, q, covered, mk);
  };
  dfs(0, 0, 0, 0, 0);
  Object.assign(stats, { proven, nodes });
  if (!best) return null;
  const schedule = scheduleTeam(roles, best.picks);
  return { picks: best.picks, cost: best.cost, quality: best.quality, covered: best.covered, makespan: best.makespan, schedule, proven, nodes };
};

/**
 * Greedy scheduling baseline (list scheduling): roles in dependency order; for each, the best-quality
 * candidate that is free, keeps enough money for the cheapest choice of every later role, and still
 * finishes by the deadline. No backtracking: fast, not optimal, may miss a feasible team.
 */
export const solveGreedySchedule = ({ roles, candidates, budget = Infinity, deadline = Infinity }) => {
  const { order } = topoOrder(roles);
  if (!order) return null;
  const deps = depsWithin(roles);
  const groups = new Map(roles.map((r) => [String(r.id), []]));
  for (const c of candidates) groups.get(String(c.roleId))?.push(c);
  const minLater = order.map((_, i) => order.slice(i + 1).reduce((s, r) => s + Math.min(Infinity, ...groups.get(String(r.id)).map((c) => c.price)), 0));
  const used = new Set();
  const finish = new Map();
  const picks = [];
  let cost = 0;
  for (let i = 0; i < order.length; i++) {
    const id = String(order[i].id);
    const ready = Math.max(0, ...deps.get(id).map((d) => finish.get(d)));
    const c = [...groups.get(id)]
      .sort((a, b) => b.quality - a.quality || a.price - b.price)
      .find(
        (x) =>
          !used.has(x.freelancerId) &&
          cost + x.price + minLater[i] <= budget &&
          (x.schedulable === false ? !Number.isFinite(deadline) : finishAt(x, Math.max(x.release || 0, ready)).finish <= deadline)
      );
    if (!c) return null;
    used.add(c.freelancerId);
    picks.push(c);
    cost += c.price;
    finish.set(id, c.schedulable === false ? Infinity : finishAt(c, Math.max(c.release || 0, ready)).finish);
  }
  const schedule = scheduleTeam(roles, picks);
  return { picks, cost, quality: picks.reduce((s, c) => s + c.quality, 0), covered: picks.length, makespan: schedule.makespan, schedule, proven: false };
};

/** A candidate as it would be if their timing slipped by their risk (used by the robust option). */
const stressed = (c) => ({ ...c, duration: Math.ceil((c.duration || 0) * (1 + (c.risk ?? 0.5))) });

/**
 * Team options with a schedule, or an explanation of why no complete team fits.
 * roles: [{ id, title, plannedBudget, dependsOn }]
 * candidates: [{ id, roleId, freelancerId, price, quality, release, duration, absences, risk, schedulable }]
 * Options: best (quality), cheapest, earliest, balanced, robust, emerging (with a newcomer, when there
 * are newcomers) (+ partial when no complete team).
 * An option found by several objectives is listed once, with the other kinds in `also`.
 * extra: [{ kind, candidates }]: further plans, each the best-quality team from its own candidates
 * (used for teams of people and agents, which are never ranked against people-only teams).
 */
export const formScheduledTeams = ({ roles, candidates, budget = Infinity, deadline = Infinity, emergingLimit = 12, extra = [] }) => {
  const t0 = Date.now();
  const { order, cycle } = topoOrder(roles);
  if (!order) return { budget, deadline, options: [], infeasible: { reasons: [{ kind: "dependency_cycle", roles: cycle }], remedies: [] }, ms: 0 };
  candidates = candidates.map((c) => ({ ...c, absences: sortAbs(c.absences) }));
  const known = candidates.filter((c) => c.schedulable !== false);
  // Without a deadline, a candidate whose availability is unknown may appear in the quality and cost
  // options (with an unknown finish); every option that promises a date uses known timings only.
  const pool = Number.isFinite(deadline) ? known : candidates;

  const describe = (sol, kind) => ({
    kind,
    also: [],
    picks: sol.picks.map((c) => ({
      roleId: String(c.roleId),
      candidateId: String(c.id),
      freelancerId: c.agent ? null : c.freelancerId,
      ...(c.agent && { agent: c.agent }),
      price: c.price,
      quality: c.quality,
      start: sol.schedule.byRole[String(c.roleId)]?.start ?? null,
      finish: Number.isFinite(sol.schedule.byRole[String(c.roleId)]?.finish) ? sol.schedule.byRole[String(c.roleId)].finish : null,
    })),
    total: sol.cost,
    quality: sol.quality,
    leftover: Number.isFinite(budget) ? budget - sol.cost : null,
    finish: Number.isFinite(sol.makespan) ? sol.makespan : null,
    slack: Number.isFinite(deadline) && Number.isFinite(sol.makespan) ? deadline - sol.makespan : null,
    critical: sol.schedule.critical,
    proven: sol.proven,
    rebalance: sol.picks
      .map((c) => {
        const role = roles.find((r) => String(r.id) === String(c.roleId));
        return { roleId: String(c.roleId), title: role?.title, from: role?.plannedBudget ?? null, to: c.price };
      })
      .filter((x) => x.from !== null && x.to > x.from),
  });
  const options = [];
  const seen = new Map();
  const add = (sol, kind, extra = {}) => {
    if (!sol) return null;
    const key = sol.picks.map((c) => c.id).sort().join(",");
    if (seen.has(key)) {
      seen.get(key).also.push(kind);
      return seen.get(key);
    }
    const o = { ...describe(sol, kind), ...extra };
    seen.set(key, o);
    options.push(o);
    return o;
  };

  const base = { roles, budget, deadline };
  const bestStats = {};
  const best = solveSchedule({ ...base, candidates: pool, objective: "quality", stats: bestStats });
  add(best, "best");
  add(solveSchedule({ ...base, candidates: pool, objective: "cost" }), "cheapest");
  add(solveSchedule({ ...base, candidates: known, objective: "earliest" }), "earliest");
  add(solveSchedule({ ...base, candidates: known, objective: "balanced" }), "balanced");
  // Robust: still fits with 10 % of the money kept aside and every timing slipped by its risk.
  // The schedule shown is the planned one; `buffer` is the extra days the plan survives.
  const rough = solveSchedule({ roles, candidates: known.map(stressed), budget: Number.isFinite(budget) ? Math.floor(budget * ROBUST_BUDGET_SHARE) : budget, deadline, objective: "quality" });
  if (rough) {
    const ids = new Set(rough.picks.map((c) => c.id));
    const planned = known.filter((c) => ids.has(c.id));
    const schedule = scheduleTeam(roles, planned);
    add({ ...rough, picks: planned, makespan: schedule.makespan, schedule }, "robust", { stressedFinish: rough.makespan });
  }

  // Emerging talent: the best complete team, within every constraint, that gives at least one
  // newcomer (candidates flagged `newcomer`) a place. Found by fixing each of the strongest newcomers
  // in turn on their role and solving again; the best of those is offered. Never replaces "best".
  if (best && pool.some((c) => c.newcomer)) {
    if (best.picks.some((c) => c.newcomer)) add(best, "emerging");
    else {
      let top = null;
      const newcomers = pool.filter((c) => c.newcomer).sort((a, b) => b.quality - a.quality || a.price - b.price).slice(0, emergingLimit);
      for (const n of newcomers) {
        const fixed = pool.filter((c) => String(c.roleId) !== String(n.roleId) || c.id === n.id);
        const sol = solveSchedule({ ...base, candidates: fixed, objective: "quality" });
        if (sol && (!top || sol.quality > top.quality)) top = sol;
      }
      add(top, "emerging");
    }
  }

  for (const { kind, candidates: own } of extra) {
    const team = own.map((c) => ({ ...c, absences: sortAbs(c.absences) })).filter((c) => !Number.isFinite(deadline) || c.schedulable !== false);
    add(solveSchedule({ ...base, candidates: team, objective: "quality" }), kind);
  }

  let infeasible = null;
  if (!best) {
    const reasons = [];
    const remedies = [];
    const groups = new Map(roles.map((r) => [String(r.id), []]));
    for (const c of candidates) groups.get(String(c.roleId))?.push(c);
    const missing = roles.filter((r) => !groups.get(String(r.id)).length);
    for (const r of missing) {
      reasons.push({ kind: "no_proposals", roleId: String(r.id), title: r.title });
      remedies.push({ kind: "more_proposals", roleId: String(r.id), title: r.title });
    }
    const unknownOnly = roles.filter((r) => groups.get(String(r.id)).length && groups.get(String(r.id)).every((c) => c.schedulable === false));
    for (const r of unknownOnly) {
      if (!Number.isFinite(deadline)) continue;
      reasons.push({ kind: "availability_unknown", roleId: String(r.id), title: r.title, freelancers: groups.get(String(r.id)).map((c) => c.freelancerId) });
      remedies.push({ kind: "confirm_availability", roleId: String(r.id), title: r.title, freelancers: groups.get(String(r.id)).map((c) => c.freelancerId) });
    }
    if (!missing.length) {
      // Which constraint binds? Try each one relaxed.
      const noBudget = solveSchedule({ roles, candidates: pool, deadline, objective: "cost" });
      const noDeadline = Number.isFinite(deadline) ? solveSchedule({ roles, candidates: known, budget, objective: "earliest" }) : null;
      if (noBudget && noBudget.cost > budget) {
        reasons.push({ kind: "budget", cheapest: noBudget.cost, shortfall: noBudget.cost - budget });
        remedies.push({ kind: "raise_budget", amount: noBudget.cost - budget });
      }
      if (noDeadline && noDeadline.makespan > deadline) {
        reasons.push({ kind: "deadline", earliestFinish: noDeadline.makespan, late: noDeadline.makespan - deadline });
        remedies.push({ kind: "extend_deadline", days: noDeadline.makespan - deadline, finish: noDeadline.makespan });
      }
      if (!noBudget && !noDeadline && Number.isFinite(deadline)) {
        const both = solveSchedule({ roles, candidates: known, objective: "earliest" });
        if (both) {
          const cheap = solveSchedule({ roles, candidates: known, objective: "cost" });
          remedies.push({ kind: "raise_budget_and_extend", amount: Math.max(0, (cheap?.cost ?? both.cost) - budget), days: Math.max(0, both.makespan - deadline) });
        }
      }
      // Roles nobody can finish by the deadline, even starting as early as possible
      if (Number.isFinite(deadline)) {
        const deps = depsWithin(roles);
        const lbr = new Map();
        for (const r of order) {
          const id = String(r.id);
          const ready = Math.max(0, ...deps.get(id).map((d) => lbr.get(d)));
          const ends = groups.get(id).filter((c) => c.schedulable !== false).map((c) => finishAt(c, Math.max(c.release || 0, ready)).finish);
          lbr.set(id, ends.length ? Math.min(...ends) : Infinity);
          if (ends.length && lbr.get(id) > deadline) reasons.push({ kind: "too_late", roleId: id, title: r.title, earliestFinish: lbr.get(id), waitsFor: deps.get(id) });
        }
      }
    }
    // The search was cut short: we don't know that no team exists, only that none was found in time
    if (bestStats.proven === false) reasons.unshift({ kind: "search_stopped" });
    if (!reasons.length) reasons.push({ kind: "combination" }); // e.g. one freelancer is the only bidder on two roles
    // Dropping one role (its dependants no longer wait for it): does the rest fit?
    for (const r of roles) {
      const rest = roles.filter((x) => x !== r);
      if (!rest.length) continue;
      const sol = solveSchedule({ roles: rest, candidates: pool.filter((c) => String(c.roleId) !== String(r.id)), budget, deadline, objective: "cost" });
      if (sol) remedies.push({ kind: "drop_role", roleId: String(r.id), title: r.title, total: sol.cost, finish: Number.isFinite(sol.makespan) ? sol.makespan : null });
    }
    // The role whose cheapest proposal is furthest above its plan is where a new proposal helps most
    const over = roles
      .filter((r) => groups.get(String(r.id)).length)
      .map((r) => ({ r, min: Math.min(...groups.get(String(r.id)).map((c) => c.price)) }))
      .sort((a, b) => b.min - (b.r.plannedBudget || 0) - (a.min - (a.r.plannedBudget || 0)))[0];
    if (over && !missing.length && reasons.some((x) => x.kind === "budget")) remedies.push({ kind: "more_proposals", roleId: String(over.r.id), title: over.r.title, cheapest: over.min });
    const partial = solveSchedule({ roles, candidates: pool, budget, deadline, objective: "quality", allowSkip: true });
    if (partial && partial.covered > 0) add(partial, "partial");
    const cheapest = solveSchedule({ roles, candidates: pool, objective: "cost" });
    infeasible = {
      missing: missing.map((r) => ({ roleId: String(r.id), title: r.title })),
      cheapestComplete: cheapest ? cheapest.cost : null,
      shortfall: cheapest && Number.isFinite(budget) ? Math.max(0, cheapest.cost - budget) : null,
      reasons,
      remedies,
    };
  }
  return { budget, deadline: Number.isFinite(deadline) ? deadline : null, options, infeasible, ms: Date.now() - t0 };
};

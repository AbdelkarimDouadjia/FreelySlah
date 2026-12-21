// Budget-constrained team formation: choose at most one candidate (a proposal) per open role so that
// the team fits the money left, maximising quality, and say why when no complete team fits.
//
// The exact solver is a depth-first branch and bound with cost and quality bounds; for the sizes the
// product sees (a few roles, tens of proposals each) it proves optimality in milliseconds. The
// evaluation (api/eval/run-teams.js) checks it against OR-Tools CP-SAT and compares a greedy heuristic.
// Pure functions: no database.

const NODE_LIMIT = 2_000_000;
const COVER = 1_000_000; // lexicographic weight: covering one more role beats any quality difference

const byRole = (roles, candidates) => {
  const map = new Map(roles.map((r) => [String(r.id), []]));
  for (const c of candidates) map.get(String(c.roleId))?.push(c);
  return map;
};

/**
 * Removes candidates that are both more expensive and not better than another candidate of the same
 * role. Only safe when no freelancer appears in two roles (otherwise the cheaper one may be taken).
 */
const pareto = (list) => {
  const sorted = [...list].sort((a, b) => a.price - b.price || b.quality - a.quality);
  const out = [];
  let best = -Infinity;
  for (const c of sorted) {
    if (c.quality > best) {
      out.push(c);
      best = c.quality;
    }
  }
  return out;
};

/**
 * Exact solver.
 * objective "quality": maximise total quality (ties: lower cost); "cost": minimise cost (ties: higher quality).
 * allowSkip: a role may stay empty; then covering more roles comes first (quality objective only).
 * Returns { picks, cost, quality, covered, proven, nodes } or null when nothing feasible exists.
 */
export const solveExact = ({ roles, candidates, budget = Infinity, objective = "quality", allowSkip = false }) => {
  const groups = byRole(roles, candidates);
  const freelancerRoles = new Map();
  for (const c of candidates) freelancerRoles.set(c.freelancerId, (freelancerRoles.get(c.freelancerId) || 0) + 1);
  const shared = [...freelancerRoles.values()].some((n) => n > 1);
  let order = roles.map((r) => ({ role: r, list: shared ? groups.get(String(r.id)) : pareto(groups.get(String(r.id))) }));
  if (!allowSkip && order.some((o) => !o.list.length)) return null;
  order = order.filter((o) => o.list.length).sort((a, b) => a.list.length - b.list.length);
  for (const o of order) o.list.sort(objective === "quality" ? (a, b) => b.quality - a.quality || a.price - b.price : (a, b) => a.price - b.price || b.quality - a.quality);

  // Suffix bounds
  const n = order.length;
  const minCost = new Array(n + 1).fill(0);
  const maxQual = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    minCost[i] = minCost[i + 1] + (allowSkip ? 0 : Math.min(...order[i].list.map((c) => c.price)));
    maxQual[i] = maxQual[i + 1] + Math.max(...order[i].list.map((c) => c.quality)) + (allowSkip ? COVER : 0);
  }

  const value = (q, cost, covered) => (objective === "quality" ? q + covered * (allowSkip ? COVER : 0) : -cost);
  const better = (v, cost, q, b) => !b || v > b.v || (v === b.v && (objective === "quality" ? cost < b.cost : q > b.quality));

  let best = null;
  let nodes = 0;
  let proven = true;
  const used = new Set();
  const picks = [];

  const dfs = (i, cost, q, covered) => {
    if (++nodes > NODE_LIMIT) {
      proven = false;
      return;
    }
    if (cost + minCost[i] > budget) return;
    if (best) {
      if (objective === "quality" && q + covered * (allowSkip ? COVER : 0) + maxQual[i] < best.v) return;
      if (objective === "cost" && -(cost + minCost[i]) < best.v) return;
    }
    if (i === n) {
      const v = value(q, cost, covered);
      if (better(v, cost, q, best)) best = { v, cost, quality: q, covered, picks: [...picks] };
      return;
    }
    for (const c of order[i].list) {
      if (used.has(c.freelancerId) || cost + c.price + minCost[i + 1] > budget) continue;
      used.add(c.freelancerId);
      picks.push(c);
      dfs(i + 1, cost + c.price, q + c.quality, covered + 1);
      picks.pop();
      used.delete(c.freelancerId);
      if (!proven) return;
    }
    if (allowSkip) dfs(i + 1, cost, q, covered);
  };
  dfs(0, 0, 0, 0);
  if (!best) return null;
  return { picks: best.picks, cost: best.cost, quality: best.quality, covered: best.covered, proven, nodes };
};

/**
 * Greedy baseline: the best candidate per role, then, while over budget, the swap that loses the
 * least quality per dinar saved. Fast, not optimal, and may miss a feasible team.
 */
export const solveGreedy = ({ roles, candidates, budget = Infinity }) => {
  const groups = byRole(roles, candidates);
  if (roles.some((r) => !groups.get(String(r.id)).length)) return null;
  const used = new Set();
  const pick = new Map();
  for (const r of roles) {
    const c = [...groups.get(String(r.id))].sort((a, b) => b.quality - a.quality || a.price - b.price).find((x) => !used.has(x.freelancerId));
    if (!c) return null;
    used.add(c.freelancerId);
    pick.set(String(r.id), c);
  }
  const total = () => [...pick.values()].reduce((s, c) => s + c.price, 0);
  while (total() > budget) {
    let swap = null;
    for (const [rid, cur] of pick) {
      for (const alt of groups.get(rid)) {
        if (alt.price >= cur.price || (used.has(alt.freelancerId) && alt.freelancerId !== cur.freelancerId)) continue;
        const ratio = (cur.quality - alt.quality) / (cur.price - alt.price);
        if (!swap || ratio < swap.ratio) swap = { rid, cur, alt, ratio };
      }
    }
    if (!swap) return null;
    used.delete(swap.cur.freelancerId);
    used.add(swap.alt.freelancerId);
    pick.set(swap.rid, swap.alt);
  }
  const picks = [...pick.values()];
  return { picks, cost: total(), quality: picks.reduce((s, c) => s + c.quality, 0), covered: picks.length, proven: false };
};

const RESERVE = 0.1; // the "keep a reserve" option leaves 10 % of the money for surprises

/**
 * Team options for the client, or an explanation of why no complete team fits.
 * roles: [{ id, title, plannedBudget }]; candidates: [{ id, roleId, freelancerId, price, quality }].
 */
export const formTeams = ({ roles, candidates, budget }) => {
  const t0 = Date.now();
  const describe = (sol, kind) => ({
    kind,
    picks: sol.picks.map((c) => ({ roleId: String(c.roleId), candidateId: String(c.id), freelancerId: c.freelancerId, price: c.price, quality: c.quality })),
    total: sol.cost,
    quality: sol.quality,
    leftover: budget - sol.cost,
    proven: sol.proven,
    // Roles whose planned budget must move to hire this team (the total stays within the budget)
    rebalance: sol.picks
      .map((c) => {
        const role = roles.find((r) => String(r.id) === String(c.roleId));
        return { roleId: String(c.roleId), title: role?.title, from: role?.plannedBudget ?? null, to: c.price };
      })
      .filter((x) => x.from !== null && x.to > x.from),
  });

  const options = [];
  const seen = new Set();
  const add = (sol, kind) => {
    if (!sol) return;
    const key = sol.picks.map((c) => c.id).sort().join(",");
    if (seen.has(key)) return;
    seen.add(key);
    options.push(describe(sol, kind));
  };

  const best = solveExact({ roles, candidates, budget, objective: "quality" });
  add(best, "best");
  add(solveExact({ roles, candidates, budget, objective: "cost" }), "cheapest");
  add(solveExact({ roles, candidates, budget: Math.floor(budget * (1 - RESERVE)), objective: "quality" }), "reserve");

  let infeasible = null;
  if (!best) {
    const groups = byRole(roles, candidates);
    const missing = roles.filter((r) => !groups.get(String(r.id)).length).map((r) => ({ roleId: String(r.id), title: r.title }));
    const remedies = [];
    let cheapest = null;
    if (missing.length) {
      for (const m of missing) remedies.push({ kind: "more_proposals", roleId: m.roleId, title: m.title });
    } else {
      cheapest = solveExact({ roles, candidates, objective: "cost" });
      const shortfall = cheapest ? cheapest.cost - budget : null;
      if (shortfall > 0) remedies.push({ kind: "raise_budget", amount: shortfall });
      // Dropping one role: does the rest fit?
      for (const r of roles) {
        const rest = roles.filter((x) => x !== r);
        const sol = rest.length ? solveExact({ roles: rest, candidates: candidates.filter((c) => String(c.roleId) !== String(r.id)), budget, objective: "cost" }) : null;
        if (sol) remedies.push({ kind: "drop_role", roleId: String(r.id), title: r.title, total: sol.cost });
      }
      // The role whose cheapest proposal is furthest above its plan is where a new proposal helps most
      const over = roles
        .map((r) => ({ r, min: Math.min(...groups.get(String(r.id)).map((c) => c.price)) }))
        .sort((a, b) => b.min - (b.r.plannedBudget || 0) - (a.min - (a.r.plannedBudget || 0)))[0];
      if (over) remedies.push({ kind: "more_proposals", roleId: String(over.r.id), title: over.r.title, cheapest: over.min });
    }
    // The best team for the roles that can be covered, so part of the work can start
    const partial = solveExact({ roles, candidates, budget, objective: "quality", allowSkip: true });
    if (partial && partial.covered > 0) add(partial, "partial");
    infeasible = {
      missing,
      cheapestComplete: cheapest ? cheapest.cost : null,
      shortfall: cheapest ? Math.max(0, cheapest.cost - budget) : null,
      remedies,
    };
  }
  return { budget, options, infeasible, ms: Date.now() - t0 };
};

// Stress run for the scheduling solver: 8–12 roles × 40–60 proposals each, 20 seeded instances per
// size, random dependencies, absences and deadlines. Reports time, how many solves were stopped by the
// time limit (unproven), and with --check, how far the unproven quality results are from CP-SAT's
// optimum on the same instances.
//   node eval/stress-schedule.js [--export f.json] [--check cpsat.json] [--json metrics.json]
import { readFileSync, writeFileSync } from "node:fs";
import { solveSchedule } from "../services/teamSchedule.js";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const exported = [];
const ref = flag("--check") ? JSON.parse(readFileSync(flag("--check"), "utf8")) : null;
const out = { sizes: [] };

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const r = rng(99);
const int = (a, b) => a + Math.floor(r() * (b - a + 1));
for (const nRoles of [8, 10, 12]) {
  let worst = 0, unproven = 0, feasible = 0, total = 0, compared = 0, agree = 0, missed = 0;
  const gaps = [];
  const byObj = {};
  for (let k = 0; k < 20; k++) {
    const roles = Array.from({ length: nRoles }, (_, i) => ({ id: `r${i}`, plannedBudget: int(10, 80) * 1000, dependsOn: [] }));
    roles.forEach((x, i) => (x.dependsOn = roles.slice(0, i).filter(() => r() < 0.2).map((y) => y.id)));
    const candidates = [];
    let f = 0;
    for (const role of roles) {
      const typical = int(5, 30);
      for (let j = 0, n = int(40, 60); j < n; j++) {
        const price = Math.round((role.plannedBudget * (0.5 + r() * 1.1)) / 500) * 500;
        const duration = Math.max(2, Math.round(typical * (0.6 + r() * 0.9)));
        const release = r() < 0.6 ? 0 : int(1, 20);
        candidates.push({
          id: `${role.id}c${j}`, roleId: role.id, freelancerId: r() < 0.1 && f ? `f${int(0, f - 1)}` : `f${f++}`, price,
          quality: Math.max(1, Math.min(100, Math.round(30 + 50 * (price / role.plannedBudget - 0.5) + (r() - 0.5) * 60))),
          release, duration, absences: r() < 0.15 ? [[release + 2, release + 2 + int(3, 8)]] : [], risk: 0.1,
        });
      }
    }
    const budget = Math.round(roles.reduce((s, x) => s + x.plannedBudget, 0) * (0.8 + r() * 0.5));
    const deadline = int(40, 160);
    const id = `s${nRoles}_${k}`;
    exported.push({ id, roles, candidates, budget, deadline });
    for (const objective of ["quality", "cost", "earliest", "balanced"]) {
      const t = process.hrtime.bigint();
      const s = solveSchedule({ roles, candidates, budget, deadline, objective });
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      worst = Math.max(worst, ms);
      total++;
      if (s) feasible++;
      if (s && !s.proven) { unproven++; byObj[objective] = (byObj[objective] || 0) + 1; }
      if (objective === "quality" && ref?.[id]?.proven) {
        compared++;
        if ((s ? s.quality : null) === ref[id].quality) agree++;
        else if (s && ref[id].quality) gaps.push((ref[id].quality - s.quality) / ref[id].quality);
        else if (!s && ref[id].quality != null) missed++;
      }
    }
  }
  const row = { roles: nRoles, solves: total, found: feasible, unproven, unprovenByObjective: byObj, worstMs: worst };
  if (ref) Object.assign(row, { comparedWithCpsat: compared, sameQuality: agree, missedFeasible: missed, meanGapPct: gaps.length ? (100 * gaps.reduce((a, b) => a + b, 0)) / gaps.length : 0, maxGapPct: 100 * Math.max(0, ...gaps) });
  out.sizes.push(row);
  console.log(JSON.stringify(row));
}
if (flag("--export")) writeFileSync(flag("--export"), JSON.stringify(exported));
if (flag("--json")) writeFileSync(flag("--json"), JSON.stringify(out, null, 2));

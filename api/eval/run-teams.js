// Team-formation evaluation: exact branch and bound vs greedy, on seeded random instances.
//   node eval/run-teams.js                 # summary
//   node eval/run-teams.js --export f.json # also write the instances for the CP-SAT cross-check
//   node eval/run-teams.js --check out.json # compare with CP-SAT results (eval/cpsat_teams.py)
import { readFileSync, writeFileSync } from "node:fs";
import { makeInstances } from "./team-instances.js";
import { solveExact, solveGreedy } from "../services/teamFormation.js";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const count = Number(flag("--count") || 300);
const instances = makeInstances({ count });
if (flag("--export")) writeFileSync(flag("--export"), JSON.stringify(instances));

const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "n/a");
let feasible = 0, greedyFound = 0, greedyOptimal = 0, gapSum = 0, gapMax = 0, unproven = 0;
let tExact = 0, tGreedy = 0, maxExact = 0;
const exact = {};
for (const inst of instances) {
  let t = process.hrtime.bigint();
  const e = solveExact({ ...inst, objective: "quality" });
  const minC = solveExact({ roles: inst.roles, candidates: inst.candidates, objective: "cost" });
  const dt = Number(process.hrtime.bigint() - t) / 1e6;
  tExact += dt; maxExact = Math.max(maxExact, dt);
  t = process.hrtime.bigint();
  const g = solveGreedy(inst);
  tGreedy += Number(process.hrtime.bigint() - t) / 1e6;
  exact[inst.id] = { quality: e ? e.quality : null, minCost: minC ? minC.cost : null };
  if (e && !e.proven) unproven++;
  if (g && e && g.cost > inst.budget) throw new Error(`greedy over budget on ${inst.id}`);
  if (g && !e) throw new Error(`greedy found a team the exact solver missed on ${inst.id}`);
  if (!e) continue;
  feasible++;
  if (!g) continue;
  greedyFound++;
  const gap = (e.quality - g.quality) / e.quality;
  if (gap < -1e-9) throw new Error(`greedy beat the exact solver on ${inst.id}`);
  if (gap < 1e-9) greedyOptimal++;
  gapSum += gap; gapMax = Math.max(gapMax, gap);
}

console.log(`Instances: ${instances.length} (seed 42), feasible: ${feasible}, exact unproven: ${unproven}`);
console.log(`Greedy found a team: ${greedyFound}/${feasible} (${pct(greedyFound, feasible)} %); missed: ${feasible - greedyFound}`);
console.log(`Greedy optimal: ${greedyOptimal}/${greedyFound} (${pct(greedyOptimal, greedyFound)} %)`);
console.log(`Quality gap when greedy found a team: mean ${(100 * gapSum / Math.max(1, greedyFound)).toFixed(2)} %, max ${(100 * gapMax).toFixed(1)} %`);
console.log(`Time: exact ${(tExact / instances.length).toFixed(2)} ms mean (max ${maxExact.toFixed(1)} ms, two solves), greedy ${(tGreedy / instances.length).toFixed(3)} ms mean`);

if (flag("--check")) {
  const ref = JSON.parse(readFileSync(flag("--check"), "utf8"));
  let agree = 0, bad = [];
  for (const inst of instances) {
    const a = exact[inst.id], b = ref[inst.id];
    if (!b || !b.proven) continue;
    if (a.quality === b.quality && a.minCost === b.minCost) agree++;
    else bad.push({ id: inst.id, ours: a, cpsat: b });
  }
  console.log(`CP-SAT agreement (optimal quality and minimal cost): ${agree}/${instances.length}`);
  if (bad.length) { console.log(bad.slice(0, 5)); process.exitCode = 1; }
}

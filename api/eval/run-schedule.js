// Scheduling evaluation on 300 seeded synthetic instances (eval/schedule-instances.js).
//   node eval/run-schedule.js                  # summary
//   node eval/run-schedule.js --json f.json    # also write the metrics
//   node eval/run-schedule.js --export f.json  # write the instances for the CP-SAT reference
//   node eval/run-schedule.js --check out.json # compare with eval/cpsat_schedule.py results
//
// Compared, on the same instances:
//   budget-only  – the existing branch and bound (teamFormation.solveExact): best quality within the
//                  budget, blind to time; we then check whether its team meets the deadline
//   greedy       – list scheduling (teamSchedule.solveGreedySchedule)
//   scheduler    – the exact scheduling branch and bound (teamSchedule.solveSchedule)
//   CP-SAT       – OR-Tools reference (independent model), optimal quality and earliest finish
// Then a slip simulation: each chosen freelancer's duration is drawn up to (1 + 2·risk) times the
// plan; how often do the best and robust options still finish on time? Synthetic data only: these
// numbers describe the algorithms on generated instances, not the marketplace.
import { readFileSync, writeFileSync } from "node:fs";
import { makeScheduleInstances } from "./schedule-instances.js";
import { solveExact } from "../services/teamFormation.js";
import { formScheduledTeams, scheduleTeam, solveGreedySchedule, solveSchedule } from "../services/teamSchedule.js";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const count = Number(flag("--count") || 300);
const instances = makeScheduleInstances({ count });
if (flag("--export")) writeFileSync(flag("--export"), JSON.stringify(instances));

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const rand = rng(2024);
const ms = (f) => { const t = process.hrtime.bigint(); const v = f(); return [v, Number(process.hrtime.bigint() - t) / 1e6]; };
const pct = (a, b) => (b ? (100 * a) / b : null);
const fmt = (x, d = 1) => (x == null ? "n/a" : x.toFixed(d));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const quantile = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

const m = {
  instances: instances.length, feasible: 0, unproven: 0,
  budgetOnly: { found: 0, onTime: 0, late: 0, scheduleUnknown: 0, lateDays: [] },
  greedy: { found: 0, optimal: 0, gaps: [], missed: 0 },
  times: { scheduler: [], greedy: [], budgetOnly: [], options: [] },
  robust: { exists: 0, sameAsBest: 0, qualityLoss: [], onTimeBest: 0, onTimeRobust: 0, trials: 0, pairs: 0 },
  infeasible: { total: 0, byReason: {}, withRemedy: 0 },
};
const ours = {};
const SLIP_TRIALS = 200;

for (const inst of instances) {
  const known = inst.candidates.filter((c) => c.schedulable !== false);
  const [e, te] = ms(() => solveSchedule({ ...inst, objective: "quality" }));
  const [g, tg] = ms(() => solveGreedySchedule(inst));
  const [b, tb] = ms(() => solveExact({ roles: inst.roles, candidates: inst.candidates, budget: inst.budget, objective: "quality" }));
  const earliest = solveSchedule({ roles: inst.roles, candidates: known, budget: inst.budget, objective: "earliest" });
  m.times.scheduler.push(te); m.times.greedy.push(tg); m.times.budgetOnly.push(tb);
  ours[inst.id] = { quality: e ? e.quality : null, earliest: earliest ? earliest.makespan : null };
  if (e && !e.proven) m.unproven++;

  // Budget-only: does its team, chosen without looking at time, meet the deadline?
  if (b) {
    m.budgetOnly.found++;
    const s = scheduleTeam(inst.roles, b.picks);
    if (!Number.isFinite(s.makespan)) m.budgetOnly.scheduleUnknown++;
    else if (s.makespan <= inst.deadline) m.budgetOnly.onTime++;
    else { m.budgetOnly.late++; m.budgetOnly.lateDays.push(s.makespan - inst.deadline); }
  }
  if (g && !e) throw new Error(`greedy found a team the scheduler missed on ${inst.id}`);
  if (!e) {
    const [out, to] = ms(() => formScheduledTeams(inst));
    m.times.options.push(to);
    m.infeasible.total++;
    for (const r of out.infeasible.reasons) m.infeasible.byReason[r.kind] = (m.infeasible.byReason[r.kind] || 0) + 1;
    if (out.infeasible.remedies.length) m.infeasible.withRemedy++;
    continue;
  }
  m.feasible++;
  if (g) {
    m.greedy.found++;
    const gap = (e.quality - g.quality) / e.quality;
    if (gap < -1e-9) throw new Error(`greedy beat the scheduler on ${inst.id}`);
    if (gap < 1e-9) m.greedy.optimal++;
    m.greedy.gaps.push(gap);
  } else m.greedy.missed++;

  // All five options, and the slip simulation for best vs robust
  const [out, to] = ms(() => formScheduledTeams(inst));
  m.times.options.push(to);
  const best = out.options.find((o) => o.kind === "best");
  const robust = out.options.find((o) => o.kind === "robust" || o.also.includes("robust"));
  if (!robust) continue;
  m.robust.exists++;
  if (robust === best) m.robust.sameAsBest++;
  m.robust.qualityLoss.push((best.quality - robust.quality) / best.quality);
  const byId = new Map(inst.candidates.map((c) => [c.id, c]));
  const onTime = (option) => {
    const picks = option.picks.map((p) => {
      const c = byId.get(p.candidateId);
      return { ...c, duration: Math.ceil(c.duration * (1 + rand() * 2 * c.risk)) };
    });
    return scheduleTeam(inst.roles, picks).makespan <= inst.deadline;
  };
  m.robust.pairs++;
  for (let t = 0; t < SLIP_TRIALS; t++) {
    m.robust.trials++;
    if (onTime(best)) m.robust.onTimeBest++;
    if (onTime(robust)) m.robust.onTimeRobust++;
  }
}

const summary = {
  instances: m.instances,
  seed: { budget: 42, schedule: 7, slip: 2024 },
  feasible: m.feasible,
  schedulerUnproven: m.unproven,
  budgetOnly: {
    found: m.budgetOnly.found,
    onTime: m.budgetOnly.onTime,
    late: m.budgetOnly.late,
    scheduleUnknown: m.budgetOnly.scheduleUnknown,
    latePct: pct(m.budgetOnly.late + m.budgetOnly.scheduleUnknown, m.budgetOnly.found),
    medianDaysLate: quantile(m.budgetOnly.lateDays, 0.5),
  },
  greedy: {
    found: m.greedy.found,
    foundPct: pct(m.greedy.found, m.feasible),
    optimal: m.greedy.optimal,
    optimalPct: pct(m.greedy.optimal, m.greedy.found),
    meanGapPct: 100 * (mean(m.greedy.gaps) ?? 0),
    maxGapPct: 100 * Math.max(0, ...m.greedy.gaps),
  },
  robust: {
    exists: m.robust.exists,
    sameAsBest: m.robust.sameAsBest,
    meanQualityLossPct: 100 * (mean(m.robust.qualityLoss) ?? 0),
    onTimeBestPct: pct(m.robust.onTimeBest, m.robust.trials),
    onTimeRobustPct: pct(m.robust.onTimeRobust, m.robust.trials),
    trialsPerInstance: SLIP_TRIALS,
  },
  infeasible: { total: m.infeasible.total, byReason: m.infeasible.byReason, withRemedy: m.infeasible.withRemedy },
  timeMs: Object.fromEntries(Object.entries(m.times).map(([k, xs]) => [k, { mean: mean(xs), p95: quantile(xs, 0.95), max: Math.max(...xs) }])),
};

console.log(`Instances: ${summary.instances} (synthetic, seeds 42/7), feasible with budget and deadline: ${summary.feasible}; scheduler unproven: ${summary.schedulerUnproven}`);
console.log(`Budget-only B&B: found ${summary.budgetOnly.found}; on time ${summary.budgetOnly.onTime}, late ${summary.budgetOnly.late}, finish unknown ${summary.budgetOnly.scheduleUnknown} (${fmt(summary.budgetOnly.latePct)} % not deliverable on time; median ${summary.budgetOnly.medianDaysLate ?? "n/a"} days late)`);
console.log(`Greedy scheduling: found ${summary.greedy.found}/${summary.feasible} (${fmt(summary.greedy.foundPct)} %), optimal ${summary.greedy.optimal} (${fmt(summary.greedy.optimalPct)} %), quality gap mean ${fmt(summary.greedy.meanGapPct, 2)} %, max ${fmt(summary.greedy.maxGapPct)} %`);
console.log(`Robust option: exists on ${summary.robust.exists}/${summary.feasible} (same team as best on ${summary.robust.sameAsBest}); quality given up ${fmt(summary.robust.meanQualityLossPct, 2)} %; on time under slip: best ${fmt(summary.robust.onTimeBestPct)} % vs robust ${fmt(summary.robust.onTimeRobustPct)} %`);
console.log(`Infeasible: ${summary.infeasible.total}; reasons ${JSON.stringify(summary.infeasible.byReason)}; with at least one remedy: ${summary.infeasible.withRemedy}`);
for (const [k, v] of Object.entries(summary.timeMs)) console.log(`Time ${k}: mean ${fmt(v.mean, 3)} ms, p95 ${fmt(v.p95, 3)} ms, max ${fmt(v.max, 2)} ms`);

if (flag("--check")) {
  const ref = JSON.parse(readFileSync(flag("--check"), "utf8"));
  let agree = 0, proven = 0;
  const bad = [];
  for (const inst of instances) {
    const a = ours[inst.id], b = ref[inst.id];
    if (!b || !b.proven) continue;
    proven++;
    if (a.quality === b.quality && a.earliest === b.earliest) agree++;
    else bad.push({ id: inst.id, ours: a, cpsat: b });
  }
  summary.cpsat = { proven, agree };
  console.log(`CP-SAT agreement (optimal quality with deadline, earliest finish): ${agree}/${proven} proven instances`);
  if (bad.length) { console.log(bad.slice(0, 5)); process.exitCode = 1; }
}
if (flag("--json")) writeFileSync(flag("--json"), JSON.stringify(summary, null, 2));

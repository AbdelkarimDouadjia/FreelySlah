// Sensitivity of team formation to the quality weights and the rating prior, and how newcomers fare.
//
//   node eval/team-sensitivity.js [--count 400] [--out eval/results/team-sensitivity-v1.json]
//
// Synthetic populations only (no real data): each candidate has a fit to the role, reviews, completed
// jobs and sometimes a supervisor's recommendation; about 40 % are newcomers (no review, no job).
// For every variant, the exact solver picks the best team within budget, and it is compared with the
// team the production weights pick.
import { writeFileSync } from "node:fs";
import { makeInstances } from "./team-instances.js";
import { solveExact } from "../services/teamFormation.js";
import { PRIOR_MEAN, PRIOR_WEIGHT, QUALITY_WEIGHTS, qualityParts } from "../services/teamOptions.js";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const COUNT = Number(arg("count", 400));
const OUT = arg("out", "");

// mulberry32: a plain LCG makes consecutive draws correlated, which would tie a candidate's fit to
// whether they are a newcomer (the "fit only" row is the control: its newcomer ratio must be near 1)
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Instances from team-instances.js (roles, prices, budgets) with candidate profiles in place of a fixed quality. */
export const population = ({ count = COUNT, seed = 9 } = {}) => {
  const r = rng(seed);
  return makeInstances({ count, seed: 42 }).map((inst) => ({
    ...inst,
    candidates: inst.candidates.map((c) => {
      const [u1, u2, u3, u4, u5, u6] = [r(), r(), r(), r(), r(), r()];
      const newcomer = u1 < 0.4;
      const ratingCount = newcomer ? 0 : 1 + Math.floor(u2 * 40);
      const avg = 3.4 + u3 * 1.6;
      return {
        ...c,
        profile: {
          fit: 0.2 + 0.8 * u4,
          ratingCount,
          ratingSum: Math.round(avg * ratingCount * 10) / 10,
          completed: newcomer ? 0 : ratingCount + Math.floor(u5 * 10),
          recommended: u6 < 0.1,
        },
        newcomer,
      };
    }),
  }));
};

const normalise = (w) => {
  const t = Object.values(w).reduce((s, x) => s + x, 0);
  return Object.fromEntries(Object.entries(w).map(([k, x]) => [k, x / t]));
};

export const VARIANTS = (() => {
  const v = [{ name: "production", weights: QUALITY_WEIGHTS }];
  for (const k of Object.keys(QUALITY_WEIGHTS))
    for (const f of [0.5, 1.5]) v.push({ name: `${k} ×${f}`, weights: normalise({ ...QUALITY_WEIGHTS, [k]: QUALITY_WEIGHTS[k] * f }) });
  v.push({ name: "fit only", weights: { fit: 1, rating: 0, experience: 0, recommended: 0 } });
  v.push({ name: "reputation first", weights: { fit: 0.3, rating: 0.5, experience: 0.1, recommended: 0.1 } });
  v.push({ name: "equal", weights: { fit: 0.25, rating: 0.25, experience: 0.25, recommended: 0.25 } });
  v.push({ name: "no experience", weights: normalise({ ...QUALITY_WEIGHTS, experience: 0 }) });
  for (const priorWeight of [1, 10]) v.push({ name: `prior weight ${priorWeight}`, weights: QUALITY_WEIGHTS, priorWeight });
  for (const priorMean of [3.0, 4.0]) v.push({ name: `prior mean ${priorMean}`, weights: QUALITY_WEIGHTS, priorMean });
  return v;
})();

const scored = (inst, v) => ({
  ...inst,
  candidates: inst.candidates.map((c) => ({ ...c, quality: qualityParts(c.profile, { weights: v.weights, priorMean: v.priorMean ?? PRIOR_MEAN, priorWeight: v.priorWeight ?? PRIOR_WEIGHT }).quality })),
});
const solve = (inst) => solveExact({ roles: inst.roles, candidates: inst.candidates, budget: inst.budget, allowSkip: false });
const qualityOf = (inst, picks) => picks.reduce((s, p) => s + inst.candidates.find((c) => c.id === p.id).quality, 0);
const FIT_BUCKETS = [
  [0.2, 0.47],
  [0.47, 0.73],
  [0.73, 1.01],
];

export const study = (instances) => {
  const base = new Map();
  for (const inst of instances) {
    const s = solve(scored(inst, VARIANTS[0]));
    if (s) base.set(inst.id, s.picks.map((p) => p.id).sort().join(","));
  }
  const out = [];
  for (const v of VARIANTS) {
    let feasible = 0;
    let changed = 0;
    let roleSlots = 0;
    let rolesChanged = 0;
    const regrets = [];
    const picked = { newcomer: Array(3).fill(0), experienced: Array(3).fill(0) };
    const offered = { newcomer: Array(3).fill(0), experienced: Array(3).fill(0) };
    for (const inst of instances) {
      const sc = scored(inst, v);
      const s = solve(sc);
      if (!s || !base.has(inst.id)) continue;
      feasible++;
      const ids = s.picks.map((p) => p.id).sort();
      const baseIds = base.get(inst.id).split(",");
      if (ids.join(",") !== base.get(inst.id)) changed++;
      roleSlots += ids.length;
      rolesChanged += ids.filter((id) => !baseIds.includes(id)).length;
      // What the production team loses if this variant's weights were the right ones
      const opt = qualityOf(sc, s.picks);
      regrets.push(opt ? (opt - qualityOf(sc, baseIds.map((id) => ({ id })))) / opt : 0);
      // Newcomers vs experienced freelancers, at the same fit to the role
      for (const c of inst.candidates) {
        const b = FIT_BUCKETS.findIndex(([lo, hi]) => c.profile.fit >= lo && c.profile.fit < hi);
        const g = c.newcomer ? "newcomer" : "experienced";
        offered[g][b]++;
        if (ids.includes(c.id)) picked[g][b]++;
      }
    }
    const rate = (g, b) => (offered[g][b] ? picked[g][b] / offered[g][b] : null);
    const ratios = FIT_BUCKETS.map((_, b) => (rate("experienced", b) ? rate("newcomer", b) / rate("experienced", b) : null));
    const share = (g) => picked[g].reduce((s, x) => s + x, 0);
    out.push({
      name: v.name,
      weights: Object.fromEntries(Object.entries(v.weights).map(([k, x]) => [k, Math.round(x * 1000) / 1000])),
      ...(v.priorWeight !== undefined && { priorWeight: v.priorWeight }),
      ...(v.priorMean !== undefined && { priorMean: v.priorMean }),
      instances: feasible,
      teamChanged: feasible ? changed / feasible : null,
      membersChanged: roleSlots ? rolesChanged / roleSlots : null,
      regretOfProduction: { mean: regrets.reduce((s, x) => s + x, 0) / Math.max(regrets.length, 1), max: Math.max(0, ...regrets) },
      newcomerShareOfPicks: share("newcomer") / Math.max(1, share("newcomer") + share("experienced")),
      newcomerSelectionRatioByFit: ratios.map((x) => (x === null ? null : Math.round(x * 100) / 100)),
    });
  }
  return out;
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const instances = population();
  const newcomerShare = instances.flatMap((i) => i.candidates).filter((c) => c.newcomer).length / instances.flatMap((i) => i.candidates).length;
  const rows = study(instances);
  const pct = (x) => (x === null ? "—" : `${(100 * x).toFixed(1)} %`);
  console.log(`${instances.length} instances, newcomers ${pct(newcomerShare)} of candidates. Fit buckets: ${FIT_BUCKETS.map(([a, b]) => `${a}–${Math.min(b, 1)}`).join(", ")}`);
  console.log("variant | team changed | members changed | production regret mean / max | newcomer share of picks | newcomer/experienced selection ratio by fit");
  for (const r of rows)
    console.log(`${r.name} | ${pct(r.teamChanged)} | ${pct(r.membersChanged)} | ${pct(r.regretOfProduction.mean)} / ${pct(r.regretOfProduction.max)} | ${pct(r.newcomerShareOfPicks)} | ${r.newcomerSelectionRatioByFit.join(" / ")}`);
  if (OUT) writeFileSync(OUT, `${JSON.stringify({ synthetic: true, instances: instances.length, newcomerShare, fitBuckets: FIT_BUCKETS, rows }, null, 2)}\n`);
}

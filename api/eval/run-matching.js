// Matching evaluation harness. Ranks the seed freelancers for every seed project with each system and
// reports P@5, R@10, nDCG@10 and MRR, per split and per language. No database, no network.
//
//   node eval/run-matching.js            # table on stdout
//   node eval/run-matching.js --json     # machine-readable
//   node eval/run-matching.js --vectors eval/embeddings/vectors-<model>.json
//                                        # adds `embedding` and `hybrid+emb` from vectors computed by
//                                        # eval/embeddings/embed.py (see docs/EMBEDDINGS.md)
//
// Weights may only be tuned on the dev split; the test split is the result to quote.
import { VERSION, freelancers, projects as allProjects, grade } from "./matching.v1.js";
import { bootstrapWin, mean, ndcgAt, precisionAt, recallAt, reciprocalRank } from "./metrics.js";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { HYBRID, bm25, buildIndex, embeddingScores, hybrid, profileText, projectText, ranked } from "../services/ranking.js";
import { scoreProfile } from "../services/matching.js";

const lower = (s) => String(s || "").trim().toLowerCase();
const uniq = (xs) => [...new Set(xs.map(lower).filter(Boolean))];

/** The production score (services/matching.js), fed the same fields production reads from the database. */
const baselineScores = (project) => {
  const wanted = uniq(project.skills);
  return new Map(
    freelancers.map((f) => {
      const profile = {
        user: { state: f.wilaya, city: "", ratingSum: f.ratingSum, ratingCount: f.ratingCount, isIdVerified: f.verified },
        skills: uniq([...f.skills, ...f.gigs.flatMap((g) => g.tags)]),
        categories: uniq(f.gigs.map((g) => g.category)),
        subCategories: uniq(f.gigs.map((g) => g.subCategory)),
        text: lower([f.title, ...f.gigs.map((g) => g.title)].join(" ")),
      };
      const s = scoreProfile(project, profile, wanted);
      return [f.id, s.relevant ? Math.max(s.score, 0.01) : 0]; // production drops non-relevant profiles
    })
  );
};

/**
 * Conditions: "as-labelled" uses the briefs as written (correct category); "no-category" removes the
 * category and subcategory, as when a client leaves the form's default, to test robustness.
 */
/** The texts an embedding model must encode for this dataset (eval/embeddings/export-texts.js). */
export const embeddingTexts = () => ({
  dataset: VERSION,
  queries: [...new Set(allProjects.map((p) => projectText(p)))],
  passages: [...new Set(freelancers.map((f) => profileText(f)))],
});

/**
 * An `embed` function over precomputed vectors. Refuses vectors made for another dataset version or
 * missing a text (stale vectors would silently score zero).
 */
export const vectorsEmbed = (file) => {
  const v = JSON.parse(readFileSync(file, "utf8"));
  if (v.dataset !== VERSION) throw new Error(`${file} was computed for ${v.dataset}, not ${VERSION}: run export-texts.js and embed.py again`);
  const byText = new Map([...Object.entries(v.queries || {}), ...Object.entries(v.passages || {})]);
  const embed = async (texts) =>
    texts.map((t) => {
      const x = byText.get(t);
      if (!x) throw new Error(`${file} has no vector for "${t.slice(0, 60)}…": run export-texts.js and embed.py again`);
      return x;
    });
  return { embed, model: v.model, device: v.device };
};

// hybrid+emb: the hybrid score plus the embedding similarity scaled to 0–1 per query, times a weight
// chosen on the dev split only
export const EMB_WEIGHTS = [0, 1, 2, 3, 4, 6, 8, 12];
const scaled = (m) => {
  const xs = [...m.values()];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  return new Map([...m].map(([k, x]) => [k, hi > lo ? (x - lo) / (hi - lo) : 0]));
};

export const runMatching = async ({ embed = null, condition = "as-labelled" } = {}) => {
  const projects = condition === "no-category" ? allProjects.map((p) => ({ ...p, category: "", subCategory: "" })) : allProjects;
  const plain = buildIndex(freelancers);
  const withConcepts = buildIndex(freelancers, { concepts: true });
  let embWeight = null;
  const combined = new Map();
  if (embed) {
    for (const p of projects) {
      const e = scaled(await embeddingScores(embed, p, freelancers));
      const h = hybrid(withConcepts, p, freelancers);
      combined.set(p.id, (w) => new Map(freelancers.map((f) => [f.id, (h.get(f.id) || 0) + w * e.get(f.id)])));
    }
    const dev = projects.filter((p) => p.split === "dev");
    const devScore = (w) => mean(dev.map((p) => ndcgAt(ranked(combined.get(p.id)(w)), new Map(freelancers.map((f) => [f.id, grade(p, f)])), 10)));
    embWeight = EMB_WEIGHTS.map((w) => ({ w, s: devScore(w) })).sort((a, b) => b.s - a.s || a.w - b.w)[0].w;
  }
  const systems = {
    baseline: async (p) => baselineScores(p),
    bm25: async (p) => bm25(plain, p),
    bm25c: async (p) => bm25(withConcepts, p),
    hybrid: async (p) => hybrid(withConcepts, p, freelancers),
    ...(embed && {
      embedding: async (p) => embeddingScores(embed, p, freelancers),
      "hybrid+emb": async (p) => combined.get(p.id)(embWeight),
    }),
  };

  const perQuery = {};
  for (const [name, score] of Object.entries(systems)) {
    perQuery[name] = [];
    for (const p of projects) {
      const labels = new Map(freelancers.map((f) => [f.id, grade(p, f)]));
      const ranking = ranked(await score(p));
      perQuery[name].push({
        id: p.id,
        split: p.split,
        lang: p.lang,
        p5: precisionAt(ranking, labels, 5),
        r10: recallAt(ranking, labels, 10),
        ndcg10: ndcgAt(ranking, labels, 10),
        mrr: reciprocalRank(ranking, labels),
        top3: ranking.slice(0, 3),
      });
    }
  }

  const summarise = (rows) => ({ n: rows.length, p5: mean(rows.map((r) => r.p5)), r10: mean(rows.map((r) => r.r10)), ndcg10: mean(rows.map((r) => r.ndcg10)), mrr: mean(rows.map((r) => r.mrr)) });
  const summary = {};
  for (const [name, rows] of Object.entries(perQuery)) {
    summary[name] = {
      dev: summarise(rows.filter((r) => r.split === "dev")),
      test: summarise(rows.filter((r) => r.split === "test")),
      all: summarise(rows),
      byLang: Object.fromEntries([...new Set(rows.map((r) => r.lang))].map((l) => [l, summarise(rows.filter((r) => r.lang === l))])),
    };
  }
  // Paired bootstrap on test nDCG@10 against the baseline
  const testNdcg = (name) => perQuery[name].filter((r) => r.split === "test").map((r) => r.ndcg10);
  const vsBaseline = Object.fromEntries(Object.keys(systems).filter((n) => n !== "baseline").map((n) => [n, bootstrapWin(testNdcg(n), testNdcg("baseline"))]));
  return { version: VERSION, condition, freelancers: freelancers.length, projects: projects.length, summary, perQuery, vsBaseline, ...(embed && { embeddingWeight: embWeight }) };
};

const fmt = (x) => (x === null || x === undefined ? "  —  " : x.toFixed(3));

export const toMarkdown = (r) => {
  const lines = [`Dataset ${r.version}, condition **${r.condition}**: ${r.freelancers} freelancers, ${r.projects} projects (${r.summary.baseline.dev.n} dev, ${r.summary.baseline.test.n} test).`, ""];
  for (const split of ["test", "dev"]) {
    lines.push(`**${split}**`, "", "| System | P@5 | R@10 | nDCG@10 | MRR |", "|---|---|---|---|---|");
    for (const [name, s] of Object.entries(r.summary)) lines.push(`| ${name} | ${fmt(s[split].p5)} | ${fmt(s[split].r10)} | ${fmt(s[split].ndcg10)} | ${fmt(s[split].mrr)} |`);
    lines.push("");
  }
  const langs = Object.keys(r.summary.baseline.byLang);
  lines.push("**nDCG@10 by brief language (dev + test)**", "", `| System | ${langs.map((l) => `${l} (${r.summary.baseline.byLang[l].n})`).join(" | ")} |`, `|---|${langs.map(() => "---").join("|")}|`);
  for (const [name, s] of Object.entries(r.summary)) lines.push(`| ${name} | ${langs.map((l) => fmt(s.byLang[l].ndcg10)).join(" | ")} |`);
  lines.push("", "**Share of bootstrap resamples where the system beats the baseline on test nDCG@10** (2,000 paired resamples)", "");
  for (const [name, w] of Object.entries(r.vsBaseline)) lines.push(`- ${name}: ${(w * 100).toFixed(1)} %`);
  return lines.join("\n");
};

/** Grid search of the hybrid weights on the dev split only. */
export const tuneHybrid = () => {
  const index = buildIndex(freelancers, { concepts: true });
  const dev = allProjects.filter((p) => p.split === "dev");
  const results = [];
  for (const text of [4, 6, 10, 14])
    for (const category of [0, 2, 4, 6])
      for (const subCategory of [0, 1, 2, 3])
        for (const sameWilayaOnSite of [0, 2, 4]) {
          const w = { ...HYBRID, text, category, subCategory, sameWilayaOnSite };
          const ndcg = mean(
            dev.map((p) => ndcgAt(ranked(hybrid(index, p, freelancers, w)), new Map(freelancers.map((f) => [f.id, grade(p, f)])), 10))
          );
          results.push({ w: { text, category, subCategory, sameWilayaOnSite }, ndcg });
        }
  return results.sort((a, b) => b.ndcg - a.ndcg);
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--tune")) {
    const top = tuneHybrid().slice(0, 8);
    for (const t of top) console.log(t.ndcg.toFixed(4), JSON.stringify(t.w));
    process.exit(0);
  }
  const condition = process.argv.includes("--no-category") ? "no-category" : "as-labelled";
  const vi = process.argv.indexOf("--vectors");
  const vectors = vi > 0 ? vectorsEmbed(process.argv[vi + 1]) : null;
  const result = await runMatching({ condition, embed: vectors?.embed });
  if (vectors) Object.assign(result, { embeddingModel: vectors.model, embeddingDevice: vectors.device });
  if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(toMarkdown(result));
    if (vectors) console.log(`\nembedding: ${vectors.model} on ${vectors.device}; hybrid+emb weight ${result.embeddingWeight} (chosen on dev)`);
    else console.log("\nembedding: not run (no vectors; see docs/EMBEDDINGS.md)");
    if (process.argv.includes("--verbose")) {
      for (const [name, rows] of Object.entries(result.perQuery)) {
        console.log(`\n${name}`);
        for (const q of rows) console.log(`  ${q.id.padEnd(4)} ${q.lang.padEnd(12)} nDCG ${fmt(q.ndcg10)}  top3 ${q.top3.join(",")}`);
      }
    }
  }
  process.exit(0);
}

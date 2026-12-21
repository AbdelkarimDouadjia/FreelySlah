// Does a truncated candidate pool drop sellers who belong in the top results?
//
//   node eval/matching-truncation.js [--sellers 20000] [--pools 1000,5000] [--per 30] [--out eval/results/matching-truncation-v1.json]
//
// Compares, query by query, three retrievals of the same ranking (services/matching.js):
//   exhaustive  every seller who shares a term or the category (no pool limit): the reference
//   v1          the previous truncation: the commonest clauses dropped, the first one cut by an
//               unordered limit
//   v2          the current one: the rarest clauses in full, then the best sellers of the dropped
//               clauses chosen by score in the database, with a certificate of exactness
// The ranking itself is not judged here (that needs labels, see docs/AI_EVALUATION.md): only
// whether truncation changes it.
//
// The population is synthetic, built to be hard for truncation: a few very large categories, common
// skill words added to many profiles, rare specialists whose profiles also use common words, long
// profiles mixing French, Arabic and English, sellers registered last with short profiles, and a
// share of profiles updated between two passes. Queries come in families (broad category, common
// terms, competitive category with a location, generic brief, rare specialist, long multilingual
// brief, the 24 evaluation briefs). Seeded: the same arguments give the same data and queries.
//
// Needs a MongoDB (MONGO_SCALE, default mongodb://127.0.0.1:27017/freelyslah_truncation), dropped
// before and after. Exits 1 if a result certified exact differs from the exhaustive one, or if v2
// gives two different answers to the same query.
import { writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { freelancers, projects as evalProjects } from "./matching.v1.js";
import { findMatchesDetailed, forgetSellerCache } from "../services/matching.js";
import { syncSellerIndex } from "../services/sellerIndex.js";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const SELLERS = Number(arg("sellers", 20000));
const POOLS = arg("pools", "1000,5000").split(",").map(Number);
const PER = Number(arg("per", 30));
const K = 20;
const OUT = arg("out", "");
const MONGO = process.env.MONGO_SCALE || "mongodb://127.0.0.1:27017/freelyslah_truncation";

let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const WILAYAS = ["Algiers", "Oran", "Constantine", "Blida", "Sétif", "Tizi Ouzou", "Béjaïa", "Annaba", "Tlemcen", "Ouargla", "Batna", "Chlef", "Aïn Defla", "Médéa"];
const PT = "Programming & Tech";
const COMMON_SKILLS = ["Web", "Design", "Marketing", "Communication", "Gestion de projet", "Microsoft Office", "Réseaux sociaux", "تصميم", "Développement"];
const COMMON_BIO = [
  "Disponible rapidement, travail sérieux et soigné.",
  "Experienced professional, fast delivery and good communication.",
  "خبرة طويلة، عمل متقن وسريع.",
  "Je travaille avec des clients partout en Algérie, en ligne ou sur place.",
];
// Rare specialists: a distinctive skill, a category, and how many sellers have it
const RARE = [
  { skill: "Odoo", title: "Consultant Odoo ERP", category: "Business", sub: "ERP", n: 6 },
  { skill: "AutoCAD Civil 3D", title: "Ingénieur VRD AutoCAD Civil 3D", category: "Construction & Crafts", sub: "Engineering", n: 4 },
  { skill: "Revit", title: "BIM modeler (Revit)", category: "Construction & Crafts", sub: "Architecture", n: 5 },
  { skill: "SAP FICO", title: "SAP FICO consultant", category: "Business", sub: "ERP", n: 3 },
  { skill: "Arduino", title: "Électronique embarquée Arduino", category: PT, sub: "IoT", n: 8 },
  { skill: "Kubernetes", title: "DevOps Kubernetes", category: PT, sub: "DevOps", n: 7 },
  { skill: "Chauffagiste", title: "Chauffagiste, chaudières murales", category: "Construction & Crafts", sub: "Heating", n: 9 },
  { skill: "تلحيم الألمنيوم", title: "تلحيم الألمنيوم والنوافذ", category: "Construction & Crafts", sub: "Welding", n: 5 },
  { skill: "Tamazight subtitles", title: "Sous-titrage tamazight", category: "Writing & Translation", sub: "Subtitles", n: 3 },
  { skill: "Drone FPV", title: "Pilote de drone FPV", category: "Video & Animation", sub: "Drone", n: 4 },
];

// ---- population ----
const makeSellers = (n) => {
  const out = [];
  // a few very large categories: Programming & Tech profiles weigh three times as much
  const base = freelancers.flatMap((f) => (f.gigs?.[0]?.category === PT ? [f, f, f] : [f]));
  const nRare = RARE.reduce((s, r) => s + r.n, 0);
  const nNew = Math.round(n * 0.03);
  const nLong = Math.round(n * 0.05);
  const nBulk = n - nRare - nNew - nLong;
  const gig = (f) => (f.gigs || []).map((g) => ({ title: g.title, category: g.category, subCategory: g.subCategory, serviceSearchTags: g.tags || [] }));
  for (let i = 0; i < nBulk; i++) {
    const f = pick(base);
    const keep = f.skills.filter(() => rand() > 0.25);
    const common = rand() < 0.4 ? [pick(COMMON_SKILLS), pick(COMMON_SKILLS)] : [];
    const ratingCount = Math.floor(rand() * 25);
    out.push({ kind: "bulk", title: f.title, bio: `${f.bio} ${rand() < 0.5 ? pick(COMMON_BIO) : ""}`, skills: [...new Set([...(keep.length ? keep : f.skills), ...common])], state: rand() < 0.5 ? f.wilaya : pick(WILAYAS), ratingCount, ratingSum: Math.round(ratingCount * (3 + 2 * rand())), verified: rand() < 0.3, gigs: gig(f) });
  }
  for (let i = 0; i < nLong; i++) {
    const fs = [pick(freelancers), pick(freelancers), pick(freelancers)];
    const ratingCount = Math.floor(rand() * 25);
    out.push({ kind: "long", title: fs[0].title, bio: [...fs.map((f) => f.bio), ...COMMON_BIO].join(" "), skills: [...new Set(fs.flatMap((f) => f.skills))], state: pick(WILAYAS), ratingCount, ratingSum: Math.round(ratingCount * (3 + 2 * rand())), verified: rand() < 0.3, gigs: gig(fs[0]) });
  }
  for (const r of RARE) {
    for (let i = 0; i < r.n; i++) {
      const ratingCount = Math.floor(rand() * 10);
      out.push({ kind: "rare", rare: r.skill, title: r.title, bio: `${pick(COMMON_BIO)} ${pick(COMMON_BIO)}`, skills: [r.skill, pick(COMMON_SKILLS), pick(COMMON_SKILLS)], state: pick(WILAYAS), ratingCount, ratingSum: Math.round(ratingCount * (3 + 2 * rand())), verified: rand() < 0.3, gigs: [{ title: r.title, category: r.category, subCategory: r.sub, serviceSearchTags: [r.skill.toLowerCase()] }] });
    }
  }
  // registered last, short profiles, no reviews, often no gig yet
  for (let i = 0; i < nNew; i++) {
    const f = pick(freelancers);
    out.push({ kind: "new", title: f.title, bio: "", skills: [pick(f.skills)], state: pick(WILAYAS), ratingCount: 0, ratingSum: 0, verified: false, gigs: rand() < 0.5 ? gig(f) : [] });
  }
  return out;
};

const insert = async (sellers) => {
  const users = [];
  const gigs = [];
  const t0 = Date.now() - 86400000;
  sellers.forEach((s, i) => {
    const _id = new mongoose.Types.ObjectId();
    s.id = String(_id);
    const at = new Date(t0 + i); // insertion order = registration order: new sellers last
    users.push({ _id, username: `t${i}`, fname: "T", lname: String(i), email: `t${i}@truncation.test`, password: "x", isSeller: true, profileTitle: s.title, desc: s.bio, userProfile: [{ userSkills: s.skills.map((skill) => ({ skill })) }], state: s.state, ratingCount: s.ratingCount, ratingSum: s.ratingSum, isIdVerified: s.verified, createdAt: at, updatedAt: at });
    for (const g of s.gigs) gigs.push({ userId: String(_id), ...g, isActive: true, createdAt: at, updatedAt: at });
  });
  for (let i = 0; i < users.length; i += 5000) await mongoose.connection.collection("users").insertMany(users.slice(i, i + 5000), { ordered: true });
  for (let i = 0; i < gigs.length; i += 5000) await mongoose.connection.collection("gigs").insertMany(gigs.slice(i, i + 5000), { ordered: true });
};

// ---- queries ----
const GENERIC_TITLES = ["Besoin d'un freelance", "Need a professional for my project", "أحتاج إلى مستقل لمشروعي", "N7taj wa7ed y3awenni f projet"];
const GENERIC_BRIEFS = [
  "J'ai besoin d'aide pour mon activité en ligne, travail sérieux et rapide.",
  "I need help with my online business, good communication and fast delivery.",
  "أحتاج مساعدة في مشروعي على الإنترنت، عمل متقن وسريع.",
  "N7eb wa7ed y3awenni f le business ta3i online, khedma s7i7a.",
  "Nous cherchons un professionnel pour un projet de communication et de design.",
];
const CATEGORIES = [...new Set(freelancers.flatMap((f) => (f.gigs || []).map((g) => g.category)))];
const SUBS = new Map(CATEGORIES.map((c) => [c, [...new Set(freelancers.flatMap((f) => (f.gigs || []).filter((g) => g.category === c).map((g) => g.subCategory)))]]));

const makeQueries = () => {
  const qs = [];
  const add = (family, q) => qs.push({ family, q: { userId: "nobody", roles: [], description: "", skills: [], category: "", subCategory: "", location: "", ...q } });
  for (const p of evalProjects) add("evaluation briefs", { title: p.title, description: p.description, skills: p.skills, category: p.category, subCategory: p.subCategory, location: p.location });
  for (let i = 0; i < PER; i++) {
    const c = pick(CATEGORIES);
    add("broad category", { title: pick(GENERIC_TITLES), category: c, subCategory: rand() < 0.5 ? pick(SUBS.get(c)) : "", location: rand() < 0.5 ? pick(WILAYAS) : "" });
  }
  for (let i = 0; i < PER; i++) {
    const sk = [pick(COMMON_SKILLS), pick(COMMON_SKILLS), ...(rand() < 0.5 ? [pick(COMMON_SKILLS)] : [])];
    add("common terms", { title: `${sk[0]} et ${sk[1]}`, description: pick(GENERIC_BRIEFS), skills: [...new Set(sk)] });
  }
  for (let i = 0; i < PER; i++) {
    const f = pick(freelancers.filter((x) => x.gigs?.[0]?.category === PT));
    add("competitive category + location", { title: f.gigs[0].title, description: pick(GENERIC_BRIEFS), skills: f.skills.slice(0, 2), category: PT, subCategory: f.gigs[0].subCategory, location: pick(WILAYAS) });
  }
  for (let i = 0; i < PER; i++) add("generic brief", { title: pick(GENERIC_TITLES), description: `${pick(GENERIC_BRIEFS)} ${pick(GENERIC_BRIEFS)}` });
  for (let i = 0; i < PER; i++) {
    const r = RARE[i % RARE.length];
    add("rare specialist", { title: `${r.skill} ${pick(["pour mon entreprise", "for my company", "لمشروعي"])}`, description: pick(GENERIC_BRIEFS), skills: [r.skill, pick(COMMON_SKILLS)], category: rand() < 0.5 ? r.category : "", location: rand() < 0.3 ? pick(WILAYAS) : "", rare: r.skill });
  }
  for (let i = 0; i < PER; i++) {
    const ps = [pick(evalProjects), pick(evalProjects), pick(evalProjects)];
    add("long multilingual brief", { title: ps[0].title, description: ps.map((p) => `${p.title}. ${p.description}`).join(" "), skills: [...new Set(ps.flatMap((p) => p.skills))], category: ps[0].category, location: ps[0].location });
  }
  return qs;
};

// ---- comparison ----
const pct = (xs, p) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const run = async (q, opts) => {
  const t = performance.now();
  const r = await findMatchesDetailed(q, { limit: K, ...opts });
  return { ms: performance.now() - t, list: r.matches.map((m) => ({ id: String(m.freelancer._id), score: m.score })), coverage: r.coverage };
};
const key = (list) => JSON.stringify(list);

/** How a result compares with the exhaustive one. */
const compare = (got, ref, k) => {
  const g = got.slice(0, k);
  const r = ref.slice(0, k);
  const ids = new Set(g.map((x) => x.id));
  const kth = r.length ? r[r.length - 1].score : 0;
  const last = g.length ? g[g.length - 1].score : -Infinity;
  return {
    identical: key(g) === key(r),
    sameScores: key(g.map((x) => x.score)) === key(r.map((x) => x.score)),
    recall: r.length ? r.filter((x) => ids.has(x.id)).length / r.length : 1,
    // ties are interchangeable: a returned seller scoring at least the reference's k-th counts
    tieRecall: r.length ? Math.min(r.length, g.filter((x) => x.score >= kth).length) / r.length : 1,
    // sellers the reference ranks strictly above the last one returned, but missing
    missedBetter: r.filter((x) => !ids.has(x.id) && x.score > last).length,
  };
};

const main = async () => {
  await mongoose.connect(MONGO);
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
  const sellers = makeSellers(SELLERS);
  await insert(sellers);
  const kindOf = new Map(sellers.map((s) => [s.id, s.kind]));
  forgetSellerCache();
  let t = performance.now();
  await syncSellerIndex({ force: true });
  const buildMs = performance.now() - t;
  const queries = makeQueries();
  console.log(`${sellers.length} sellers (index built in ${Math.round(buildMs)} ms), ${queries.length} queries, pools ${POOLS.join(", ")}, top ${K}`);

  const rows = []; // one per query × pool × system
  const failures = [];
  const evaluate = async (pass, subset) => {
    for (const { family, q } of subset) {
      const ref = await run(q, { poolLimit: 1e9 });
      for (const pool of POOLS) {
        for (const [system, opts] of [["v1", { poolLimit: pool, fill: false }], ["v2", { poolLimit: pool }]]) {
          const r = await run(q, opts);
          const c10 = compare(r.list, ref.list, 10);
          const c20 = compare(r.list, ref.list, K);
          const row = { pass, family, pool, system, ms: r.ms, truncated: !r.coverage.complete, certified: r.coverage.exactTopK, poolSize: r.coverage.pool, refPool: ref.coverage.pool, c10, c20 };
          // reference top-20 sellers by kind, and how many of them this system returned
          const ids = new Set(r.list.map((x) => x.id));
          row.kinds = {};
          for (const x of ref.list) {
            const kd = kindOf.get(x.id);
            row.kinds[kd] = row.kinds[kd] || { inRef: 0, found: 0 };
            row.kinds[kd].inRef++;
            if (ids.has(x.id)) row.kinds[kd].found++;
          }
          if (system === "v2" && !c20.identical && process.env.TRUNC_DEBUG) console.log("DIFF", family, JSON.stringify(q), JSON.stringify(r.coverage), "\n got", JSON.stringify(r.list.slice(0, K)), "\n ref", JSON.stringify(ref.list.slice(0, K)));
          if (system === "v2") {
            if (r.coverage.exactTopK && !c20.identical) failures.push(`certified exact but different: ${family} "${q.title}" (pool ${pool})`);
            const again = await run(q, opts);
            if (key(again.list) !== key(r.list)) failures.push(`v2 not deterministic: ${family} "${q.title}" (pool ${pool})`);
          }
          rows.push(row);
        }
      }
    }
  };
  await evaluate("first", queries);

  // Frequently updated profiles: 5 % of sellers change rating and skills; the incremental sync
  // picks them up and the second pass (every other query) must agree with a fresh exhaustive run
  const changed = sellers.filter(() => rand() < 0.05);
  const now = new Date();
  for (let i = 0; i < changed.length; i += 1000) {
    await mongoose.connection.collection("users").bulkWrite(
      changed.slice(i, i + 1000).map((s) => ({
        updateOne: { filter: { _id: new mongoose.Types.ObjectId(s.id) }, update: { $set: { ratingCount: 20, ratingSum: 100, updatedAt: now }, $push: { "userProfile.0.userSkills": { skill: pick(COMMON_SKILLS) } } } },
      }))
    );
  }
  forgetSellerCache();
  t = performance.now();
  await syncSellerIndex();
  const syncMs = performance.now() - t;
  await evaluate("after updates", queries.filter((_, i) => i % 2 === 0));

  // ---- summary ----
  const groups = new Map();
  for (const r of rows) {
    const g = `${r.system}|${r.pool}|${r.family}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(r);
  }
  const summarize = (rs) => {
    const share = (f) => Math.round((rs.filter(f).length / rs.length) * 1000) / 10;
    const mean = (f) => Math.round((rs.reduce((s, r) => s + f(r), 0) / rs.length) * 1000) / 1000;
    const kinds = {};
    for (const r of rs) for (const [kd, v] of Object.entries(r.kinds)) {
      kinds[kd] = kinds[kd] || { inRef: 0, found: 0 };
      kinds[kd].inRef += v.inRef;
      kinds[kd].found += v.found;
    }
    return {
      queries: rs.length,
      truncatedPct: share((r) => r.truncated),
      identicalTop20Pct: share((r) => r.c20.identical),
      sameScoresTop20Pct: share((r) => r.c20.sameScores),
      identicalTop10Pct: share((r) => r.c10.identical),
      recall10: mean((r) => r.c10.recall),
      recall20: mean((r) => r.c20.recall),
      tieRecall20: mean((r) => r.c20.tieRecall),
      missedBetterTotal: rs.reduce((s, r) => s + r.c20.missedBetter, 0),
      certifiedPct: share((r) => r.certified),
      poolMedian: pct(rs.map((r) => r.poolSize), 50),
      exhaustivePoolMedian: pct(rs.map((r) => r.refPool), 50),
      ms: { p50: Math.round(pct(rs.map((r) => r.ms), 50)), p95: Math.round(pct(rs.map((r) => r.ms), 95)) },
      recallByKind: Object.fromEntries(Object.entries(kinds).map(([kd, v]) => [kd, { inReferenceTop20: v.inRef, found: v.found, pct: Math.round((v.found / v.inRef) * 1000) / 10 }])),
    };
  };
  const report = {
    generatedAt: new Date().toISOString(),
    note: "Synthetic population and queries built to stress truncation; measures agreement with an exhaustive ranking, not relevance.",
    sellers: sellers.length,
    kinds: Object.fromEntries(["bulk", "long", "rare", "new"].map((kd) => [kd, sellers.filter((s) => s.kind === kd).length])),
    queries: queries.length,
    updatedSellers: changed.length,
    indexBuildMs: Math.round(buildMs),
    incrementalSyncMs: Math.round(syncMs),
    k: K,
    overall: {},
    byFamily: {},
    failures,
  };
  for (const pool of POOLS) {
    for (const system of ["v1", "v2"]) {
      const rs = rows.filter((r) => r.pool === pool && r.system === system);
      report.overall[`${system} pool ${pool}`] = summarize(rs);
      for (const fam of [...new Set(rs.map((r) => r.family))]) {
        report.byFamily[`${system} pool ${pool}`] = report.byFamily[`${system} pool ${pool}`] || {};
        report.byFamily[`${system} pool ${pool}`][fam] = summarize(groups.get(`${system}|${pool}|${fam}`));
      }
      const o = report.overall[`${system} pool ${pool}`];
      console.log(
        `\n${system} pool ${pool}: truncated ${o.truncatedPct} %, identical top-20 ${o.identicalTop20Pct} % (same scores ${o.sameScoresTop20Pct} %), recall@20 ${o.recall20}, tie-aware ${o.tieRecall20}, better sellers missed ${o.missedBetterTotal}, certified ${o.certifiedPct} %, p50 ${o.ms.p50} ms p95 ${o.ms.p95} ms`
      );
      for (const [fam, f] of Object.entries(report.byFamily[`${system} pool ${pool}`])) {
        console.log(`  ${fam.padEnd(34)} n ${String(f.queries).padStart(3)}  trunc ${String(f.truncatedPct).padStart(5)} %  identical ${String(f.identicalTop20Pct).padStart(5)} %  tie-recall ${f.tieRecall20}  missed ${String(f.missedBetterTotal).padStart(4)}  certified ${String(f.certifiedPct).padStart(5)} %`);
      }
      console.log(`  reference top-20 found by kind: ${Object.entries(o.recallByKind).map(([kd, v]) => `${kd} ${v.found}/${v.inReferenceTop20} (${v.pct} %)`).join(", ")}`);
    }
  }
  if (OUT) writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (failures.length) {
    console.error(`\nFAILED:\n - ${failures.slice(0, 20).join("\n - ")}`);
    process.exit(1);
  }
};

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

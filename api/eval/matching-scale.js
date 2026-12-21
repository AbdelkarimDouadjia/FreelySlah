// Matching at scale: latency, pool size and exactness of the seller index (services/sellerIndex.js)
// against an in-memory ranking over every seller.
//
//   node eval/matching-scale.js [--sizes 10000,50000] [--out eval/results/matching-scale-v1.json]
//
// Needs a MongoDB (MONGO_SCALE, default mongodb://127.0.0.1:27017/freelyslah_scale); the database is
// dropped before and after. Sellers are copies of the 61 evaluation profiles (eval/matching.v1.js)
// with varied wilayas, ratings and skill subsets. This measures speed and exactness, not quality:
// copies make every term more common than in a real population.
import { writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { freelancers, projects } from "./matching.v1.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import { findMatches } from "../services/matching.js";
import { ELIGIBLE, retrieveCandidates, syncSellerIndex, toProfile } from "../services/sellerIndex.js";
import { buildIndex, hybridDetails } from "../services/ranking.js";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const SIZES = arg("sizes", "10000,50000").split(",").map(Number);
const OUT = arg("out", "");
const MONGO = process.env.MONGO_SCALE || "mongodb://127.0.0.1:27017/freelyslah_scale";
const WILAYAS = ["Algiers", "Oran", "Constantine", "Blida", "Sétif", "Tizi Ouzou", "Béjaïa", "Annaba", "Tlemcen", "Ouargla"];

let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const populate = async (n) => {
  const users = [];
  const gigs = [];
  const at = new Date();
  for (let i = 0; i < n; i++) {
    const f = freelancers[i % freelancers.length];
    const _id = new mongoose.Types.ObjectId();
    const keep = f.skills.filter(() => rand() > 0.25);
    const ratingCount = Math.floor(rand() * 20);
    users.push({
      _id,
      username: `s${i}`,
      fname: "S",
      lname: String(i),
      email: `s${i}@scale.test`,
      password: "x",
      isSeller: true,
      profileTitle: f.title,
      desc: f.bio,
      userProfile: [{ userSkills: (keep.length ? keep : f.skills).map((skill) => ({ skill })) }],
      state: rand() < 0.5 ? f.wilaya : WILAYAS[Math.floor(rand() * WILAYAS.length)],
      ratingCount,
      ratingSum: Math.round(ratingCount * (3 + 2 * rand())),
      isIdVerified: rand() < 0.3,
      createdAt: at,
      updatedAt: at,
    });
    for (const g of f.gigs || []) gigs.push({ userId: String(_id), title: g.title, category: g.category, subCategory: g.subCategory, serviceSearchTags: g.tags || [], isActive: true, createdAt: at, updatedAt: at });
  }
  for (let i = 0; i < users.length; i += 5000) await mongoose.connection.collection("users").insertMany(users.slice(i, i + 5000), { ordered: false });
  for (let i = 0; i < gigs.length; i += 5000) await mongoose.connection.collection("gigs").insertMany(gigs.slice(i, i + 5000), { ordered: false });
};

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const ms = (t) => Math.round(t * 10) / 10;

const run = async (n) => {
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
  await populate(n);
  let t = performance.now();
  await syncSellerIndex({ force: true });
  const buildMs = performance.now() - t;

  // Reference: every eligible seller in memory (what the old code did, without its 3000 cap)
  t = performance.now();
  const users = await User.find(ELIGIBLE).lean();
  const allGigs = await Gig.find({ isActive: true }).lean();
  const gigsBy = new Map();
  for (const g of allGigs) gigsBy.set(g.userId, [...(gigsBy.get(g.userId) || []), g]);
  const profiles = users.map((u) => toProfile(u, gigsBy.get(String(u._id)) || []));
  const index = buildIndex(profiles, { concepts: true });
  const memLoadMs = performance.now() - t;

  const lat = [];
  const memLat = [];
  const pools = [];
  let exact = 0;
  let truncated = 0;
  for (const p of projects) {
    const q = { ...p, userId: "x", roles: [] };
    await findMatches(q, { limit: 20 }); // warm
    t = performance.now();
    const got = await findMatches(q, { limit: 20 });
    lat.push(performance.now() - t);
    const { coverage } = await retrieveCandidates({ title: p.title, description: p.description, skills: p.skills, category: p.category, subCategory: p.subCategory, location: p.location });
    pools.push(coverage.pool);
    if (!coverage.complete) truncated++;

    t = performance.now();
    const d = hybridDetails(index, q, profiles);
    const ranked = profiles
      .map((x) => ({ id: x.id, score: Math.round(d.get(x.id).score * 10) / 10, rel: d.get(x.id).score > 0 }))
      .filter((x) => x.rel)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    memLat.push(performance.now() - t);
    // Same top scores (ids can differ only between exact ties, which copies make common)
    const a = got.map((m) => m.score);
    const b = ranked.filter((x) => got.length && x.score >= a[a.length - 1]).slice(0, a.length).map((x) => x.score);
    if (JSON.stringify(a) === JSON.stringify(b)) exact++;
  }
  return {
    sellers: n,
    indexBuildMs: Math.round(buildMs),
    findMatchesMs: { p50: ms(pct(lat, 50)), p95: ms(pct(lat, 95)), max: ms(Math.max(...lat)) },
    inMemory: { loadMs: Math.round(memLoadMs), rankP50Ms: ms(pct(memLat, 50)) },
    pool: { median: pct(pools, 50), max: Math.max(...pools), shareOfSellers: Math.round((pct(pools, 50) / n) * 1000) / 10 },
    queries: projects.length,
    sameTopScores: exact,
    truncatedPools: truncated,
  };
};

await mongoose.connect(MONGO);
const results = [];
for (const n of SIZES) {
  const r = await run(n);
  results.push(r);
  {
    console.log(`\n${n} sellers`);
    console.log(`  index build: ${r.indexBuildMs} ms`);
    console.log(`  findMatches: p50 ${r.findMatchesMs.p50} ms, p95 ${r.findMatchesMs.p95} ms, max ${r.findMatchesMs.max} ms`);
    console.log(`  in memory (old way, no cap): load ${r.inMemory.loadMs} ms, rank p50 ${r.inMemory.rankP50Ms} ms`);
    console.log(`  pool: median ${r.pool.median} (${r.pool.shareOfSellers} % of sellers), max ${r.pool.max}; truncated ${r.truncatedPools}/${r.queries}`);
    console.log(`  same top-20 scores as the in-memory ranking: ${r.sameTopScores}/${r.queries}`);
  }
}
if (OUT) writeFileSync(OUT, `${JSON.stringify({ node: process.version, note: "copies of the 61 evaluation profiles: speed and exactness only, not quality", results }, null, 2)}\n`);
await mongoose.connection.dropDatabase();
await mongoose.disconnect();

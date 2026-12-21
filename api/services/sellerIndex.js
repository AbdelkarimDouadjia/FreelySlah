// Seller index for matching. Matching used to load the 3000 most recently updated sellers into memory
// and rank those, so a seller past that cap could never be matched. Now each eligible seller has a
// stored ranking document (models/sellerIndex.model.js) and a query retrieves, from the database, only
// the sellers that share a term or the category with it: the others would score zero anyway, so the
// ranking is the same as over every seller, as long as the pool fits (MATCH_POOL_LIMIT).
//
// Eligibility (a seller, not suspended, not deleted) is enforced three times:
//   - write-through: the code that changes a profile, a gig, a suspension or deletes an account
//     refreshes that seller (refreshSellers);
//   - incremental sync: sellers and gigs updated since the last sync are refreshed before matching,
//     which catches writes made elsewhere (scripts, other instances);
//   - at read time: findMatches loads the users it returns with the eligibility filter, so a stale
//     entry is dropped (and refreshed), never shown or notified.
import mongoose from "mongoose";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import SellerIndex from "../models/sellerIndex.model.js";
import { BM25_PARAMS, HYBRID, NEAR_HALF_KM, documentTerms, hybridContext, queryTerms } from "./ranking.js";
import { proximity } from "../config/geo.js";
import env from "../config/env.js";
import { log } from "./log.js";

/** Bump when the tokenizer, the lexicon or the document shape changes: every entry is rebuilt. */
export const INDEX_VERSION = 1;

const SYNC_EVERY_MS = env.isTest ? 0 : 10_000;
const OVERLAP_MS = 60_000; // re-read writes stamped shortly before the last sync (clock skew, slow commits)
const STATS_MS = env.isTest ? 0 : 60_000;
const BATCH = 500;

export const ELIGIBLE = { isSeller: true, isSuspended: { $ne: true }, deletedAt: null };
export const isEligible = (u) => Boolean(u && u.isSeller && !u.isSuspended && !u.deletedAt);

const SOURCE_FIELDS = "isSeller isSuspended deletedAt profileTitle userOccupation desc userProfile.userSkills state city ratingSum ratingCount isIdVerified updatedAt";
const lower = (x) => String(x || "").trim().toLowerCase();

export const toProfile = (u, gigs) => ({
  id: String(u._id),
  title: [u.profileTitle, u.userOccupation].filter(Boolean).join(" · "),
  bio: u.desc || "",
  skills: (u.userProfile || []).flatMap((p) => (p.userSkills || []).map((x) => x.skill)).filter(Boolean),
  gigs: gigs.map((g) => ({ title: g.title, category: g.category, subCategory: g.subCategory, tags: g.serviceSearchTags || [] })),
  wilaya: u.state || u.city || "",
  ratingSum: u.ratingSum || 0,
  ratingCount: u.ratingCount || 0,
  verified: Boolean(u.isIdVerified),
});

/** The stored entry for a profile. */
export const indexEntry = (u, gigs) => {
  const profile = toProfile(u, gigs);
  const { tf, len } = documentTerms(profile, { concepts: true });
  return {
    userId: profile.id,
    version: INDEX_VERSION,
    profile: { ...profile, id: undefined },
    terms: [...tf.keys()],
    tf: [...tf].map(([t, f]) => ({ t, f })),
    len,
    categories: [...new Set(profile.gigs.map((g) => lower(g.category)).filter(Boolean))],
    sourceUpdatedAt: u.updatedAt,
  };
};

/** Rebuild the entries of these users from the source: eligible sellers are upserted, the others removed. */
export const refreshSellers = async (ids) => {
  const unique = [...new Set(ids.map(String))].filter((id) => mongoose.isValidObjectId(id));
  for (let i = 0; i < unique.length; i += BATCH) {
    const chunk = unique.slice(i, i + BATCH);
    const [users, gigs] = await Promise.all([
      User.find({ _id: { $in: chunk } }).select(SOURCE_FIELDS).lean(),
      Gig.find({ userId: { $in: chunk }, isActive: true }).select("userId category subCategory serviceSearchTags title").lean(),
    ]);
    const byId = new Map(users.map((u) => [String(u._id), u]));
    const gigsBy = new Map();
    for (const g of gigs) gigsBy.set(g.userId, [...(gigsBy.get(g.userId) || []), g]);
    const ops = chunk.map((id) =>
      isEligible(byId.get(id))
        ? { replaceOne: { filter: { userId: id }, replacement: indexEntry(byId.get(id), gigsBy.get(id) || []), upsert: true } }
        : { deleteOne: { filter: { userId: id } } }
    );
    if (ops.length) await SellerIndex.bulkWrite(ops, { ordered: false });
  }
  stats = null;
};

/** Refresh one seller after a write, without failing the request (the sync and the read-time check catch up). */
export const sellerChanged = (id) =>
  refreshSellers([id]).catch((err) => log.warn("seller index refresh failed", { userId: String(id), err }));

const state = () => mongoose.connection.collection("syncstates");
let lastSyncAt = 0;
let running = null;

/**
 * Bring the index up to date. A missing or outdated index (INDEX_VERSION) is rebuilt in full; otherwise
 * sellers and gigs updated since the last sync are refreshed. Throttled; concurrent callers share a run.
 */
export const syncSellerIndex = ({ force = false } = {}) => {
  if (running) return running;
  if (!force && Date.now() - lastSyncAt < SYNC_EVERY_MS) return Promise.resolve();
  running = (async () => {
    const started = new Date();
    const st = await state().findOne({ _id: "sellerIndex" });
    if (!st || st.version !== INDEX_VERSION) {
      const ids = (await User.find(ELIGIBLE).select("_id").lean()).map((u) => String(u._id));
      await refreshSellers(ids);
      await SellerIndex.deleteMany({ $or: [{ version: { $ne: INDEX_VERSION } }, { userId: { $nin: ids } }] });
    } else {
      const since = new Date(new Date(st.watermark).getTime() - OVERLAP_MS);
      const [users, gigOwners] = await Promise.all([
        User.find({ isSeller: true, updatedAt: { $gte: since } }).select("_id").lean(),
        Gig.distinct("userId", { updatedAt: { $gte: since } }),
      ]);
      await refreshSellers([...users.map((u) => String(u._id)), ...gigOwners]);
    }
    await state().updateOne({ _id: "sellerIndex" }, { $set: { watermark: started, version: INDEX_VERSION } }, { upsert: true });
    lastSyncAt = Date.now();
  })().finally(() => {
    running = null;
  });
  return running;
};

/** Make the next matching call sync first (tests, and after bulk changes). */
export const forgetSync = () => {
  lastSyncAt = 0;
  stats = null;
};

/** Remove entries of users who are no longer eligible (hourly; catches writes that skipped the hooks). */
export const pruneSellerIndex = async () => {
  let removed = 0;
  let after = "";
  for (;;) {
    const ids = (await SellerIndex.find({ userId: { $gt: after } }).sort({ userId: 1 }).limit(BATCH).select("userId").lean()).map((d) => d.userId);
    if (!ids.length) break;
    after = ids[ids.length - 1];
    const ok = new Set((await User.find({ _id: { $in: ids }, ...ELIGIBLE }).select("_id").lean()).map((u) => String(u._id)));
    const gone = ids.filter((id) => !ok.has(id));
    if (gone.length) removed += (await SellerIndex.deleteMany({ userId: { $in: gone } })).deletedCount;
  }
  return removed;
};

// Collection statistics for BM25 (number of documents, average length) and the distinct seller
// locations (for proximity in the database-side score), cached briefly
let stats = null;
const corpusStats = async () => {
  if (stats && Date.now() - stats.at < STATS_MS) return stats;
  const [[row], wilayas] = await Promise.all([
    SellerIndex.aggregate([{ $group: { _id: null, n: { $sum: 1 }, len: { $sum: "$len" } } }]),
    SellerIndex.distinct("profile.wilaya"),
  ]);
  stats = { at: Date.now(), n: row?.n || 0, avgLen: row?.n ? row.len / row.n : 0, wilayas: wilayas.filter(Boolean) };
  return stats;
};

const MAX_WILAYA_BRANCHES = 500;

/**
 * The hybrid score of services/ranking.js (hybridDetails) as a MongoDB expression, given the
 * normaliser `maxBm` (an expression): BM25 over the query terms with the collection's statistics,
 * category and subcategory, rating, proximity and verification. Used to choose, in the database,
 * which sellers to keep when the pool is too large (see retrieveCandidates). With more distinct
 * locations than MAX_WILAYA_BRANCHES, proximity is counted at its maximum: the score is then an
 * upper bound, which keeps the exactness certificate sound.
 */
const scoreExpression = (query, weights, df, corpus) => {
  const { K1, B } = BM25_PARAMS;
  const coef = [...weights].filter(([t]) => (df.get(t) || 0) > 0).map(([t, qtf]) => {
    const d = df.get(t);
    return [t, qtf * Math.log(1 + (corpus.n - d + 0.5) / (d + 0.5))];
  });
  const lenNorm = { $add: [K1 * (1 - B), { $multiply: [K1 * B, { $divide: [{ $ifNull: ["$len", 0] }, corpus.avgLen || 1] }] }] };
  const bm = !coef.length ? 0 : {
    $sum: {
      $map: {
        input: "$tf",
        as: "x",
        in: {
          $multiply: [
            { $switch: { branches: coef.map(([t, c]) => ({ case: { $eq: ["$$x.t", t] }, then: c })), default: 0 } },
            { $divide: [{ $multiply: ["$$x.f", K1 + 1] }, { $add: ["$$x.f", lenNorm] }] },
          ],
        },
      },
    },
  };
  const category = lower(query.category);
  const sub = lower(query.subCategory);
  const inCategory = category ? { $in: [category, { $ifNull: ["$categories", []] }] } : false;
  // MongoDB lower-cases ASCII only: for other subcategories count the bonus whenever the category
  // matches (an upper bound, so the certificate stays sound)
  const inSub = !(category && sub)
    ? false
    : !/^[\x20-\x7e]*$/.test(sub)
      ? inCategory
      : { $and: [inCategory, { $in: [sub, { $map: { input: { $ifNull: ["$profile.gigs", []] }, as: "g", in: { $toLower: { $trim: { input: { $ifNull: ["$$g.subCategory", ""] } } } } } }] }] };
  const { where, onSite } = hybridContext(query);
  const proxWeight = onSite ? HYBRID.sameWilayaOnSite : HYBRID.sameWilaya;
  let prox = 0;
  if (where && corpus.wilayas.length <= MAX_WILAYA_BRANCHES) {
    const branches = corpus.wilayas
      .map((w) => ({ w, v: proxWeight * proximity(where, w, onSite ? NEAR_HALF_KM.onSite : NEAR_HALF_KM.remote) }))
      .filter((x) => x.v > 0)
      .map(({ w, v }) => ({ case: { $eq: ["$profile.wilaya", w] }, then: v }));
    if (branches.length) prox = { $switch: { branches, default: 0 } };
  } else if (where) prox = proxWeight; // upper bound
  const rating = { $cond: [{ $gt: ["$profile.ratingCount", 0] }, { $divide: ["$profile.ratingSum", { $multiply: ["$profile.ratingCount", 5] }] }, 0] };
  const rest = {
    $add: [
      { $cond: [inCategory, HYBRID.category, 0] },
      { $cond: [inSub, HYBRID.subCategory, 0] },
      { $multiply: [HYBRID.rating, rating] },
      prox,
      { $cond: ["$profile.verified", HYBRID.verified, 0] },
    ],
  };
  // findMatches only shows a seller who is in the category, shares a trade found by the lexicon, or
  // lists one of the project's skills (a substring test, approximated here by "shares a term"):
  // the others can't be results, so they don't take places in the pool
  const conceptTerms = coef.map(([t]) => t).filter((t) => t.startsWith("§"));
  const hasConcept = conceptTerms.length ? { $gt: [{ $size: { $filter: { input: "$tf", cond: { $in: ["$$this.t", conceptTerms] } } } }, 0] } : false;
  const matchable = { $or: [inCategory, hasConcept, (query.skills || []).length ? { $gt: ["$bm", 0] } : false] };
  return { bm, matchable, score: (maxBm) => ({ $cond: [{ $or: [{ $gt: ["$bm", 0] }, inCategory] }, { $add: [{ $multiply: [HYBRID.text, { $divide: ["$bm", maxBm] }] }, rest] }, 0] }) };
};

/**
 * The sellers worth scoring for a query, and a BM25 index over them that gives the same scores as an
 * index over every seller: document frequencies and lengths come from the whole collection.
 *
 * Retrieval takes every seller who shares a query term or the category when they fit in
 * `poolLimit`. When they don't, every one of them is scored in the database with the ranking's own
 * formula and the best `poolLimit` are kept, in the order findMatches ranks (score rounded to a
 * tenth, then id). Keeping the rarest clauses in full first was tried and measured worse: cheap
 * clauses filled the pool with weak sellers (eval/matching-truncation.js, docs/AI_EVALUATION.md).
 * Sellers who couldn't be shown as a match (see `matchable`) don't take places. The seller with
 * the highest text score is always kept, so the scores of the sellers retrieved are exactly those of
 * a ranking over everyone.
 *
 * `coverage.boundary` is the first seller left out, in ranking order (score rounded to a tenth, then
 * id), or null when nobody is: a ranking whose k-th result comes before it is exactly the top k of a
 * ranking over every seller (findMatches reports this as `exactTopK`). Otherwise the result is
 * approximate and says so.
 *
 * `fill: false` gives the previous behaviour (common clauses simply dropped, the first clause cut by
 * an unordered limit); kept only to measure the difference (eval/matching-truncation.js).
 */
export const retrieveCandidates = async (query, { extraIds = [], poolLimit = env.MATCH_POOL_LIMIT, fill = true } = {}) => {
  const weights = queryTerms(query);
  const terms = [...weights.keys()];
  const category = lower(query.category);
  const [dfs, inCategory, corpus] = await Promise.all([
    Promise.all(terms.map((t) => SellerIndex.countDocuments({ terms: t }))),
    category ? SellerIndex.countDocuments({ categories: category }) : 0,
    corpusStats(),
  ]);
  const df = new Map(terms.map((t, i) => [t, dfs[i]]));
  const clauses = [
    ...terms.filter((t) => df.get(t) > 0).map((t) => ({ term: t, n: df.get(t) })),
    ...(inCategory ? [{ category, n: inCategory }] : []),
  ].sort((a, b) => a.n - b.n || String(a.term || "").localeCompare(String(b.term || "")));
  const kept = [];
  let total = 0;
  if (fill) {
    // all or nothing: when the clauses don't all fit, every candidate is scored in the database
    // (step 2), so cheap rare clauses can't fill the pool with weak sellers
    if (clauses.reduce((s, c) => s + c.n, 0) <= poolLimit) kept.push(...clauses);
  } else {
    for (const c of clauses) {
      if (total + c.n > poolLimit && kept.length) break;
      kept.push(c);
      total += c.n;
    }
  }
  const dropped = clauses.slice(kept.length);
  const orOf = (list) => [
    ...(list.some((c) => c.term) ? [{ terms: { $in: list.filter((c) => c.term).map((c) => c.term) } }] : []),
    ...(list.some((c) => c.category) ? [{ categories: category }] : []),
  ];
  const keptOr = orOf(kept);
  const project = {
    userId: 1,
    profile: 1,
    len: 1,
    tf: { $filter: { input: "$tf", cond: { $in: ["$$this.t", terms] } } },
  };
  const [pool, extra] = await Promise.all([
    keptOr.length
      ? SellerIndex.aggregate([{ $match: { $or: keptOr } }, ...(fill ? [] : [{ $limit: poolLimit }]), { $project: project }])
      : [],
    extraIds.length ? SellerIndex.aggregate([{ $match: { userId: { $in: extraIds.map(String) } } }, { $project: project }]) : [],
  ]);

  // Too many candidates: rank them in the database and keep the best
  let filled = [];
  let boundary = null;
  let leftOut = 0;
  if (fill && dropped.length) {
    const expr = scoreExpression(query, weights, df, corpus);
    const { K1, B } = BM25_PARAMS;
    const bmOf = (r) =>
      r.tf.reduce((s, x) => {
        const d = df.get(x.t) || 0;
        const idf = Math.log(1 + (corpus.n - d + 0.5) / (d + 0.5));
        return s + (weights.get(x.t) || 0) * idf * ((x.f * (K1 + 1)) / (x.f + K1 * (1 - B + (B * r.len) / (corpus.avgLen || 1))));
      }, 0);
    const maxKept = Math.max(0, ...pool.map(bmOf));
    const budget = Math.max(0, poolLimit - pool.length);
    const [res] = await SellerIndex.aggregate(
      [
        { $match: { $or: orOf(dropped), ...(keptOr.length && { $nor: keptOr }) } },
        { $project: { userId: 1, len: 1, categories: 1, "profile.gigs.subCategory": 1, "profile.wilaya": 1, "profile.ratingSum": 1, "profile.ratingCount": 1, "profile.verified": 1, tf: project.tf } },
        { $addFields: { bm: expr.bm } },
        { $setWindowFields: { output: { maxBm: { $max: "$bm" } } } },
        { $addFields: { score: expr.score({ $max: [maxKept, "$maxBm", 1e-9] }) } },
        // in the order findMatches ranks: score rounded to a tenth (half up), then id
        { $addFields: { tenths: { $floor: { $add: [{ $multiply: ["$score", 10] }, 0.5 + 1e-9] } } } },
        {
          $facet: {
            top: [{ $match: { $expr: expr.matchable } }, { $sort: { tenths: -1, userId: 1 } }, { $limit: budget + 1 }, { $project: { _id: 0, userId: 1, score: 1, tenths: 1 } }],
            best: [{ $sort: { bm: -1, userId: 1 } }, { $limit: 1 }, { $project: { _id: 0, userId: 1, bm: 1 } }],
            count: [{ $match: { $expr: expr.matchable } }, { $count: "n" }],
          },
        },
      ],
      { allowDiskUse: true }
    );
    const top = res?.top || [];
    const taken = top.slice(0, budget);
    if (top.length > budget) boundary = { score: top[budget].score, tenths: top[budget].tenths, userId: top[budget].userId };
    const ids = new Set(taken.map((r) => r.userId));
    if (res?.best?.[0]?.bm > maxKept) ids.add(res.best[0].userId); // the text normaliser, as over everyone
    leftOut = Math.max(0, (res?.count?.[0]?.n || 0) - ids.size);
    filled = ids.size ? await SellerIndex.aggregate([{ $match: { userId: { $in: [...ids] } } }, { $project: project }]) : [];
  }

  const seen = new Set();
  const rows = [...pool, ...filled, ...extra].filter((r) => !seen.has(r.userId) && seen.add(r.userId));
  const index = {
    docs: rows.map((r) => ({ id: r.userId, len: r.len, tf: new Map(r.tf.map((x) => [x.t, x.f])) })),
    df,
    n: corpus.n,
    avgLen: corpus.avgLen,
    concepts: true,
  };
  const profiles = rows.map((r) => ({ ...r.profile, id: r.userId }));
  const complete = fill ? boundary === null : dropped.length === 0 && pool.length < poolLimit;
  const coverage = {
    complete,
    pool: pool.length + filled.length,
    sellers: corpus.n,
    droppedTerms: dropped.filter((c) => c.term).map((c) => c.term),
    droppedCategory: dropped.some((c) => c.category),
    filled: filled.length,
    leftOut,
    boundary,
  };
  if (!complete) log.info("matching pool truncated", { pool: coverage.pool, sellers: corpus.n, dropped: dropped.length, leftOut, boundary });
  return { index, profiles, coverage };
};

/** One seller's stored profile (refreshed from the source if missing). Null if not an eligible seller. */
export const sellerProfile = async (userId) => {
  let row = await SellerIndex.findOne({ userId: String(userId) }).select("userId profile").lean();
  if (!row) {
    await refreshSellers([userId]);
    row = await SellerIndex.findOne({ userId: String(userId) }).select("userId profile").lean();
  }
  return row ? { ...row.profile, id: row.userId } : null;
};

/** Ensure these sellers are indexed (an applicant who signed up seconds ago). */
export const ensureIndexed = async (ids) => {
  const want = [...new Set(ids.map(String))];
  const have = new Set((await SellerIndex.find({ userId: { $in: want } }).select("userId").lean()).map((d) => d.userId));
  const missing = want.filter((id) => !have.has(id));
  if (missing.length) await refreshSellers(missing);
};

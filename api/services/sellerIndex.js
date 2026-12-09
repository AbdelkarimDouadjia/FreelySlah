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
import { documentTerms, queryTerms } from "./ranking.js";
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

// Collection statistics for BM25 (number of documents, average length), cached briefly
let stats = null;
const corpusStats = async () => {
  if (stats && Date.now() - stats.at < STATS_MS) return stats;
  const [row] = await SellerIndex.aggregate([{ $group: { _id: null, n: { $sum: 1 }, len: { $sum: "$len" } } }]);
  stats = { at: Date.now(), n: row?.n || 0, avgLen: row?.n ? row.len / row.n : 0 };
  return stats;
};

/**
 * The sellers worth scoring for a query, and a BM25 index over them that gives the same scores as an
 * index over every seller: document frequencies and lengths come from the whole collection.
 *
 * Retrieval takes every seller who shares a query term or the category. When those clauses together
 * would exceed `poolLimit`, the most common ones (lowest IDF) are left out of retrieval, rarest first
 * kept; the sellers retrieved are still scored on every term. `coverage` says what was left out.
 */
export const retrieveCandidates = async (query, { extraIds = [], poolLimit = env.MATCH_POOL_LIMIT } = {}) => {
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
  ].sort((a, b) => a.n - b.n);
  const kept = [];
  let total = 0;
  for (const c of clauses) {
    if (kept.length && total + c.n > poolLimit) break;
    kept.push(c);
    total += c.n;
  }
  const dropped = clauses.slice(kept.length);
  const or = [
    ...(kept.some((c) => c.term) ? [{ terms: { $in: kept.filter((c) => c.term).map((c) => c.term) } }] : []),
    ...(kept.some((c) => c.category) ? [{ categories: category }] : []),
  ];
  const project = {
    userId: 1,
    profile: 1,
    len: 1,
    tf: { $filter: { input: "$tf", cond: { $in: ["$$this.t", terms] } } },
  };
  const [pool, extra] = await Promise.all([
    or.length ? SellerIndex.aggregate([{ $match: { $or: or } }, { $limit: poolLimit }, { $project: project }]) : [],
    extraIds.length ? SellerIndex.aggregate([{ $match: { userId: { $in: extraIds.map(String) } } }, { $project: project }]) : [],
  ]);
  const seen = new Set();
  const rows = [...pool, ...extra].filter((r) => !seen.has(r.userId) && seen.add(r.userId));
  const index = {
    docs: rows.map((r) => ({ id: r.userId, len: r.len, tf: new Map(r.tf.map((x) => [x.t, x.f])) })),
    df,
    n: corpus.n,
    avgLen: corpus.avgLen,
    concepts: true,
  };
  const profiles = rows.map((r) => ({ ...r.profile, id: r.userId }));
  const coverage = {
    complete: dropped.length === 0 && pool.length < poolLimit,
    pool: pool.length,
    sellers: corpus.n,
    droppedTerms: dropped.filter((c) => c.term).map((c) => c.term),
    droppedCategory: dropped.some((c) => c.category),
  };
  if (!coverage.complete) log.info("matching pool truncated", { pool: pool.length, sellers: corpus.n, dropped: dropped.length });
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

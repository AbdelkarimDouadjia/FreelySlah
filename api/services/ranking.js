// Ranking functions for matching freelancers to projects, kept pure (no database) so that the
// evaluation harness (api/eval/) and production use exactly the same code.
//
// Systems:
//   baseline  – the hand-weighted score used in production since the first version (services/matching.js)
//   bm25      – BM25 over the profile text (title, bio, skills, gig titles and tags)
//   bm25c     – BM25 where needs found by the multilingual lexicon are added as shared tokens, so
//               "سباك", "plombier" and "plumber" meet (cross-lingual)
//   hybrid    – bm25c plus the baseline's category signals, reputation, and proximity for on-site work
//   embedding – cosine similarity from an embedding provider, when one is configured (none here)
import { findConcepts, findWilaya, normalize } from "./ai/lexicon.js";
import { distanceKm, proximity } from "../config/geo.js";

// ---------- text ----------

const STOP = new Set(
  (
    "the and for with is are a an of to in on my our your we i you it this that be will need want looking someone who can from at by as or " +
    "le la les des une un pour avec est sont je nous vous mon ma mes notre nos votre vos de du en dans sur et ou qui que au aux ce cette il elle veux besoin cherche " +
    "في من الى على عن مع هذا هذه التي الذي او و ان لا ما كل عند لي لك نحتاج اريد ابحث " +
    "ta3 nta3 tea l w f fi wa7ed n7eb n7taj"
  ).split(" ")
);

/** Lower-cased, accent- and diacritic-free tokens, without stop words; Arabic "ال" and light plurals removed. */
export const tokenize = (text) =>
  normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t && t.length > 1 && !STOP.has(t))
    .map((t) => {
      if (/[؀-ۿ]/.test(t)) return t.length > 4 ? t.replace(/^(ال|وال|بال|لل)/, "") : t;
      return t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
    });

const conceptTokens = (text) => findConcepts(text).map((c) => `§${c.id}`);

// ---------- documents ----------

/** A freelancer as a ranking document. `p` uses the evaluation shape (see api/eval/matching.v1.js). */
export const profileText = (p) =>
  [p.title, p.bio, ...(p.skills || []), ...(p.gigs || []).flatMap((g) => [g.title, ...(g.tags || [])])].filter(Boolean).join(" \n ");

export const projectText = (q) => [q.title, q.description, ...(q.skills || [])].filter(Boolean).join(" \n ");

// ---------- BM25 ----------

const K1 = 1.2;
const B = 0.75;

/** A profile's term frequencies and length, as BM25 sees them (also stored in the seller index). */
export const documentTerms = (p, { concepts = false } = {}) => {
  const text = profileText(p);
  const tokens = [...tokenize(text), ...(concepts ? conceptTokens(text) : [])];
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  return { id: p.id, len: tokens.length, tf };
};

/** A query's terms with their weights: concept tokens count `conceptWeight` times. */
export const queryTerms = (project, { concepts = true, conceptWeight = 3 } = {}) => {
  const text = projectText(project);
  const terms = new Map();
  for (const t of tokenize(text)) terms.set(t, (terms.get(t) || 0) + 1);
  if (concepts) for (const t of conceptTokens(text)) terms.set(t, (terms.get(t) || 0) + conceptWeight);
  return terms;
};

export const buildIndex = (profiles, { concepts = false } = {}) => {
  const docs = profiles.map((p) => documentTerms(p, { concepts }));
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / Math.max(docs.length, 1);
  return { docs, df, avgLen, n: docs.length, concepts };
};

/** BM25 scores of every document for a query (a project). Concept tokens count `conceptWeight` times. */
export const bm25 = (index, project, { conceptWeight = 3 } = {}) => {
  const terms = queryTerms(project, { concepts: index.concepts, conceptWeight });
  const scores = new Map();
  for (const d of index.docs) {
    let s = 0;
    for (const [t, qtf] of terms) {
      const f = d.tf.get(t);
      if (!f) continue;
      const df = index.df.get(t) || 0;
      const idf = Math.log(1 + (index.n - df + 0.5) / (df + 0.5));
      s += qtf * idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / index.avgLen)));
    }
    scores.set(d.id, s);
  }
  return scores;
};

// ---------- hybrid ----------

// sameWilaya* weights apply in full in the same wilaya and decay with the distance between wilaya
// seats: half weight at NEAR_HALF_KM (tighter for on-site work, where travel matters).
export const HYBRID = { text: 6, category: 4, subCategory: 3, rating: 0.5, sameWilayaOnSite: 4, sameWilaya: 0.5, verified: 0.3 };
export const NEAR_HALF_KM = { onSite: 60, remote: 150 };

const lower = (x) => String(x || "").trim().toLowerCase();

/**
 * Text relevance (concept-expanded BM25, scaled to 0–1 per project) plus the structured signals the
 * baseline uses: the freelancer offers services in the project's category and subcategory. Reputation
 * and proximity break near-ties, and proximity matters more for on-site work.
 * Returns, per profile id, the score and the signals behind it (to explain a match).
 */
/** Where the work is and whether it's on site, as the hybrid ranking reads them from a project. */
export const hybridContext = (project) => {
  const qText = projectText(project);
  const qConcepts = findConcepts(qText);
  return { qConcepts, where: project.location || findWilaya(qText), onSite: qConcepts.some((c) => c.onSite) };
};

export const BM25_PARAMS = { K1, B };

export const hybridDetails = (index, project, profiles, weights = HYBRID) => {
  const text = bm25(index, project);
  const max = Math.max(...text.values(), 1e-9);
  const { qConcepts, where, onSite } = hybridContext(project);
  const docs = new Map(index.docs.map((d) => [d.id, d]));
  const out = new Map();
  for (const p of profiles) {
    const t = (text.get(p.id) || 0) / max;
    const cats = (p.gigs || []).map((g) => lower(g.category));
    const subs = (p.gigs || []).map((g) => lower(g.subCategory));
    const inCategory = Boolean(project.category && cats.includes(lower(project.category)));
    const inSub = Boolean(inCategory && project.subCategory && subs.includes(lower(project.subCategory)));
    if (t <= 0 && !inCategory) {
      out.set(p.id, { score: 0 });
      continue;
    }
    const rating = p.ratingCount ? p.ratingSum / p.ratingCount / 5 : 0;
    const km = where ? distanceKm(where, p.wilaya) : null;
    const near = km === 0;
    const prox = where ? proximity(where, p.wilaya, onSite ? NEAR_HALF_KM.onSite : NEAR_HALF_KM.remote) : 0;
    const doc = docs.get(p.id);
    const concepts = doc ? qConcepts.filter((c) => doc.tf.has(`§${c.id}`)) : [];
    out.set(p.id, {
      score:
        weights.text * t +
        (inCategory ? weights.category : 0) +
        (inSub ? weights.subCategory : 0) +
        weights.rating * rating +
        prox * (onSite ? weights.sameWilayaOnSite : weights.sameWilaya) +
        (p.verified ? weights.verified : 0),
      text: t,
      inCategory,
      inSub,
      near,
      distanceKm: km,
      onSite,
      concepts,
    });
  }
  return out;
};

export const hybrid = (index, project, profiles, weights = HYBRID) =>
  new Map([...hybridDetails(index, project, profiles, weights)].map(([id, d]) => [id, d.score]));

// ---------- ranking ----------

/** Ranked ids (best first) of the profiles with a positive score. */
export const ranked = (scores) =>
  [...scores.entries()]
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([id]) => id);

/** Cosine similarity ranking from an embedding provider: `embed(texts) → number[][]`. */
export const embeddingScores = async (embed, project, profiles) => {
  const [q, ...docs] = await embed([projectText(project), ...profiles.map(profileText)]);
  const norm = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  const nq = norm(q);
  return new Map(profiles.map((p, i) => [p.id, docs[i].reduce((s, x, j) => s + x * q[j], 0) / (norm(docs[i]) * nq)]));
};

// Independent evaluation kit: matching and needs extraction, judged by people other than the system's
// authors, in French, Arabic, Darija (Arabic and Latin script) and English.
//
//   node eval/independent/kit.js validate   [--dir D]
//   node eval/independent/kit.js concepts   [--dir D]                 → D/sheets/concepts.csv (reference for annotators)
//   node eval/independent/kit.js sheets     [--dir D] --annotator A   → D/sheets/A-relevance.csv, D/sheets/A-needs.csv
//   node eval/independent/kit.js import     [--dir D] --annotator A   ← the two filled sheets → D/labels/A.json
//   node eval/independent/kit.js agreement  [--dir D]
//   node eval/independent/kit.js run        [--dir D] [--out file.json]
//
// D defaults to eval/independent/data. See docs/INDEPENDENT_EVALUATION.md for the format and the
// labelling guide. Nothing here calls a network service; contributed text never leaves the machine.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CONCEPTS, findConcepts, findWilaya } from "../../services/ai/lexicon.js";
import { readFacts } from "../../services/ai/requirements.js";
import { WILAYAS } from "../../config/catalog.js";
import { bm25, buildIndex, hybrid, ranked } from "../../services/ranking.js";
import { scoreProfile } from "../../services/matching.js";
import { bootstrapWin, mean, ndcgAt, precisionAt, recallAt, reciprocalRank } from "../metrics.js";

export const LANGS = ["fr", "ar", "darija-arab", "darija-latn", "en", "mixed"];
export const SOURCES = ["contributed", "written-for-eval", "public"];
export const POOL_DEPTH = 10; // top-k of every system goes to the annotators
export const POOL_RANDOM = 5; // plus random profiles per brief, so the pool isn't only what systems found
export const MIN_ANNOTATORS = 2;
export const MIN_KAPPA = 0.4; // below this, labels are reported as unreliable
export const GUIDE_LANGS = ["en", "fr", "ar"]; // annotator guides in eval/independent/guides/

const here = dirname(fileURLToPath(import.meta.url));
const lower = (s) => String(s || "").trim().toLowerCase();
const uniq = (xs) => [...new Set(xs.map(lower).filter(Boolean))];

// ---------- files ----------

export const readJsonl = (file) =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("//"))
        .map((l, i) => {
          try {
            return JSON.parse(l);
          } catch {
            throw new Error(`${file}:${i + 1}: not JSON`);
          }
        })
    : [];

export const load = (dir) => ({
  briefs: readJsonl(join(dir, "briefs.jsonl")),
  profiles: readJsonl(join(dir, "profiles.jsonl")),
  labels: existsSync(join(dir, "labels"))
    ? readdirSync(join(dir, "labels"))
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(dir, "labels", f), "utf8")))
    : [],
});

// ---------- CSV (RFC 4180, enough for spreadsheets) ----------

const cell = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => `\ufeff${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`; // BOM: Excel reads UTF-8 (Arabic)

export const parseCsv = (text) => {
  const s = text.replace(/^\ufeff/, "");
  // Excel in French locales saves with semicolons: the header row says which separator is used
  const header = s.slice(0, s.search(/\r|\n|$/));
  const sep = header.includes(";") && !header.includes(",") ? ";" : ",";
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
};

// ---------- validation ----------

// Personal data must not be in the set: contributors anonymise, and this check refuses obvious leftovers
const PII = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/, "an email address"],
  [/(?:\+?213|\b0)[\s.-]?[567](?:[\s.-]?\d){8}\b/, "an Algerian mobile number"],
  [/\b\d{18,20}\b/, "a long account-like number"],
];

export const validate = ({ briefs, profiles }) => {
  const errors = [];
  const ids = new Set();
  const check = (kind, x, i) => {
    const where = `${kind} ${x.id ?? `#${i + 1}`}`;
    if (!x.id) errors.push(`${where}: no id`);
    else if (ids.has(x.id)) errors.push(`${where}: duplicate id`);
    ids.add(x.id);
    if (!LANGS.includes(x.lang)) errors.push(`${where}: lang must be one of ${LANGS.join(", ")}`);
    if (!SOURCES.includes(x.source)) errors.push(`${where}: source must be one of ${SOURCES.join(", ")}`);
    if (x.source === "contributed" && x.consent !== true) errors.push(`${where}: contributed text needs "consent": true`);
    const text = JSON.stringify(x);
    for (const [rx, what] of PII) if (rx.test(text)) errors.push(`${where}: contains ${what}; anonymise it`);
  };
  briefs.forEach((b, i) => {
    check("brief", b, i);
    if (!String(b.title || "").trim() && !String(b.description || "").trim()) errors.push(`brief ${b.id}: empty`);
  });
  profiles.forEach((p, i) => {
    check("profile", p, i);
    if (!Array.isArray(p.gigs)) errors.push(`profile ${p.id}: gigs must be a list (may be empty)`);
  });
  return errors;
};

// ---------- systems (the same code as production and eval/run-matching.js) ----------

const baselineScores = (profiles, brief) => {
  const wanted = uniq(brief.skills || []);
  return new Map(
    profiles.map((f) => {
      const profile = {
        user: { state: f.wilaya, city: "", ratingSum: f.ratingSum || 0, ratingCount: f.ratingCount || 0, isIdVerified: Boolean(f.verified) },
        skills: uniq([...(f.skills || []), ...f.gigs.flatMap((g) => g.tags || [])]),
        categories: uniq(f.gigs.map((g) => g.category)),
        subCategories: uniq(f.gigs.map((g) => g.subCategory)),
        text: lower([f.title, ...f.gigs.map((g) => g.title)].join(" ")),
      };
      const s = scoreProfile(brief, profile, wanted);
      return [f.id, s.relevant ? Math.max(s.score, 0.01) : 0];
    })
  );
};

export const systems = (profiles) => {
  const ps = profiles.map((p) => ({ skills: [], ...p, gigs: (p.gigs || []).map((g) => ({ tags: [], ...g })) }));
  const plain = buildIndex(ps);
  const withConcepts = buildIndex(ps, { concepts: true });
  return {
    baseline: (b) => baselineScores(ps, b),
    bm25: (b) => bm25(plain, b),
    bm25c: (b) => bm25(withConcepts, b),
    hybrid: (b) => hybrid(withConcepts, b, ps),
  };
};

const query = (b) => ({ title: b.title || "", description: b.description || "", skills: b.skills || [], category: b.category || "", subCategory: b.subCategory || "", location: b.location || "" });

// ---------- pooling and sheets ----------

const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7);

/** The (brief, profile) pairs to label: every system's top POOL_DEPTH plus POOL_RANDOM others, in a blind order. */
/**
 * The briefs labelled exhaustively (every profile, not only the pool), so the run can measure what
 * pooling misses. Chosen by a hash of the id: the same for every annotator, and not by any system.
 */
export const exhaustiveBriefs = (briefs, n = 0) =>
  new Set([...briefs].sort((a, b) => hash(`exhaustive:${a.id}`) - hash(`exhaustive:${b.id}`)).slice(0, Math.max(0, n)).map((b) => b.id));

/** What the usual pooling picks for one brief: every system's top POOL_DEPTH, then random profiles. */
const pooledFor = (b, profiles, sys) => {
  const picked = new Set();
  for (const score of Object.values(sys)) for (const id of ranked(score(query(b))).slice(0, POOL_DEPTH)) picked.add(id);
  const rand = seeded(hash(b.id));
  const rest = profiles.map((p) => p.id).filter((id) => !picked.has(id));
  for (let i = 0; i < POOL_RANDOM && rest.length; i++) picked.add(rest.splice(Math.floor(rand() * rest.length), 1)[0]);
  return { picked, rand };
};

export const pool = ({ briefs, profiles }, { exhaustive = 0 } = {}) => {
  const sys = systems(profiles);
  const full = exhaustiveBriefs(briefs, exhaustive);
  const pairs = [];
  for (const b of briefs) {
    const { picked: pooled, rand } = pooledFor(b, profiles, sys);
    const picked = full.has(b.id) ? new Set(profiles.map((p) => p.id)) : pooled;
    const order = [...picked];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const pid of order) pairs.push([b.id, pid]);
  }
  return pairs;
};

const profileSummary = (p) =>
  [p.title, p.bio, (p.skills || []).length ? `Skills: ${p.skills.join(", ")}` : "", ...(p.gigs || []).map((g) => `Service: ${g.title} (${g.category}${g.subCategory ? ` / ${g.subCategory}` : ""})`), p.wilaya ? `Wilaya: ${p.wilaya}` : ""]
    .filter(Boolean)
    .join(" | ");
const briefText = (b) => [b.title, b.description, b.location ? `(${b.location})` : ""].filter(Boolean).join(" — ");

// The requirements-analysis aspects each annotator records per brief, beside the trades
const wilayaByNumber = (n) => WILAYAS[n - 1] || null; // the official numbering: 1 Adrar … 58
export const ASPECTS = ["wilaya", "on_site", "budget_dzd", "deadline"];

export const sheets = (data, annotator, { exhaustive = 0 } = {}) => {
  const byId = new Map(data.profiles.map((p) => [p.id, p]));
  const briefById = new Map(data.briefs.map((b) => [b.id, b]));
  const relevance = [
    ["annotator", "brief_id", "brief", "profile_id", "profile", "relevance_0_3", "note"],
    ...pool(data, { exhaustive }).map(([bid, pid]) => [annotator, bid, briefText(briefById.get(bid)), pid, profileSummary(byId.get(pid)), "", ""]),
  ];
  const needs = [
    ["annotator", "brief_id", "brief", "needs (concept ids, separated by |)", "wilaya (name or number, - if none)", "on_site (yes/no)", "budget_dzd (number, - if none)", "deadline (yes/no)", "note"],
    ...data.briefs.map((b) => [annotator, b.id, briefText(b), "", "", "", "", "", ""]),
  ];
  return { relevance: toCsv(relevance), needs: toCsv(needs) };
};

export const conceptSheet = () =>
  toCsv([["id", "English", "Français", "العربية", "category"], ...CONCEPTS.map((c) => [c.id, c.role.en, c.role.fr, c.role.ar, c.category])]);

export const importSheets = (annotator, relevanceCsv, needsCsv) => {
  const ids = new Set(CONCEPTS.map((c) => c.id));
  const errors = [];
  const relevance = [];
  for (const r of parseCsv(relevanceCsv)) {
    const v = r.relevance_0_3;
    if (v === "") continue; // unlabelled: reported by `agreement`, never guessed
    if (!/^[0-3]$/.test(v)) errors.push(`relevance ${r.brief_id}/${r.profile_id}: "${v}" is not 0, 1, 2 or 3`);
    else relevance.push({ brief: r.brief_id, profile: r.profile_id, grade: Number(v) });
  }
  const needs = [];
  const needsKey = Object.keys(parseCsv(needsCsv)[0] || {}).find((k) => k.startsWith("needs")) || "needs";
  for (const r of parseCsv(needsCsv)) {
    const raw = r[needsKey];
    if (raw === "") continue;
    const list = raw === "-" ? [] : raw.split(/[|,]/).map((x) => x.trim()).filter(Boolean);
    const unknown = list.filter((x) => !ids.has(x));
    if (unknown.length) errors.push(`needs ${r.brief_id}: unknown concept ${unknown.join(", ")} (see concepts.csv)`);
    else needs.push({ brief: r.brief_id, needs: list });
  }
  // Requirements-analysis aspects (optional columns: sheets made before them have none)
  const aspects = [];
  const col = (r, name) => r[Object.keys(r).find((k) => k.startsWith(name))] ?? "";
  for (const r of parseCsv(needsCsv)) {
    const raw = Object.fromEntries(ASPECTS.map((a) => [a, String(col(r, a)).trim()]));
    if (ASPECTS.every((a) => raw[a] === "")) continue;
    const out = { brief: r.brief_id };
    const yesNo = (v, name) => {
      if (v === "") return undefined;
      const x = lower(v);
      if (["yes", "y", "oui", "o", "نعم", "1"].includes(x)) return true;
      if (["no", "n", "non", "لا", "0"].includes(x)) return false;
      errors.push(`${name} ${r.brief_id}: "${v}" is not yes or no`);
      return undefined;
    };
    if (raw.wilaya !== "") {
      if (raw.wilaya === "-") out.wilaya = null;
      else {
        const w = findWilaya(raw.wilaya) || (/^\d{1,2}$/.test(raw.wilaya) ? wilayaByNumber(Number(raw.wilaya)) : null);
        if (!w) errors.push(`wilaya ${r.brief_id}: "${raw.wilaya}" is not a wilaya`);
        else out.wilaya = w;
      }
    }
    const onSite = yesNo(raw.on_site, "on_site");
    if (onSite !== undefined) out.onSite = onSite;
    if (raw.budget_dzd !== "") {
      if (raw.budget_dzd === "-") out.budget = null;
      else if (/^\d[\d\s.]*$/.test(raw.budget_dzd)) out.budget = Number(raw.budget_dzd.replace(/[\s.]/g, ""));
      else errors.push(`budget_dzd ${r.brief_id}: "${raw.budget_dzd}" is not a number of dinars`);
    }
    const deadline = yesNo(raw.deadline, "deadline");
    if (deadline !== undefined) out.deadline = deadline;
    aspects.push(out);
  }
  return { errors, labels: { annotator, relevance, needs, aspects } };
};

// ---------- agreement ----------

/** Cohen's kappa, linearly weighted for the ordinal 0–3 scale (unweighted when `weighted` is false). */
export const kappa = (a, b, { k = 4, weighted = true } = {}) => {
  const n = a.length;
  if (!n) return null;
  const w = (i, j) => (weighted ? 1 - Math.abs(i - j) / (k - 1) : i === j ? 1 : 0);
  const pa = Array(k).fill(0);
  const pb = Array(k).fill(0);
  let po = 0;
  for (let i = 0; i < n; i++) {
    po += w(a[i], b[i]);
    pa[a[i]]++;
    pb[b[i]]++;
  }
  po /= n;
  let pe = 0;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) pe += w(i, j) * (pa[i] / n) * (pb[j] / n);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
};

export const agreement = ({ briefs, labels }) => {
  const lang = new Map(briefs.map((b) => [b.id, b.lang]));
  const pairs = [];
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) {
      const A = labels[i];
      const B = labels[j];
      const bm = new Map(B.relevance.map((r) => [`${r.brief}|${r.profile}`, r.grade]));
      const both = A.relevance.filter((r) => bm.has(`${r.brief}|${r.profile}`)).map((r) => ({ lang: lang.get(r.brief), a: r.grade, b: bm.get(`${r.brief}|${r.profile}`) }));
      const byLang = {};
      for (const l of LANGS) {
        const xs = both.filter((x) => x.lang === l);
        if (xs.length) byLang[l] = { n: xs.length, kappa: kappa(xs.map((x) => x.a), xs.map((x) => x.b)) };
      }
      const nb = new Map(B.needs.map((r) => [r.brief, new Set(r.needs)]));
      const jac = A.needs
        .filter((r) => nb.has(r.brief))
        .map((r) => {
          const x = new Set(r.needs);
          const y = nb.get(r.brief);
          const inter = [...x].filter((v) => y.has(v)).length;
          const union = new Set([...x, ...y]).size;
          return union ? inter / union : 1;
        });
      pairs.push({
        annotators: [A.annotator, B.annotator],
        relevance: { n: both.length, kappa: kappa(both.map((x) => x.a), both.map((x) => x.b)), exact: both.length ? both.filter((x) => x.a === x.b).length / both.length : null, byLang },
        needs: { n: jac.length, meanJaccard: mean(jac) },
      });
    }
  return pairs;
};

// ---------- adjudication and evaluation ----------

/**
 * One grade per pair: the median of the annotators (the lower middle when even, which is the cautious
 * choice). Pairs whose grades differ by 2 or more are listed for discussion. One need list per brief:
 * the concepts a majority named.
 */
export const adjudicate = (labels) => {
  const grades = new Map();
  for (const L of labels) for (const r of L.relevance) grades.set(`${r.brief}|${r.profile}`, [...(grades.get(`${r.brief}|${r.profile}`) || []), r.grade]);
  const relevance = new Map();
  const disputed = [];
  for (const [key, gs] of grades) {
    if (gs.length < MIN_ANNOTATORS) continue;
    const s = [...gs].sort((a, b) => a - b);
    relevance.set(key, s[Math.floor((s.length - 1) / 2)]);
    if (s[s.length - 1] - s[0] >= 2) disputed.push({ pair: key, grades: gs });
  }
  const needs = new Map();
  const votes = new Map();
  for (const L of labels) for (const r of L.needs) votes.set(r.brief, [...(votes.get(r.brief) || []), r.needs]);
  for (const [brief, lists] of votes) {
    if (lists.length < MIN_ANNOTATORS) continue;
    const count = new Map();
    for (const l of lists) for (const c of new Set(l)) count.set(c, (count.get(c) || 0) + 1);
    needs.set(brief, [...count].filter(([, n]) => n > lists.length / 2).map(([c]) => c));
  }
  // Aspects: the value a strict majority gave; no majority (or one annotator) → no gold for that aspect
  const aspects = new Map();
  const given = new Map();
  for (const L of labels) for (const a of L.aspects || []) given.set(a.brief, [...(given.get(a.brief) || []), a]);
  for (const [brief, xs] of given) {
    const gold = {};
    for (const key of ["wilaya", "onSite", "budget", "deadline"]) {
      const vals = xs.filter((x) => key in x).map((x) => JSON.stringify(x[key]));
      if (vals.length < MIN_ANNOTATORS) continue;
      const count = new Map();
      for (const v of vals) count.set(v, (count.get(v) || 0) + 1);
      const [top, n] = [...count].sort((a, b) => b[1] - a[1])[0];
      if (n > vals.length / 2) gold[key] = JSON.parse(top);
    }
    if (Object.keys(gold).length) aspects.set(brief, gold);
  }
  return { relevance, needs, aspects, disputed };
};

export const evaluate = (data) => {
  const annotators = data.labels.map((l) => l.annotator);
  const agree = agreement(data);
  const kappas = agree.map((p) => p.relevance.kappa).filter((k) => k !== null);
  const status =
    annotators.length < MIN_ANNOTATORS
      ? "not-independent: fewer than two annotators"
      : kappas.length && Math.min(...kappas) < MIN_KAPPA
        ? `unreliable: agreement below kappa ${MIN_KAPPA}`
        : "ok";
  const adj = adjudicate(data.labels);
  const sys = systems(data.profiles);
  const results = {};
  const perQuery = {};
  for (const [name, score] of Object.entries(sys)) {
    perQuery[name] = [];
    for (const b of data.briefs) {
      // Pairs nobody pooled count as not relevant (standard pooling; it favours the pooled systems)
      const labels = new Map(data.profiles.map((p) => [p.id, adj.relevance.get(`${b.id}|${p.id}`) || 0]));
      if (![...adj.relevance.keys()].some((k) => k.startsWith(`${b.id}|`))) continue;
      const r = ranked(score(query(b)));
      perQuery[name].push({ id: b.id, lang: b.lang, p5: precisionAt(r, labels, 5), r10: recallAt(r, labels, 10), ndcg10: ndcgAt(r, labels, 10), mrr: reciprocalRank(r, labels) });
    }
    const summary = (xs) => ({ n: xs.length, p5: mean(xs.map((x) => x.p5)), r10: mean(xs.map((x) => x.r10)), ndcg10: mean(xs.map((x) => x.ndcg10)), mrr: mean(xs.map((x) => x.mrr)) });
    results[name] = { all: summary(perQuery[name]), byLang: Object.fromEntries(LANGS.map((l) => [l, perQuery[name].filter((x) => x.lang === l)]).filter(([, xs]) => xs.length).map(([l, xs]) => [l, summary(xs)])) };
  }
  const nd = (name) => perQuery[name].map((x) => x.ndcg10 ?? 0);
  const hybridVsBaseline = perQuery.hybrid.length ? bootstrapWin(nd("hybrid"), nd("baseline")) : null;

  // Needs extraction (the lexicon behind the requirements analysis): precision and recall per language
  const extraction = { all: { tp: 0, fp: 0, fn: 0 }, byLang: {} };
  for (const b of data.briefs) {
    const gold = adj.needs.get(b.id);
    if (!gold) continue;
    const found = new Set(findConcepts(`${b.title || ""} ${b.description || ""}`).map((c) => c.id));
    const g = new Set(gold);
    const tp = [...found].filter((c) => g.has(c)).length;
    for (const bucket of [extraction.all, (extraction.byLang[b.lang] ||= { tp: 0, fp: 0, fn: 0 })]) {
      bucket.tp += tp;
      bucket.fp += found.size - tp;
      bucket.fn += g.size - tp;
    }
  }
  const pr = (x) => ({ ...x, precision: x.tp + x.fp ? x.tp / (x.tp + x.fp) : null, recall: x.tp + x.fn ? x.tp / (x.tp + x.fn) : null });

  // Requirements analysis (the rules path, readFacts): each aspect against the annotators' majority
  const analysis = {};
  const tally = (key, lang, ok) => {
    for (const k of ["all", lang]) {
      const t = ((analysis[key] ||= { all: { n: 0, correct: 0 }, byLang: {} }), k === "all" ? analysis[key].all : (analysis[key].byLang[k] ||= { n: 0, correct: 0 }));
      t.n += 1;
      t.correct += ok ? 1 : 0;
    }
  };
  for (const b of data.briefs) {
    const gold = adj.aspects.get(b.id);
    if (!gold) continue;
    const f = readFacts({ title: b.title || "", description: b.description || "" });
    if ("wilaya" in gold) tally("wilaya", b.lang, (f.location || null) === gold.wilaya);
    if ("onSite" in gold) tally("onSite", b.lang, Boolean(f.onSite) === gold.onSite);
    if ("budget" in gold) tally("budget", b.lang, gold.budget === null ? !f.budget && !f.ambiguousBudget : f.budget === gold.budget);
    if ("deadline" in gold) tally("deadline", b.lang, Boolean(f.deadline) === gold.deadline);
  }
  const acc = (t) => ({ ...t, accuracy: t.n ? t.correct / t.n : null });
  for (const v of Object.values(analysis)) {
    v.all = acc(v.all);
    for (const l of Object.keys(v.byLang)) v.byLang[l] = acc(v.byLang[l]);
  }

  // Pooling bias: on briefs where every profile was labelled, how many relevant (grade 2+) profiles the
  // usual pool would have missed, and each system's recall with full labels vs as the pool sees it
  const exhaustive = data.briefs.filter((b) => data.profiles.every((p) => adj.relevance.has(`${b.id}|${p.id}`)));
  let pooling = null;
  if (exhaustive.length) {
    let relevant = 0;
    let inPool = 0;
    const recall = Object.fromEntries(Object.keys(sys).map((n) => [n, { exhaustive: [], pooledView: [] }]));
    for (const b of exhaustive) {
      const { picked } = pooledFor(b, data.profiles, sys);
      const full = new Map(data.profiles.map((p) => [p.id, adj.relevance.get(`${b.id}|${p.id}`)]));
      const rel = data.profiles.filter((p) => full.get(p.id) >= 2).map((p) => p.id);
      relevant += rel.length;
      inPool += rel.filter((id) => picked.has(id)).length;
      const seen = new Map(data.profiles.map((p) => [p.id, picked.has(p.id) ? full.get(p.id) : 0]));
      for (const [name, score] of Object.entries(sys)) {
        const r = ranked(score(query(b)));
        recall[name].exhaustive.push(recallAt(r, full, 10));
        recall[name].pooledView.push(recallAt(r, seen, 10));
      }
    }
    pooling = {
      briefs: exhaustive.length,
      relevant,
      foundByPool: inPool,
      poolCoverage: relevant ? inPool / relevant : null,
      recallAt10: Object.fromEntries(Object.entries(recall).map(([n, x]) => [n, { exhaustive: mean(x.exhaustive.filter((v) => v != null)), pooledView: mean(x.pooledView.filter((v) => v != null)) }])),
    };
  }
  return {
    status,
    annotators,
    briefs: data.briefs.length,
    profiles: data.profiles.length,
    labelledPairs: adj.relevance.size,
    disputed: adj.disputed,
    agreement: agree,
    matching: results,
    hybridBeatsBaselineShare: hybridVsBaseline,
    extraction: { all: pr(extraction.all), byLang: Object.fromEntries(Object.entries(extraction.byLang).map(([l, x]) => [l, pr(x)])) },
    analysis,
    pooling,
  };
};

// ---------- CLI ----------

const main = () => {
  const [cmd] = process.argv.slice(2);
  const arg = (name, def) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : def;
  };
  const dir = arg("dir", join(here, "data"));
  const data = load(dir);
  const fail = (msg) => {
    console.error(msg);
    process.exit(1);
  };
  const errors = validate(data);
  if (cmd === "validate") {
    if (errors.length) fail(errors.join("\n"));
    console.log(`ok: ${data.briefs.length} briefs, ${data.profiles.length} profiles, ${data.labels.length} annotators`);
    return;
  }
  if (errors.length) fail(`Fix the data first (node eval/independent/kit.js validate):\n${errors.join("\n")}`);
  mkdirSync(join(dir, "sheets"), { recursive: true });
  if (cmd === "concepts") {
    writeFileSync(join(dir, "sheets", "concepts.csv"), conceptSheet());
    console.log(`wrote ${join(dir, "sheets", "concepts.csv")}`);
  } else if (cmd === "sheets") {
    const who = arg("annotator");
    if (!who || !/^[a-z0-9_-]+$/i.test(who)) fail("--annotator NAME (letters, digits, - or _): a pseudonym, not a real name");
    const exhaustive = Number(arg("exhaustive", 0)) || 0;
    const lang = arg("lang", "en");
    if (!GUIDE_LANGS.includes(lang)) fail(`--lang: one of ${GUIDE_LANGS.join(", ")}`);
    const s = sheets(data, who, { exhaustive });
    writeFileSync(join(dir, "sheets", `${who}-relevance.csv`), s.relevance);
    writeFileSync(join(dir, "sheets", `${who}-needs.csv`), s.needs);
    writeFileSync(join(dir, "sheets", "concepts.csv"), conceptSheet());
    writeFileSync(join(dir, "sheets", `guide-${lang}.md`), readFileSync(join(here, "guides", `${lang}.md`), "utf8"));
    console.log(`wrote ${who}-relevance.csv (${s.relevance.split("\r\n").length - 2} pairs${exhaustive ? `, ${exhaustive} briefs with every profile` : ""}), ${who}-needs.csv, concepts.csv and guide-${lang}.md in ${join(dir, "sheets")}`);
    if (exhaustive) console.log("Give every annotator the same --exhaustive number, or their sheets won't match.");
  } else if (cmd === "import") {
    const who = arg("annotator");
    if (!who) fail("--annotator NAME");
    const r = importSheets(who, readFileSync(join(dir, "sheets", `${who}-relevance.csv`), "utf8"), readFileSync(join(dir, "sheets", `${who}-needs.csv`), "utf8"));
    if (r.errors.length) fail(r.errors.join("\n"));
    mkdirSync(join(dir, "labels"), { recursive: true });
    writeFileSync(join(dir, "labels", `${who}.json`), `${JSON.stringify(r.labels, null, 1)}\n`);
    console.log(`imported ${r.labels.relevance.length} relevance labels and ${r.labels.needs.length} need lists for ${who}`);
  } else if (cmd === "agreement") {
    for (const p of agreement(data))
      console.log(
        `${p.annotators.join(" vs ")}: relevance κ=${p.relevance.kappa?.toFixed(2)} on ${p.relevance.n} pairs (exact ${(100 * (p.relevance.exact || 0)).toFixed(0)} %), ` +
          `${Object.entries(p.relevance.byLang).map(([l, x]) => `${l} κ=${x.kappa?.toFixed(2)} (${x.n})`).join(", ")}; needs Jaccard ${p.needs.meanJaccard?.toFixed(2)} on ${p.needs.n} briefs`
      );
    if (data.labels.length < MIN_ANNOTATORS) console.log("Fewer than two annotators: no agreement to measure.");
  } else if (cmd === "run") {
    const r = evaluate(data);
    const out = arg("out");
    if (out) writeFileSync(out, `${JSON.stringify(r, null, 2)}\n`);
    console.log(`status: ${r.status}`);
    console.log(`${r.briefs} briefs, ${r.profiles} profiles, ${r.labelledPairs} adjudicated pairs, ${r.disputed.length} disputed`);
    for (const [name, x] of Object.entries(r.matching)) console.log(`  ${name.padEnd(8)} nDCG@10 ${x.all.ndcg10?.toFixed(3)}  P@5 ${x.all.p5?.toFixed(3)}  R@10 ${x.all.r10?.toFixed(3)}  MRR ${x.all.mrr?.toFixed(3)}  (${x.all.n} briefs)`);
    console.log(`  needs extraction: precision ${r.extraction.all.precision?.toFixed(2)}, recall ${r.extraction.all.recall?.toFixed(2)}`);
    for (const [k, v] of Object.entries(r.analysis)) console.log(`  analysis ${k}: ${v.all.correct}/${v.all.n} right`);
    if (r.pooling) console.log(`  pooling: ${r.pooling.foundByPool}/${r.pooling.relevant} relevant profiles were in the pool, on ${r.pooling.briefs} exhaustively labelled briefs`);
    if (r.status !== "ok") console.log("Not a result to quote: see status.");
  } else fail("commands: validate | concepts | sheets --annotator A [--lang en|fr|ar] [--exhaustive N] | import --annotator A | agreement | run [--out file]");
};

// Node resolves the module URL through junctions and symlinks, while argv retains the launch path.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) main();

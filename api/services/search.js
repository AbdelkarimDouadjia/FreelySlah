// Marketplace search in the words people really type: English, French, Arabic or Darija, with or
// without accents, with small typing mistakes. "plombier alger", "سباك" and "plumber" all find the
// services stored under Plumbing (config/taxonomy.js holds the vocabulary).
//
// parseSearch() reads the query once; each listing then adds searchFilter() to its own filters and,
// unless the visitor chose a sort, orders by relevance with rankedPage().
import { PRODUCT_TAXONOMY, TAXONOMY } from "../config/taxonomy.js";
import { slugify } from "../config/catalog.js";
import { escapeRegex } from "../utils/helpers.js";
import { findWilaya, matcher, normalize, withoutWilaya } from "./ai/lexicon.js";

const words = (text) => text.split(/[^\p{L}\p{N}+#.-]+/u).filter(Boolean);
// Words that say nothing about the need; they are left out of the query and of the vocabulary alike
const STOP = new Set(normalize(
  "a an the and or for of to in on at my your our i we need want looking find with near me best good cheap please some " +
  "un une le la les l d des du de et ou pour avec dans sur mon ma mes votre je j nous cherche recherche besoin veux trouver bon bonne pas cher chez moi près proche svp " +
  "من في على الى عن مع او و انا نحن اريد ابحث احتاج نحتاج حاب نحب بغيت واحد قريب مني تاع ديال " +
  "algerie algeria dz الجزائر"
).split(" "));
// "carte* de visite" → "carte* visite" (a "*" allows any ending)
const plain = (term) => normalize(term).split(/[^\p{L}\p{N}+#.*-]+/u).filter((w) => w && !STOP.has(w)).join(" ");
const vocabulary = (names, list) =>
  [...new Set([...names, ...list.split("|")].map(plain).filter((t) => t.length > 1))].map((term) => ({
    term: term.replace(/\*/g, ""), size: words(term).length, rx: matcher(term),
  }));

const TRADES = TAXONOMY.flatMap((c) => c.subs.map(([name, fr, ar, list]) => ({ category: c.name, subCategory: name, fr, ar, terms: vocabulary([name, fr, ar], list) })));
const FAMILIES = TAXONOMY.map((c) => ({ category: c.name, subCategory: "", fr: c.fr, ar: c.ar, terms: vocabulary([c.name, c.fr, c.ar], c.words) }));
const GOODS = PRODUCT_TAXONOMY.filter(([, , , list]) => list).map(([name, fr, ar, list]) => ({ category: name, subCategory: "", fr, ar, terms: vocabulary([name, fr, ar], list) }));

// The same object in the three languages, so a French word finds an English title.
const SAME = [
  "lunettes|glasses|نظارات", "sac|bag|حقيبة|صاك", "sac a dos|backpack|حقيبة ظهر", "chaussures|chaussure|shoes|shoe|حذاء", "casquette|chapeau|cap|hat|قبعة",
  "robe|dress|فستان", "pantalon|trousers|سروال", "chemise|shirt|قميص", "veste|jacket|جاكيت", "manteau|coat|معطف", "ceinture|belt|حزام", "portefeuille|wallet|محفظة",
  "montre|watch|ساعة", "bague|ring|خاتم", "collier|necklace|سلسلة", "lampe|lamp|مصباح", "tapis|rug|carpet|زربية", "table|طاولة", "chaise|chair|كرسي",
  "miel|honey|عسل", "huile|oil|زيت", "dattes|dates|تمر", "savon|soap|صابون", "parfum|perfume|عطر", "poterie|pottery|فخار", "panier|basket|سلة",
  "livre|book|كتاب", "velo|bike|دراجة", "telephone|phone|هاتف", "ordinateur|computer|laptop|حاسوب", "casque|headphones|سماعات", "voyage|travel|سفر", "cuir|leather|جلد",
  "restaurant|مطعم", "boutique|shop|store|متجر|حانوت", "maison|home|house|منزل|دار", "bureau|office|مكتب", "jardin|garden|حديقة", "cuisine|kitchen|مطبخ", "canape|sofa|صالون",
].map((g) => g.split("|").map(normalize));

/** Letters with their accented forms, so stored text matches whatever way it was typed. */
const LETTERS = { a: "aàâäáã", c: "cç", e: "eéèêë", i: "iîïí", n: "nñ", o: "oôöó", u: "uùûüú", y: "yÿ", ا: "اأإآ", ه: "هة", ي: "يى" };
const flexible = (word) => [...word].map((ch) => (LETTERS[ch] ? `[${LETTERS[ch]}]` : escapeRegex(ch))).join("");

const ENDING = /(ements?|euses?|eurs?|rices?|ieres?|iers?|eries?|istes?|ations?|ings?|ers?|ors?|es|s|e)$/;
const stem = (word) => {
  if (/[؀-ۿ]/.test(word)) return word.replace(/^ال(?=.{3})/, "");
  const cut = word.length > 5 ? word.replace(ENDING, "") : word.replace(/s$/, "");
  return cut.length >= Math.min(4, word.length) ? cut : word;
};
const pattern = (word) => {
  const group = SAME.find((g) => g.includes(word)) || [word];
  // short words must stand alone ("cv" is not in "service"); longer ones may be the start of another form
  return group.map((w) => (w.length <= 3 && /^[a-z0-9]+$/.test(w) ? `\\b${flexible(w)}\\b` : flexible(stem(w)))).join("|");
};

/** Edits between two words, stopping as soon as it is more than `max`. */
const distance = (a, b, max) => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
};

/** Entries whose vocabulary is in the text. A longer expression wins over a word inside it ("peinture auto" is not house painting). */
const named = (entries, text) => {
  let hits = entries.flatMap((entry) => {
    const found = entry.terms.filter((t) => t.rx.test(text));
    return found.length ? [{ entry, best: found.reduce((a, b) => (b.size > a.size || (b.size === a.size && b.term.length > a.term.length) ? b : a)) }] : [];
  });
  const phrases = hits.filter((h) => h.best.size > 1);
  if (phrases.length) hits = hits.filter((h) => h.best.size > 1 || !phrases.some((p) => words(p.best.term).some((w) => w.startsWith(h.best.term))));
  return hits.sort((a, b) => b.best.size - a.best.size || b.best.term.length - a.best.term.length).map((h) => h.entry);
};
/** The same, or the nearest entries when the text names none. */
const lookup = (entries, text, tokens) => {
  const hits = named(entries, text);
  if (hits.length) return hits;
  // still typing ("plombi…"), then a typing mistake ("electrisien")
  const last = tokens.at(-1) || "";
  const starts = last.length >= 3 ? entries.filter((e) => e.terms.some((t) => t.size === 1 && t.term.startsWith(last))) : [];
  if (starts.length) return starts;
  const long = tokens.filter((w) => w.length >= 5);
  return entries.filter((e) => e.terms.some((t) => t.size === 1 && t.term.length >= 5 && long.some((w) => {
    if (w[0] !== t.term[0]) return false; // the first letter is rarely wrong; "peinture" is not "ceinture"
    const max = w.length >= 9 ? 2 : 1;
    return distance(w, t.term, max) <= max || distance(w.slice(0, t.term.length), t.term, 1) <= 1;
  })));
};

const cache = new Map();
/**
 * { text, words, wilaya, trades: [{category, subCategory}], goods: [product category], whereOnly }
 * `words` are the meaningful words, without the wilaya: "un plombier à Alger" → ["plombier"].
 */
export function parseSearch(input) {
  const text = normalize(String(input || "").slice(0, 120));
  if (!text) return null;
  if (cache.has(text)) return cache.get(text);
  const wilaya = findWilaya(text);
  const meaningful = words(wilaya ? withoutWilaya(text, wilaya) : text).filter((w) => !STOP.has(w));
  const subject = meaningful.join(" ");
  const trades = subject ? lookup(TRADES, subject, meaningful) : [];
  const families = subject && !trades.length ? lookup(FAMILIES, subject, meaningful) : [];
  const parsed = {
    text, wilaya, words: meaningful, whereOnly: Boolean(wilaya && !meaningful.length),
    trades: [...trades, ...families].slice(0, 8),
    goods: subject ? lookup(GOODS, subject, meaningful).slice(0, 4) : [],
  };
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(text, parsed);
  return parsed;
}

/**
 * What a whole sentence names, word for word: no completion and no typing mistakes, which would find
 * a trade in any long enough text. { trades, goods, wilaya }
 */
export const namedIn = (sentence) => {
  const text = normalize(String(sentence || "").slice(0, 600));
  const wilaya = findWilaya(text);
  const subject = words(wilaya ? withoutWilaya(text, wilaya) : text).filter((w) => !STOP.has(w)).join(" ");
  return { trades: named(TRADES, subject), goods: named(GOODS, subject), wilaya };
};

const rx = (p) => new RegExp(p, "i");
const place = (parsed, field) => ({ [field]: rx(`^${flexible(normalize(parsed.wilaya))}$|^${escapeRegex(parsed.wilaya)}$`) });

/** Every meaningful word must be somewhere in the document. */
const literal = (parsed, fields) => {
  const list = parsed.words.length ? parsed.words : [parsed.text];
  return { $and: list.map((w) => ({ $or: fields.map((f) => ({ [f]: rx(pattern(w)) })) })) };
};

const tradeFilter = ({ category, subCategory }) => (subCategory ? { subCategory } : { category });

/**
 * The part of a listing's filter that answers the search box.
 * kind: "gigs" | "projects" | "products" | "users"; extra: more alternatives (e.g. people whose services match).
 */
export function searchFilter(parsed, kind, { fields, location, extra = [] }) {
  const options = [literal(parsed, fields), ...extra];
  if (parsed.whereOnly && location) options.push(...[].concat(location).map((f) => place(parsed, f)));
  if (kind === "gigs" || kind === "projects") options.push(...parsed.trades.map(tradeFilter));
  if (kind === "products") options.push(...parsed.goods.map((g) => ({ category: g.category })));
  return { $or: options };
}

/** Any of the words these trades are known by, in the three languages: finds a "Plombier" for "سباك". */
export const tradeWords = (parsed) => {
  const terms = parsed.trades.filter((t) => t.subCategory).flatMap((t) => t.terms).filter((t) => t.term.length >= 5).map((t) => flexible(t.term));
  return terms.length ? rx(terms.join("|")) : null;
};

/** How well a document answers, as an aggregation expression: title first, then the trade, then the text. */
const score = (parsed, { title, body }) => {
  const has = (field, w, points) => ({ $cond: [{ $regexMatch: { input: { $toString: { $ifNull: [`$${field}`, ""] } }, regex: pattern(w), options: "i" } }, points, 0] });
  const list = parsed.words.length ? parsed.words : [parsed.text];
  return {
    $add: [
      0,
      ...list.flatMap((w) => [has(title, w, 6), ...(body ? [has(body, w, 1)] : [])]),
      ...parsed.trades.slice(0, 3).map((t, i) => ({ $cond: [{ $eq: [t.subCategory ? "$subCategory" : "$category", t.subCategory || t.category] }, 5 - i, 0] })),
      // ties go to the better reviewed one; a rating counts more once several people gave it
      { $min: [2, { $multiply: [0.25, { $ifNull: ["$starNumber", { $ifNull: ["$ratingCount", 0] }] }] }] },
    ],
  };
};

/** One page of `Model` ordered by relevance; the documents keep the model's own projection and serialisation. */
export async function rankedPage(Model, filter, parsed, { title, body, sort, skip, limit, select }) {
  const match = Model.find(filter).cast(Model, filter);
  const rows = await Model.aggregate([
    { $match: match }, { $addFields: { _score: score(parsed, { title, body }) } },
    { $sort: { _score: -1, ...sort, _id: 1 } }, { $skip: skip }, { $limit: limit }, { $project: { _id: 1 } },
  ]);
  const query = Model.find({ _id: { $in: rows.map((r) => r._id) } });
  if (select) query.select(select);
  const found = new Map((await query).map((d) => [String(d._id), d]));
  return rows.map((r) => found.get(String(r._id))).filter(Boolean);
}

/** A named wilaya puts the nearest first, unless the visitor already set a place or an order. */
export const withPlace = (q, parsed) =>
  parsed?.wilaya && !parsed.whereOnly && !q.near && !q.location && !q.covers && !q.city && (!q.sort || q.sort === "relevance") ? { ...q, near: parsed.wilaya, sort: "distance" } : q;

/** Categories to propose while typing, with their names in the three languages. */
export const suggestTrades = (parsed, limit = 5) =>
  parsed.trades.slice(0, limit).map(({ category, subCategory, fr, ar }) => ({ name: subCategory || category, category, subCategory, fr, ar, slug: slugify(subCategory || category) }));

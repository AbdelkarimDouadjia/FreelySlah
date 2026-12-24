// Category pages: /services/plumbing and /services/plumbing/oran. One place turns an address into a
// trade and a wilaya, and works out the price guide from the live listings.
import { TAXONOMY } from "../config/taxonomy.js";
import { WILAYAS, WILAYAS_AR, slugify } from "../config/catalog.js";
import Gig from "../models/gig.model.js";

const BY_SLUG = new Map(TAXONOMY.flatMap((c) => [
  [slugify(c.name), { category: c.name, subCategory: "", en: c.name, fr: c.fr, ar: c.ar }],
  ...c.subs.map(([name, fr, ar]) => [slugify(name), { category: c.name, subCategory: name, en: name, fr, ar }]),
]));
const WILAYA_BY_SLUG = new Map(WILAYAS.map((name, i) => [slugify(name), { name, en: name, fr: name === "Algiers" ? "Alger" : name, ar: WILAYAS_AR[i] }]));

/** { trade, wilaya } of an address, or null when either part is unknown. */
export function readLanding(slug, wilayaSlug) {
  const trade = BY_SLUG.get(slug);
  const wilaya = wilayaSlug ? WILAYA_BY_SLUG.get(wilayaSlug) : null;
  return !trade || (wilayaSlug && !wilaya) ? null : { trade, wilaya };
}

/** Fewer published prices than this say nothing about the market, so no guide is shown. */
export const GUIDE_MIN = 3;

/** What the live services of a trade cost: published starting prices only, nothing estimated. */
export async function priceGuide({ category, subCategory, location }) {
  const filter = { isActive: true, category, ...(subCategory && { subCategory }), ...(location && { location }) };
  const rows = await Gig.find(filter).select("startingPrice userId starNumber totalStars").lean();
  const prices = rows.map((r) => r.startingPrice).filter((p) => p > 0).sort((a, b) => a - b);
  const mid = prices.length >> 1;
  const reviews = rows.reduce((n, r) => n + (r.starNumber || 0), 0);
  return {
    services: rows.length,
    professionals: new Set(rows.map((r) => r.userId)).size,
    reviews,
    rating: reviews ? Math.round((rows.reduce((n, r) => n + (r.totalStars || 0), 0) / reviews) * 10) / 10 : null,
    prices: prices.length >= GUIDE_MIN
      ? { low: prices[0], median: prices.length % 2 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2), high: prices.at(-1), from: prices.length }
      : null,
  };
}

/** Addresses worth listing in the sitemap: a trade, or a trade in a wilaya, with something to show. */
export async function landingPaths(closedIds = []) {
  const rows = await Gig.aggregate([
    { $match: { isActive: true, userId: { $nin: closedIds } } },
    { $group: { _id: { c: "$category", s: "$subCategory", w: "$location" } } },
  ]);
  const out = new Set();
  for (const { _id: { c, s, w } } of rows) {
    for (const name of [c, s].filter(Boolean)) {
      const slug = slugify(name);
      if (!BY_SLUG.has(slug)) continue;
      out.add(`/services/${slug}`);
      if (w && WILAYA_BY_SLUG.has(slugify(w))) out.add(`/services/${slug}/${slugify(w)}`);
    }
  }
  return [...out].sort();
}

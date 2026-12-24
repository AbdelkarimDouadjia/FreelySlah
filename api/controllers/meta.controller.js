import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { z } from "zod";
import { placeOf, recordProblem } from "../services/problems.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { priceGuide } from "../services/landing.js";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import { mailWorks } from "../services/mailer.js";
import { CATEGORIES, PRODUCT_CATEGORIES, WILAYAS } from "../config/catalog.js";
import { parseSearch, rankedPage, searchFilter, suggestTrades } from "../services/search.js";

export const getCatalog = (req, res) =>
  res.json({ categories: CATEGORIES, productCategories: PRODUCT_CATEGORIES, wilayas: WILAYAS });

// Public counters for the landing page
export const getPublicStats = asyncHandler(async (req, res) => {
  const [freelancers, gigs, products, projects] = await Promise.all([
    User.countDocuments({ isSeller: true, isSuspended: { $ne: true } }),
    Gig.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: true }),
    Project.countDocuments({ status: "open" }),
  ]);
  // The fee and the minimum withdrawal are business settings; pages show them instead of a hard-coded number.
  res.json({ freelancers, gigs, products, projects, feePercent: env.PLATFORM_FEE_PERCENT, minWithdrawal: env.MIN_WITHDRAWAL });
});

// What this server can do. Pages use it to avoid promising an email that will never be sent.
export const getSiteInfo = (req, res) =>
  res.json({
    emailEnabled: mailWorks() || !env.isProd, // development captures mail at /api/dev/mail
    emailVerificationRequired: env.EMAIL_VERIFICATION_REQUIRED,
    demo: env.DEMO_MODE,
    feePercent: env.PLATFORM_FEE_PERCENT,
    minWithdrawal: env.MIN_WITHDRAWAL,
  });

// What to propose while someone types in a search box: trades first, then real listings.
export const getSuggestions = asyncHandler(async (req, res) => {
  const parsed = parseSearch(req.query.q);
  res.set("Cache-Control", "public, max-age=60");
  if (!parsed || parsed.text.length < 2) return res.json({ trades: [], wilaya: null, services: [], products: [] });
  const find = (Model, kind, body, select) => {
    const filter = { isActive: true, $and: [searchFilter(parsed, kind, { fields: ["title", body], location: "location" })] };
    return rankedPage(Model, filter, parsed, { title: "title", body, sort: { createdAt: -1 }, skip: 0, limit: 4, select });
  };
  const [services, products] = await Promise.all([
    find(Gig, "gigs", "serviceDescription", "title category subCategory location"),
    find(Product, "products", "description", "title category location"),
  ]);
  const card = ({ _id, title, category, subCategory, location }) => ({ _id, title, category, subCategory, location });
  res.json({ trades: suggestTrades(parsed), wilaya: parsed.wilaya || null, services: services.map(card), products: products.map(card) });
});

// What a trade costs here, from the published prices (see services/landing.js)
export const getPriceGuide = asyncHandler(async (req, res) => {
  const { category, subCategory, location } = req.query;
  const subs = CATEGORIES[category];
  if (!subs || (subCategory && !subs.includes(subCategory)) || (location && !WILAYAS.includes(location))) throw createError(400, "Unknown category or wilaya");
  res.set("Cache-Control", "public, max-age=300").json(await priceGuide({ category, subCategory, location }));
});

// Category counters for the home page "popular categories"
export const getCategoryCounts = asyncHandler(async (req, res) => {
  const rows = await Gig.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: { category: "$category", sub: "$subCategory" }, count: { $sum: 1 } } },
    { $group: { _id: "$_id.category", count: { $sum: "$count" }, subs: { $push: { name: "$_id.sub", count: "$count" } } } },
    { $sort: { count: -1, _id: 1 } },
  ]);
  res.json(rows.map((r) => ({ category: r._id, count: r.count, subs: r.subs.filter((s) => s.name) })));
});

// POST /meta/problems: a page that crashed says so by itself (frontend/src/utils/reportProblem.js). Open to
// everyone, so what it says is only shown to administrators, as text. Nothing about the sender is kept.
const problemSchema = z.object({ path: z.string().max(2000).regex(/^\//), message: z.string().trim().min(1).max(2000), stack: z.string().max(10_000).default("") });
export const reportProblem = asyncHandler(async (req, res) => {
  const { path, message, stack } = validate(problemSchema, req.body);
  await recordProblem({ kind: "page", place: placeOf(path), message, stack, userAgent: req.get("user-agent") });
  res.status(204).end();
});

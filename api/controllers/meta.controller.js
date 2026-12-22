import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/helpers.js";
import env from "../config/env.js";
import { mailEnabled } from "../services/mailer.js";
import { CATEGORIES, PRODUCT_CATEGORIES, WILAYAS } from "../config/catalog.js";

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
    emailEnabled: mailEnabled() || !env.isProd, // development captures mail at /api/dev/mail
    emailVerificationRequired: env.EMAIL_VERIFICATION_REQUIRED,
    demo: env.DEMO_MODE,
    feePercent: env.PLATFORM_FEE_PERCENT,
    minWithdrawal: env.MIN_WITHDRAWAL,
  });

// Category counters for the home page "popular categories"
export const getCategoryCounts = asyncHandler(async (req, res) => {
  const rows = await Gig.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: "$category", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  res.json(rows.map((r) => ({ category: r._id, count: r.count })));
});

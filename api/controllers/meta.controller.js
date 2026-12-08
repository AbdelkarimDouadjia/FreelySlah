import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { asyncHandler } from "../utils/helpers.js";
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
  res.json({ freelancers, gigs, products, projects });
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

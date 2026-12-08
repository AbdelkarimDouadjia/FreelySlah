import { findNear } from "../services/geoSearch.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, paginate, pick, toNumber } from "../utils/helpers.js";
import { attachUsers } from "../services/users.js";

const GIG_FIELDS = [
  "title",
  "serviceSearchTags",
  "coverImage",
  "serviceDescription",
  "maxProjects",
  "serviceRequirement",
  "pricingTiers",
  "serviceImages",
  "category",
  "subCategory",
  "isActive",
];

export const createGig = asyncHandler(async (req, res) => {
  const seller = await User.findById(req.userId).select("state city");
  const gig = new Gig({ ...pick(req.body, GIG_FIELDS), userId: req.userId, location: seller?.state || seller?.city || "" });
  await gig.save();
  res.status(201).json(gig);
});

const loadOwnGig = async (req) => {
  assertId(req.params.id, "Gig");
  const gig = await Gig.findById(req.params.id);
  if (!gig) throw createError(404, "Gig not found!");
  if (gig.userId !== req.userId && !req.isAdmin) throw createError(403, "You can only manage your own gigs!");
  return gig;
};

export const deleteGig = asyncHandler(async (req, res) => {
  const gig = await loadOwnGig(req);
  const open = await Order.countDocuments({ gigId: String(gig._id), status: { $in: ["active", "delivered", "disputed"] } });
  if (open) throw createError(400, "This gig has orders in progress. Pause it instead of deleting it.");
  await gig.deleteOne();
  res.status(200).json({ message: "Gig has been deleted!" });
});

export const updateGig = asyncHandler(async (req, res) => {
  const gig = await loadOwnGig(req);
  gig.set(pick(req.body, GIG_FIELDS));
  await gig.save(); // runs pre-save hook (startingPrice, deliveryDays)
  res.status(200).json(gig);
});

export const getGig = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Gig");
  const gig = await Gig.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!gig) throw createError(404, "Gig not found!");
  if (!gig.isActive && gig.userId !== req.userId && !req.isAdmin) throw createError(404, "Gig not found!");
  res.status(200).json(await attachUsers(gig));
});

const SORTS = {
  newest: { createdAt: -1 },
  createdAt: { createdAt: -1 },
  sales: { sales: -1 },
  price_asc: { startingPrice: 1 },
  price_desc: { startingPrice: -1 },
  rating: { starNumber: -1, totalStars: -1 },
  popular: { views: -1 },
};

export const getGigs = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 24, maxLimit: 100 });
  const filter = {};
  const mine = q.userId && q.userId === req.userId;
  if (q.userId) filter.userId = q.userId;
  if (!mine && !req.isAdmin) filter.isActive = true;
  const category = q.cat || q.category;
  if (category && category !== "All") filter.category = new RegExp(`^${escapeRegex(category)}$`, "i");
  if (q.subCategory) filter.subCategory = new RegExp(`^${escapeRegex(q.subCategory)}$`, "i");
  const min = toNumber(q.min);
  const max = toNumber(q.max);
  if (min !== undefined || max !== undefined) {
    filter.startingPrice = { ...(min !== undefined && { $gte: min }), ...(max !== undefined && { $lte: max }) };
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ title: rx }, { serviceDescription: rx }, { serviceSearchTags: rx }, { category: rx }];
  }
  if (q.exclude) filter._id = { $ne: q.exclude };
  if (q.location && q.location !== "All") filter.location = new RegExp(`^${escapeRegex(q.location)}$`, "i");

  const near = await findNear(Gig, filter, q, { fields: "location", sort: SORTS[q.sort] || SORTS.newest, skip, limit });
  if (near) {
    res.set("X-Total-Count", String(near.total));
    return res.status(200).json(await attachUsers(near.docs));
  }
  const [gigs, total] = await Promise.all([
    Gig.find(filter).sort(SORTS[q.sort] || SORTS.newest).skip(skip).limit(limit),
    Gig.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.status(200).json(await attachUsers(gigs));
});

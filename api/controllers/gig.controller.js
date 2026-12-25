import { findNear } from "../services/geoSearch.js";
import { parseSearch, rankedPage, searchFilter, withPlace } from "../services/search.js";
import Gig from "../models/gig.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, idList, paginate, pick, toNumber } from "../utils/helpers.js";
import { attachUsers } from "../services/users.js";
import { ON_SITE_CATEGORIES } from "../config/catalog.js";
import { countryMatchFilter } from "../config/countries.js";
import { sellerChanged } from "../services/sellerIndex.js";
import { cleanBookingSettings } from "../services/booking.js";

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
  "serviceMode",
  "serviceRadiusKm",
  "priceOnQuote",
  "booking",
];

// Local trades default to on-site when the seller doesn't say (on creation)
const withMode = (data, { creating = false } = {}) => {
  if (creating && !data.serviceMode && ON_SITE_CATEGORIES.includes(data.category)) data.serviceMode = "onsite";
  if (data.serviceRadiusKm !== undefined) data.serviceRadiusKm = Math.max(0, Math.min(1000, Math.round(Number(data.serviceRadiusKm) || 0)));
  if (data.priceOnQuote !== undefined) data.priceOnQuote = data.priceOnQuote === true || data.priceOnQuote === "true";
  if (data.booking !== undefined) data.booking = cleanBookingSettings(data.booking);
  return data;
};

export const createGig = asyncHandler(async (req, res) => {
  const seller = await User.findById(req.userId).select("state city");
  const gig = new Gig({ ...withMode(pick(req.body, GIG_FIELDS), { creating: true }), userId: req.userId, location: seller?.state || seller?.city || "" });
  await gig.save();
  await sellerChanged(req.userId);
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
  await sellerChanged(gig.userId);
  res.status(200).json({ message: "Gig has been deleted!" });
});

export const updateGig = asyncHandler(async (req, res) => {
  const gig = await loadOwnGig(req);
  const data = withMode(pick(req.body, GIG_FIELDS));
  // Booking settings may be sent in part: keep the ones not sent
  if (data.booking) data.booking = { ...(gig.booking?.toObject?.() || {}), ...data.booking };
  gig.set(data);
  await gig.save(); // runs pre-save hook (startingPrice, deliveryDays)
  await sellerChanged(gig.userId);
  res.status(200).json(gig);
});

export const getGig = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Gig");
  const gig = await Gig.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { returnDocument: "after" });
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
  const parsed = parseSearch(req.query.search);
  const q = withPlace(req.query, parsed);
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
  if (parsed) filter.$and = [searchFilter(parsed, "gigs", { fields: ["title", "serviceDescription", "serviceSearchTags"], location: "location" })];
  const maxDays = toNumber(q.maxDays);
  if (maxDays) filter.deliveryDays = { $gt: 0, $lte: maxDays };
  if (q.rated === "true") filter.starNumber = { $gt: 0 };
  if (q.exclude) filter._id = { $ne: q.exclude };
  if (q.ids !== undefined) filter._id = { $in: idList(q.ids) };
  if (q.location && q.location !== "All") filter.location = new RegExp(`^${escapeRegex(q.location)}$`, "i");
  if (q.country && q.country !== "All") {
    const sellersInCountry = await User.distinct("_id", { ...countryMatchFilter(q.country), deletedAt: null, isSuspended: { $ne: true } });
    const ids = sellersInCountry.map(String);
    if (filter.userId) {
      if (!ids.includes(String(filter.userId))) {
        res.set("X-Total-Count", "0");
        return res.status(200).json([]);
      }
    } else {
      filter.userId = { $in: ids };
    }
  }
  if (q.mode === "onsite") filter.serviceMode = { $in: ["onsite", "both"] };
  if (q.mode === "remote") filter.serviceMode = { $in: ["remote", "both"] };

  // ?covers=<wilaya>: on-site services whose travel radius reaches that wilaya, nearest first
  if (q.covers) {
    filter.serviceMode = { $in: ["onsite", "both"] };
    const reach = await findNear(Gig, filter, { ...q, near: q.covers, radius: undefined }, {
      fields: "location",
      sort: SORTS[q.sort] || SORTS.newest,
      skip,
      limit,
      // distanceKm is null for an unknown location, and null <= n is true in MongoDB: exclude it first
      after: [{ $match: { distanceKm: { $ne: null }, $expr: { $lte: ["$distanceKm", { $ifNull: ["$serviceRadiusKm", 50] }] } } }],
    });
    if (reach) {
      res.set("X-Total-Count", String(reach.total));
      return res.status(200).json(await attachUsers(reach.docs));
    }
  }

  const near = await findNear(Gig, filter, q, { fields: "location", sort: SORTS[q.sort] || SORTS.newest, skip, limit });
  if (near) {
    res.set("X-Total-Count", String(near.total));
    return res.status(200).json(await attachUsers(near.docs));
  }
  const byRelevance = parsed && (!q.sort || q.sort === "relevance");
  const [gigs, total] = await Promise.all([
    byRelevance
      ? rankedPage(Gig, filter, parsed, { title: "title", body: "serviceDescription", sort: SORTS.newest, skip, limit })
      : Gig.find(filter).sort(SORTS[q.sort] || SORTS.newest).skip(skip).limit(limit),
    Gig.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.status(200).json(await attachUsers(gigs));
});

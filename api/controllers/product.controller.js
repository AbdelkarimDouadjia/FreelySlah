import { findNear } from "../services/geoSearch.js";
import { parseSearch, rankedPage, searchFilter, withPlace } from "../services/search.js";
import Product from "../models/product.model.js";
import Order from "../models/order.model.js";
import User, { PUBLIC_USER_FIELDS } from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, idList, paginate, pick, toNumber } from "../utils/helpers.js";
import { attachUsers } from "../services/users.js";
import { cleanVariants } from "../services/stock.js";

const FIELDS = [
  "title",
  "description",
  "images",
  "category",
  "subCategory",
  "price",
  "stock",
  "condition",
  "location",
  "deliveryDays",
  "shippingFee",
  "isActive",
  "variants",
];

const withVariants = (data, product = null) => {
  if (data.variants === undefined) return data;
  const variants = cleanVariants(data.variants);
  // Stock of a product with variants comes from the variants
  if (variants.length) delete data.stock;
  // An existing variant keeps its id (orders refer to it); an unknown id is a new variant
  const known = new Set((product?.variants || []).map((v) => String(v._id)));
  return {
    ...data,
    variants: variants.map(({ _id, ...v }) => (_id && known.has(String(_id)) ? { _id, ...v } : v)),
  };
};

export const createProduct = asyncHandler(async (req, res) => {
  const product = await Product.create({ ...withVariants(pick(req.body, FIELDS)), userId: req.userId });
  res.status(201).json(product);
});

const loadOwn = async (req) => {
  assertId(req.params.id, "Product");
  const product = await Product.findById(req.params.id);
  if (!product) throw createError(404, "Product not found!");
  if (product.userId !== req.userId && !req.isAdmin) throw createError(403, "You can only manage your own products!");
  return product;
};

export const updateProduct = asyncHandler(async (req, res) => {
  const product = await loadOwn(req);
  product.set(withVariants(pick(req.body, FIELDS), product));
  await product.save();
  res.json(product);
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await loadOwn(req);
  const open = await Order.countDocuments({
    "items.productId": String(product._id),
    status: { $in: ["active", "delivered", "disputed"] },
  });
  if (open) throw createError(400, "This product has orders in progress. Hide it instead of deleting it.");
  await product.deleteOne();
  res.json({ message: "Product has been deleted!" });
});

export const getProduct = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Product");
  const product = await Product.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { returnDocument: "after" });
  if (!product || (!product.isActive && product.userId !== req.userId && !req.isAdmin)) {
    throw createError(404, "Product not found!");
  }
  res.json(await attachUsers(product));
});

const SORTS = {
  newest: { createdAt: -1 },
  sales: { sales: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  rating: { starNumber: -1, totalStars: -1 },
};

export const getProducts = asyncHandler(async (req, res) => {
  const parsed = parseSearch(req.query.search);
  const q = withPlace(req.query, parsed);
  const { limit, skip } = paginate(q, { defLimit: 24 });
  const filter = {};
  const mine = q.userId && q.userId === req.userId;
  if (q.userId) filter.userId = q.userId;
  if (!mine && !req.isAdmin) filter.isActive = true;
  const category = q.cat || q.category;
  if (category && category !== "All") filter.category = new RegExp(`^${escapeRegex(category)}$`, "i");
  if (q.location && q.location !== "All") filter.location = new RegExp(escapeRegex(q.location), "i");
  const min = toNumber(q.min);
  const max = toNumber(q.max);
  if (min !== undefined || max !== undefined) {
    filter.price = { ...(min !== undefined && { $gte: min }), ...(max !== undefined && { $lte: max }) };
  }
  if (parsed) filter.$and = [searchFilter(parsed, "products", { fields: ["title", "description"], location: "location" })];
  if (q.inStock === "true") filter.stock = { $gt: 0 };
  if (["new", "used", "handmade"].includes(q.condition)) filter.condition = q.condition;
  if (q.exclude) filter._id = { $ne: q.exclude };
  if (q.ids !== undefined) filter._id = { $in: idList(q.ids) };

  const near = await findNear(Product, filter, q, { fields: "location", sort: SORTS[q.sort] || SORTS.newest, skip, limit });
  if (near) {
    res.set("X-Total-Count", String(near.total));
    return res.json(await attachUsers(near.docs));
  }
  const byRelevance = parsed && (!q.sort || q.sort === "relevance");
  const [items, total] = await Promise.all([
    byRelevance
      ? rankedPage(Product, filter, parsed, { title: "title", body: "description", sort: SORTS.newest, skip, limit })
      : Product.find(filter).sort(SORTS[q.sort] || SORTS.newest).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(await attachUsers(items));
});

// GET /products/store/:userId – store page: owner + products
export const getStore = asyncHandler(async (req, res) => {
  assertId(req.params.userId, "Store");
  const owner = await User.findById(req.params.userId).select(PUBLIC_USER_FIELDS);
  if (!owner) throw createError(404, "Store not found");
  const products = await Product.find({ userId: req.params.userId, isActive: true }).sort({ createdAt: -1 });
  const stats = products.reduce(
    (acc, p) => ({
      sales: acc.sales + p.sales,
      stars: acc.stars + p.totalStars,
      reviews: acc.reviews + p.starNumber,
    }),
    { sales: 0, stars: 0, reviews: 0 }
  );
  res.json({ owner, products, stats });
});

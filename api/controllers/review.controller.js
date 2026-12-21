import { z } from "zod";
import Review from "../models/review.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, validate } from "../utils/helpers.js";
import { attachUsers } from "../services/users.js";
import { notify } from "../services/notify.js";
import env from "../config/env.js";

const schema = z.object({
  gigId: z.string().min(1),
  itemType: z.enum(["gig", "product", "hire"]).optional(),
  star: z.coerce.number().int().min(1).max(5),
  desc: z.string().trim().min(3, "Please write a few words").max(3000),
});

const findItem = async (id, itemType) => {
  assertId(id, "Item");
  if (itemType !== "product") {
    const gig = await Gig.findById(id);
    if (gig) return { item: gig, type: "gig", Model: Gig };
  }
  const product = await Product.findById(id);
  if (product) return { item: product, type: "product", Model: Product };
  throw createError(404, "Item not found");
};

/** A client reviews someone they hired on a project (the work, or the supervision), once per order. */
const createHireReview = async (req, res, data) => {
  assertId(data.gigId, "Order");
  const order = await Order.findById(data.gigId);
  if (!order || order.type !== "project") throw createError(404, "Hire not found.");
  if (order.buyerId !== req.userId) throw createError(403, "Only the client reviews a hire.");
  if (order.status !== "completed") throw createError(403, "You can review a hire once it is completed.");
  const role = order.seat?.kind === "supervisor" ? "supervisor" : "work";
  // Milestone contracts: one review per contract, on any of its completed milestones
  if (order.contractId) {
    const siblings = await Order.find({ contractId: order.contractId }).select("_id").lean();
    if (await Review.exists({ gigId: { $in: siblings.map((o) => String(o._id)) }, userId: req.userId })) {
      throw createError(403, "You have already reviewed this contract.");
    }
  }
  if (await Review.exists({ gigId: data.gigId, userId: req.userId })) throw createError(403, "You have already reviewed this hire.");
  const review = await Review.create({
    gigId: data.gigId,
    itemType: "hire",
    role,
    projectId: order.projectId,
    sellerId: order.sellerId,
    orderId: String(order._id),
    userId: req.userId,
    star: data.star,
    desc: data.desc,
  });
  await User.updateOne({ _id: order.sellerId }, { $inc: { ratingSum: data.star, ratingCount: 1 } });
  await Order.updateOne({ _id: order._id }, { reviewed: true });
  notify(order.sellerId, {
    type: "review",
    title: `New ${data.star}★ review${role === "supervisor" ? " of your supervision" : ""}`,
    message: data.desc.slice(0, 120),
    link: role === "supervisor" ? `/supervisors/${order.sellerId}` : `/profile/${order.sellerId}`,
  });
  res.status(201).json(review);
};

export const createReview = asyncHandler(async (req, res) => {
  const data = validate(schema, req.body);
  if (data.itemType === "hire") return createHireReview(req, res, data);
  const { item, type, Model } = await findItem(data.gigId, data.itemType);
  if (item.userId === req.userId) throw createError(403, "You can't review your own item.");

  if (await Review.exists({ gigId: data.gigId, userId: req.userId })) {
    throw createError(403, "You have already reviewed this item.");
  }

  let order = null;
  const orderFilter =
    type === "gig"
      ? { buyerId: req.userId, gigId: data.gigId, status: "completed" }
      : { buyerId: req.userId, "items.productId": data.gigId, status: "completed" };
  order = await Order.findOne(orderFilter).sort({ completedAt: -1 });
  if (!order && env.REVIEWS_REQUIRE_PURCHASE) {
    throw createError(403, "You can review only after a completed order.");
  }

  const review = await Review.create({
    gigId: data.gigId,
    itemType: type,
    sellerId: item.userId,
    orderId: order ? String(order._id) : undefined,
    userId: req.userId,
    star: data.star,
    desc: data.desc,
  });
  await Model.updateOne({ _id: item._id }, { $inc: { totalStars: data.star, starNumber: 1 } });
  await User.updateOne({ _id: item.userId }, { $inc: { ratingSum: data.star, ratingCount: 1 } });
  if (order) await Order.updateOne({ _id: order._id }, { reviewed: true });
  notify(item.userId, {
    type: "review",
    title: `New ${data.star}★ review`,
    message: data.desc.slice(0, 120),
    link: type === "gig" ? `/service/${item._id}` : `/product/${item._id}`,
  });
  res.status(201).json(review);
});

export const getReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({ gigId: req.params.gigId }).sort({ createdAt: -1 }).limit(200);
  res.status(200).json(await attachUsers(reviews, { as: "user" }));
});

export const getSellerReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({ sellerId: req.params.userId }).sort({ createdAt: -1 }).limit(100);
  res.json(await attachUsers(reviews, { as: "user" }));
});

export const deleteReview = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Review");
  const review = await Review.findById(req.params.id);
  if (!review) throw createError(404, "Review not found");
  if (review.userId !== req.userId && !req.isAdmin) throw createError(403, "You can delete only your review.");
  const Model = review.itemType === "product" ? Product : Gig;
  await Model.updateOne({ _id: review.gigId }, { $inc: { totalStars: -review.star, starNumber: -1 } });
  if (review.sellerId) await User.updateOne({ _id: review.sellerId }, { $inc: { ratingSum: -review.star, ratingCount: -1 } });
  await review.deleteOne();
  res.json({ message: "Review deleted" });
});

// POST /reviews/:id/helpful { helpful: true|false }
export const voteReview = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Review");
  const helpful = req.body?.helpful !== false;
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    helpful
      ? { $addToSet: { helpful: req.userId }, $pull: { notHelpful: req.userId } }
      : { $addToSet: { notHelpful: req.userId }, $pull: { helpful: req.userId } },
    { returnDocument: "after" }
  );
  if (!review) throw createError(404, "Review not found");
  res.json(review);
});

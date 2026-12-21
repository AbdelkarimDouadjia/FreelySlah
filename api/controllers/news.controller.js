import { z } from "zod";
import News from "../models/news.model.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, paginate, validate } from "../utils/helpers.js";
import { notify } from "../services/notify.js";

const schema = z.object({
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(10),
  image: z.string().optional().default(""),
  isPublished: z.boolean().optional().default(true),
  notifyUsers: z.boolean().optional().default(false),
});

export const listNews = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 20 });
  const filter = req.isAdmin && req.query.all === "true" ? {} : { isPublished: true };
  const [items, total] = await Promise.all([
    News.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    News.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(items);
});

export const getNews = asyncHandler(async (req, res) => {
  assertId(req.params.id, "News");
  const item = await News.findById(req.params.id);
  if (!item || (!item.isPublished && !req.isAdmin)) throw createError(404, "News not found");
  res.json(item);
});

export const createNews = asyncHandler(async (req, res) => {
  const { notifyUsers, ...data } = validate(schema, req.body);
  const item = await News.create({ ...data, authorId: req.userId });
  if (notifyUsers && item.isPublished) {
    const users = await User.find({ isSuspended: { $ne: true } }).select("_id").limit(5000);
    users.forEach((u) => notify(u._id, { type: "news", title: "📢 " + item.title, message: "", link: `/news/${item._id}` }));
  }
  res.status(201).json(item);
});

export const updateNews = asyncHandler(async (req, res) => {
  assertId(req.params.id, "News");
  const data = validate(schema.partial(), req.body);
  delete data.notifyUsers;
  const item = await News.findByIdAndUpdate(req.params.id, data, { returnDocument: "after" });
  if (!item) throw createError(404, "News not found");
  res.json(item);
});

export const deleteNews = asyncHandler(async (req, res) => {
  assertId(req.params.id, "News");
  await News.findByIdAndDelete(req.params.id);
  res.json({ message: "News deleted" });
});

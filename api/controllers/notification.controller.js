import Notification from "../models/notification.model.js";
import { asyncHandler, paginate } from "../utils/helpers.js";

export const getNotifications = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 30 });
  const filter = { userId: req.userId, ...(req.query.unread === "true" ? { read: false } : {}) };
  const [items, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments({ userId: req.userId, read: false }),
  ]);
  res.json({ items, unread });
});

export const markRead = asyncHandler(async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, userId: req.userId }, { read: true });
  res.json({ ok: true });
});

export const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.userId, read: false }, { read: true });
  res.json({ ok: true });
});

export const deleteNotification = asyncHandler(async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, userId: req.userId });
  res.json({ ok: true });
});

export const clearNotifications = asyncHandler(async (req, res) => {
  await Notification.deleteMany({ userId: req.userId });
  res.json({ ok: true });
});

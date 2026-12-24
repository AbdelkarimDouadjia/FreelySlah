import Notification from "../models/notification.model.js";
import { z } from "zod";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, paginate, validate } from "../utils/helpers.js";
import { MAIL_GROUPS, mailPrefs, stopTokenUser } from "../services/notificationMail.js";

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

// ---- Emails about what someone missed (services/notificationMail.js) ----
const prefsSchema = z.object(Object.fromEntries(Object.keys(MAIL_GROUPS).map((g) => [g, z.boolean().optional()]))).strict();

export const getMailPrefs = asyncHandler(async (req, res) => {
  res.json(mailPrefs(await User.findById(req.userId).select("mailPrefs").lean()));
});

export const setMailPrefs = asyncHandler(async (req, res) => {
  const chosen = Object.entries(validate(prefsSchema, req.body)).map(([g, on]) => [`mailPrefs.${g}`, on]);
  const user = await User.findByIdAndUpdate(req.userId, { $set: Object.fromEntries(chosen) }, { returnDocument: "after" }).select("mailPrefs").lean();
  res.json(mailPrefs(user));
});

// POST /notifications/stop-emails?token=… – from the link in an email or the mail app's own button, signed in or not
export const stopMail = asyncHandler(async (req, res) => {
  const id = stopTokenUser(String(req.query.token || ""));
  if (!id) throw createError(400, "This link is invalid or has expired. You can turn these emails off in your settings.");
  await User.updateOne({ _id: id }, { $set: Object.fromEntries(Object.keys(MAIL_GROUPS).map((g) => [`mailPrefs.${g}`, false])) });
  res.json({ message: "You won't get these emails any more." });
});

import Notification from "../models/notification.model.js";
import { emitToUser } from "./socket.js";

/**
 * Create an in-app notification and push it in real time.
 * Never throws: notifications must not break the main flow.
 */
export const notify = async (userId, { type = "info", title, message = "", link = "" }) => {
  if (!userId) return null;
  try {
    const n = await Notification.create({ userId: String(userId), type, title, message, link });
    emitToUser(userId, "notification:new", n);
    return n;
  } catch (err) {
    console.error("[notify] failed:", err.message);
    return null;
  }
};

/** Tell every administrator (in-app). */
export const notifyAdmins = async (n) => {
  const { default: User } = await import("../models/user.model.js");
  const admins = await User.find({ role: "admin", deletedAt: null }).select("_id");
  await Promise.all(admins.map((a) => notify(a._id, { type: "system", ...n })));
};

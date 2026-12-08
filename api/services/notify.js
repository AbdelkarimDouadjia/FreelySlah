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

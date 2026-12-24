import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import { authLimiter } from "../middleware/security.js";
import { getMailPrefs, setMailPrefs, stopMail, getNotifications, markRead, markAllRead, deleteNotification, clearNotifications } from "../controllers/notification.controller.js";

const router = express.Router();
router.post("/stop-emails", authLimiter, stopMail);
router.use(verifyToken);
router.get("/mail-prefs", getMailPrefs);
router.put("/mail-prefs", setMailPrefs);
router.get("/", getNotifications);
router.put("/read-all", markAllRead);
router.put("/:id/read", markRead);
router.delete("/", clearNotifications);
router.delete("/:id", deleteNotification);

export default router;

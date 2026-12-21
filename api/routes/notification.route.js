import express from "express";
import { verifyToken } from "../middleware/jwt.js";
import { getNotifications, markRead, markAllRead, deleteNotification, clearNotifications } from "../controllers/notification.controller.js";

const router = express.Router();
router.use(verifyToken);
router.get("/", getNotifications);
router.put("/read-all", markAllRead);
router.put("/:id/read", markRead);
router.delete("/", clearNotifications);
router.delete("/:id", deleteNotification);

export default router;

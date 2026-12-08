import express from "express";
import { verifyToken, optionalAuth, requireAdmin } from "../middleware/jwt.js";
import { auditAdmin } from "../middleware/audit.js";
import { listNews, getNews, createNews, updateNews, deleteNews } from "../controllers/news.controller.js";

const router = express.Router();
router.get("/", optionalAuth, listNews);
router.get("/:id", optionalAuth, getNews);
router.post("/", verifyToken, requireAdmin, auditAdmin, createNews);
router.put("/:id", verifyToken, requireAdmin, auditAdmin, updateNews);
router.delete("/:id", verifyToken, requireAdmin, auditAdmin, deleteNews);

export default router;

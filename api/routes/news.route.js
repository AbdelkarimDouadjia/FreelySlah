import express from "express";
import { verifyToken, optionalAuth, requireAdmin } from "../middleware/jwt.js";
import { listNews, getNews, createNews, updateNews, deleteNews } from "../controllers/news.controller.js";

const router = express.Router();
router.get("/", optionalAuth, listNews);
router.get("/:id", optionalAuth, getNews);
router.post("/", verifyToken, requireAdmin, createNews);
router.put("/:id", verifyToken, requireAdmin, updateNews);
router.delete("/:id", verifyToken, requireAdmin, deleteNews);

export default router;

import express from "express";
import { getCatalog, getPublicStats, getCategoryCounts, getSiteInfo } from "../controllers/meta.controller.js";

const router = express.Router();
router.get("/catalog", getCatalog);
router.get("/site", getSiteInfo);
router.get("/stats", getPublicStats);
router.get("/categories", getCategoryCounts);

export default router;

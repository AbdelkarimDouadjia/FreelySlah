import express from "express";
import { getCatalog, getPublicStats, getCategoryCounts, getSiteInfo, getSuggestions, getPriceGuide, reportProblem } from "../controllers/meta.controller.js";
import { problemLimiter } from "../middleware/security.js";

const router = express.Router();
router.get("/catalog", getCatalog);
router.get("/site", getSiteInfo);
router.get("/suggest", getSuggestions);
router.get("/guide", getPriceGuide);
router.get("/stats", getPublicStats);
router.get("/categories", getCategoryCounts);
router.post("/problems", problemLimiter, reportProblem);

export default router;

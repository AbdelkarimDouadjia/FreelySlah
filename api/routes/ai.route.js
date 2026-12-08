import express from "express";
import { z } from "zod";
import { verifyToken } from "../middleware/jwt.js";
import { aiLimiter } from "../middleware/security.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { aiEnabled, analyzeRequirements, planProject } from "../services/ai.js";

const router = express.Router();

const schema = z.object({
  title: z.string().trim().min(3, "Add a project title first").max(200),
  description: z.string().max(6000).optional().default(""),
  budget: z.coerce.number().positive().optional(),
});

// POST /api/ai/project-plan – skills, team roles and budget split for a project draft
router.post(
  "/project-plan",
  verifyToken,
  aiLimiter,
  asyncHandler(async (req, res) => {
    const data = validate(schema, req.body);
    res.json(await planProject(data));
  })
);

const analyzeSchema = schema.extend({
  answers: z
    .array(z.object({ id: z.string().trim().min(1).max(40), answer: z.string().trim().max(1000) }))
    .max(20)
    .optional()
    .default([]),
});

// POST /api/ai/analyze – requirements analysis: needs, team, constraints, clarification questions, risks.
// Send the client's answers back (same ids) to refine it.
router.post(
  "/analyze",
  verifyToken,
  aiLimiter,
  asyncHandler(async (req, res) => {
    // The interface language (sent by the web app) decides only when the brief itself gives no signal
    const uiLanguage = String(req.headers["accept-language"] || "").slice(0, 2).toLowerCase();
    res.json(await analyzeRequirements({ ...validate(analyzeSchema, req.body), uiLanguage }));
  })
);

router.get("/status", (req, res) => res.json({ enabled: aiEnabled() }));

export default router;

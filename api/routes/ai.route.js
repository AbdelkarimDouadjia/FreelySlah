import express from "express";
import { z } from "zod";
import { verifyToken } from "../middleware/jwt.js";
import { aiLimiter } from "../middleware/security.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { aiEnabled, planProject } from "../services/ai.js";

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

router.get("/status", (req, res) => res.json({ enabled: aiEnabled() }));

export default router;

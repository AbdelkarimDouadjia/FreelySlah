// AI agents: the public catalog, and the runs a signed-in user creates, approves, reviews or cancels.
// Turned off with AGENTS_ENABLED=false (every route then answers 404).
import express from "express";
import { z } from "zod";
import env from "../config/env.js";
import { verifyToken } from "../middleware/jwt.js";
import { aiLimiter } from "../middleware/security.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, validate } from "../utils/helpers.js";
import AgentRun from "../models/agentRun.model.js";
import { AGENTS, describe, getAgent } from "../services/agents/registry.js";
import { resultForTeam } from "../services/agents/teamWork.js";
import { approveRun, cancelRun, createRun, deleteRun, present, retryRun, reviewRun } from "../services/agents/runner.js";

const router = express.Router();
router.use((req, res, next) => (env.AGENTS_ENABLED ? next() : next(createError(404, "Not found"))));

// GET /api/agents – the catalog
router.get("/", (req, res) => res.json(AGENTS.map(describe)));

// GET /api/agents/runs – my runs, newest first
router.get(
  "/runs",
  verifyToken,
  asyncHandler(async (req, res) => {
    // a run can hold a whole table: the list leaves the contents out
    const runs = await AgentRun.find({ owner: req.userId }).select("-input -output -events").sort({ createdAt: -1 }).limit(50);
    res.json(runs.map(present));
  })
);

router.get(
  "/runs/:id",
  verifyToken,
  asyncHandler(async (req, res) => {
    assertId(req.params.id, "Run");
    const run = await AgentRun.findOne({ _id: req.params.id, owner: req.userId });
    if (run) return res.json(present(run));
    const shared = await resultForTeam(req.params.id, req.userId);
    if (!shared) throw createError(404, "Run not found.");
    const { _id, agent, agentName, version, project, role, status, engine, output, createdAt, finishedAt } = present(shared);
    res.json({ _id, agent, agentName, version, project, role, status, engine, output, createdAt, finishedAt, shared: true });
  })
);

const action = (fn) =>
  asyncHandler(async (req, res) => {
    assertId(req.params.id, "Run");
    res.json(present(await fn(req)));
  });

router.post("/runs/:id/approve", verifyToken, aiLimiter, action((req) => approveRun(req.params.id, req.userId)));
router.post("/runs/:id/cancel", verifyToken, action((req) => cancelRun(req.params.id, req.userId)));
router.post("/runs/:id/retry", verifyToken, aiLimiter, action((req) => retryRun(req.params.id, req.userId)));

const reviewSchema = z.object({
  decision: z.enum(["accept", "reject"]),
  note: z.string().trim().max(1000).optional().default(""),
});
router.post("/runs/:id/review", verifyToken, action((req) => reviewRun(req.params.id, req.userId, validate(reviewSchema, req.body))));

router.delete(
  "/runs/:id",
  verifyToken,
  asyncHandler(async (req, res) => {
    assertId(req.params.id, "Run");
    await deleteRun(req.params.id, req.userId);
    res.status(204).end();
  })
);

// GET /api/agents/:code – one agent's full description
router.get("/:code", (req, res, next) => {
  const agent = getAgent(req.params.code);
  if (!agent) return next(createError(404, "Agent not found."));
  res.json(describe(agent));
});

const createSchema = z.object({
  input: z.record(z.string(), z.unknown()).optional().default({}),
  projectId: z.string().optional(),
  // the team role this run works for, when the agent holds one
  forRole: z.object({ projectId: z.string(), roleId: z.string().max(40) }).optional(),
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
  maxSpendDZD: z.coerce.number().int().min(0).max(1e9).optional().default(0),
});

// POST /api/agents/:code/runs – prepare a run; it waits for the user's approval before anything executes
router.post(
  "/:code/runs",
  verifyToken,
  aiLimiter,
  asyncHandler(async (req, res) => {
    const body = validate(createSchema, req.body);
    if (body.projectId) assertId(body.projectId, "Project");
    if (body.forRole) assertId(body.forRole.projectId, "Project");
    const run = await createRun({ userId: req.userId, code: req.params.code, ...body });
    res.status(201).json(present(run));
  })
);

export default router;

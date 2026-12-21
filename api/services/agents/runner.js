// Runs platform agents under the user's control. Every transition is a conditional update on the
// run's current state, so two clicks, a cancel during execution or a server restart can never
// produce two results or overwrite a cancellation.
//
//   create   -> awaiting_approval  the user sees the input, the permissions and the spending cap
//   approve  -> queued -> running  executed in the background with a timeout
//   finish   -> awaiting_review    the output waits for the user; nothing is applied anywhere
//   review   -> completed | rejected
//   cancel   (awaiting_approval, queued, running) -> cancelled; a late result is discarded
//   retry    (failed, at most MAX_ATTEMPTS in all) -> queued
import AgentRun, { ACTIVE_STATES } from "../../models/agentRun.model.js";
import Project from "../../models/project.model.js";
import env from "../../config/env.js";
import createError from "../../utils/createError.js";
import { getAgent } from "./registry.js";

export const MAX_ATTEMPTS = 3;
export const RETENTION_DAYS = 180;
const inFlight = new Set();

const event = (type, detail = "") => ({ $push: { events: { at: new Date(), type, detail: String(detail).slice(0, 200) } } });

const withTimeout = (promise, ms) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("The agent took too long and was stopped."), { code: "timeout" })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/** What the owner may see of a run (all of it: the run holds only their own input and results). */
export const present = (run) => {
  const r = run.toObject ? run.toObject() : run;
  const agent = getAgent(r.agent);
  return {
    _id: r._id,
    agent: r.agent,
    agentName: agent?.name || r.agent,
    version: r.version,
    project: r.project,
    status: r.status,
    input: r.input,
    permissions: r.permissions,
    maxSpendDZD: r.maxSpendDZD,
    costDZD: r.costDZD,
    engine: r.engine,
    output: r.output,
    error: r.error,
    attempts: r.attempts,
    canRetry: r.status === "failed" && r.attempts < MAX_ATTEMPTS,
    review: r.review,
    events: r.events,
    createdAt: r.createdAt,
    approvedAt: r.approvedAt,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    expiresAt: r.expiresAt,
  };
};

const ownRun = async (id, userId) => {
  const run = await AgentRun.findOne({ _id: id, owner: userId });
  if (!run) throw createError(404, "Run not found.");
  return run;
};

/** Creates a run waiting for the user's approval. Repeating the same idempotency key returns the first run. */
export const createRun = async ({ userId, code, input = {}, projectId = null, idempotencyKey = null, maxSpendDZD = 0 }) => {
  const agent = getAgent(code);
  if (!agent) throw createError(404, "Agent not found.");
  if (idempotencyKey) {
    const existing = await AgentRun.findOne({ owner: userId, idempotencyKey });
    if (existing) return existing;
  }
  let permissions = [...agent.permissions];
  let source = input;
  if (projectId) {
    if (!agent.fromProject) throw createError(400, "This agent can't read a project.");
    // project-scoped: only the owner's own project, and only the fields the agent declares
    const project = await Project.findOne({ _id: projectId, userId }).select("title description budget");
    if (!project) throw createError(404, "Project not found.");
    source = { ...agent.fromProject(project), ...input };
    permissions = [...permissions, ...agent.projectPermissions];
  }
  const parsed = agent.input.safeParse(source);
  if (!parsed.success) throw createError(400, parsed.error.issues[0]?.message || "Check the input.");
  if (agent.cost.amountDZD > maxSpendDZD) throw createError(400, "This run costs more than the spending cap you set.");
  try {
    return await AgentRun.create({
      owner: userId,
      agent: agent.code,
      version: agent.version,
      project: projectId || null,
      idempotencyKey,
      input: parsed.data,
      permissions,
      maxSpendDZD,
      expiresAt: new Date(Date.now() + RETENTION_DAYS * 86400000),
      events: [{ type: "created" }],
    });
  } catch (err) {
    // two identical requests at once: the unique index lets one through, the other gets it
    if (err?.code === 11000 && idempotencyKey) return AgentRun.findOne({ owner: userId, idempotencyKey });
    throw err;
  }
};

/** Executes a queued run. Safe to call twice: only one call can move it to running. */
export const execute = async (runId) => {
  if (!env.AGENTS_ENABLED) return null;
  const run = await AgentRun.findOneAndUpdate(
    { _id: runId, status: "queued" },
    { $set: { status: "running", startedAt: new Date(), error: null }, $inc: { attempts: 1 }, ...event("started") },
    { returnDocument: "after" }
  );
  if (!run) return null;
  const agent = getAgent(run.agent);
  // A second worker may have recovered and retried this run while the old worker was still alive.
  const activeAttempt = { _id: run._id, status: "running", attempts: run.attempts };
  try {
    if (!agent || agent.version !== run.version) throw Object.assign(new Error("This agent version is no longer available."), { code: "unavailable" });
    const costDZD = agent.cost.amountDZD;
    if (!Number.isSafeInteger(costDZD) || costDZD < 0 || costDZD > run.maxSpendDZD) {
      throw Object.assign(new Error("The current price is invalid or exceeds your spending cap."), { code: "unavailable" });
    }
    // the agent gets a copy of the validated input, nothing else
    const result = await withTimeout(agent.run(structuredClone(run.input)), agent.timeoutMs);
    const done = await AgentRun.findOneAndUpdate(
      activeAttempt,
      { $set: { status: "awaiting_review", output: result.output, engine: result.engine, costDZD, finishedAt: new Date() }, ...event("output_ready", result.engine) },
      { returnDocument: "after" }
    );
    return done; // null when the run was cancelled meanwhile: the late result is dropped
  } catch (err) {
    const message = err?.code === "timeout" || err?.code === "unavailable" ? err.message : "The agent could not finish this run.";
    return AgentRun.findOneAndUpdate(
      activeAttempt,
      { $set: { status: "failed", error: message, finishedAt: new Date() }, ...event("failed", err?.code || "error") },
      { returnDocument: "after" }
    );
  }
};

const schedule = (runId) => {
  const job = new Promise((resolve) => setImmediate(resolve))
    .then(() => execute(runId))
    .catch((err) => console.warn("[agents] run", String(runId), err?.message))
    .finally(() => inFlight.delete(job));
  inFlight.add(job);
};

/** Waits for the runs started so far (tests, graceful shutdown). */
export const drain = () => Promise.all([...inFlight]);

export const approveRun = async (id, userId) => {
  const run = await AgentRun.findOneAndUpdate(
    { _id: id, owner: userId, status: "awaiting_approval" },
    { $set: { status: "queued", approvedAt: new Date() }, ...event("approved") },
    { returnDocument: "after" }
  );
  if (!run) {
    await ownRun(id, userId);
    throw createError(409, "This run is not waiting for your approval.");
  }
  schedule(run._id);
  return run;
};

export const cancelRun = async (id, userId) => {
  const run = await AgentRun.findOneAndUpdate(
    { _id: id, owner: userId, status: { $in: ACTIVE_STATES } },
    { $set: { status: "cancelled", finishedAt: new Date() }, ...event("cancelled") },
    { returnDocument: "after" }
  );
  if (!run) {
    await ownRun(id, userId);
    throw createError(409, "This run can no longer be cancelled.");
  }
  return run;
};

export const reviewRun = async (id, userId, { decision, note = "" }) => {
  const status = decision === "accept" ? "completed" : "rejected";
  const run = await AgentRun.findOneAndUpdate(
    { _id: id, owner: userId, status: "awaiting_review" },
    { $set: { status, review: { decision: decision === "accept" ? "accepted" : "rejected", note, at: new Date() } }, ...event(status) },
    { returnDocument: "after" }
  );
  if (!run) {
    await ownRun(id, userId);
    throw createError(409, "This run has no output waiting for review.");
  }
  return run;
};

export const retryRun = async (id, userId) => {
  const run = await AgentRun.findOneAndUpdate(
    { _id: id, owner: userId, status: "failed", attempts: { $lt: MAX_ATTEMPTS } },
    { $set: { status: "queued", error: null }, $unset: { startedAt: 1, finishedAt: 1 }, ...event("retried") },
    { returnDocument: "after" }
  );
  if (!run) {
    await ownRun(id, userId);
    throw createError(409, "This run can't be retried.");
  }
  schedule(run._id);
  return run;
};

/** Erases a run and its contents (data retention control). A running run must be cancelled first. */
export const deleteRun = async (id, userId) => {
  const res = await AgentRun.deleteOne({ _id: id, owner: userId, status: { $nin: ["queued", "running"] } });
  if (!res.deletedCount) {
    await ownRun(id, userId);
    throw createError(409, "Cancel the run before deleting it.");
  }
};

/** After a restart: queued runs start again; a run cut off mid-way is marked failed and can be retried. */
export const recoverRuns = async () => {
  if (!env.AGENTS_ENABLED) return 0;
  await AgentRun.updateMany(
    { status: "running" },
    { $set: { status: "failed", error: "The run was interrupted by a server restart.", finishedAt: new Date() }, $push: { events: { at: new Date(), type: "interrupted" } } }
  );
  const queued = await AgentRun.find({ status: "queued" }).select("_id");
  queued.forEach((r) => schedule(r._id));
  return queued.length;
};

/** Test hook: lets a test swap an agent's run function (e.g. a slow or failing one). */
export const _setRunForTests = (code, fn, { timeoutMs } = {}) => {
  const agent = getAgent(code);
  const original = { run: agent.run, timeoutMs: agent.timeoutMs };
  agent.run = fn;
  if (timeoutMs) agent.timeoutMs = timeoutMs;
  return () => Object.assign(agent, original);
};

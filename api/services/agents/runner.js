// Runs platform agents under the user's control. Every transition is a conditional update on the
// run's current state, so two clicks, a cancel during execution or a server restart can never
// produce two results or overwrite a cancellation.
//
// Stopping is real: a cancel or a timeout aborts the signal the agent was given, and the agent passes
// it to whatever it waits for (the AI provider's request is closed, not just ignored).
// A running run holds a short lease that its server renews. During a deploy two servers live side by
// side, so only a run whose lease ran out has really lost its server and may be recovered.
//
//   create   -> awaiting_approval  the user sees the input, the permissions and the spending cap
//   approve  -> queued -> running  executed in the background with a timeout
//   finish   -> awaiting_review    the output waits for the user; nothing is applied anywhere
//   review   -> completed | rejected
//   cancel   (awaiting_approval, queued, running) -> cancelled; a late result is discarded
//   retry    (failed, at most MAX_ATTEMPTS in all) -> queued
//   shutdown running -> queued: another server continues, and the attempt is not counted
import AgentRun, { ACTIVE_STATES } from "../../models/agentRun.model.js";
import Project from "../../models/project.model.js";
import env from "../../config/env.js";
import createError from "../../utils/createError.js";
import { withTransaction } from "../db.js";
import { getAgent } from "./registry.js";
import { finishRole, roleForRun } from "./teamWork.js";

export const MAX_ATTEMPTS = 3;
export const RETENTION_DAYS = 180;
export const MAX_ACTIVE_PER_USER = 3;
export const LEASE_MS = 45000;
const HEARTBEAT_MS = 10000;

const inFlight = new Set(); // promises of the runs scheduled on this server
const scheduled = new Set(); // ids still waiting to start here, so the sweep doesn't add them again
const running = new Map(); // run id -> AbortController of its current attempt here
const waiting = []; // runs held back until one of the parallel slots is free
let slots = 0;
let stopping = false;

const event = (type, detail = "") => ({ $push: { events: { at: new Date(), type, detail: String(detail).slice(0, 200) } } });

const stopped = (code, message) => Object.assign(new Error(message), { code });
const lease = () => new Date(Date.now() + LEASE_MS);

/** Runs `work(signal)` until it ends or the signal is aborted, whichever comes first; aborts it after `ms`. */
const stoppable = (work, controller, ms) => {
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(stopped("timeout", "The agent took too long and was stopped.")), ms);
  const abort = new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const result = Promise.resolve().then(() => work(signal));
  result.catch(() => {}); // an aborted agent often fails a moment later: nobody is waiting for it any more
  return Promise.race([result, abort]).finally(() => clearTimeout(timer));
};

/** Refuses a fourth run at once. Two approvals in the same instant may both pass: it protects the server, not money. */
const checkActiveLimit = async (userId) => {
  const active = await AgentRun.countDocuments({ owner: userId, status: { $in: ["queued", "running"] } });
  if (active >= MAX_ACTIVE_PER_USER) throw createError(429, "Three of your runs are already in progress. Wait for one to finish, or cancel it.");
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
    role: r.role || null,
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
export const createRun = async ({ userId, code, input = {}, projectId = null, forRole = null, idempotencyKey = null, maxSpendDZD = 0 }) => {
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
  // Working for a role gives the agent nothing more to read: it only says where the result belongs
  const role = forRole ? await roleForRun(userId, agent.code, forRole) : null;
  if (role && projectId && projectId !== forRole.projectId) throw createError(400, "Choose the project this role belongs to.");
  const parsed = agent.input.safeParse(source);
  if (!parsed.success) throw createError(400, parsed.error.issues[0]?.message || "Check the input.");
  if (agent.cost.amountDZD > maxSpendDZD) throw createError(400, "This run costs more than the spending cap you set.");
  try {
    return await AgentRun.create({
      owner: userId,
      agent: agent.code,
      version: agent.version,
      project: projectId || forRole?.projectId || null,
      role: role ? String(role._id) : null,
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
    { $set: { status: "running", startedAt: new Date(), leaseUntil: lease(), error: null }, $inc: { attempts: 1 }, ...event("started") },
    { returnDocument: "after" }
  );
  if (!run) return null;
  const agent = getAgent(run.agent);
  // A second worker may have recovered and retried this run while the old worker was still alive.
  const activeAttempt = { _id: run._id, status: "running", attempts: run.attempts };
  const controller = new AbortController();
  running.set(String(run._id), controller);
  // Keeps the lease, and notices a cancel or a recovery made through another server
  const heartbeat = setInterval(async () => {
    try {
      const { matchedCount } = await AgentRun.updateOne(activeAttempt, { $set: { leaseUntil: lease() } });
      if (!matchedCount) controller.abort(stopped("superseded", "The run was stopped elsewhere."));
    } catch (err) {
      console.warn("[agents] lease", String(run._id), err?.message); // the next beat tries again
    }
  }, HEARTBEAT_MS);
  try {
    if (!agent || agent.version !== run.version) throw Object.assign(new Error("This agent version is no longer available."), { code: "unavailable" });
    const costDZD = agent.cost.amountDZD;
    if (!Number.isSafeInteger(costDZD) || costDZD < 0 || costDZD > run.maxSpendDZD) {
      throw Object.assign(new Error("The current price is invalid or exceeds your spending cap."), { code: "unavailable" });
    }
    // the agent gets a copy of the validated input and the signal that stops it, nothing else
    const result = await stoppable((signal) => agent.run(structuredClone(run.input), { signal }), controller, agent.timeoutMs);
    const done = await AgentRun.findOneAndUpdate(
      activeAttempt,
      { $set: { status: "awaiting_review", output: result.output, engine: result.engine, costDZD, finishedAt: new Date() }, ...event("output_ready", result.engine) },
      { returnDocument: "after" }
    );
    return done; // null when the run was cancelled meanwhile: the late result is dropped
  } catch (err) {
    if (err?.code === "shutdown") {
      return AgentRun.findOneAndUpdate(
        activeAttempt,
        { $set: { status: "queued" }, $inc: { attempts: -1 }, $unset: { startedAt: 1, leaseUntil: 1 }, ...event("handed_over") },
        { returnDocument: "after" }
      );
    }
    const message = err?.code === "timeout" || err?.code === "unavailable" ? err.message : "The agent could not finish this run.";
    return AgentRun.findOneAndUpdate(
      activeAttempt,
      { $set: { status: "failed", error: message, finishedAt: new Date() }, ...event("failed", err?.code || "error") },
      { returnDocument: "after" }
    );
  } finally {
    clearInterval(heartbeat);
    if (running.get(String(run._id)) === controller) running.delete(String(run._id));
  }
};

/** Waits for one of the parallel slots, so a burst of approvals can't take the whole server. */
const takeSlot = () => {
  if (slots < env.AGENTS_PARALLEL) {
    slots += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
};
const freeSlot = () => {
  const next = waiting.shift();
  if (next) next(); // the slot passes on directly
  else slots -= 1;
};

const schedule = (runId) => {
  const id = String(runId);
  if (stopping || scheduled.has(id)) return;
  scheduled.add(id);
  const work = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    await takeSlot();
    scheduled.delete(id);
    try {
      if (!stopping) await execute(runId); // otherwise it stays queued for the next server
    } catch (err) {
      console.warn("[agents] run", id, err?.message);
    } finally {
      freeSlot();
    }
  };
  const job = work().finally(() => inFlight.delete(job));
  inFlight.add(job);
};

/** Waits for the runs started so far (tests, graceful shutdown). */
export const drain = () => Promise.all([...inFlight]);

/** On shutdown: stops what runs here and puts it back in the queue for the next server. */
export const handOverRuns = async () => {
  stopping = true;
  for (const controller of running.values()) controller.abort(stopped("shutdown", "The server is restarting."));
  await drain();
};

export const approveRun = async (id, userId) => {
  await checkActiveLimit(userId);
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
  running.get(String(run._id))?.abort(stopped("cancelled", "The run was cancelled.")); // stops the work now, not at its end
  return run;
};

export const reviewRun = async (id, userId, { decision, note = "" }) => {
  const status = decision === "accept" ? "completed" : "rejected";
  // An accepted result also finishes the role the agent holds, both or neither
  let tell = null;
  const run = await withTransaction(async (session) => {
    const reviewed = await AgentRun.findOneAndUpdate(
      { _id: id, owner: userId, status: "awaiting_review" },
      { $set: { status, review: { decision: decision === "accept" ? "accepted" : "rejected", note, at: new Date() } }, ...event(status) },
      { returnDocument: "after", session }
    );
    tell = reviewed?.role && decision === "accept" ? await finishRole(reviewed, session) : null;
    return reviewed;
  });
  if (!run) {
    await ownRun(id, userId);
    throw createError(409, "This run has no output waiting for review.");
  }
  await tell?.();
  return run;
};

export const retryRun = async (id, userId) => {
  await checkActiveLimit(userId);
  const run = await AgentRun.findOneAndUpdate(
    { _id: id, owner: userId, status: "failed", attempts: { $lt: MAX_ATTEMPTS } },
    { $set: { status: "queued", error: null }, $unset: { startedAt: 1, finishedAt: 1, leaseUntil: 1 }, ...event("retried") },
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
  // a team role finished with this result stays finished, without a link to nothing
  await Project.updateOne({ userId, "roles.agent.runId": String(id) }, { $set: { "roles.$.agent.runId": null } });
};

/**
 * At start and every minute: queued runs nobody started are started; a run whose server is gone (its
 * lease ran out) is marked failed and can be retried. A run still alive on another server is left alone.
 */
export const recoverRuns = async () => {
  if (!env.AGENTS_ENABLED) return 0;
  await AgentRun.updateMany(
    { status: "running", $or: [{ leaseUntil: null }, { leaseUntil: { $lt: new Date() } }] },
    { $set: { status: "failed", error: "The run was interrupted by a server restart.", finishedAt: new Date() }, $push: { events: { at: new Date(), type: "interrupted" } } }
  );
  const queued = await AgentRun.find({ status: "queued" }).select("_id");
  queued.forEach((r) => schedule(r._id));
  return queued.length;
};

/** Test hook: after a hand-over, takes new runs again (a real server exits instead). */
export const _resumeForTests = () => {
  stopping = false;
};

/** Test hook: lets a test swap an agent's run function (e.g. a slow or failing one). */
export const _setRunForTests = (code, fn, { timeoutMs } = {}) => {
  const agent = getAgent(code);
  const original = { run: agent.run, timeoutMs: agent.timeoutMs };
  agent.run = fn;
  if (timeoutMs) agent.timeoutMs = timeoutMs;
  return () => Object.assign(agent, original);
};

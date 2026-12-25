import mongoose from "mongoose";

// One execution of a platform agent for one user. The run is the durable record of everything the
// agent was allowed to do and did: the input it was given, the permissions the user granted, every
// state change, the output, and the user's review. Agents have no other way to act.
//
// States:  awaiting_approval -> queued -> running -> awaiting_review -> completed | rejected
//          any of the first three -> cancelled;  running -> failed (-> queued on retry)
export const RUN_STATES = ["awaiting_approval", "queued", "running", "awaiting_review", "completed", "rejected", "failed", "cancelled"];
export const ACTIVE_STATES = ["awaiting_approval", "queued", "running"];

const eventSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    // fixed codes written by the platform, never text produced by a model
    type: { type: String, required: true, maxlength: 40 },
    detail: { type: String, default: "", maxlength: 200 },
  },
  { _id: false }
);

const agentRunSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    agent: { type: String, required: true, maxlength: 60 },
    version: { type: String, required: true, maxlength: 20 },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", default: null, index: true },
    // the role of that project this run works for, when the agent holds one
    role: { type: String, default: null, maxlength: 40 },
    idempotencyKey: { type: String, default: null, maxlength: 80 },
    status: { type: String, enum: RUN_STATES, default: "awaiting_approval", index: true },
    input: { type: mongoose.Schema.Types.Mixed, required: true },
    // what the user allowed, copied from the agent version at creation (ids only)
    permissions: { type: [String], default: [] },
    // spending: the most the user accepts to pay for this run, and what it cost (DZD, whole dinars)
    maxSpendDZD: { type: Number, default: 0, min: 0 },
    costDZD: { type: Number, default: 0, min: 0 },
    // "ai:<provider>" or "rules": what actually produced the output
    engine: { type: String, default: null, maxlength: 60 },
    output: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null, maxlength: 300 },
    attempts: { type: Number, default: 0 },
    review: {
      decision: { type: String, enum: ["accepted", "rejected", null], default: null },
      note: { type: String, default: "", maxlength: 1000 },
      at: { type: Date, default: null },
    },
    approvedAt: Date,
    startedAt: Date,
    // renewed by the server executing the run; once past, that server is gone and the run can be recovered
    leaseUntil: Date,
    finishedAt: Date,
    events: { type: [eventSchema], default: [] },
    // data retention: runs and their contents are deleted automatically after this date
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

agentRunSchema.index({ owner: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
agentRunSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
agentRunSchema.index({ owner: 1, createdAt: -1 });

export default mongoose.model("AgentRun", agentRunSchema);

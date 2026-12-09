// Project workspace: tasks (with dependencies, deliverables and reviews), shared documents
// (versioned), scope changes, a risk register and an append-only activity log.
import mongoose from "mongoose";

const fileSchema = new mongoose.Schema(
  { fileName: String, fileType: String, url: String, size: Number },
  { _id: false }
);

// One submission of a task's work; reviewed by the client or the supervisor
const submissionSchema = new mongoose.Schema(
  {
    by: { type: String, required: true },
    note: { type: String, default: "" },
    files: { type: [fileSchema], default: [] },
    links: { type: [String], default: [] },
    at: { type: Date, default: Date.now },
    review: {
      decision: { type: String, enum: ["approved", "changes_requested", null], default: null },
      by: { type: String, default: null },
      note: { type: String, default: "" },
      at: { type: Date, default: null },
    },
  },
  { timestamps: false }
);

export const TASK_STATUS = ["todo", "in_progress", "review", "done", "blocked", "cancelled"];
export const PRIORITIES = ["low", "medium", "high"];

const taskSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 5000 },
    acceptanceCriteria: { type: [String], default: [] },
    assigneeId: { type: String, default: null, index: true },
    roleId: { type: String, default: null },
    // Optional link to a milestone: the task is part of what that milestone delivers
    contractId: { type: String, default: null },
    milestoneId: { type: String, default: null },
    dependsOn: { type: [String], default: [] },
    status: { type: String, enum: TASK_STATUS, default: "todo", index: true },
    blockedReason: { type: String, default: "" },
    priority: { type: String, enum: PRIORITIES, default: "medium" },
    dueDate: { type: Date, default: null },
    estimateHours: { type: Number, default: null },
    submissions: { type: [submissionSchema], default: [] },
    revisionCount: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
    completedAt: { type: Date, default: null },
    order: { type: Number, default: 0 },
    rev: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const versionSchema = new mongoose.Schema(
  { file: fileSchema, note: { type: String, default: "" }, by: String, at: { type: Date, default: Date.now } },
  { _id: true }
);

const documentSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    kind: { type: String, enum: ["brief", "spec", "design", "contract", "report", "deliverable", "other"], default: "other" },
    taskId: { type: String, default: null },
    versions: { type: [versionSchema], default: [] },
    createdBy: { type: String, required: true },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const scopeChangeSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 5000 },
    // Estimated impact; money changes still go through a contract amendment or a new hire
    costImpact: { type: Number, default: 0 },
    daysImpact: { type: Number, default: 0 },
    proposedBy: { type: String, required: true },
    // Optional team change applied when the client approves: drop a seat nobody holds
    action: {
      kind: { type: String, enum: ["remove_role", "remove_supervisor", null], default: null },
      roleId: { type: String, default: null },
      roleTitle: { type: String, default: "" },
    },
    status: { type: String, enum: ["proposed", "approved", "rejected", "withdrawn"], default: "proposed", index: true },
    supervisorAdvice: {
      by: { type: String, default: null },
      recommendation: { type: String, enum: ["approve", "reject", null], default: null },
      note: { type: String, default: "" },
      at: { type: Date, default: null },
    },
    decidedBy: { type: String, default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: "" },
  },
  { timestamps: true }
);

const riskSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 3000 },
    likelihood: { type: Number, min: 1, max: 5, default: 3 },
    impact: { type: Number, min: 1, max: 5, default: 3 },
    mitigation: { type: String, default: "", maxlength: 3000 },
    ownerId: { type: String, default: null },
    status: { type: String, enum: ["open", "mitigating", "closed"], default: "open" },
    taskId: { type: String, default: null },
    raisedBy: { type: String, required: true },
  },
  { timestamps: true }
);

const activitySchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    actorId: { type: String, default: null },
    type: { type: String, required: true },
    message: { type: String, required: true },
    ref: { kind: String, id: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
activitySchema.index({ projectId: 1, createdAt: -1 });
// Append-only: the activity log is evidence, so it can't be edited or deleted through the app
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany", "findOneAndDelete", "replaceOne"]) {
  activitySchema.pre(op, function block() {
    throw new Error("The activity log is append-only.");
  });
}

export const Task = mongoose.model("WorkspaceTask", taskSchema);
export const ProjectDocument = mongoose.model("ProjectDocument", documentSchema);
export const ScopeChange = mongoose.model("ScopeChange", scopeChangeSchema);
export const Risk = mongoose.model("Risk", riskSchema);
export const Activity = mongoose.model("Activity", activitySchema);

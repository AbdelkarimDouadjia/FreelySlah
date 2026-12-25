import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
  {
    fileName: String,
    fileType: String,
    url: String,
    size: Number,
    // Legacy: older projects stored raw bytes in Mongo. Never selected by default.
    fileData: { type: Buffer, select: false },
  },
  { _id: true }
);

// An agent holding a role (services/agents/seats.js). It works only through runs the client approves.
const agentSeatSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, maxlength: 60 },
    assignedAt: { type: Date, default: Date.now },
    // The role's share of the budget before, so it can be given back when a person takes the role
    budgetBefore: { type: Number, default: 0, min: 0 },
    // The result the client accepted for this role, and when
    runId: { type: String, default: null },
    doneAt: { type: Date, default: null },
  },
  { _id: false }
);

// One position in a team project: a skill set with its share of the budget, filled by one freelancer
// or, when it covers every skill asked for, by an agent.
const roleSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", maxlength: 2000 },
    skills: { type: [String], default: [] },
    budget: { type: Number, required: true, min: 0 },
    freelancerId: { type: String, default: null },
    orderId: { type: String, default: null },
    agent: { type: agentSeatSchema, default: null },
    // Roles that must finish before this one starts (finish-to-start), by role id
    dependsOn: { type: [String], default: [] },
  },
  { _id: true }
);

const ProjectSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true },
    category: { type: String, required: true, index: true },
    subCategory: { type: String, default: "" },
    skills: { type: [String], default: [] },
    budgetType: { type: String, required: true, enum: ["hourly", "fixed"] },
    hourlyRateFrom: Number,
    hourlyRateTo: Number,
    fixedPrice: Number,
    scopeDuration: String,
    scopeLevel: String,
    scopeHiring: String,
    location: { type: String, default: "" },
    // Schedule: work starts no earlier than startDate; every role must be finished by the deadline
    startDate: { type: Date, default: null },
    deadline: { type: Date, default: null },
    // Total budget the client is ready to spend (DZD). Hires can never exceed it.
    budget: { type: Number, default: null, min: 0 },
    // Bumped by every hire inside a transaction, so concurrent hires on one project run one at a time
    hireSeq: { type: Number, default: 0, select: false },
    // Team project: several freelancers, one per role, coordinated in a group chat
    isTeam: { type: Boolean, default: false },
    roles: { type: [roleSchema], default: [] },
    // Third party: an experienced supervisor managing the project for a % of the budget
    supervisor: {
      enabled: { type: Boolean, default: false },
      feePercent: { type: Number, default: 10, min: 1, max: 30 },
      // only supervisors with a verified qualification may be invited, apply or be hired
      requireVerified: { type: Boolean, default: false },
      userId: { type: String, default: null },
      orderId: { type: String, default: null },
    },
    // Freelancers the platform matched and notified, and those the client invited
    matchedFreelancers: { type: [String], default: [] },
    invited: { type: [String], default: [] },
    attachments: [attachmentSchema],
    status: {
      type: String,
      enum: ["open", "in_progress", "completed", "closed", "cancelled"],
      default: "open",
      index: true,
    },
    hiredFreelancerId: { type: String, default: null },
    // The client's final sign-off in the workspace (all tasks done); payments stay per order
    acceptance: {
      at: { type: Date, default: null },
      by: { type: String, default: null },
      note: { type: String, default: "" },
      tasks: { type: Number, default: 0 },
    },
    // Bumped by every change to the project's work (tasks, scope, amendments); acceptance
    // checks it didn't move, so a task created during acceptance can't slip through
    workRev: { type: Number, default: 0 },
    proposalsCount: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ProjectSchema.virtual("supervisorFee").get(function supervisorFee() {
  if (!this.supervisor?.enabled || !this.budget) return 0;
  return Math.round((this.budget * this.supervisor.feePercent) / 100);
});
ProjectSchema.set("toJSON", { virtuals: true });
ProjectSchema.set("toObject", { virtuals: true });

ProjectSchema.index({ title: "text", description: "text", skills: "text" });

/** Projects anyone can still answer: open ones, and running ones with a role or the supervisor seat to fill. */
export const RECRUITING = {
  $or: [
    { status: "open" },
    { status: "in_progress", isTeam: true, roles: { $elemMatch: { freelancerId: null, agent: null } } },
    { status: "in_progress", "supervisor.enabled": true, "supervisor.userId": null },
    { status: "in_progress", isTeam: { $ne: true }, hiredFreelancerId: null },
  ],
};

const Project = mongoose.model("Project", ProjectSchema);
export default Project;

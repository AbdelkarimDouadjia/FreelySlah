import mongoose from "mongoose";

const ProposalSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    buyerId: { type: String, required: true, index: true },
    // "work": do (part of) the job; "supervisor": manage the project as the third party
    kind: { type: String, enum: ["work", "supervisor"], default: "work" },
    // Team projects: the role this proposal applies for
    roleId: { type: String, default: null },
    // Set by the hired supervisor to advise the client
    recommendation: {
      by: { type: String, default: null },
      note: { type: String, default: "" },
      at: Date,
      // Prior relationships between the supervisor and this freelancer, found automatically,
      // and the supervisor's own declaration about them (required when any were found)
      relationships: { type: [String], default: [] },
      declaration: { type: String, default: "" },
    },
    // A supervisor applicant's conflict-of-interest declaration, shown to the client
    conflictDeclaration: { type: String, default: "", maxlength: 1000 },
    coverLetter: { type: String, required: true, maxlength: 5000 },
    // For hourly projects: rate per hour. For fixed projects: total bid.
    hourlyPrice: { type: Number, required: true, min: 0 },
    estimatedHours: { type: Number, default: 1, min: 0 },
    totalPrice: { type: Number, default: 0 },
    // The freelancer's own schedule for this job (self-declared): when they can start, how many
    // calendar days they need, and how many hours a week they will put in
    plan: {
      startDate: { type: Date, default: null },
      durationDays: { type: Number, default: null, min: 1, max: 730 },
      weeklyHours: { type: Number, default: null, min: 1, max: 80 },
    },
    // The schedule the client chose for this proposal in team options. When it differs from what the
    // freelancer offered (a later start, more days, other weekly hours) the freelancer must agree to it
    // before the hire; the hire then reserves exactly these dates and hours.
    schedule: {
      status: { type: String, enum: ["none", "proposed", "agreed", "declined"], default: "none" },
      start: { type: Date, default: null },
      end: { type: Date, default: null }, // exclusive: the day after the last working day
      weeklyHours: { type: Number, default: null },
      durationDays: { type: Number, default: null },
      asOffered: { type: Boolean, default: false },
      changes: { type: [String], default: [] },
      rev: { type: Number, default: 0 },
      proposedAt: { type: Date, default: null },
      respondedAt: { type: Date, default: null },
    },
    // Bumped by every hire attempt and schedule answer, so those conflict instead of interleaving
    termsSeq: { type: Number, default: 0 },
    attachments: [{ fileName: String, fileType: String, url: String, size: Number }],
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected", "withdrawn"],
      default: "pending",
      index: true,
    },
    orderId: { type: String, default: null },
  },
  { timestamps: true }
);

// A freelancer can apply once per role (or once as supervisor) on the same project
ProposalSchema.index({ projectId: 1, sellerId: 1, kind: 1, roleId: 1 }, { unique: true });

const Proposal = mongoose.model("Proposal", ProposalSchema);
export default Proposal;

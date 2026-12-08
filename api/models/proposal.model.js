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
    },
    coverLetter: { type: String, required: true, maxlength: 5000 },
    // For hourly projects: rate per hour. For fixed projects: total bid.
    hourlyPrice: { type: Number, required: true, min: 0 },
    estimatedHours: { type: Number, default: 1, min: 0 },
    totalPrice: { type: Number, default: 0 },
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

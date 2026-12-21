import mongoose from "mongoose";

export const REPORT_TARGETS = ["user", "gig", "product", "project", "review", "message"];
export const REPORT_REASONS = [
  "spam",
  "scam_or_fraud",
  "inappropriate",
  "harassment",
  "fake_review",
  "prohibited_item",
  "intellectual_property",
  "off_platform_payment",
  "other",
];
export const REPORT_STATUSES = ["open", "actioned", "dismissed"];

/** A user's report about content or another user, handled by moderators. */
const reportSchema = new mongoose.Schema(
  {
    reporterId: { type: String, required: true, index: true },
    targetType: { type: String, enum: REPORT_TARGETS, required: true },
    targetId: { type: String, required: true },
    targetOwnerId: String, // who is reported (owner of the content)
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 1000, default: "" },
    status: { type: String, enum: REPORT_STATUSES, default: "open", index: true },
    action: { type: String, default: "" }, // what the moderator did
    resolution: { type: String, maxlength: 1000, default: "" },
    handledBy: String,
    handledAt: Date,
  },
  { timestamps: true }
);
reportSchema.index({ targetType: 1, targetId: 1, status: 1 });
// One open report per reporter and target
reportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { status: "open" } }
);

export default mongoose.model("Report", reportSchema);

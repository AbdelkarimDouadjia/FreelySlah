import mongoose from "mongoose";

/**
 * Append-only record of every change an administrator makes (refunds, payouts,
 * suspensions, content moderation…). The application never updates or deletes
 * these documents; the hooks below refuse it.
 */
const adminAuditSchema = new mongoose.Schema(
  {
    actorId: { type: String, required: true, index: true },
    actorEmail: String,
    action: { type: String, required: true, index: true }, // e.g. "PUT /api/admin/withdrawals/:id"
    targetType: String,
    targetId: { type: String, index: true },
    params: Object,
    body: Object, // secrets removed, long values cut
    status: Number,
    ip: String,
    userAgent: String,
    mfa: Boolean,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
adminAuditSchema.index({ createdAt: -1 });

const refuse = function refuse(next) {
  next(new Error("The admin audit log is append-only."));
};
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete", "findOneAndReplace"]) {
  adminAuditSchema.pre(op, refuse);
}

export default mongoose.model("AdminAudit", adminAuditSchema);

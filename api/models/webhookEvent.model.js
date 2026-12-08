import mongoose from "mongoose";

// Every provider webhook we accepted, so a replayed or duplicated event is processed only once.
const WebhookEventSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    type: String,
    paymentId: String,
    outcome: String,
    // processing (leased until lockedUntil) → processed, or failed (the provider's retry runs it again).
    // A crash leaves "processing" with an expired lease, which the next retry takes over.
    status: { type: String, enum: ["processing", "processed", "failed"], default: "processing", index: true },
    lockedUntil: Date,
    attempts: { type: Number, default: 1 },
    lastError: String,
  },
  { timestamps: true }
);
WebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export default mongoose.model("WebhookEvent", WebhookEventSchema);

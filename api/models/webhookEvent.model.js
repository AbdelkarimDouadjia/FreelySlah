import mongoose from "mongoose";

// Every provider webhook we accepted, so a replayed or duplicated event is processed only once.
const WebhookEventSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    type: String,
    paymentId: String,
    outcome: String,
  },
  { timestamps: true }
);
WebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export default mongoose.model("WebhookEvent", WebhookEventSchema);

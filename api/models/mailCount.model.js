import mongoose from "mongoose";

// How many notification emails left each day. Kept apart from the notifications, which people can delete.
const MailCountSchema = new mongoose.Schema({
  _id: String, // the day, "2026-12-24" (UTC)
  sent: { type: Number, default: 0 },
  day: { type: Date, required: true },
});
MailCountSchema.index({ day: 1 }, { expireAfterSeconds: 30 * 86400 });

export default mongoose.model("MailCount", MailCountSchema);

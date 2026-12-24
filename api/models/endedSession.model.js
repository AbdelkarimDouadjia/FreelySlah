import mongoose from "mongoose";

/** Sessions ended by signing out: a copy of their cookie must not work any more. Kept until none could still be valid. */
const EndedSessionSchema = new mongoose.Schema({ _id: String, until: { type: Date, required: true } }, { versionKey: false });
EndedSessionSchema.index({ until: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("EndedSession", EndedSessionSchema);

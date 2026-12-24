import mongoose from "mongoose";

/** Things done at most once per period, whichever server or request asks first (see claimOnce). */
const OnceSchema = new mongoose.Schema({ _id: String, at: { type: Date, required: true } }, { versionKey: false });
OnceSchema.index({ at: 1 }, { expireAfterSeconds: 7 * 86400 });

const Once = mongoose.model("Once", OnceSchema);

/** True for one caller per `everyMs`: the others find the name already taken. `everyMs` is under 7 days. */
export const claimOnce = async (name, everyMs, now = new Date()) => {
  try {
    await Once.updateOne({ _id: name, at: { $lte: new Date(+now - everyMs) } }, { $set: { at: now } }, { upsert: true });
    return true;
  } catch (err) {
    if (err.code === 11000) return false; // it exists and is recent: the upsert could not insert a second one
    throw err;
  }
};

export default Once;

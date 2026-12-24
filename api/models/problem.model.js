import mongoose from "mongoose";

/**
 * Something that broke for a visitor: a page that crashed, or a request the server failed (5xx).
 * One document per kind of error (its _id is the error's fingerprint), counted each time it happens.
 * Nothing says who met it. Forgotten 30 days after the last time.
 */
const ProblemSchema = new mongoose.Schema(
  {
    _id: String,
    kind: { type: String, enum: ["page", "server"], required: true },
    place: { type: String, default: "" }, // "/orders/:id" or "GET /api/orders/:id"
    message: { type: String, default: "" },
    stack: { type: String, default: "" },
    browser: { type: String, default: "" },
    version: { type: String, default: "" }, // of the server, the last time it happened
    count: { type: Number, default: 0 },
    firstAt: { type: Date, required: true },
    lastAt: { type: Date, required: true },
    fixedAt: { type: Date, default: null }, // cleared when it happens again
  },
  { versionKey: false }
);
ProblemSchema.index({ fixedAt: 1, lastAt: -1 });
ProblemSchema.index({ lastAt: 1 }, { expireAfterSeconds: 30 * 86400 });

export default mongoose.model("Problem", ProblemSchema);

import mongoose from "mongoose";

// A status report from the project supervisor to the client.
const SupervisorReportSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    supervisorId: { type: String, required: true, index: true },
    health: { type: String, enum: ["on_track", "at_risk", "off_track"], required: true },
    progressPercent: { type: Number, min: 0, max: 100, default: 0 },
    summary: { type: String, required: true, maxlength: 5000 },
    done: { type: String, default: "", maxlength: 3000 },
    next: { type: String, default: "", maxlength: 3000 },
    blockers: { type: String, default: "", maxlength: 3000 },
    recommendations: { type: String, default: "", maxlength: 3000 },
    acknowledgedAt: { type: Date, default: null },
    clientNote: { type: String, default: "", maxlength: 2000 },
  },
  { timestamps: true }
);

export default mongoose.model("SupervisorReport", SupervisorReportSchema);

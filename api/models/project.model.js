import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
  {
    fileName: String,
    fileType: String,
    url: String,
    size: Number,
    // Legacy: older projects stored raw bytes in Mongo. Never selected by default.
    fileData: { type: Buffer, select: false },
  },
  { _id: true }
);

const ProjectSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true },
    category: { type: String, required: true, index: true },
    subCategory: { type: String, default: "" },
    skills: { type: [String], default: [] },
    budgetType: { type: String, required: true, enum: ["hourly", "fixed"] },
    hourlyRateFrom: Number,
    hourlyRateTo: Number,
    fixedPrice: Number,
    scopeDuration: String,
    scopeLevel: String,
    scopeHiring: String,
    location: { type: String, default: "" },
    attachments: [attachmentSchema],
    status: {
      type: String,
      enum: ["open", "in_progress", "completed", "closed", "cancelled"],
      default: "open",
      index: true,
    },
    hiredFreelancerId: { type: String, default: null },
    proposalsCount: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ProjectSchema.index({ title: "text", description: "text", skills: "text" });

const Project = mongoose.model("Project", ProjectSchema);
export default Project;

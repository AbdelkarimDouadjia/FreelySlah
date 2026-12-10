// An upload the malware scanner flagged. Its bytes are kept outside the served storage
// (PRIVATE_UPLOAD_DIR/_quarantine/malware/), never reachable through /api/files or /uploads,
// so an admin can look into it (false positive, repeat offender) and then erase it.
import mongoose from "mongoose";

const quarantinedFileSchema = new mongoose.Schema(
  {
    ownerId: { type: String, default: "", index: true },
    folder: { type: String, required: true },
    fileName: { type: String, required: true },
    fileType: { type: String, default: "" },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    signature: { type: String, required: true },
    engine: { type: String, default: "clamav" },
    // "upload": refused at upload time; "rescan": found later by scripts/scanFiles.js
    source: { type: String, enum: ["upload", "rescan"], default: "upload" },
    // what it was before (rescan only): the private record, or the public path
    storedFileId: { type: String, default: "" },
    publicPath: { type: String, default: "" },
    // path relative to PRIVATE_UPLOAD_DIR
    key: { type: String, required: true },
    erasedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("QuarantinedFile", quarantinedFileSchema);

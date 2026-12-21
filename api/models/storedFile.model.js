// A private upload: where its bytes live, who uploaded it and what it is attached to.
// Public assets (avatars, service and product images…) have no record: they are served
// as static files. Private files are only served by /api/files/:id after an access check
// (see services/fileAccess.js).
import mongoose from "mongoose";

export const BINDING_KINDS = ["message", "order", "proposal", "workspace", "credential", "project"];

const storedFileSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    folder: { type: String, required: true },
    fileName: { type: String, required: true },
    fileType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    // "disk": key is a path relative to PRIVATE_UPLOAD_DIR; "cloudinary": key is the public_id
    // of an `authenticated` asset, never reachable without a signed URL.
    backend: { type: String, enum: ["disk", "cloudinary"], required: true },
    key: { type: String, required: true },
    resourceType: { type: String, default: "raw" },
    format: { type: String, default: "" },
    // What the file was attached to. Access is granted through these bindings (plus the
    // owner and admins); an unattached upload is only visible to its owner.
    bindings: {
      type: [{ _id: false, kind: { type: String, enum: BINDING_KINDS, required: true }, id: { type: String, required: true } }],
      default: [],
    },
    // Set by the legacy migration: the public URL this file was moved from (makes reruns
    // reuse the record instead of copying the file again).
    legacyUrl: { type: String, default: undefined, index: { sparse: true } },
    // When the malware scanner passed the bytes (null: stored while scanning was off)
    scannedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    // Deleted while a backup was running: the bytes are erased by the next sweep
    pendingErase: { type: Boolean, default: false },
  },
  { timestamps: true }
);
storedFileSchema.index({ "bindings.kind": 1, "bindings.id": 1 });

export default mongoose.model("StoredFile", storedFileSchema);

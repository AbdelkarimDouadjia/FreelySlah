// Who uploaded a public photo, so it can be erased with the account. The photo itself is served
// as a static file, to anyone; private files have their own record (storedFile.model.js).
import mongoose from "mongoose";

const publicFileSchema = new mongoose.Schema(
  {
    ownerId: { type: String, required: true, index: true },
    folder: { type: String, required: true },
    backend: { type: String, enum: ["disk", "cloudinary"], required: true },
    // "disk": <folder>/<name>; "cloudinary": the public_id
    key: { type: String, required: true, index: true },
    resourceType: { type: String, default: "image" },
    // Its owner is gone: erased at once, or by the next sweep if that failed or a backup was running
    pendingErase: { type: Boolean, default: undefined, index: { sparse: true } },
  },
  { timestamps: true }
);

export default mongoose.model("PublicFile", publicFileSchema);

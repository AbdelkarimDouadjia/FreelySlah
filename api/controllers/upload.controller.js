import createError from "../utils/createError.js";
import { asyncHandler } from "../utils/helpers.js";
import { storeFile } from "../services/storage.js";

const FOLDERS = new Set(["avatars", "gigs", "products", "projects", "messages", "deliveries", "portfolio", "news", "stores", "misc"]);

// POST /uploads?folder=gigs   (multipart field "file" or "files")
export const uploadFiles = asyncHandler(async (req, res) => {
  const files = [...(req.files?.file || []), ...(req.files?.files || [])];
  if (!files.length) throw createError(400, "No file uploaded.");
  const folder = FOLDERS.has(req.query.folder) ? req.query.folder : "misc";
  const stored = await Promise.all(files.map((f) => storeFile(f, folder)));
  res.status(201).json({ files: stored, url: stored[0].url });
});

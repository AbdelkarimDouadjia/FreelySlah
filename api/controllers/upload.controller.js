import createError from "../utils/createError.js";
import { asyncHandler } from "../utils/helpers.js";
import { FOLDERS, isPrivateFolder, storeFile } from "../services/storage.js";

// POST /uploads?folder=gigs   (multipart field "file" or "files")
// Public folders return a public URL; private ones (messages, deliveries, proposals, workspace,
// credentials, misc) return /api/files/:id, readable only by the uploader until the file is
// attached to something, then by the people that thing is shared with.
export const uploadFiles = asyncHandler(async (req, res) => {
  const files = [...(req.files?.file || []), ...(req.files?.files || [])];
  if (!files.length) throw createError(400, "No file uploaded.");
  const folder = FOLDERS.has(req.query.folder) ? req.query.folder : "misc";
  const stored = [];
  for (const f of files) stored.push(await storeFile(f, folder, { ownerId: req.userId }));
  res.status(201).json({ files: stored, url: stored[0].url, private: isPrivateFolder(folder) });
});

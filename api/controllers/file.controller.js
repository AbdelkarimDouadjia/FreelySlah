// Private file downloads. Every request is checked against the file's current bindings
// (services/fileAccess.js); a signed link (?exp=&sig=) stands in for the session for a few minutes.
import createError from "../utils/createError.js";
import { asyncHandler, assertId } from "../utils/helpers.js";
import StoredFile from "../models/storedFile.model.js";
import AdminAudit from "../models/adminAudit.model.js";
import { openPrivate, privateUrl } from "../services/storage.js";
import { accessReason, linkable, signLink, verifyLink } from "../services/fileAccess.js";
import User from "../models/user.model.js";
import { INLINE_TYPES } from "../services/fileSignature.js";

// Same answer for "doesn't exist" and "not yours", so ids can't be probed.
const NOT_FOUND = () => createError(404, "File not found.");

const load = async (id) => {
  assertId(id, "File");
  const rec = await StoredFile.findOne({ _id: id, deletedAt: null });
  if (!rec) throw NOT_FOUND();
  return rec;
};

const authorize = async (rec, req) => {
  const reason = await accessReason(rec, req);
  if (!reason) throw req.userId ? NOT_FOUND() : createError(401, "Log in to open this file.");
  if (reason === "admin") {
    await AdminAudit.create({
      actorId: req.userId,
      action: "GET /api/files/:id",
      targetType: "file",
      targetId: String(rec._id),
      params: { folder: rec.folder, ownerId: rec.ownerId },
      status: 200,
      ip: req.ip,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
      mfa: !!req.auth?.mfa,
    }).catch(() => {});
  }
  return reason;
};

const contentDisposition = (rec, inline) => {
  const ascii = rec.fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(rec.fileName)}`;
};

// GET /files/:id   (session cookie, or ?exp=&sig= from /files/:id/link)
export const downloadFile = asyncHandler(async (req, res) => {
  const rec = await load(req.params.id);
  if (req.query.sig !== undefined || req.query.exp !== undefined) {
    // a link stands for its issuer: their access is checked now, exactly as for their session
    const issuer = linkable(rec) ? await verifyLink(String(rec._id), req.query) : null;
    if (!issuer) throw createError(403, "This download link has expired. Open the file again.");
    await authorize(rec, { ...issuer, ip: req.ip, headers: req.headers }).catch(() => {
      throw createError(403, "This download link has expired. Open the file again.");
    });
  } else {
    await authorize(rec, req);
  }

  const target = await openPrivate(rec);
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    "Cross-Origin-Resource-Policy": "same-site",
    "Referrer-Policy": "no-referrer",
  });
  if (target.redirect) return res.redirect(302, target.redirect);
  const inline = INLINE_TYPES.has(rec.fileType) || (rec.fileType === "application/pdf" && req.query.inline === "1");
  res.set({ "Content-Type": rec.fileType, "Content-Length": String(rec.size), "Content-Disposition": contentDisposition(rec, inline) });
  target.stream.on("error", () => res.destroy());
  target.stream.pipe(res);
});

// GET /files/:id/link → { url, expiresAt }: a short-lived link for this one file
export const fileLink = asyncHandler(async (req, res) => {
  const rec = await load(req.params.id);
  await authorize(rec, req);
  if (!linkable(rec)) throw createError(400, "Identity and qualification documents open only in your session; no link can be shared.");
  const me = await User.findById(req.userId).select("tokenVersion").lean();
  const { exp, u, m, sig } = signLink(String(rec._id), { userId: req.userId, tokenVersion: me?.tokenVersion || 0, mfa: !!req.auth?.mfa });
  res.json({ url: `${privateUrl(rec._id)}?exp=${exp}&u=${u}&m=${m}&sig=${sig}`, expiresAt: new Date(exp * 1000) });
});

// GET /files/:id/meta → name, type, size (same access rule)
export const fileMeta = asyncHandler(async (req, res) => {
  const rec = await load(req.params.id);
  await authorize(rec, req);
  res.json({ _id: rec._id, fileName: rec.fileName, fileType: rec.fileType, size: rec.size, createdAt: rec.createdAt });
});

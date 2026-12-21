// Professional credentials: a professional declares a licence, approval, certificate, diploma or
// trade registration; an admin checks it against the document or the issuer and marks it
// verified or rejected. Verified ones show as a badge on the trades they cover.
//
// The platform records what was checked and by whom; it does not decide which trades legally
// require which document (see docs/LOCAL_PROFESSIONS.md).
import { z } from "zod";
import StoredFile from "../models/storedFile.model.js";
import { claimFiles } from "../services/fileAccess.js";
import { deletePrivate, privateFileId } from "../services/storage.js";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, paginate, validate } from "../utils/helpers.js";
import { CATEGORIES } from "../config/catalog.js";
import { notify, notifyAdmins } from "../services/notify.js";

const SUBCATEGORIES = new Set(Object.values(CATEGORIES).flat());
const MAX_CREDENTIALS = 10;

const declareSchema = z.object({
  kind: z.enum(["licence", "approval", "certificate", "diploma", "registration"]),
  title: z.string().trim().min(3, "Name the credential (3+ characters)").max(120),
  issuer: z.string().trim().min(2, "Who issued it?").max(120),
  number: z.string().trim().max(60).optional().default(""),
  year: z.coerce.number().int().min(1950).max(new Date().getFullYear()).optional(),
  documentUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => !u || privateFileId(u), "Upload the document here; links to other sites aren't accepted.")
    .optional()
    .default(""),
  trades: z
    .array(z.string())
    .max(5)
    .optional()
    .default([])
    .refine((a) => a.every((s) => SUBCATEGORIES.has(s)), "Unknown trade."),
  supervision: z.boolean().optional().default(false),
  validUntil: z.coerce.date().optional().nullable().default(null),
});

/** What other people may see: verified credentials, without number or document. */
export const publicCredentials = (list = []) =>
  list
    .filter((c) => c.status === "verified")
    .map((c) => ({
      _id: c._id,
      kind: c.kind,
      title: c.title,
      issuer: c.issuer,
      year: c.year,
      trades: c.trades,
      supervision: Boolean(c.supervision),
      validUntil: c.validUntil || null,
      verifiedAt: c.reviewedAt,
    }));

const verifiedTradesOf = (list = []) => [...new Set(list.filter((c) => c.status === "verified").flatMap((c) => c.trades || []))];

const supervisionOf = (list = []) =>
  list
    .filter((c) => c.status === "verified" && c.supervision)
    .map((c) => ({ credentialId: String(c._id), kind: c.kind, title: c.title, issuer: c.issuer, year: c.year, validUntil: c.validUntil || null, verifiedAt: c.reviewedAt }));

/** Keep the public summaries in step with the credentials (after any change to them). */
const refreshVerified = (user) => {
  user.verifiedTrades = verifiedTradesOf(user.credentials);
  user.supervisorQualifications = supervisionOf(user.credentials);
};

const loadWithCredentials = async (id) => {
  const user = await User.findById(id).select("+credentials verifiedTrades supervisorQualifications fname lname username");
  if (!user) throw createError(404, "User not found");
  if (!user.credentials) user.credentials = [];
  return user;
};

// GET /users/me/credentials
export const myCredentials = asyncHandler(async (req, res) => {
  const user = await loadWithCredentials(req.userId);
  res.json(user.credentials);
});

// POST /users/me/credentials
export const declareCredential = asyncHandler(async (req, res) => {
  const data = validate(declareSchema, req.body);
  const user = await loadWithCredentials(req.userId);
  if (user.credentials.length >= MAX_CREDENTIALS) throw createError(400, `You can declare up to ${MAX_CREDENTIALS} credentials.`);
  if (data.validUntil && data.validUntil <= new Date()) throw createError(400, "This credential has already expired.");
  // The document must be a private upload of this user; it stays visible to them and admins only
  if (data.documentUrl) await claimFiles([{ url: data.documentUrl }], req.userId, { kind: "credential", id: req.userId });
  user.credentials.push({ ...data, status: "pending" });
  await user.save();
  await notifyAdmins({ type: "system", title: "Credential to check", message: `${data.title} (${data.issuer})`, link: "/admin?tab=credentials" });
  res.status(201).json(user.credentials);
});

// DELETE /users/me/credentials/:cid
export const removeCredential = asyncHandler(async (req, res) => {
  assertId(req.params.cid, "Credential");
  const user = await loadWithCredentials(req.userId);
  const c = user.credentials.id(req.params.cid);
  if (!c) throw createError(404, "Credential not found");
  const fileId = privateFileId(c.documentUrl);
  c.deleteOne();
  if (fileId) {
    const rec = await StoredFile.findOne({ _id: fileId, ownerId: req.userId, deletedAt: null });
    if (rec) await deletePrivate(rec);
  }
  refreshVerified(user);
  await user.save();
  res.json(user.credentials);
});

// GET /admin/credentials?status=pending
export const listCredentials = asyncHandler(async (req, res) => {
  const status = ["pending", "verified", "rejected"].includes(req.query.status) ? req.query.status : "pending";
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  const rows = await User.aggregate([
    { $match: { "credentials.status": status, deletedAt: null } },
    { $unwind: "$credentials" },
    { $match: { "credentials.status": status } },
    { $sort: { "credentials.createdAt": 1 } },
    { $skip: skip },
    { $limit: limit },
    {
      $project: {
        _id: "$credentials._id",
        userId: "$_id",
        user: { fname: "$fname", lname: "$lname", username: "$username", email: "$email", state: "$state", isIdVerified: "$isIdVerified" },
        credential: "$credentials",
      },
    },
  ]);
  res.json(rows);
});

const reviewSchema = z.object({
  status: z.enum(["verified", "rejected"]),
  note: z.string().trim().max(500).optional().default(""),
});

// PUT /admin/credentials/:userId/:cid
export const reviewCredential = asyncHandler(async (req, res) => {
  assertId(req.params.userId, "User");
  assertId(req.params.cid, "Credential");
  const data = validate(reviewSchema, req.body);
  if (data.status === "rejected" && !data.note) throw createError(400, "Say why it was rejected, so the professional can fix it.");
  const user = await loadWithCredentials(req.params.userId);
  const c = user.credentials.id(req.params.cid);
  if (!c) throw createError(404, "Credential not found");
  if (req.params.userId === req.userId) throw createError(400, "You can't review your own credential.");
  c.status = data.status;
  c.note = data.note;
  c.reviewedBy = req.userId;
  c.reviewedAt = new Date();
  refreshVerified(user);
  await user.save();
  await notify(user._id, {
    type: "system",
    title: data.status === "verified" ? "Credential verified" : "Credential not accepted",
    message: data.status === "verified" ? `${c.title} now shows as verified on your profile.` : `${c.title}: ${data.note}`,
    link: "/settings/credentials",
  });
  res.json(c);
});

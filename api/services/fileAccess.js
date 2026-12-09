// Who may read a private file, decided at download time from the current state of what it is
// attached to. A freelancer removed from a project loses access to the project's files the
// moment they stop being a member; a random-looking URL grants nothing by itself.
//
//   owner (the uploader) ............ always
//   admin (with MFA when required) .. always, and every read is written to the admin audit log
//   message ......................... participants of the conversation
//   order ........................... buyer, seller and the project's supervisor
//   proposal ........................ its author, the project's client and supervisor
//   workspace ....................... the project's current client, supervisor and hired freelancers
//   credential ...................... nobody else (owner and admins only)
import crypto from "node:crypto";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import StoredFile from "../models/storedFile.model.js";
import Message from "../models/message.model.js";
import Conversation from "../models/conversation.model.js";
import Order from "../models/order.model.js";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import { privateFileId } from "./storage.js";
import { workspaceRole } from "./workspace.js";

const supervisorOf = (project) => project?.supervisor?.userId || null;

const RULES = {
  async message(id, userId) {
    const msg = await Message.findById(id).select("conversationId").lean().catch(() => null);
    if (!msg) return false;
    const conv = await Conversation.findOne({ id: msg.conversationId }).select("participants").lean();
    return !!conv?.participants?.includes(userId);
  },
  async order(id, userId) {
    const order = await Order.findById(id).select("buyerId sellerId projectId").lean().catch(() => null);
    if (!order) return false;
    if (order.buyerId === userId || order.sellerId === userId) return true;
    if (!order.projectId) return false;
    const project = await Project.findById(order.projectId).select("supervisor").lean().catch(() => null);
    return supervisorOf(project) === userId;
  },
  async proposal(id, userId) {
    const p = await Proposal.findById(id).select("sellerId projectId").lean().catch(() => null);
    if (!p) return false;
    if (p.sellerId === userId) return true;
    const project = await Project.findById(p.projectId).select("userId supervisor").lean().catch(() => null);
    return !!project && (String(project.userId) === userId || supervisorOf(project) === userId);
  },
  async workspace(id, userId) {
    const project = await Project.findById(id).select("userId supervisor hiredFreelancerId roles").lean().catch(() => null);
    const role = workspaceRole(project, userId, false);
    return role === "client" || role === "supervisor" || role === "member";
  },
  async credential() {
    return false;
  },
};

/** Admins pass only with a two-factor session when that is required, as for every admin route. */
const adminAllowed = (req) => !!req.isAdmin && (!env.ADMIN_MFA_REQUIRED || !!req.auth?.mfa);

/** "owner" | "admin" | "binding" when the caller may read the file, otherwise null. */
export const accessReason = async (rec, req) => {
  if (!req.userId) return null;
  if (rec.ownerId === req.userId) return "owner";
  for (const b of rec.bindings || []) {
    if (await RULES[b.kind]?.(b.id, req.userId)) return "binding";
  }
  if (adminAllowed(req)) return "admin";
  return null;
};

// ---- Signed links: a short-lived URL for one file, for a viewer that can't send the cookie ----

const signingKey = () => crypto.createHash("sha256").update(`file-links:${env.JWT_KEY}`).digest();
const mac = (id, exp) => crypto.createHmac("sha256", signingKey()).update(`${id}.${exp}`).digest("base64url");

export const signLink = (id, ttlSec = env.FILE_LINK_TTL_SEC) => {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return { exp, sig: mac(String(id), exp) };
};

/** True for an untampered, unexpired signature over this file id. */
export const verifyLink = (id, exp, sig) => {
  const e = Number(exp);
  if (!Number.isInteger(e) || e < Math.floor(Date.now() / 1000) || typeof sig !== "string") return false;
  const want = Buffer.from(mac(String(id), e));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
};

// ---- Attaching uploads to the things that reference them ----

/**
 * Check every file a user attaches and bind it to `binding` ({ kind, id }).
 * Each must be a private upload of this user: someone else's file id, a public /uploads URL or an
 * outside link is refused, so nobody can pass off another person's upload as theirs or
 * smuggle a public URL into a private place. Returns the files with canonical metadata.
 */
export const claimFiles = async (files = [], userId, binding) => {
  if (!files?.length) return [];
  const ids = files.map((f) => privateFileId(f?.url));
  if (ids.some((id) => !id)) throw createError(400, "Attach files by uploading them here; outside links go in the links field.");
  const recs = await StoredFile.find({ _id: { $in: ids }, deletedAt: null });
  const byId = new Map(recs.map((r) => [String(r._id), r]));
  for (const id of ids) {
    const rec = byId.get(id);
    if (!rec) throw createError(400, "One of the attached files no longer exists. Upload it again.");
    if (rec.ownerId !== String(userId)) throw createError(403, "You can only attach files you uploaded yourself.");
  }
  await StoredFile.updateMany(
    { _id: { $in: ids }, bindings: { $not: { $elemMatch: { kind: binding.kind, id: String(binding.id) } } } },
    { $push: { bindings: { kind: binding.kind, id: String(binding.id) } } }
  );
  return ids.map((id, i) => {
    const r = byId.get(id);
    return { fileName: r.fileName, fileType: r.fileType, size: r.size, url: files[i].url };
  });
};

/** Validate before the referencing document exists (its id is not known yet). */
export const assertOwnFiles = async (files = [], userId) => {
  if (!files?.length) return;
  const ids = files.map((f) => privateFileId(f?.url));
  if (ids.some((id) => !id)) throw createError(400, "Attach files by uploading them here; outside links go in the links field.");
  const count = await StoredFile.countDocuments({ _id: { $in: ids }, ownerId: String(userId), deletedAt: null });
  if (count !== new Set(ids).size) throw createError(403, "You can only attach files you uploaded yourself.");
};

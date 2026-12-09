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
//   project ......................... the brief's audience: client, supervisor, hired freelancers;
//                                     signed-in freelancers too while the project is open
import crypto from "node:crypto";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import StoredFile from "../models/storedFile.model.js";
import Message from "../models/message.model.js";
import Conversation from "../models/conversation.model.js";
import Order from "../models/order.model.js";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { privateFileId, privateUrl } from "./storage.js";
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
  // A client's brief attachments: the project's client, supervisor and hired freelancers; while
  // the project is open for proposals, also signed-in freelancers (who need the brief to quote),
  // invited or matched or not. Never anonymous visitors, and never anyone once it is staffed.
  async project(id, userId) {
    const project = await Project.findById(id).select("userId supervisor hiredFreelancerId roles status").lean().catch(() => null);
    if (!project) return false;
    const role = workspaceRole(project, userId, false);
    if (role === "client" || role === "supervisor" || role === "member") return true;
    if (project.status !== "open") return false;
    const user = await User.findById(userId).select("isSeller isSuspended deletedAt").lean();
    return !!user?.isSeller && !user.isSuspended && !user.deletedAt;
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
//
// A link is bound to the user who asked for it: the signature covers the file, the expiry, that
// user's id, their session version and (for admins) whether their session passed two-factor.
// Every download re-checks, at that moment, that the user still exists, isn't suspended, hasn't
// had their sessions revoked, and still has access to the file. So a link stops working as soon
// as its issuer is removed from the project, replaced, suspended, deleted or logged out
// everywhere. Until then it is a bearer link: whoever holds it can open the file, for at most
// FILE_LINK_TTL_SEC (5 minutes by default). Credential documents never get links.

const signingKey = () => crypto.createHash("sha256").update(`file-links:${env.JWT_KEY}`).digest();
const mac = (id, exp, uid, v, m) => crypto.createHmac("sha256", signingKey()).update(`${id}.${exp}.${uid}.${v}.${m}`).digest("base64url");

/** Kinds of document that are only ever streamed to a logged-in session. */
export const linkable = (rec) => !(rec.bindings || []).some((b) => b.kind === "credential") && rec.folder !== "credentials";

export const signLink = (id, { userId, tokenVersion = 0, mfa = false }, ttlSec = env.FILE_LINK_TTL_SEC) => {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const m = mfa ? 1 : 0;
  return { exp, u: String(userId), m, sig: mac(String(id), exp, String(userId), tokenVersion, m) };
};

/**
 * The request a valid link stands for ({ userId, isAdmin, auth }), or null when the link is
 * forged, expired, or its issuer has since lost their account or their sessions.
 */
export const verifyLink = async (id, { exp, u, m, sig } = {}) => {
  const e = Number(exp);
  if (!Number.isInteger(e) || e < Math.floor(Date.now() / 1000) || typeof sig !== "string" || typeof u !== "string") return null;
  if (!/^[a-f0-9]{24}$/.test(u)) return null;
  const user = await User.findById(u).select("role isSuspended deletedAt tokenVersion").lean();
  if (!user || user.deletedAt || user.isSuspended) return null;
  const mfa = m === "1" ? 1 : 0;
  const want = Buffer.from(mac(String(id), e, u, user.tokenVersion || 0, mfa));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  return { userId: u, isAdmin: user.role === "admin", auth: { mfa: !!mfa } };
};

// ---- Attaching uploads to the things that reference them ----

/** The upload folder each kind of attachment comes from ("misc" is accepted for all but credentials). */
export const FOLDER_FOR = { message: "messages", order: "deliveries", proposal: "proposals", workspace: "workspace", credential: "credentials", project: "projects" };
const folderFits = (folder, kind) => folder === FOLDER_FOR[kind] || (folder === "misc" && kind !== "credential");

/**
 * The StoredFile id a client-supplied attachment URL refers to, or null. Only a path on this
 * API (relative, or on API_PUBLIC_URL) counts: "https://elsewhere/api/files/<id>" is refused,
 * so a stored reference can never point a viewer at another site.
 */
export const attachmentId = (url) => {
  const raw = String(url || "");
  const id = privateFileId(raw);
  if (!id) return null;
  if (raw.startsWith("/api/files/")) return id;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  return u.origin === new URL(env.API_PUBLIC_URL).origin && u.pathname === `/api/files/${id}` ? id : null;
};

/**
 * Check every file a user attaches and bind it to `binding` ({ kind, id }).
 * Each must be a private upload of this user, uploaded for this kind of attachment (a credential
 * document can't be dropped into a chat, nor a chat upload into a credential); someone else's
 * file id, a public /uploads URL, a look-alike URL on another origin or an outside link is
 * refused. A file listed twice is attached once. Returns the files with metadata and URLs
 * rebuilt by the server from the stored record; nothing the client sent is echoed back.
 */
export const claimFiles = async (files = [], userId, binding) => {
  if (!files?.length) return [];
  const ids = files.map((f) => attachmentId(f?.url));
  if (ids.some((id) => !id)) throw createError(400, "Attach files by uploading them here; outside links go in the links field.");
  const unique = [...new Set(ids)];
  const recs = await StoredFile.find({ _id: { $in: unique }, deletedAt: null });
  const byId = new Map(recs.map((r) => [String(r._id), r]));
  for (const id of unique) {
    const rec = byId.get(id);
    if (!rec) throw createError(400, "One of the attached files no longer exists. Upload it again.");
    if (rec.ownerId !== String(userId)) throw createError(403, "You can only attach files you uploaded yourself.");
    if (!folderFits(rec.folder, binding.kind) || (rec.folder === "credentials" && binding.kind !== "credential")) {
      throw createError(400, "This file was uploaded for something else. Upload it again here.");
    }
  }
  const want = { kind: binding.kind, id: String(binding.id) };
  await StoredFile.updateMany(
    { _id: { $in: unique }, deletedAt: null, bindings: { $not: { $elemMatch: want } } },
    { $push: { bindings: want } }
  );
  // A file can be purged or deleted between the read above and the update; then it was not
  // bound and must not be referenced.
  const bound = await StoredFile.countDocuments({ _id: { $in: unique }, deletedAt: null, bindings: { $elemMatch: want } });
  if (bound !== unique.length) throw createError(409, "One of the attached files was removed meanwhile. Upload it again.");
  return unique.map((id) => {
    const r = byId.get(id);
    return { fileName: r.fileName, fileType: r.fileType, size: r.size, url: privateUrl(r._id) };
  });
};

/** Validate before the referencing document exists (its id is not known yet). */
export const assertOwnFiles = async (files = [], userId, kind) => {
  if (!files?.length) return;
  const ids = files.map((f) => attachmentId(f?.url));
  if (ids.some((id) => !id)) throw createError(400, "Attach files by uploading them here; outside links go in the links field.");
  const recs = await StoredFile.find({ _id: { $in: [...new Set(ids)] }, ownerId: String(userId), deletedAt: null }).select("folder").lean();
  if (recs.length !== new Set(ids).size) throw createError(403, "You can only attach files you uploaded yourself.");
  if (kind && recs.some((r) => !folderFits(r.folder, kind) || (r.folder === "credentials" && kind !== "credential"))) {
    throw createError(400, "This file was uploaded for something else. Upload it again here.");
  }
};

/** Attach (or detach) already-stored files to/from something by their private URLs. */
export const bindFiles = async (urls, binding) => {
  const ids = urls.map(privateFileId).filter(Boolean);
  if (!ids.length) return;
  const want = { kind: binding.kind, id: String(binding.id) };
  await StoredFile.updateMany({ _id: { $in: ids }, bindings: { $not: { $elemMatch: want } } }, { $push: { bindings: want } });
};
export const unbindFiles = async (urls, binding) => {
  const ids = urls.map(privateFileId).filter(Boolean);
  if (!ids.length) return;
  await StoredFile.updateMany({ _id: { $in: ids } }, { $pull: { bindings: { kind: binding.kind, id: String(binding.id) } } });
};

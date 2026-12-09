// One-off migration: files uploaded before private storage existed sit in the public folder
// (or on public Cloudinary URLs) even when they are messages, deliverables, proposals,
// workspace documents or credential documents. This moves each one into private storage,
// attaches it to what references it, rewrites the reference to /api/files/:id and erases the
// public copy. Dry run by default.
//
// Public /uploads URLs of private folders are already refused by app.js, so nothing leaks
// in the meantime; references only break until the migration runs.
import fs from "node:fs/promises";
import path from "node:path";
import Message from "../models/message.model.js";
import Order from "../models/order.model.js";
import Proposal from "../models/proposal.model.js";
import User from "../models/user.model.js";
import { ProjectDocument, Task } from "../models/workspace.model.js";
import { privateFileId, privateUrl, storePrivateBuffer, uploadRoot } from "./storage.js";
import StoredFile from "../models/storedFile.model.js";

const LOCAL = /\/uploads\/([a-z]+)\/([^/?#]+)$/;
const REMOTE = /^https:\/\/res\.cloudinary\.com\//;

const guessType = (name, fallback) => {
  const ext = path.extname(name).toLowerCase();
  return (
    { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf", ".zip": "application/zip", ".txt": "text/plain", ".csv": "text/csv" }[ext] ||
    fallback ||
    "application/octet-stream"
  );
};

/**
 * Migrate one reference. Returns the new URL, or null when it stays as is (already private,
 * an outside link, or a remote file without fetchRemote).
 */
const migrateUrl = async (url, { ownerId, folder, binding, fileType, apply, fetchRemote, report, publicCopies }) => {
  if (!url || privateFileId(url)) return null;
  let buffer;
  let name;
  const local = LOCAL.exec(url);
  if (local) {
    const full = path.resolve(uploadRoot(), local[1], local[2]);
    if (!full.startsWith(uploadRoot() + path.sep)) return null;
    buffer = await fs.readFile(full).catch(() => null);
    if (!buffer) {
      report.missing.push(url);
      return null;
    }
    name = local[2].replace(/^\d+-[a-f0-9]+-/, "");
    publicCopies.add(full);
  } else if (REMOTE.test(url)) {
    if (!fetchRemote) {
      report.remote.push(url);
      return null;
    }
    if (apply) {
      const r = await fetch(url);
      if (!r.ok) {
        report.missing.push(url);
        return null;
      }
      buffer = Buffer.from(await r.arrayBuffer());
    }
    name = decodeURIComponent(url.split("/").pop().split("?")[0]);
    report.remoteFetched.push(url);
  } else {
    report.external.push(url);
    return null;
  }
  report.moved += 1;
  if (!apply) return "(dry run)";
  const rec = await storePrivateBuffer({ buffer, fileName: name, fileType: guessType(name, fileType), ownerId, folder });
  await StoredFile.updateOne({ _id: rec._id }, { $push: { bindings: binding } });
  return privateUrl(rec._id);
};

export const migratePrivateFiles = async ({ apply = false, fetchRemote = false, removePublicCopies = true } = {}) => {
  const report = { moved: 0, documents: 0, missing: [], remote: [], remoteFetched: [], external: [], removed: 0 };
  const publicCopies = new Set();
  const opts = (ownerId, folder, binding, fileType) => ({ ownerId: String(ownerId), folder, binding, fileType, apply, fetchRemote, report, publicCopies });

  const files = async (list, ownerId, folder, binding) => {
    let changed = false;
    for (const f of list || []) {
      const url = await migrateUrl(f.url, opts(ownerId, folder, binding, f.fileType));
      if (url && apply) {
        f.url = url;
        changed = true;
      }
    }
    return changed;
  };

  for await (const m of Message.find({ "attachments.0": { $exists: true } })) {
    if ((await files(m.attachments, m.userId, "messages", { kind: "message", id: String(m._id) })) && apply) {
      m.markModified("attachments");
      await m.save();
      report.documents += 1;
    }
  }
  for await (const o of Order.find({ "deliveries.files.0": { $exists: true } })) {
    let changed = false;
    for (const d of o.deliveries) changed = (await files(d.files, o.sellerId, "deliveries", { kind: "order", id: String(o._id) })) || changed;
    if (changed && apply) {
      o.markModified("deliveries");
      await o.save({ validateBeforeSave: false });
      report.documents += 1;
    }
  }
  for await (const p of Proposal.find({ "attachments.0": { $exists: true } })) {
    if ((await files(p.attachments, p.sellerId, "proposals", { kind: "proposal", id: String(p._id) })) && apply) {
      p.markModified("attachments");
      await p.save({ validateBeforeSave: false });
      report.documents += 1;
    }
  }
  for await (const t of Task.find({ "submissions.files.0": { $exists: true } })) {
    let changed = false;
    for (const s of t.submissions) changed = (await files(s.files, s.by, "workspace", { kind: "workspace", id: t.projectId })) || changed;
    if (changed && apply) {
      t.markModified("submissions");
      await t.save();
      report.documents += 1;
    }
  }
  for await (const d of ProjectDocument.find({ "versions.0": { $exists: true } })) {
    let changed = false;
    for (const v of d.versions) {
      if (v.file) changed = (await files([v.file], v.by || d.createdBy, "workspace", { kind: "workspace", id: d.projectId })) || changed;
    }
    if (changed && apply) {
      d.markModified("versions");
      await d.save();
      report.documents += 1;
    }
  }
  for await (const u of User.find({ "credentials.documentUrl": { $nin: ["", null] } }).select("+credentials")) {
    let changed = false;
    for (const c of u.credentials) {
      const url = await migrateUrl(c.documentUrl, opts(u._id, "credentials", { kind: "credential", id: String(u._id) }));
      if (url && apply) {
        c.documentUrl = url;
        changed = true;
      }
    }
    if (changed) {
      await u.save({ validateBeforeSave: false });
      report.documents += 1;
    }
  }

  if (apply && removePublicCopies) {
    for (const full of publicCopies) {
      await fs.rm(full, { force: true });
      report.removed += 1;
    }
  }
  return report;
};

// One-off migration: files uploaded before private storage existed sit in the public folder
// (or on public Cloudinary URLs, or as raw bytes inside old project documents) even when they
// are messages, deliverables, proposals, workspace documents, credential documents or a
// client's project brief. This moves each one into private storage, attaches it to what
// references it and rewrites the reference to /api/files/:id. Dry run by default.
//
// Public /uploads URLs of private folders (now including "projects") are refused by app.js,
// so nothing leaks before the migration runs; references only break until it does.
//
// Safety:
//   - idempotent: a moved file remembers its old URL (StoredFile.legacyUrl), so a rerun, or a
//     run that crashed half way, reuses it instead of copying again; already-private references
//     are skipped;
//   - auditable: every run writes a manifest (PRIVATE_UPLOAD_DIR/_migrations/<runId>.json) with
//     each reference changed, the old and new URL, the document, the file's sha256 and where
//     the public copy went; it is rewritten after every document, so a crash leaves a record;
//   - recoverable: public copies are not deleted but moved to a quarantine folder inside
//     private storage (PRIVATE_UPLOAD_DIR/_quarantine/<runId>/), and restoreMigration(runId)
//     puts the files and the references back. Delete the quarantine once the run is checked.
//   - Cloudinary: files on public Cloudinary URLs are copied only with fetchRemote, and their
//     public originals must be deleted in the Cloudinary console. This path has NOT been run
//     against a real Cloudinary account (see docs/FILE_STORAGE.md).
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import Message from "../models/message.model.js";
import Order from "../models/order.model.js";
import Proposal from "../models/proposal.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { ProjectDocument, Task } from "../models/workspace.model.js";
import { deletePrivate, openPrivate, privateFileId, privateRoot, privateUrl, storePrivateBuffer, uploadRoot } from "./storage.js";
import StoredFile from "../models/storedFile.model.js";

const LOCAL = /\/uploads\/([a-z]+)\/([^/?#]+)$/;
const REMOTE = /^https:\/\/res\.cloudinary\.com\//;
const MIGRATIONS = () => path.join(privateRoot(), "_migrations");
const QUARANTINE = () => path.join(privateRoot(), "_quarantine");

const guessType = (name, fallback) => {
  const ext = path.extname(name).toLowerCase();
  return (
    { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf", ".zip": "application/zip", ".txt": "text/plain", ".csv": "text/csv" }[ext] ||
    fallback ||
    "application/octet-stream"
  );
};

/** Move a file, falling back to copy + remove across volumes (uploads and private storage are separate volumes in Docker). */
const moveFile = async (from, to) => {
  await fs.mkdir(path.dirname(to), { recursive: true, mode: 0o700 });
  try {
    await fs.rename(from, to);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    await fs.copyFile(from, to);
    await fs.rm(from, { force: true });
  }
};

const writeManifest = async (manifest) => {
  await fs.mkdir(MIGRATIONS(), { recursive: true, mode: 0o700 });
  const file = path.join(MIGRATIONS(), `${manifest.runId}.json`);
  await fs.writeFile(`${file}.tmp`, JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await fs.rename(`${file}.tmp`, file);
  return file;
};

export const migratePrivateFiles = async ({ apply = false, fetchRemote = false, removePublicCopies = true } = {}) => {
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
  const report = { runId, moved: 0, reused: 0, documents: 0, missing: [], remote: [], remoteFetched: [], external: [], removed: 0, quarantine: null, manifest: null };
  const manifest = { runId, startedAt: new Date().toISOString(), finishedAt: null, apply, entries: [], quarantined: [] };
  const publicCopies = new Set();

  /** Migrate one reference: the new URL, or null when it stays as is. */
  const migrateUrl = async (url, { ownerId, folder, binding, fileType, bytes, legacyKey, where }) => {
    if (!bytes && (!url || privateFileId(url))) return null;
    const key = legacyKey || url;
    const want = { kind: binding.kind, id: String(binding.id) };
    // A rerun (or the second reference to the same old file) reuses what was already moved
    const existing = await StoredFile.findOne({ legacyUrl: key, deletedAt: null });
    if (existing) {
      report.reused += 1;
      if (!apply) return "(dry run)";
      await StoredFile.updateOne({ _id: existing._id, bindings: { $not: { $elemMatch: want } } }, { $push: { bindings: want } });
      const local = LOCAL.exec(url || "");
      if (local) publicCopies.add(path.resolve(uploadRoot(), local[1], local[2]));
      manifest.entries.push({ ...where, oldUrl: url || "", newUrl: privateUrl(existing._id), fileId: String(existing._id), sha256: existing.sha256, reused: true });
      return privateUrl(existing._id);
    }
    let buffer = bytes || null;
    let name;
    let publicPath = null;
    const local = LOCAL.exec(url || "");
    if (bytes) {
      name = where.fileName || "attachment";
    } else if (local) {
      const full = path.resolve(uploadRoot(), local[1], local[2]);
      if (!full.startsWith(uploadRoot() + path.sep)) return null;
      buffer = await fs.readFile(full).catch(() => null);
      if (!buffer) {
        report.missing.push(url);
        return null;
      }
      name = local[2].replace(/^\d+-[a-f0-9]+-/, "");
      publicPath = full;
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
    await StoredFile.updateOne({ _id: rec._id }, { $set: { legacyUrl: key }, $push: { bindings: want } });
    if (publicPath) publicCopies.add(publicPath);
    manifest.entries.push({ ...where, oldUrl: url || "", newUrl: privateUrl(rec._id), fileId: String(rec._id), sha256: rec.sha256, ...(bytes && { fromMongoBytes: true }), ...(publicPath && { publicPath }) });
    return privateUrl(rec._id);
  };

  const at = (model, doc) => ({ collection: model.collection.collectionName, docId: String(doc._id) });
  const done = async () => {
    report.documents += 1;
    await writeManifest(manifest);
  };

  /** Migrate a list of { url, fileType } in place; true when something changed. */
  const files = async (list, ownerId, folder, binding, where) => {
    let changed = false;
    for (const f of list || []) {
      const url = await migrateUrl(f.url, { ownerId: String(ownerId), folder, binding, fileType: f.fileType, where });
      if (url && apply) {
        f.url = url;
        changed = true;
      }
    }
    return changed;
  };

  for await (const m of Message.find({ "attachments.0": { $exists: true } })) {
    if ((await files(m.attachments, m.userId, "messages", { kind: "message", id: String(m._id) }, at(Message, m))) && apply) {
      m.markModified("attachments");
      await m.save();
      await done();
    }
  }
  for await (const o of Order.find({ "deliveries.files.0": { $exists: true } })) {
    let changed = false;
    for (const d of o.deliveries) changed = (await files(d.files, o.sellerId, "deliveries", { kind: "order", id: String(o._id) }, at(Order, o))) || changed;
    if (changed && apply) {
      o.markModified("deliveries");
      await o.save({ validateBeforeSave: false });
      await done();
    }
  }
  for await (const p of Proposal.find({ "attachments.0": { $exists: true } })) {
    if ((await files(p.attachments, p.sellerId, "proposals", { kind: "proposal", id: String(p._id) }, at(Proposal, p))) && apply) {
      p.markModified("attachments");
      await p.save({ validateBeforeSave: false });
      await done();
    }
  }
  // Project briefs: files in the formerly public "projects" folder, and raw bytes older
  // projects kept inside the document itself
  for await (const p of Project.find({ "attachments.0": { $exists: true } }).select("+attachments.fileData")) {
    let changed = false;
    for (const a of p.attachments) {
      const hasBytes = a.fileData?.length > 0 && !privateFileId(a.url);
      const url = await migrateUrl(a.url, {
        ownerId: String(p.userId),
        folder: "projects",
        binding: { kind: "project", id: String(p._id) },
        fileType: a.fileType,
        ...(hasBytes && { bytes: a.fileData, legacyKey: `mongo:projects/${p._id}/${a._id}` }),
        where: { ...at(Project, p), attachmentId: String(a._id), fileName: a.fileName },
      });
      if (url && apply) {
        a.url = url;
        if (hasBytes) a.fileData = undefined;
        changed = true;
      }
    }
    if (changed && apply) {
      p.markModified("attachments");
      await p.save({ validateBeforeSave: false });
      await done();
    }
  }
  for await (const t of Task.find({ "submissions.files.0": { $exists: true } })) {
    let changed = false;
    for (const s of t.submissions) changed = (await files(s.files, s.by, "workspace", { kind: "workspace", id: t.projectId }, at(Task, t))) || changed;
    if (changed && apply) {
      t.markModified("submissions");
      await t.save();
      await done();
    }
  }
  for await (const d of ProjectDocument.find({ "versions.0": { $exists: true } })) {
    let changed = false;
    for (const v of d.versions) {
      if (v.file) changed = (await files([v.file], v.by || d.createdBy, "workspace", { kind: "workspace", id: d.projectId }, at(ProjectDocument, d))) || changed;
    }
    if (changed && apply) {
      d.markModified("versions");
      await d.save();
      await done();
    }
  }
  for await (const u of User.find({ "credentials.documentUrl": { $nin: ["", null] } }).select("+credentials")) {
    let changed = false;
    for (const c of u.credentials) {
      const url = await migrateUrl(c.documentUrl, { ownerId: String(u._id), folder: "credentials", binding: { kind: "credential", id: String(u._id) }, where: at(User, u) });
      if (url && apply) {
        c.documentUrl = url;
        changed = true;
      }
    }
    if (changed && apply) {
      await u.save({ validateBeforeSave: false });
      await done();
    }
  }

  if (apply && removePublicCopies && publicCopies.size) {
    // Every reference now points at private storage; only then do the public copies go, and
    // into quarantine rather than the bin
    const dir = path.join(QUARANTINE(), runId);
    for (const full of publicCopies) {
      const rel = path.relative(uploadRoot(), full);
      const to = path.join(dir, rel);
      const ok = await moveFile(full, to).then(() => true, () => false);
      if (!ok) continue;
      manifest.quarantined.push({ from: full, to, rel });
      report.removed += 1;
    }
    report.quarantine = dir;
  }
  if (apply) {
    manifest.finishedAt = new Date().toISOString();
    manifest.summary = { moved: report.moved, reused: report.reused, documents: report.documents, quarantined: report.removed, missing: report.missing.length, remote: report.remote.length, external: report.external.length };
    report.manifest = await writeManifest(manifest);
  }
  return report;
};

/** Replace every string equal to `from` with `to` inside a raw document; true when something changed. */
const swapStrings = (node, from, to) => {
  let changed = false;
  if (Array.isArray(node)) {
    node.forEach((v, i) => {
      if (v === from) {
        node[i] = to;
        changed = true;
      } else if (v && typeof v === "object") changed = swapStrings(v, from, to) || changed;
    });
  } else if (node && typeof node === "object" && !(node instanceof mongoose.Types.ObjectId) && !Buffer.isBuffer(node) && !(node instanceof Date)) {
    for (const k of Object.keys(node)) {
      if (node[k] === from) {
        node[k] = to;
        changed = true;
      } else if (node[k] && typeof node[k] === "object") changed = swapStrings(node[k], from, to) || changed;
    }
  }
  return changed;
};

const readAll = async (stream) => {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
};

/**
 * Undo a migration run from its manifest: public copies go back where they were, references
 * get their old URLs (and old projects their raw bytes) back, and the private copies the run
 * created are deleted. Dry run by default. Only for disk storage.
 */
export const restoreMigration = async (runId, { apply = false } = {}) => {
  if (!/^[\w-]+$/.test(String(runId))) throw new Error("Invalid run id");
  const manifest = JSON.parse(await fs.readFile(path.join(MIGRATIONS(), `${runId}.json`), "utf8"));
  const report = { runId, files: 0, references: 0, removed: 0, problems: [] };
  for (const q of manifest.quarantined) {
    report.files += 1;
    if (!apply) continue;
    await moveFile(q.to, q.from).catch((err) => report.problems.push(`${q.rel}: ${err.message}`));
  }
  const db = mongoose.connection.db;
  const createdHere = new Set();
  for (const e of manifest.entries) {
    report.references += 1;
    if (!e.reused) createdHere.add(e.fileId);
    if (!apply) continue;
    const col = db.collection(e.collection);
    const doc = await col.findOne({ _id: new mongoose.Types.ObjectId(e.docId) });
    if (!doc) {
      report.problems.push(`${e.collection}/${e.docId}: document no longer exists`);
      continue;
    }
    if (e.fromMongoBytes) {
      const rec = await StoredFile.findById(e.fileId);
      if (!rec || rec.backend !== "disk") {
        report.problems.push(`${e.collection}/${e.docId}: bytes not on disk; restore them by hand`);
        continue;
      }
      const bytes = await readAll((await openPrivate(rec)).stream);
      const att = (doc.attachments || []).find((a) => String(a._id) === e.attachmentId);
      if (att) {
        att.fileData = bytes;
        att.url = e.oldUrl;
      }
    } else {
      swapStrings(doc, e.newUrl, e.oldUrl);
    }
    await col.replaceOne({ _id: doc._id }, doc);
  }
  if (apply) {
    for (const id of createdHere) {
      const rec = await StoredFile.findById(id);
      if (rec && !rec.deletedAt) {
        await deletePrivate(rec);
        report.removed += 1;
      }
    }
    manifest.restoredAt = new Date().toISOString();
    await writeManifest(manifest);
  }
  return report;
};

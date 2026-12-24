// File storage.
//
// Public assets (avatars, service, product, store and news images, portfolio, project listing
// attachments) are stored as before: Cloudinary when configured, else UPLOAD_DIR served at
// /uploads. Anyone with the URL may see them; that is their purpose.
//
// Private files (messages, deliveries, proposals, workspace, credentials, anything unclassified)
// are never reachable by URL alone. On disk they live in PRIVATE_UPLOAD_DIR, which is not served;
// on Cloudinary they are `authenticated` assets. Each one has a StoredFile record, and the only
// way to read it is /api/files/:id, which checks who is asking (services/fileAccess.js).
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import env from "../config/env.js";
import createError from "../utils/createError.js";
import StoredFile from "../models/storedFile.model.js";
import PublicFile from "../models/publicFile.model.js";
import User from "../models/user.model.js";
import { log } from "./log.js";
import { inspectContent, matchesSignature } from "./fileSignature.js";
import QuarantinedFile from "../models/quarantinedFile.model.js";
import { scanBuffer } from "./malwareScan.js";
import { drop, keep, restore, vaultKey } from "./fileVault.js";

// "projects" (a client's brief attachments: specs, plans, contracts) moved to private storage;
// files written to the public folder before that are refused by app.js and moved by
// scripts/migratePrivateFiles.js.
export const PUBLIC_FOLDERS = new Set(["avatars", "gigs", "products", "portfolio", "news", "stores"]);
export const PRIVATE_FOLDERS = new Set(["messages", "deliveries", "proposals", "workspace", "credentials", "projects", "misc"]);
export const FOLDERS = new Set([...PUBLIC_FOLDERS, ...PRIVATE_FOLDERS]);

// What each folder may hold: pictures (and video for service galleries, PDF for portfolios,
// documents for project briefs, PDF or a picture for credentials). Other private folders take
// any allowed type.
const FOLDER_TYPES = {
  credentials: /^(image\/(png|jpe?g|webp)$|application\/pdf$)/,
  avatars: /^image\//,
  stores: /^image\//,
  news: /^image\//,
  products: /^image\//,
  gigs: /^(image|video)\//,
  portfolio: /^(image\/|video\/|application\/pdf$)/,
  projects: /^(image\/|application\/pdf$|application\/vnd\.openxmlformats|application\/msword$|text\/plain$)/,
};

export const isPrivateFolder = (folder) => !PUBLIC_FOLDERS.has(folder);

export const useCloudinary = () =>
  !!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

let configured = false;
const ensureCloudinary = () => {
  if (configured) return;
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
};

export const uploadRoot = () => path.resolve(process.cwd(), env.UPLOAD_DIR);
export const privateRoot = () => path.resolve(process.cwd(), env.PRIVATE_UPLOAD_DIR);

export const safeName = (name = "file") =>
  path
    .basename(String(name))
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(-80) || "file";

/** URL of a private file: the access-checked download route. */
export const privateUrl = (id) => `${env.API_PUBLIC_URL}/api/files/${id}`;

/** The StoredFile id in a private file URL, or null for any other URL. */
export const privateFileId = (url) => {
  const m = /\/api\/files\/([a-f0-9]{24})(?:[/?#]|$)/.exec(String(url || ""));
  return m ? m[1] : null;
};

const assertContent = (file, folder) => {
  if (!matchesSignature(file.buffer, file.mimetype)) {
    throw createError(415, `“${safeName(file.originalname)}” is not a valid ${file.mimetype} file.`);
  }
  const allowed = FOLDER_TYPES[folder];
  if (allowed && !allowed.test(file.mimetype)) throw createError(415, `This kind of file can't be used here (${file.mimetype}).`);
  const risk = inspectContent(file.buffer, file.mimetype);
  if (risk) throw createError(415, `“${safeName(file.originalname)}”: ${risk}`);
};

const cloudUpload = (buffer, options) =>
  new Promise((resolve, reject) => {
    ensureCloudinary();
    const stream = cloudinary.uploader.upload_stream(options, (err, res) => (err ? reject(err) : resolve(res)));
    stream.end(buffer);
  });

const storePublic = async (file, folder, meta, ownerId) => {
  const kept = async (rec, url) => {
    // The account can be closed while its photo is on the way: its photos were already erased, so
    // this one goes too. (Closed after this line, it is found through its record.)
    if (rec && (await User.exists({ _id: rec.ownerId, deletedAt: { $ne: null } }))) {
      await eraseOne(rec);
      throw createError(401, "You are not authenticated!");
    }
    return { ...meta, url };
  };
  const record = (rec) => (ownerId ? PublicFile.create({ ownerId: String(ownerId), folder, ...rec }) : null);
  if (useCloudinary()) {
    const result = await cloudUpload(file.buffer, { folder: `freelyslah/${folder}`, resource_type: "auto", use_filename: true });
    return kept(await record({ backend: "cloudinary", key: result.public_id, resourceType: result.resource_type }), result.secure_url);
  }
  const dir = path.join(uploadRoot(), folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeName(file.originalname)}`;
  const rec = await record({ backend: "disk", key: `${folder}/${name}` }); // first: no bytes without an owner
  try {
    await keep(vaultKey("public", `${folder}/${name}`), file.buffer, ownerId);
    await fs.writeFile(path.join(dir, name), file.buffer);
  } catch (err) {
    if (rec) await eraseOne(rec);
    throw err;
  }
  return kept(rec, `${env.API_PUBLIC_URL}/uploads/${folder}/${name}`);
};

/** Write private bytes and create their record. */
export const storePrivateBuffer = async ({ buffer, fileName, fileType, ownerId, folder, scannedAt = null }) => {
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const base = { ownerId: String(ownerId), folder, fileName: String(fileName).slice(0, 300), fileType, size: buffer.length, sha256, scannedAt };
  if (useCloudinary()) {
    const result = await cloudUpload(buffer, {
      folder: `freelyslah-private/${folder}`,
      resource_type: "auto",
      type: "authenticated",
      use_filename: false,
    });
    return StoredFile.create({ ...base, backend: "cloudinary", key: result.public_id, resourceType: result.resource_type, format: result.format || "" });
  }
  const rel = path.join(folder, `${crypto.randomBytes(16).toString("hex")}`);
  await keep(vaultKey("private", rel), buffer, ownerId);
  await fs.mkdir(path.join(privateRoot(), folder), { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(privateRoot(), rel), buffer, { mode: 0o600 });
  return StoredFile.create({ ...base, backend: "disk", key: rel });
};

/**
 * Persist a multer memory file and return { url, fileName, fileType, size } (plus `id` for a
 * private file). The bytes must match the declared type.
 */
export const storeFile = async (file, folder = "misc", { ownerId } = {}) => {
  if (!FOLDERS.has(folder)) folder = "misc";
  assertContent(file, folder);
  // Scanned before anything is written; a scanner outage throws 503 and nothing is stored
  const scan = await scanBuffer(file.buffer);
  if (!scan.clean) {
    await quarantineBuffer({ buffer: file.buffer, fileName: safeName(file.originalname), fileType: file.mimetype, ownerId, folder, signature: scan.signature });
    throw createError(422, `“${safeName(file.originalname)}” looks like malware (${scan.signature}) and was not accepted. If you think this is a mistake, contact us.`);
  }
  const scannedAt = scan.skipped ? null : new Date();
  const meta = { fileName: safeName(file.originalname), fileType: file.mimetype, size: file.size };
  if (!isPrivateFolder(folder)) return storePublic(file, folder, meta, ownerId);
  if (!ownerId) throw createError(401, "You are not authenticated!");
  const rec = await storePrivateBuffer({ buffer: file.buffer, fileName: meta.fileName, fileType: file.mimetype, ownerId, folder, scannedAt });
  return { ...meta, id: String(rec._id), url: privateUrl(rec._id) };
};

// ---- Quarantine: flagged bytes, kept out of every served path until an admin erases them ----
export const quarantineRoot = () => path.join(privateRoot(), "_quarantine", "malware");

export const quarantineBuffer = async ({ buffer, fileName, fileType = "", ownerId = "", folder, signature, source = "upload", storedFileId = "", publicPath = "" }) => {
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const name = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
  await fs.mkdir(quarantineRoot(), { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(quarantineRoot(), name), buffer, { mode: 0o600 });
  console.warn(`[malware-scan] quarantined ${folder}/${fileName} from ${ownerId || "unknown"}: ${signature}`);
  return QuarantinedFile.create({
    ownerId: String(ownerId || ""), folder, fileName: String(fileName).slice(0, 300), fileType, size: buffer.length, sha256, signature,
    source, storedFileId, publicPath, key: path.relative(privateRoot(), path.join(quarantineRoot(), name)),
  });
};

/** Erase a quarantined file's bytes for good (admin). */
export const eraseQuarantined = async (rec) => {
  const full = path.resolve(privateRoot(), rec.key);
  if (full.startsWith(quarantineRoot() + path.sep)) await fs.rm(full, { force: true });
  rec.erasedAt = rec.erasedAt || new Date();
  await rec.save();
};

/** Where to read a private file: a stream (disk) or a short-lived provider URL (Cloudinary). */
export const openPrivate = async (rec, ttlSec = env.FILE_LINK_TTL_SEC) => {
  if (rec.backend === "cloudinary") {
    ensureCloudinary();
    const url = cloudinary.utils.private_download_url(rec.key, rec.format, {
      type: "authenticated",
      resource_type: rec.resourceType,
      expires_at: Math.floor(Date.now() / 1000) + ttlSec,
      attachment: true,
    });
    return { redirect: url };
  }
  const full = path.resolve(privateRoot(), rec.key);
  if (!full.startsWith(privateRoot() + path.sep)) throw createError(404, "File not found.");
  if (!(await restore(vaultKey("private", rec.key), full))) throw createError(404, "File not found.");
  return { stream: createReadStream(full) };
};

// ---- Backups: a lock that keeps file bytes in place while a backup runs ----
//
// deploy/backup.sh dumps the database first, then archives the files. A file erased in
// between would be listed in the dump but missing from the archive. While the lock file
// exists (and is less than BACKUP_LOCK_MAX_HOURS old, so a crashed backup can't block erasure
// for ever), erasures only mark the record and the bytes go at the next sweep.
const BACKUP_LOCK_MAX_HOURS = 6;
export const backupLockPath = () => path.join(privateRoot(), ".backup-lock");
export const backupInProgress = async () => {
  const st = await fs.stat(backupLockPath()).catch(() => null);
  return !!st && Date.now() - st.mtimeMs < BACKUP_LOCK_MAX_HOURS * 3600_000;
};

const eraseBytes = async (rec) => {
  if (rec.backend === "cloudinary") {
    ensureCloudinary();
    await cloudinary.uploader.destroy(rec.key, { type: "authenticated", resource_type: rec.resourceType }).catch(() => {});
  } else {
    const full = path.resolve(privateRoot(), rec.key);
    await drop(vaultKey("private", rec.key));
    if (full.startsWith(privateRoot() + path.sep)) await fs.rm(full, { force: true });
  }
};

/** Bring a public file back if the disk lost it; its address is /uploads/<folder>/<name>. */
export const restorePublic = async (folder, name) => {
  if (PUBLIC_FOLDERS.has(folder) && /^\d+-[\w.-]+$/.test(name)) await restore(vaultKey("public", `${folder}/${name}`), path.join(uploadRoot(), folder, name));
};

const erasePublic = async (rec) => {
  if (rec.backend === "cloudinary") {
    ensureCloudinary();
    await cloudinary.uploader.destroy(rec.key, { resource_type: rec.resourceType, invalidate: true });
  } else {
    const full = path.resolve(uploadRoot(), rec.key);
    await drop(vaultKey("public", rec.key));
    if (full.startsWith(uploadRoot() + path.sep)) await fs.rm(full, { force: true });
  }
  await rec.deleteOne();
};

/** Erase the public photos whose owner is gone. One that fails keeps its record for the next sweep. */
const eraseMarkedPhotos = async (filter = {}) => {
  if (await backupInProgress()) return;
  for (const rec of await PublicFile.find({ ...filter, pendingErase: true }).limit(500)) {
    await erasePublic(rec).catch((err) => log.error("public_file_erase_failed", { file: String(rec._id), error: err.message }));
  }
};

/** Erase one public file now, or at the next sweep if that fails: the intent is written down first. */
const eraseOne = async ({ _id, ownerId, folder, backend, key, resourceType }) => {
  await PublicFile.updateOne({ _id }, { $set: { ownerId, folder, backend, key, resourceType, pendingErase: true } }, { upsert: true });
  await eraseMarkedPhotos({ _id });
};

/** Erase the public photos that show a person: their portrait, their portfolio and their shop's. */
export const erasePhotosOf = async (ownerId) => {
  const theirs = { ownerId: String(ownerId), folder: { $in: ["avatars", "portfolio", "stores"] } };
  await PublicFile.updateMany(theirs, { $set: { pendingErase: true } });
  await eraseMarkedPhotos(theirs);
};

/** Remove a private file's bytes (later, if a backup is running) and mark its record deleted. */
export const deletePrivate = async (rec) => {
  const defer = await backupInProgress();
  if (!defer) await eraseBytes(rec);
  rec.deletedAt = rec.deletedAt || new Date();
  rec.pendingErase = defer;
  await rec.save();
};

/** Delete private uploads that were never attached to anything within `olderThanHours`. */
export const purgeOrphanFiles = async ({ olderThanHours = 24 } = {}) => {
  if (await backupInProgress()) return 0;
  await eraseMarkedPhotos();
  // bytes whose erasure was put off by a backup
  for (const rec of await StoredFile.find({ pendingErase: true }).limit(500)) {
    await eraseBytes(rec).catch(() => {});
    await StoredFile.updateOne({ _id: rec._id }, { $set: { pendingErase: false } });
  }
  const cutoff = new Date(Date.now() - olderThanHours * 3600_000);
  const orphans = await StoredFile.find({ deletedAt: null, bindings: { $size: 0 }, createdAt: { $lt: cutoff } }).select("_id").limit(500).lean();
  let purged = 0;
  for (const { _id } of orphans) {
    // Claim the record first, only if it is still unattached: a file attached at this very
    // moment keeps its binding and its bytes (claimFiles only binds records not deleted).
    const rec = await StoredFile.findOneAndUpdate(
      { _id, deletedAt: null, bindings: { $size: 0 } },
      { $set: { deletedAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!rec) continue;
    await deletePrivate(rec).catch(() => {});
    purged += 1;
  }
  return purged;
};

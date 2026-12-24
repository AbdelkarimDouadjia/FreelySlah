// Durable copies of uploads for hosts whose disk is wiped at each restart (Render's free plan).
//
// With FILES_IN_DB=true every upload is also written to MongoDB (GridFS bucket "filevault"). The disk
// becomes a cache: the rest of the code keeps reading files there, and a file that is missing is
// brought back first. Cloudinary, when configured, keeps the files itself and this stays off.
//
// Keys are "public/<folder>/<name>" and "private/<StoredFile.key>".
import fs from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import mongoose from "mongoose";
import env from "../config/env.js";
import createError from "../utils/createError.js";

const MB = 1024 * 1024;
export const vaultOn = () => env.FILES_IN_DB && !(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "filevault" });
const files = () => mongoose.connection.db.collection("filevault.files");
export const vaultKey = (scope, key) => `${scope}/${String(key).split(/[\\/]/).join("/")}`;

const used = async (filter) => {
  const [r] = await files().aggregate([{ $match: filter }, { $group: { _id: null, bytes: { $sum: "$length" } } }]).toArray();
  return r?.bytes || 0;
};

// Uploads being written count too: several sent at once can't each see the same free room.
const writing = new Map(); // ownerId → bytes, "" for nobody in particular
const writingNow = (ownerId) => (ownerId === undefined ? [...writing.values()].reduce((a, b) => a + b, 0) : writing.get(ownerId) || 0);

/** Refuse a file that would leave the database without room for orders, or give one person all of it. */
const assertRoom = async (ownerId) => {
  // `writing` already holds the new file. It is read before the count: a file that finishes in
  // between is counted twice, never missed.
  const [mine, all] = [writingNow(ownerId), writingNow()];
  if (mine + (await used({ "metadata.ownerId": ownerId })) > env.FILES_DB_USER_MB * MB) {
    throw createError(413, "Your account has used all its space for files.");
  }
  if (all + (await used({})) > env.FILES_DB_MAX_MB * MB) throw createError(413, "File storage is full for now. Please try again later.");
};

export const keep = async (key, buffer, owner) => {
  if (!vaultOn()) return;
  const ownerId = String(owner || "");
  writing.set(ownerId, writingNow(ownerId) + buffer.length);
  try {
    await assertRoom(ownerId);
    const stream = bucket().openUploadStream(key, { metadata: { ownerId } });
    await new Promise((resolve, reject) => {
      stream.on("finish", resolve).on("error", reject);
      stream.end(buffer);
    });
  } finally {
    const left = writingNow(ownerId) - buffer.length;
    if (left > 0) writing.set(ownerId, left);
    else writing.delete(ownerId);
  }
};

const there = (full) => fs.access(full).then(() => true, () => false);

const bringBack = async (key, full) => {
  const doc = await files().findOne({ filename: key });
  if (!doc) return false;
  await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
  // written aside, then renamed: nobody ever reads half a file
  const part = `${full}.${crypto.randomBytes(6).toString("hex")}.part`;
  try {
    await pipeline(bucket().openDownloadStream(doc._id), createWriteStream(part, { mode: 0o600 }));
    await fs.rename(part, full);
  } finally {
    await fs.rm(part, { force: true });
  }
  return true;
};

const running = new Map(); // visitors asking for the same lost file share one restore
/** Put the file back at `full` if the disk lost it. True when the file is there afterwards. */
export const restore = async (key, full) => {
  if (await there(full)) return true;
  if (!vaultOn()) return false;
  if (!running.has(key)) running.set(key, bringBack(key, full).finally(() => running.delete(key)));
  return running.get(key);
};

/** The public files kept, as <folder>/<name>. */
export const publicKeys = async () => (vaultOn() ? (await files().distinct("filename")).filter((k) => k.startsWith("public/")).map((k) => k.slice(7)) : []);

/**
 * Forget a file. A restore that had already begun is waited for, so remove the disk copy after
 * this, not before: nothing can put it back any more.
 */
export const drop = async (key) => {
  if (!vaultOn()) return;
  for (const doc of await files().find({ filename: key }).toArray()) await bucket().delete(doc._id);
  await running.get(key)?.catch(() => {});
};

// Backup helpers, run inside the api container by deploy/backup.sh.
//
//   node scripts/backupCheck.js counts        document counts per collection (for the manifest)
//   node scripts/backupCheck.js verify        every live private file record has its bytes, with
//                                             the recorded size and SHA-256 (exit 1 otherwise)
//   node scripts/backupCheck.js fingerprint   one hash per collection and per stored file, to
//                                             compare a database before a backup and after its restore
//                                             (derived collections excluded: they are rebuilt from the others)
//   node scripts/backupCheck.js derived       whether the derived collections agree with their source
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import env from "../config/env.js";
import StoredFile from "../models/storedFile.model.js";
import { privateRoot, uploadRoot } from "../services/storage.js";

// Rebuilt by the API from users and gigs (services/sellerIndex.js), so they legitimately change while
// it runs; `derived` checks them against their source instead.
const DERIVED = new Set(["sellerindexes", "syncstates"]);

const sha = (data) => crypto.createHash("sha256").update(data).digest("hex");
const mode = process.argv[2];

const walk = async (root, base = root) => {
  const out = [];
  for (const e of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(root, e.name);
    if (e.isDirectory()) out.push(...(await walk(full, base)));
    else if (e.isFile() && e.name !== ".backup-lock") out.push(path.relative(base, full));
  }
  return out.sort();
};

await mongoose.connect(env.MONGO);
const db = mongoose.connection.db;
let exit = 0;

if (mode === "counts") {
  const counts = {};
  for (const c of (await db.listCollections().toArray()).map((c) => c.name).sort()) counts[c] = await db.collection(c).countDocuments();
  console.log(JSON.stringify(counts));
} else if (mode === "verify") {
  const problems = [];
  let checked = 0;
  for await (const rec of StoredFile.find({ deletedAt: null, backend: "disk" }).lean()) {
    checked += 1;
    const full = path.resolve(privateRoot(), rec.key);
    const buf = await fs.readFile(full).catch(() => null);
    if (!buf) problems.push(`${rec._id}: bytes missing (${rec.key})`);
    else if (buf.length !== rec.size || sha(buf) !== rec.sha256) problems.push(`${rec._id}: size or checksum differs`);
  }
  const remote = await StoredFile.countDocuments({ deletedAt: null, backend: { $ne: "disk" } });
  console.log(JSON.stringify({ checked, problems: problems.length, remoteNotChecked: remote }));
  for (const p of problems.slice(0, 50)) console.error(p);
  if (problems.length) exit = 1;
} else if (mode === "fingerprint") {
  const collections = {};
  for (const name of (await db.listCollections().toArray()).map((c) => c.name).sort()) {
    if (DERIVED.has(name)) continue;
    const docs = await db.collection(name).find({}).sort({ _id: 1 }).toArray();
    collections[name] = `${docs.length}:${sha(JSON.stringify(docs))}`;
  }
  const files = {};
  for (const [label, root] of [["uploads", uploadRoot()], ["private", privateRoot()]]) {
    for (const rel of await walk(root)) files[`${label}/${rel}`] = sha(await fs.readFile(path.join(root, rel)));
  }
  console.log(JSON.stringify({ collections, files }));
} else if (mode === "derived") {
  // The seller index holds exactly the eligible sellers (services/sellerIndex.js ELIGIBLE)
  const { ELIGIBLE } = await import("../services/sellerIndex.js");
  const { default: User } = await import("../models/user.model.js");
  const eligible = new Set((await User.find(ELIGIBLE).select("_id").lean()).map((u) => String(u._id)));
  const indexed = new Set((await db.collection("sellerindexes").find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId));
  const missing = [...eligible].filter((id) => !indexed.has(id)).length;
  const extra = [...indexed].filter((id) => !eligible.has(id)).length;
  console.log(JSON.stringify({ sellerIndex: { eligible: eligible.size, indexed: indexed.size, missing, extra } }));
  if (missing || extra) exit = 1;
} else {
  console.error("usage: node scripts/backupCheck.js counts | verify | fingerprint | derived");
  exit = 2;
}
await mongoose.disconnect();
process.exit(exit);

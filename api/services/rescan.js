// Scan files that were stored before malware scanning was turned on (or while it was off):
// private files without `scannedAt`, and every public upload (those have no record to mark).
// An infected private file is copied to the quarantine and unlinked (deletePrivate: its links
// stop working); an infected public file is moved out of the served folder. Run it once after
// enabling scanning, and after a ClamAV signature update if you want old files rechecked:
//   docker compose exec api node scripts/scanFiles.js
import fs from "node:fs/promises";
import path from "node:path";
import env from "../config/env.js";
import StoredFile from "../models/storedFile.model.js";
import { clamdScan } from "./malwareScan.js";
import { drop, publicKeys, restore, vaultKey } from "./fileVault.js";
import { deletePrivate, privateRoot, quarantineBuffer, uploadRoot } from "./storage.js";

export const rescanFiles = async ({ log = () => {} } = {}) => {
  if (env.MALWARE_SCAN !== "clamav") throw new Error("Set MALWARE_SCAN=clamav (and a reachable clamd) to rescan files.");
  const report = { scanned: 0, privateScanned: 0, publicScanned: 0, infected: 0, missing: 0, notOnDisk: 0 };

  const cursor = StoredFile.find({ deletedAt: null, scannedAt: null }).cursor();
  for await (const rec of cursor) {
    if (rec.backend !== "disk") {
      report.notOnDisk += 1; // Cloudinary: scanned at upload only
      continue;
    }
    const at = path.resolve(privateRoot(), rec.key);
    await restore(vaultKey("private", rec.key), at).catch(() => {}); // the disk may have been wiped
    const buffer = await fs.readFile(at).catch(() => null);
    if (!buffer) {
      report.missing += 1;
      continue;
    }
    const scan = await clamdScan(buffer);
    report.scanned += 1;
    report.privateScanned += 1;
    if (scan.clean) {
      await StoredFile.updateOne({ _id: rec._id }, { $set: { scannedAt: new Date() } });
      continue;
    }
    report.infected += 1;
    await quarantineBuffer({ buffer, fileName: rec.fileName, fileType: rec.fileType, ownerId: rec.ownerId, folder: rec.folder, signature: scan.signature, source: "rescan", storedFileId: String(rec._id) });
    await deletePrivate(rec);
    log(`infected: private ${rec.folder}/${rec.fileName} (${rec._id}): ${scan.signature}`);
  }

  const root = uploadRoot();
  for (const key of await publicKeys()) await restore(vaultKey("public", key), path.join(root, key)).catch(() => { report.missing += 1; });
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (!e.isFile()) continue;
    const full = path.join(e.parentPath ?? e.path, e.name);
    const buffer = await fs.readFile(full).catch(() => null);
    if (!buffer) continue;
    const scan = await clamdScan(buffer);
    report.scanned += 1;
    report.publicScanned += 1;
    if (scan.clean) continue;
    report.infected += 1;
    const rel = path.relative(root, full);
    await quarantineBuffer({ buffer, fileName: path.basename(rel), folder: rel.split(path.sep)[0] || "public", signature: scan.signature, source: "rescan", publicPath: rel });
    await drop(vaultKey("public", rel)); // or the next visit would bring it back
    await fs.rm(full, { force: true });
    log(`infected: public ${rel}: ${scan.signature}`);
  }
  return report;
};

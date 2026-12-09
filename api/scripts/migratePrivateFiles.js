// Move files uploaded before private storage existed out of the public folder.
//   node scripts/migratePrivateFiles.js                    dry run: what would move
//   node scripts/migratePrivateFiles.js --apply            move them; public copies go to quarantine
//   node scripts/migratePrivateFiles.js --restore <runId>  dry run of undoing a run (add --apply)
// Add --fetch-remote to also copy files hosted on public Cloudinary URLs (their public
// originals must then be deleted from the Cloudinary console; untested against a real
// account, see docs/FILE_STORAGE.md). Every run writes a manifest under
// PRIVATE_UPLOAD_DIR/_migrations/.
import mongoose from "mongoose";
import env from "../config/env.js";
import { migratePrivateFiles, restoreMigration } from "../services/fileMigration.js";

const apply = process.argv.includes("--apply");
const fetchRemote = process.argv.includes("--fetch-remote");
const restoreAt = process.argv.indexOf("--restore");
await mongoose.connect(env.MONGO);
if (restoreAt > 0) {
  const r = await restoreMigration(process.argv[restoreAt + 1], { apply });
  console.log(`${apply ? "Restored" : "Would restore"} ${r.files} public file(s) and ${r.references} reference(s) of run ${r.runId}${apply ? `; ${r.removed} private copies deleted` : ""}.`);
  if (r.problems.length) console.log("Needs attention:", r.problems);
} else {
  const r = await migratePrivateFiles({ apply, fetchRemote });
  console.log(`${apply ? "Moved" : "Would move"} ${r.moved} file(s)${r.reused ? ` (${r.reused} reference(s) to files already moved)` : ""}${apply ? ` in ${r.documents} record(s); ${r.removed} public copies quarantined` : ""}.`);
  if (apply) console.log(`Run ${r.runId}. Manifest: ${r.manifest}${r.quarantine ? `\nQuarantine: ${r.quarantine} (delete it once the site is checked; --restore ${r.runId} undoes the run)` : ""}`);
  if (r.missing.length) console.log(`Missing on disk (reference left as is): ${r.missing.length}`, r.missing.slice(0, 20));
  if (r.remote.length) console.log(`On public Cloudinary URLs (rerun with --fetch-remote): ${r.remote.length}`);
  if (r.external.length) console.log(`Outside links left untouched: ${r.external.length}`);
}
await mongoose.disconnect();

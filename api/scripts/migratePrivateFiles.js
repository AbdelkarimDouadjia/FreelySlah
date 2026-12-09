// Move files uploaded before private storage existed out of the public folder.
//   node scripts/migratePrivateFiles.js            dry run: what would move
//   node scripts/migratePrivateFiles.js --apply    move them and erase the public copies
//   add --fetch-remote to also copy files hosted on public Cloudinary URLs (their public
//   originals must then be deleted from the Cloudinary console; see docs/FILE_STORAGE.md)
import mongoose from "mongoose";
import env from "../config/env.js";
import { migratePrivateFiles } from "../services/fileMigration.js";

const apply = process.argv.includes("--apply");
const fetchRemote = process.argv.includes("--fetch-remote");
await mongoose.connect(env.MONGO);
const r = await migratePrivateFiles({ apply, fetchRemote });
console.log(`${apply ? "Moved" : "Would move"} ${r.moved} file(s)${apply ? ` in ${r.documents} record(s); ${r.removed} public copies erased` : ""}.`);
if (r.missing.length) console.log(`Missing on disk (reference left as is): ${r.missing.length}`, r.missing.slice(0, 20));
if (r.remote.length) console.log(`On public Cloudinary URLs (rerun with --fetch-remote): ${r.remote.length}`);
if (r.external.length) console.log(`Outside links left untouched: ${r.external.length}`);
await mongoose.disconnect();

// Scan stored files with ClamAV and quarantine infected ones (see services/rescan.js).
//   docker compose exec api node scripts/scanFiles.js
import mongoose from "mongoose";
import env from "../config/env.js";
import { rescanFiles } from "../services/rescan.js";

await mongoose.connect(env.MONGO);
try {
  const report = await rescanFiles({ log: (l) => console.log(l) });
  console.log(JSON.stringify(report));
  process.exitCode = report.infected ? 2 : 0;
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}

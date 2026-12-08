// Compare every wallet balance with its ledger. Exit code 1 when any drift is found.
//   npm run reconcile
import mongoose from "mongoose";
import env from "../config/env.js";
import { reconcileWallets } from "../services/ledger.js";

await mongoose.connect(env.MONGO);
const drift = await reconcileWallets();
if (drift.length) {
  console.error(`Wallet drift found for ${drift.length} user(s):`);
  console.table(drift);
} else {
  console.log("All wallet balances match the ledger.");
}
await mongoose.disconnect();
process.exit(drift.length ? 1 : 0);

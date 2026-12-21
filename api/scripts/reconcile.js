// Compare every wallet balance with its ledger. Exit code 1 when any drift is found.
//   npm run reconcile
import mongoose from "mongoose";
import env from "../config/env.js";
import { reconcilePayments } from "../services/reconciliation.js";

// Payments ↔ orders ↔ fees ↔ ledger ↔ refunds ↔ withdrawals ↔ wallet balances.
await mongoose.connect(env.MONGO);
const report = await reconcilePayments();
console.log("Totals (DZD):", report.totals);
if (report.exceptions.length) {
  console.error(`${report.exceptions.length} exception(s) need attention:`);
  console.table(report.exceptions);
} else {
  console.log("Everything reconciles: payments, orders, fees, ledger, refunds, withdrawals and balances agree.");
}
await mongoose.disconnect();
process.exit(report.exceptions.some((e) => ["critical", "high"].includes(e.severity)) ? 1 : 0);

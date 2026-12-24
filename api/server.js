import { drainMatchNotifications } from "./services/matching.js";
import http from "node:http";
import { purgeOrphanFiles } from "./services/storage.js";
import mongoose from "mongoose";
import env, { assertProductionConfig } from "./config/env.js";
import { createApp } from "./app.js";
import { initSocket } from "./services/socket.js";
import { ensureAdmin } from "./scripts/ensureAdmin.js";
import { log } from "./services/log.js";
import User from "./models/user.model.js";
import Gig from "./models/gig.model.js";
import { supportsTransactions } from "./services/db.js";
import { paymentMaintenance } from "./services/orders.js";
import { expireBookings, remindBookings } from "./services/booking.js";
import { settleVisits } from "./services/visits.js";
import { pruneSellerIndex, syncSellerIndex } from "./services/sellerIndex.js";
import { migrateTeamDrafts } from "./services/teamDiscovery.js";
import { scheduleJob, recordReconciliation } from "./services/metrics.js";
import { reconcilePayments } from "./services/reconciliation.js";
import { checkMail, mailEnabled } from "./services/mailer.js";
import { sendNotificationMail } from "./services/notificationMail.js";
import { handOverRuns, recoverRuns } from "./services/agents/runner.js";

// One-off for gigs created before locations were copied from the seller's profile
const backfillGigLocations = async () => {
  const sellers = await Gig.distinct("userId", { $or: [{ location: "" }, { location: { $exists: false } }] });
  for (const id of sellers) {
    const u = await User.findById(id).select("state city").lean();
    if (u && (u.state || u.city)) await Gig.updateMany({ userId: id }, { location: u.state || u.city });
  }
};

mongoose.set("strictQuery", true);

const start = async () => {
  assertProductionConfig();

  await mongoose.connect(env.MONGO, { serverSelectionTimeoutMS: 15000 });
  console.log("Connected to MongoDB");
  if (!(await supportsTransactions())) {
    const msg = "MongoDB is not a replica set, so money operations can't run in transactions.";
    if (env.isProd) throw new Error(`${msg} Use the bundled docker-compose MongoDB or a replica set / Atlas.`);
    console.warn(`[db] ${msg} Fine for local development only.`);
  }
  await mongoose.syncIndexes().catch((e) => console.warn("[db] index sync warning:", e.message));
  await User.updateMany({ isOnline: true }, { isOnline: false }); // reset stale presence
  await ensureAdmin();
  await backfillGigLocations().catch((e) => console.warn("[db] gig location backfill:", e.message));

  // Background jobs: each run is timed and counted (services/metrics.js); a failure is logged,
  // counted and retried at the next interval. Their freshness shows in /api/health/ready.
  // Every 5 minutes: finish interrupted activations, catch missed webhooks, expire reservations
  scheduleJob("payment_maintenance", 5 * 60000, paymentMaintenance);
  // Every 5 minutes: unanswered appointment requests past their expiry free their slot
  // and visits that ended settle their fee (caught up here if the request that ended them crashed)
  scheduleJob("booking_expiry", 5 * 60000, async () => {
    await expireBookings();
    await settleVisits();
  });
  // Every 10 minutes: remind both sides of the next day's appointments
  scheduleJob("booking_reminders", 10 * 60000, () => remindBookings());
  // Hourly: erase private uploads that were never attached to anything within a day
  scheduleJob("orphan_file_purge", 60 * 60000, purgeOrphanFiles);
  // Matching index: built (or rebuilt for a new INDEX_VERSION) in the background at start, pruned hourly
  syncSellerIndex({ force: true }).catch((e) => console.warn("[matching] index sync:", e.message));
  scheduleJob("seller_index_prune", 60 * 60000, pruneSellerIndex, { runNow: false });
  // Hourly: compare orders, payments and the ledger; the exception counts become alertable metrics
  scheduleJob("reconciliation", 60 * 60000, async () => {
    const report = await reconcilePayments();
    recordReconciliation(report);
    const high = report.exceptions.filter((e) => ["critical", "high"].includes(e.severity));
    if (high.length) log.warn("reconciliation found exceptions", { count: report.exceptions.length, high: high.length, kinds: [...new Set(high.map((e) => e.kind))] });
  });

  // Every 2 minutes: email what people missed while away. A free host stops 15 minutes after the last
  // visit, so the wait (5 minutes) and this interval must fit in that time.
  if (mailEnabled()) scheduleJob("mail_check", 60 * 60000, checkMail);
  if (mailEnabled() || env.MAIL_CAPTURE) {
    scheduleJob("notification_mail", 2 * 60000, sendNotificationMail);
  }

  // Every minute: agent runs left behind by a server that stopped. Queued ones start again, and one cut
  // off mid-way becomes retryable. Runs still alive on the previous server during a deploy are left alone.
  if (env.AGENTS_ENABLED) scheduleJob("agent_recovery", 60000, recoverRuns);

  // Teams saved before team versions existed
  await migrateTeamDrafts().catch((e) => console.warn("[teams] migration:", e.message));

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);

  // The native review runs on a separate loopback address. Container bindings are unchanged.
  const listen = process.env.FREELY_REVIEW_LOOPBACK === "1" ? { port: env.PORT, host: "127.0.0.2" } : env.PORT;
  server.listen(listen, () => {
    console.log(`FreelySlah API listening on :${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (sig) => {
    console.log(`${sig} received, shutting down…`);
    const handedOver = handOverRuns().catch((e) => console.warn("[agents] hand-over:", e.message));
    server.close(async () => {
      await handedOver;
      await drainMatchNotifications();
      await mongoose.disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

process.on("unhandledRejection", (err) => log.error("unhandled rejection", { err }));

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

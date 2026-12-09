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
import { expireBookings } from "./services/booking.js";
import { settleVisits } from "./services/visits.js";
import { pruneSellerIndex, syncSellerIndex } from "./services/sellerIndex.js";
import { migrateTeamDrafts } from "./services/teamDiscovery.js";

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

  // Every 5 minutes: finish interrupted activations, catch missed webhooks, expire reservations
  const sweep = () => paymentMaintenance().catch((e) => console.warn("[payments] maintenance:", e.message));
  setInterval(sweep, 5 * 60000).unref();
  sweep();

  // Every 5 minutes: unanswered appointment requests past their expiry free their slot
  // and visits that ended settle their fee (caught up here if the request that ended them crashed)
  const expire = () =>
    expireBookings()
      .then(() => settleVisits())
      .catch((e) => console.warn("[bookings] expiry:", e.message));
  setInterval(expire, 5 * 60000).unref();

  // Hourly: erase private uploads that were never attached to anything within a day
  const purge = () => purgeOrphanFiles().catch((e) => console.warn("[files] orphan purge:", e.message));
  setInterval(purge, 60 * 60000).unref();

  // Matching index: built (or rebuilt for a new INDEX_VERSION) in the background at start, pruned hourly
  syncSellerIndex({ force: true }).catch((e) => console.warn("[matching] index sync:", e.message));
  const prune = () => pruneSellerIndex().catch((e) => console.warn("[matching] index prune:", e.message));
  setInterval(prune, 60 * 60000).unref();

  // Teams saved before team versions existed
  await migrateTeamDrafts().catch((e) => console.warn("[teams] migration:", e.message));

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);

  server.listen(env.PORT, () => {
    console.log(`FreelySlah API listening on :${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (sig) => {
    console.log(`${sig} received, shutting down…`);
    server.close(() => mongoose.disconnect().finally(() => process.exit(0)));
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

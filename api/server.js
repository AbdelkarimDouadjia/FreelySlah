import http from "node:http";
import mongoose from "mongoose";
import env, { assertProductionConfig } from "./config/env.js";
import { createApp } from "./app.js";
import { initSocket } from "./services/socket.js";
import { ensureAdmin } from "./scripts/ensureAdmin.js";
import User from "./models/user.model.js";

mongoose.set("strictQuery", true);

const start = async () => {
  assertProductionConfig();

  await mongoose.connect(env.MONGO, { serverSelectionTimeoutMS: 15000 });
  console.log("Connected to MongoDB");
  await mongoose.syncIndexes().catch((e) => console.warn("[db] index sync warning:", e.message));
  await User.updateMany({ isOnline: true }, { isOnline: false }); // reset stale presence
  await ensureAdmin();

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

process.on("unhandledRejection", (err) => console.error("[unhandledRejection]", err));

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

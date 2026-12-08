/**
 * Create or promote an administrator.
 *   npm run create-admin -- admin@example.com "a-strong-password"
 * (or set ADMIN_EMAIL / ADMIN_PASSWORD and run without arguments)
 */
import mongoose from "mongoose";
import env from "../config/env.js";
import { ensureAdmin } from "./ensureAdmin.js";

const [email, password] = process.argv.slice(2);
if (email) env.ADMIN_EMAIL = email;
if (password) env.ADMIN_PASSWORD = password;

if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
  console.error('Usage: npm run create-admin -- <email> "<password>"');
  process.exit(1);
}
if (env.ADMIN_PASSWORD.length < 10) {
  console.error("Use an admin password of at least 10 characters.");
  process.exit(1);
}

await mongoose.connect(env.MONGO);
const admin = await ensureAdmin();
console.log(`Admin ready: ${admin.email}`);
await mongoose.disconnect();

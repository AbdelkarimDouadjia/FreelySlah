import bcrypt from "bcryptjs";
import env from "../config/env.js";
import User from "../models/user.model.js";

/**
 * Create (or promote) the platform administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
 * Safe to run on every start.
 */
export const ensureAdmin = async () => {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return null;
  const email = env.ADMIN_EMAIL.toLowerCase().trim();
  let admin = await User.findOne({ email });
  if (admin) {
    if (admin.role !== "admin") {
      admin.role = "admin";
      await admin.save();
      console.log(`[admin] promoted ${email} to admin`);
    }
    return admin;
  }
  admin = await User.create({
    username: "admin",
    fname: "Platform",
    lname: "Admin",
    displayName: "FreelySlah Admin",
    email,
    password: bcrypt.hashSync(env.ADMIN_PASSWORD, 10),
    country: "Algeria",
    role: "admin",
    profileCompleted: true,
  });
  console.log(`[admin] created admin account ${email}`);
  return admin;
};

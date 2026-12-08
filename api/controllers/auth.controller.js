import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { createRemoteJWKSet, jwtVerify } from "jose";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { setAuthCookie, clearAuthCookie, readToken } from "../middleware/jwt.js";
import { sendMail, layout, escapeHtml } from "../services/mailer.js";
import env from "../config/env.js";

const slug = (s = "") =>
  String(s)
    .normalize("NFKD")
    .replace(/[^\w]+/g, "")
    .toLowerCase()
    .slice(0, 20) || "user";

const uniqueUsername = async (base) => {
  const root = slug(base);
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? root : `${root}${crypto.randomInt(1000, 99999)}`;
    if (!(await User.exists({ username: candidate }))) return candidate;
  }
  return `${root}${Date.now().toString(36)}`;
};

const registerSchema = z.object({
  fname: z.string().trim().min(1, "First name is required").max(60),
  lname: z.string().trim().min(1, "Last name is required").max(60),
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  country: z.string().trim().max(80).optional().default("Algeria"),
  username: z.string().trim().max(40).optional(),
  img: z.string().max(1000).optional(),
});

export const register = asyncHandler(async (req, res) => {
  const data = validate(registerSchema, req.body);
  if (await User.exists({ email: data.email })) throw createError(409, "An account with this email already exists.");

  const user = await User.create({
    ...data,
    country: data.country && data.country !== "N/A" ? data.country : "Algeria",
    username: await uniqueUsername(data.username || `${data.fname}${data.lname}`),
    password: bcrypt.hashSync(data.password, 10),
  });

  setAuthCookie(res, user);
  res.status(201).json(user);
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = validate(loginSchema, req.body);
  const user = await User.findOne({ email });
  // Same message for unknown email and wrong password to avoid account enumeration
  if (!user || !bcrypt.compareSync(password, user.password)) {
    throw createError(400, "Wrong email or password!");
  }
  if (user.isSuspended) throw createError(403, "Your account has been suspended. Contact support.");

  user.isOnline = true;
  await user.save();
  setAuthCookie(res, user);
  res.status(200).json(user);
});

export const logout = asyncHandler(async (req, res) => {
  const token = readToken(req);
  if (token) {
    try {
      const { id } = jwt.verify(token, env.JWT_KEY);
      await User.updateOne({ _id: id }, { isOnline: false, lastSeenAt: new Date() });
    } catch {
      /* token invalid/expired: still clear the cookie */
    }
  }
  clearAuthCookie(res);
  res.status(200).json({ message: "User has been logged out." });
});

export const me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw createError(404, "User not found!");
  res.json(user);
});

// ---------- Google sign-in (Firebase Auth ID token) ----------
const firebaseJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

export const verifyFirebaseIdToken = async (idToken) => {
  if (!env.FIREBASE_PROJECT_ID) {
    throw createError(503, "Google sign-in is not configured on the server (FIREBASE_PROJECT_ID).");
  }
  try {
    const { payload } = await jwtVerify(idToken, firebaseJwks, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      audience: env.FIREBASE_PROJECT_ID,
    });
    if (!payload.email) throw new Error("no email");
    return payload;
  } catch (err) {
    if (err.status) throw err;
    throw createError(401, "Google sign-in could not be verified. Please try again.");
  }
};

export const google = asyncHandler(async (req, res) => {
  const { idToken, country } = req.body || {};
  if (!idToken) throw createError(400, "Missing Google ID token.");
  const claims = await verifyFirebaseIdToken(idToken);
  const email = String(claims.email).toLowerCase();

  let user = await User.findOne({ email });
  if (user) {
    if (user.isSuspended) throw createError(403, "Your account has been suspended. Contact support.");
    user.isOnline = true;
    if (!user.img && claims.picture) user.img = claims.picture;
    await user.save();
    setAuthCookie(res, user);
    return res.status(200).json(user);
  }

  const name = String(claims.name || email.split("@")[0]).trim();
  const [first, ...rest] = name.split(/\s+/);
  user = await User.create({
    username: await uniqueUsername(name),
    fname: first || name,
    lname: rest.join(" ") || first || name,
    email,
    password: bcrypt.hashSync(crypto.randomBytes(24).toString("hex"), 10),
    authProvider: "google",
    hasPassword: false,
    img: claims.picture,
    country: country || "Algeria",
    isOnline: true,
  });
  setAuthCookie(res, user);
  res.status(201).json(user);
});

// ---------- Password management ----------
const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = validate(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  const user = await User.findOne({ email });
  // Always answer the same way to avoid leaking which emails are registered
  const answer = { message: "If an account exists for this email, a reset link has been sent." };
  if (!user) return res.json(answer);

  const token = crypto.randomBytes(32).toString("hex");
  user.resetPasswordTokenHash = hashToken(token);
  user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const link = `${env.FRONTEND_URL}/reset-password?token=${token}&email=${encodeURIComponent(email)}`;
  await sendMail({
    to: email,
    subject: "Reset your FreelySlah password",
    text: `Hi ${user.fname},\n\nUse this link to reset your password (valid for 1 hour):\n${link}\n\nIf you didn't ask for this, ignore this email.`,
    html: layout(
      "Reset your password",
      `<p>Hi ${escapeHtml(user.fname)},</p><p>Click the button below to choose a new password. The link is valid for 1 hour.</p>
       <p><a href="${link}" style="background:#0E9F6E;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Reset password</a></p>
       <p style="font-size:12px;color:#666">If you didn't ask for this, you can ignore this email.</p>`
    ),
  });
  res.json({ ...answer, ...(env.isTest ? { token } : {}) });
});

const resetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  token: z.string().min(10),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { email, token, password } = validate(resetSchema, req.body);
  const user = await User.findOne({
    email,
    resetPasswordTokenHash: hashToken(token),
    resetPasswordExpires: { $gt: new Date() },
  }).select("+resetPasswordTokenHash +resetPasswordExpires");
  if (!user) throw createError(400, "This reset link is invalid or has expired.");

  user.password = bcrypt.hashSync(password, 10);
  user.hasPassword = true;
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  res.json({ message: "Your password has been reset. You can now log in." });
});

const changeSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = validate(changeSchema, req.body);
  const user = await User.findById(req.userId);
  if (!user) throw createError(404, "User not found!");
  if (user.hasPassword !== false) {
    if (!currentPassword || !bcrypt.compareSync(currentPassword, user.password)) {
      throw createError(400, "Your current password is incorrect.");
    }
  }
  user.password = bcrypt.hashSync(newPassword, 10);
  user.hasPassword = true;
  await user.save();
  res.json({ message: "Password updated successfully." });
});

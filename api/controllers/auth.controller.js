import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { createRemoteJWKSet, jwtVerify } from "jose";
import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, validate } from "../utils/helpers.js";
import { setAuthCookie, clearAuthCookie, readToken, renewSession, endSession, sessionId } from "../middleware/jwt.js";
import { closeConnections, closeSession } from "../services/socket.js";
import { accountMail } from "../services/accountMail.js";
import { assertPassword, MAX_LENGTH } from "../services/passwordPolicy.js";
import * as totp from "../services/totp.js";
import env from "../config/env.js";
import { resolveCountry } from "../config/countries.js";
import { resolveTimeZone } from "../config/timezones.js";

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

/** The language the site is shown in: the web app sends it with every request. */
const siteLanguage = (req) => (req.get("accept-language") && req.acceptsLanguages("en", "fr", "ar")) || undefined;
/** Kept for the emails nobody asks for on the spot (services/notificationMail.js). */
const rememberLanguage = async (req, user) => {
  const lang = siteLanguage(req);
  if (!lang || user.lang === lang) return;
  user.lang = lang;
  await User.updateOne({ _id: user._id }, { $set: { lang } }, { timestamps: false });
};

const registerSchema = z.object({
  fname: z.string().trim().min(1, "First name is required").max(60),
  lname: z.string().trim().min(1, "Last name is required").max(60),
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z.string().max(MAX_LENGTH),
  country: z.string().trim().max(80).optional().default("Algeria"),
  countryCode: z.string().trim().max(8).optional(),
  timezone: z.string().trim().max(64).optional(),
  username: z.string().trim().max(40).optional(),
  img: z.string().max(1000).optional(),
});

export const register = asyncHandler(async (req, res) => {
  const data = validate(registerSchema, req.body);
  assertPassword(data.password, data);
  if (await User.exists({ email: data.email })) throw createError(409, "An account with this email already exists.");

  const rawCountry = data.countryCode || (data.country && data.country !== "N/A" ? data.country : "Algeria");
  const resolvedCountry = resolveCountry(rawCountry);
  if (!resolvedCountry) throw createError(400, "Choose a valid country.");
  let timezone;
  if (data.timezone) {
    timezone = resolveTimeZone(data.timezone);
    if (!timezone) throw createError(400, "Choose a valid time zone.");
  }

  const user = await User.create({
    ...data,
    country: resolvedCountry.name,
    countryCode: resolvedCountry.code,
    ...(timezone ? { timezone } : {}),
    username: await uniqueUsername(data.username || `${data.fname}${data.lname}`),
    password: bcrypt.hashSync(data.password, 10),
    lang: siteLanguage(req),
  });
  await sendEmailToken(req, user, "verify");

  setAuthCookie(res, user);
  res.status(201).json(user);
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z.string().min(1, "Password is required"),
});

// A short-lived token proving the password step passed; only /auth/mfa/login accepts it.
const MFA_LOGIN_MINUTES = 5;
const signMfaToken = (user) =>
  jwt.sign({ id: String(user._id), purpose: "mfa", v: user.tokenVersion || 0 }, env.JWT_KEY, {
    expiresIn: `${MFA_LOGIN_MINUTES}m`,
  });

/** Finish a login: MFA users get a challenge instead of a session. */
const completeLogin = async (req, res, user, status = 200) => {
  if (user.mfa?.enabled) {
    return res.status(200).json({ mfaRequired: true, mfaToken: signMfaToken(user) });
  }
  await rememberLanguage(req, user);
  user.isOnline = true;
  await user.save();
  setAuthCookie(res, user);
  return res.status(status).json(user);
};

export const login = asyncHandler(async (req, res) => {
  const { email, password } = validate(loginSchema, req.body);
  const user = await User.findOne({ email }).select("+password +failedLogins +lockedUntil");
  // Per-account lockout on top of the per-IP rate limit (slows distributed guessing)
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    throw createError(429, "Too many failed attempts. Try again later or reset your password.");
  }
  // Same message for unknown email and wrong password to avoid account enumeration
  if (!user || user.deletedAt || !bcrypt.compareSync(password, user.password)) {
    if (user && !user.deletedAt) {
      const failed = (user.failedLogins || 0) + 1;
      const lock = failed >= env.LOGIN_MAX_FAILURES;
      await User.updateOne(
        { _id: user._id },
        lock
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60 * 1000) }
          : { failedLogins: failed }
      );
    }
    throw createError(400, "Wrong email or password!");
  }
  if (user.isSuspended) throw createError(403, "Your account has been suspended. Contact support.");
  if (user.failedLogins || user.lockedUntil) {
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  }
  return completeLogin(req, res, user);
});

// POST /auth/mfa/login { mfaToken, code }  (code = 6-digit TOTP or a recovery code)
export const mfaLogin = asyncHandler(async (req, res) => {
  const { mfaToken, code } = validate(z.object({ mfaToken: z.string().min(10), code: z.string().trim().min(6).max(20) }), req.body);
  let payload;
  try {
    payload = jwt.verify(mfaToken, env.JWT_KEY);
  } catch {
    throw createError(401, "This sign-in attempt has expired. Please log in again.");
  }
  if (payload.purpose !== "mfa") throw createError(401, "Invalid sign-in attempt.");
  const user = await User.findById(payload.id).select("+mfa.secret +mfa.lastStep +mfa.recoveryHashes +failedLogins +lockedUntil");
  if (!user || user.isSuspended || user.deletedAt || (payload.v || 0) !== (user.tokenVersion || 0) || !user.mfa?.enabled) {
    throw createError(401, "Invalid sign-in attempt.");
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw createError(429, "Too many failed attempts. Try again later.");
  }
  if (!(await consumeMfaCode(user, code))) {
    // Wrong codes count towards the same lockout as wrong passwords
    const failed = (user.failedLogins || 0) + 1;
    await User.updateOne(
      { _id: user._id },
      failed >= env.LOGIN_MAX_FAILURES
        ? { failedLogins: 0, lockedUntil: new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60 * 1000) }
        : { failedLogins: failed }
    );
    throw createError(400, "That code is not valid. Check your authenticator app.");
  }
  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  await rememberLanguage(req, user);
  user.isOnline = true;
  await user.save();
  setAuthCookie(res, user, { mfa: true });
  res.json(user);
});

export const logout = asyncHandler(async (req, res) => {
  const token = readToken(req);
  if (token) {
    let session = null;
    try {
      session = jwt.verify(token, env.JWT_KEY);
    } catch {
      /* token invalid/expired: still clear the cookie */
    }
    if (session && !session.purpose) {
      await endSession(session);
      closeSession(sessionId(session));
      await User.updateOne({ _id: session.id }, { isOnline: false, lastSeenAt: new Date() });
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

/** Who is signed in, for the app's first request: a visitor is a normal answer ({ user: null }), not an error. */
export const session = asyncHandler(async (req, res) => {
  const user = req.userId ? await User.findById(req.userId) : null;
  if (user) {
    await rememberLanguage(req, user);
    renewSession(req, res);
  }
  res.set("Cache-Control", "no-store").json({ user });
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
  const { idToken, country, countryCode, timezone } = req.body || {};
  if (!idToken) throw createError(400, "Missing Google ID token.");
  const claims = await verifyFirebaseIdToken(idToken);
  const email = String(claims.email).toLowerCase();

  // Google has checked the address when it says so; that counts as verification
  const googleVerified = claims.email_verified === true;
  let user = await User.findOne({ email });
  if (user) {
    if (user.deletedAt) throw createError(403, "This account was deleted.");
    if (user.isSuspended) throw createError(403, "Your account has been suspended. Contact support.");
    if (!user.img && claims.picture) user.img = claims.picture;
    if (googleVerified && !user.emailVerified) {
      user.emailVerified = true;
      user.emailVerifiedAt = new Date();
    }
    return completeLogin(req, res, user);
  }

  const resolvedCountry = resolveCountry(countryCode || country) || { code: "DZ", name: "Algeria" };
  const resolvedTz = timezone ? resolveTimeZone(timezone) : null;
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
    country: resolvedCountry.name,
    countryCode: resolvedCountry.code,
    ...(resolvedTz ? { timezone: resolvedTz } : {}),
    isOnline: true,
    emailVerified: googleVerified,
    emailVerifiedAt: googleVerified ? new Date() : undefined,
  });
  if (!googleVerified) await sendEmailToken(req, user, "verify");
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
  await accountMail(req, email, "reset", link, 1);
  res.json({ ...answer, ...(env.isTest ? { token } : {}) });
});

const resetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  token: z.string().min(10),
  password: z.string().max(MAX_LENGTH),
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { email, token, password } = validate(resetSchema, req.body);
  const user = await User.findOne({
    email,
    resetPasswordTokenHash: hashToken(token),
    resetPasswordExpires: { $gt: new Date() },
  }).select("+resetPasswordTokenHash +resetPasswordExpires");
  if (!user) throw createError(400, "This reset link is invalid or has expired.");
  assertPassword(password, user);

  // Single use: the conditional update fails if another request used the token first
  const done = await User.updateOne(
    { _id: user._id, resetPasswordTokenHash: hashToken(token) },
    {
      $set: {
        password: bcrypt.hashSync(password, 10),
        hasPassword: true,
        failedLogins: 0,
        // The link reached this mailbox, so the address is proven
        ...(!user.emailVerified && { emailVerified: true, emailVerifiedAt: new Date() }),
      },
      $unset: { resetPasswordTokenHash: 1, resetPasswordExpires: 1, lockedUntil: 1 },
      $inc: { tokenVersion: 1 }, // log out every existing session
    }
  );
  if (!done.modifiedCount) throw createError(400, "This reset link is invalid or has expired.");
  closeConnections(user._id);
  res.json({ message: "Your password has been reset. You can now log in." });
});

const changeSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().max(MAX_LENGTH),
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = validate(changeSchema, req.body);
  const user = await User.findById(req.userId).select("+password");
  if (!user) throw createError(404, "User not found!");
  if (user.hasPassword !== false) {
    if (!currentPassword || !bcrypt.compareSync(currentPassword, user.password)) {
      throw createError(400, "Your current password is incorrect.");
    }
  }
  assertPassword(newPassword, user);
  user.password = bcrypt.hashSync(newPassword, 10);
  user.hasPassword = true;
  user.tokenVersion = (user.tokenVersion || 0) + 1; // other sessions end; this one is renewed
  await user.save();
  closeConnections(user._id);
  setAuthCookie(res, user, { mfa: !!req.auth?.mfa });
  res.json({ message: "Password updated successfully. You were logged out on other devices." });
});

// POST /auth/logout-all: end every session, this one included
export const logoutAll = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.userId }, { $inc: { tokenVersion: 1 }, isOnline: false });
  closeConnections(req.userId);
  clearAuthCookie(res);
  res.json({ message: "You were logged out on every device." });
});

// ---------- Email verification and email change ----------
const VERIFY_HOURS = 24;
const CHANGE_HOURS = 1;
const RESEND_COOLDOWN_S = 60;
const RESEND_PER_HOUR = 5;

/** Create a single-use token (only its hash is stored) and email the link. */
async function sendEmailToken(req, user, purpose, to = user.email) {
  const token = crypto.randomBytes(32).toString("hex");
  const hours = purpose === "change" ? CHANGE_HOURS : VERIFY_HOURS;
  const now = new Date();
  await User.updateOne(
    { _id: user._id },
    {
      $set: { emailToken: { hash: hashToken(token), purpose, expires: new Date(now.getTime() + hours * 3600 * 1000) } },
      $push: { emailSends: { $each: [now], $slice: -RESEND_PER_HOUR * 2 } },
    }
  );
  const link = `${env.FRONTEND_URL}/verify-email?token=${token}`;
  const change = purpose === "change";
  await accountMail(req, to, change ? "change" : "verify", link, hours);
  return token;
}

const assertCanSend = async (userId) => {
  const u = await User.findById(userId).select("+emailSends");
  const now = Date.now();
  const recent = (u?.emailSends || []).filter((d) => now - new Date(d).getTime() < 3600 * 1000);
  const last = recent.length ? Math.max(...recent.map((d) => new Date(d).getTime())) : 0;
  if (now - last < RESEND_COOLDOWN_S * 1000) {
    throw createError(429, `Please wait ${Math.ceil((RESEND_COOLDOWN_S * 1000 - (now - last)) / 1000)} seconds before asking for another email.`);
  }
  if (recent.length >= RESEND_PER_HOUR) throw createError(429, "Too many emails sent in the last hour. Please try again later.");
};

// POST /auth/resend-verification
export const resendVerification = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (user.emailVerified && !user.pendingEmail) return res.json({ message: "Your email address is already verified." });
  await assertCanSend(user._id);
  // A pending change is re-sent to the new address; otherwise verify the current one
  if (user.pendingEmail) await sendEmailToken(req, user, "change", user.pendingEmail);
  else await sendEmailToken(req, user, "verify");
  return res.json({ message: "We sent you a new link." });
});

// POST /auth/verify-email { token }: works without being logged in (the link may be opened on another device)
export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = validate(z.object({ token: z.string().regex(/^[a-f0-9]{64}$/, "Invalid link") }), req.body);
  const hash = hashToken(token);
  const user = await User.findOne({ "emailToken.hash": hash, "emailToken.expires": { $gt: new Date() } }).select(
    "+emailToken.hash +emailToken.purpose +emailToken.expires"
  );
  if (!user) throw createError(400, "This link is invalid, was already used or has expired. Ask for a new one from your account.");

  if (user.emailToken.purpose === "change") {
    const newEmail = user.pendingEmail;
    if (!newEmail) throw createError(400, "There is no email change waiting for confirmation.");
    if (await User.exists({ email: newEmail, _id: { $ne: user._id } })) {
      await User.updateOne({ _id: user._id }, { $unset: { emailToken: 1, pendingEmail: 1 } });
      throw createError(409, "That email address is now used by another account.");
    }
    const old = user.email;
    // Conditional on the same token: a second click (or a race) finds nothing to update
    const done = await User.updateOne(
      { _id: user._id, "emailToken.hash": hash },
      {
        $set: { email: newEmail, emailVerified: true, emailVerifiedAt: new Date() },
        $unset: { emailToken: 1, pendingEmail: 1 },
        $inc: { tokenVersion: 1 },
      }
    );
    if (!done.modifiedCount) throw createError(400, "This link was already used.");
    closeConnections(user._id);
    await accountMail(req, old, "changed", newEmail);
    clearAuthCookie(res);
    return res.json({ message: "Your email address was changed. Please log in again with the new address.", changed: true });
  }

  const done = await User.updateOne(
    { _id: user._id, "emailToken.hash": hash },
    { $set: { emailVerified: true, emailVerifiedAt: new Date() }, $unset: { emailToken: 1 } }
  );
  if (!done.modifiedCount) throw createError(400, "This link was already used.");
  return res.json({ message: "Thank you, your email address is verified.", verified: true });
});

// POST /auth/change-email { newEmail, password }
export const changeEmail = asyncHandler(async (req, res) => {
  const { newEmail, password } = validate(
    z.object({ newEmail: z.string().trim().toLowerCase().email("A valid email is required"), password: z.string().min(1, "Your password is required") }),
    req.body
  );
  const user = await User.findById(req.userId).select("+password");
  if (user.hasPassword === false) throw createError(400, "Set a password first (Settings → Security), then change your email.");
  if (!bcrypt.compareSync(password, user.password)) throw createError(400, "Your password is incorrect.");
  if (newEmail === user.email) throw createError(400, "That is already your email address.");
  if (await User.exists({ email: newEmail })) throw createError(409, "An account with this email already exists.");
  await assertCanSend(user._id);
  user.pendingEmail = newEmail;
  await user.save();
  await sendEmailToken(req, user, "change", newEmail);
  await accountMail(req, user.email, "requested", newEmail);
  res.json({ message: `We sent a confirmation link to ${newEmail}. Your email changes when you open it.`, pendingEmail: newEmail });
});

// ---------- Two-factor authentication (TOTP) ----------
const RECOVERY_CODES = 8;
const newRecoveryCodes = () =>
  Array.from({ length: RECOVERY_CODES }, () => crypto.randomBytes(5).toString("hex").replace(/(.{5})/, "$1-"));
const hashRecovery = (c) => hashToken(String(c).toLowerCase().replace(/[^a-f0-9]/g, ""));

/** Accepts a TOTP code (never the same time step twice) or an unused recovery code. */
async function consumeMfaCode(user, code) {
  const step = totp.verifyCode(user.mfa.secret, code, { lastStep: user.mfa.lastStep ?? -1 });
  if (step !== null) {
    const r = await User.updateOne(
      { _id: user._id, $or: [{ "mfa.lastStep": { $exists: false } }, { "mfa.lastStep": { $lt: step } }] },
      { "mfa.lastStep": step }
    );
    return r.modifiedCount === 1;
  }
  const h = hashRecovery(code);
  if (!user.mfa.recoveryHashes?.includes(h)) return false;
  const r = await User.updateOne({ _id: user._id, "mfa.recoveryHashes": h }, { $pull: { "mfa.recoveryHashes": h } });
  return r.modifiedCount === 1;
}

// POST /auth/mfa/setup: start enrolment (needs the password)
export const mfaSetup = asyncHandler(async (req, res) => {
  const { password } = validate(z.object({ password: z.string().min(1, "Your password is required") }), req.body);
  const user = await User.findById(req.userId).select("+password");
  if (!bcrypt.compareSync(password, user.password)) throw createError(400, "Your password is incorrect.");
  if (user.mfa?.enabled) throw createError(400, "Two-factor authentication is already on.");
  const secret = totp.newSecret();
  await User.updateOne({ _id: user._id }, { "mfa.pendingSecret": secret });
  res.json({ secret, otpauthUrl: totp.otpauthUrl(secret, user.email) });
});

// POST /auth/mfa/enable { code }: confirm enrolment with a first code
export const mfaEnable = asyncHandler(async (req, res) => {
  const { code } = validate(z.object({ code: z.string().trim() }), req.body);
  const user = await User.findById(req.userId).select("+mfa.pendingSecret");
  const secret = user.mfa?.pendingSecret;
  if (!secret) throw createError(400, "Start the setup first.");
  const step = totp.verifyCode(secret, code);
  if (step === null) throw createError(400, "That code is not valid. Check the time on your phone and try again.");
  const codes = newRecoveryCodes();
  user.mfa = {
    enabled: true,
    secret,
    pendingSecret: undefined,
    lastStep: step,
    recoveryHashes: codes.map(hashRecovery),
    enabledAt: new Date(),
  };
  user.tokenVersion = (user.tokenVersion || 0) + 1; // other sessions must log in again with a code
  await user.save();
  closeConnections(user._id);
  setAuthCookie(res, user, { mfa: true });
  res.json({ message: "Two-factor authentication is on.", recoveryCodes: codes });
});

// POST /auth/mfa/disable { password, code }
export const mfaDisable = asyncHandler(async (req, res) => {
  const { password, code } = validate(z.object({ password: z.string().min(1), code: z.string().trim() }), req.body);
  const user = await User.findById(req.userId).select("+password +mfa.secret +mfa.lastStep +mfa.recoveryHashes");
  if (!user.mfa?.enabled) throw createError(400, "Two-factor authentication is not on.");
  if (!bcrypt.compareSync(password, user.password)) throw createError(400, "Your password is incorrect.");
  if (!(await consumeMfaCode(user, code))) throw createError(400, "That code is not valid.");
  await User.updateOne({ _id: user._id }, { $set: { mfa: { enabled: false } }, $inc: { tokenVersion: 1 } });
  closeConnections(user._id);
  const fresh = await User.findById(user._id);
  setAuthCookie(res, fresh);
  res.json({ message: "Two-factor authentication is off." });
});

import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import createError from "../utils/createError.js";
import User from "../models/user.model.js";
import EndedSession from "../models/endedSession.model.js";
import env from "../config/env.js";

export const COOKIE_NAME = "accessToken";

// `v` is the user's tokenVersion: bumping it (password change, "log out
// everywhere"…) invalidates every session issued before. `mfa` records that this
// session passed two-factor authentication. `sid` names this one session: signing out ends it.
export const signToken = (user, { mfa = false } = {}) =>
  jwt.sign(
    { id: String(user._id), isSeller: !!user.isSeller, role: user.role || "user", v: user.tokenVersion || 0, mfa: !!mfa, sid: crypto.randomUUID() },
    env.JWT_KEY,
    { expiresIn: env.JWT_EXPIRES_IN }
  );

export const cookieOptions = () => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAMESITE,
  path: "/",
});

export const setAuthCookie = (res, user, opts) => {
  const token = signToken(user, opts);
  sendCookie(res, token);
  return token;
};

/** The cookie lasts exactly as long as the session inside it. */
const sendCookie = (res, token) => {
  const { exp } = jwt.decode(token);
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: exp * 1000 - Date.now() });
};

const DAY_S = 24 * 60 * 60;
const MAX_SESSION_S = 30 * DAY_S;

/**
 * Someone who keeps using the site is not signed out in the middle of their work: a session older than a
 * day starts again, up to 30 days after the password was last typed. Administrators sign in every time.
 * Only the session check calls this: a cookie set by any other answer could arrive after signing out.
 * The claims are the old ones, so a session ended meanwhile (tokenVersion) stays ended.
 */
export const renewSession = (req, res) => {
  const old = req.auth;
  if (!old?.iat || !req.cookies?.[COOKIE_NAME] || req.isAdmin || old.role === "admin") return;
  const now = Math.floor(Date.now() / 1000);
  const since = old.since || old.iat;
  const exp = Math.min(now + (old.exp - old.iat), since + MAX_SESSION_S);
  if (now - old.iat < DAY_S || exp <= old.exp) return;
  sendCookie(res, jwt.sign({ ...old, since, iat: now, exp }, env.JWT_KEY));
};

/** Cookies from before sessions had an id: the account and the moment they signed in. */
export const sessionId = (p) => p.sid || `${p.id}:${p.since || p.iat}`;

/** Ends the session of a cookie for good, renewed copies included. */
export const endSession = async (payload) => {
  await EndedSession.updateOne({ _id: sessionId(payload) }, { $set: { until: new Date(Date.now() + (MAX_SESSION_S + DAY_S) * 1000) } }, { upsert: true });
};

export const clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());

/** Extract a token from the cookie or an `Authorization: Bearer` header. */
export const readToken = (req) => {
  const fromCookie = req.cookies?.[COOKIE_NAME];
  if (fromCookie) return fromCookie;
  const h = req.headers?.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
};

/** Who a cookie belongs to, or an error: used for requests and for live connections. */
export const loadUser = async (token) => {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_KEY);
  } catch {
    throw createError(401, "Your session has expired. Please log in again.");
  }
  if (payload.purpose) throw createError(401, "You are not authenticated!"); // e.g. a pending-MFA token
  const [user, ended] = await Promise.all([
    User.findById(payload.id).select("isSeller role isSuspended freelancerType emailVerified tokenVersion mfa.enabled deletedAt"),
    EndedSession.exists({ _id: sessionId(payload) }),
  ]);
  if (!user || user.deletedAt) throw createError(401, "Account no longer exists.");
  if (ended || (payload.v || 0) !== (user.tokenVersion || 0)) throw createError(401, "Your session has ended. Please log in again.");
  if (user.isSuspended) throw createError(403, "Your account has been suspended. Contact support.");
  return { user, payload };
};

const attach = (req, { user, payload }) => {
  req.auth = payload;
  req.user = user;
  req.userId = String(user._id);
  req.isSeller = !!user.isSeller;
  req.isAdmin = user.role === "admin";
};

/** Require a logged in (non-suspended) user. */
export const verifyToken = async (req, res, next) => {
  try {
    const token = readToken(req);
    if (!token) return next(createError(401, "You are not authenticated!"));
    attach(req, await loadUser(token));
    next();
  } catch (err) {
    next(err);
  }
};

/** Attach the user when a valid token is present, but never fail. */
export const optionalAuth = async (req, res, next) => {
  try {
    const token = readToken(req);
    if (token) attach(req, await loadUser(token));
  } catch (err) {
    // An ended session is a visitor. A database that didn't answer says nothing about who is signed in.
    if (!(err.status < 500)) return next(err);
  }
  return next();
};

export const requireAdmin = (req, res, next) => {
  if (!req.isAdmin) return next(createError(403, "Admin access required."));
  if (env.ADMIN_MFA_REQUIRED && !req.auth?.mfa) {
    return next(
      createError(403, "Admin access needs two-factor authentication. Set it up in Settings → Security, then log in again.", {
        code: "MFA_REQUIRED",
      })
    );
  }
  return next();
};

/** Actions that move money or reach other people need a verified email address. */
export const requireVerified = (req, res, next) => {
  if (!env.EMAIL_VERIFICATION_REQUIRED || req.user?.emailVerified || req.isAdmin) return next();
  return next(
    createError(403, "Please verify your email address first. We sent you a link; you can resend it from your account.", {
      code: "EMAIL_NOT_VERIFIED",
    })
  );
};

export const requireSeller = (req, res, next) =>
  req.isSeller || req.isAdmin
    ? next()
    : next(createError(403, "Switch to a freelancer account to do this."));

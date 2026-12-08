import jwt from "jsonwebtoken";
import createError from "../utils/createError.js";
import User from "../models/user.model.js";
import env from "../config/env.js";

export const COOKIE_NAME = "accessToken";

// `v` is the user's tokenVersion: bumping it (password change, "log out
// everywhere"…) invalidates every session issued before. `mfa` records that this
// session passed two-factor authentication.
export const signToken = (user, { mfa = false } = {}) =>
  jwt.sign(
    { id: String(user._id), isSeller: !!user.isSeller, role: user.role || "user", v: user.tokenVersion || 0, mfa: !!mfa },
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
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 });
  return token;
};

export const clearAuthCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());

/** Extract a token from the cookie or an `Authorization: Bearer` header. */
export const readToken = (req) => {
  const fromCookie = req.cookies?.[COOKIE_NAME];
  if (fromCookie) return fromCookie;
  const h = req.headers?.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
};

const loadUser = async (token) => {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_KEY);
  } catch {
    throw createError(401, "Your session has expired. Please log in again.");
  }
  if (payload.purpose) throw createError(401, "You are not authenticated!"); // e.g. a pending-MFA token
  const user = await User.findById(payload.id).select(
    "isSeller role isSuspended freelancerType emailVerified tokenVersion mfa.enabled deletedAt"
  );
  if (!user || user.deletedAt) throw createError(401, "Account no longer exists.");
  if ((payload.v || 0) !== (user.tokenVersion || 0)) throw createError(401, "Your session has ended. Please log in again.");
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
  } catch {
    /* anonymous */
  }
  next();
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

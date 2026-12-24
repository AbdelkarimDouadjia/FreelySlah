import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import env from "../config/env.js";

/**
 * Remove keys that could be interpreted as MongoDB operators ($gt, $where…) or
 * path traversal (a.b) from user supplied objects to prevent NoSQL injection.
 */
const clean = (value, depth = 0) => {
  if (depth > 20 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (Buffer.isBuffer(value)) return value;
  for (const key of Object.keys(value)) {
    if (key.startsWith("$") || key.includes(".")) {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
};

export const sanitize = (req, res, next) => {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) {
    // Express 5 reads the address again at each access to req.query: what is cleaned is kept on the
    // request in its place, or every later reader would get the raw values back.
    const query = {};
    for (const [key, v] of Object.entries(req.query)) {
      if (key.startsWith("$") || key.includes(".")) continue;
      // Only plain strings (or arrays of strings) are accepted from the query string.
      if (typeof v === "string") query[key] = v;
      else if (Array.isArray(v)) query[key] = v.filter((x) => typeof x === "string").join(",");
    }
    Object.defineProperty(req, "query", { value: query, writable: true, configurable: true, enumerable: true });
  }
  next();
};

const skip = () => env.isTest;
const handler = (req, res) =>
  res.status(429).json({ message: "Too many requests, please slow down and try again shortly." });

/**
 * Rate-limit signed-in users per account and everyone else per IP address. Algerian mobile
 * carriers put many customers behind one address (carrier-grade NAT), so a per-IP budget
 * alone would throttle unrelated people together.
 */
export const userOrIp = (req) => {
  const token = req.cookies?.accessToken;
  if (token) {
    try {
      const p = jwt.verify(token, env.JWT_KEY);
      if (p?.id && !p.purpose) return `user:${p.id}`;
    } catch {
      // invalid or expired: fall back to the address
    }
  }
  return `ip:${ipKeyGenerator(req.ip)}`;
};

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.API_RATE_LIMIT,
  keyGenerator: userOrIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

export const strictLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

// Pages that crash report it, signed in or not (services/problems.js)
export const problemLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  keyGenerator: userOrIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

// AI calls cost money: a few per user per hour is plenty while writing a project
// The help chat: enough for a real conversation, not enough to use the platform as a free LLM proxy
export const assistantLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  keyGenerator: userOrIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: userOrIp,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip,
  handler,
});

import AdminAudit from "../models/adminAudit.model.js";

const SECRET_KEY = /pass|token|secret|code|otp|card|cvc|iban|accountNumber/i;
const MAX_STRING = 500;

/** Copy a request body without secrets and with long strings cut. */
export const redact = (value, depth = 0) => {
  if (value == null || depth > 4) return value;
  if (typeof value === "string") return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    return out;
  }
  return value;
};

// "/api/admin/withdrawals/:id" → "withdrawal"
const targetTypeOf = (path) => {
  const seg = path.split("/").filter((s) => s && !s.startsWith(":") && s !== "api" && s !== "admin")[0] || "";
  return seg.replace(/s$/, "");
};

/**
 * Record every state-changing request an admin makes (including refused ones),
 * once the response is sent. Use it as a route-level middleware, after
 * verifyToken + requireAdmin: the route and its params are captured when the
 * route matches, because Express resets them before an error handler runs.
 */
export const auditAdmin = (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  const route = `${req.baseUrl}${req.route?.path || req.path}`;
  const params = { ...req.params };
  const body = redact(req.body);
  res.on("finish", () => {
    AdminAudit.create({
      actorId: req.userId,
      action: `${req.method} ${route}`,
      targetType: targetTypeOf(route),
      targetId: params.id,
      params,
      body,
      status: res.statusCode,
      ip: req.ip,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
      mfa: !!req.auth?.mfa,
    }).catch((err) => console.error("[audit] failed to record:", err.message));
  });
  return next();
};

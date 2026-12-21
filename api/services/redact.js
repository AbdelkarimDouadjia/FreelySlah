// Keep secrets out of logs. Access logs, error logs and the development mail log all pass
// through here, so signed download links, password-reset and verification tokens, two-factor
// codes, passwords and credentials never end up in log files or a log aggregator.

const SECRET_PARAM = /^(sig|signature|token|code|otp|totp|password|pass|secret|key|apikey|api_key|access_token|refresh_token|id_token|auth|authorization|session|jwt|reset|verify|mfa|email)$/i;
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|^sig$|signature|otp|totp|mfa.?code|recovery.?code|api.?key|jwt|session|credential|private.?key|iban|card/i;
export const REDACTED = "[redacted]";

/**
 * Redact the values of secret query parameters in a URL or path, keeping the rest readable:
 *   /api/files/abc?exp=1&u=x&sig=SECRET -> /api/files/abc?exp=1&u=x&sig=[redacted]
 * Works on relative paths, full URLs and text containing several URLs.
 */
export const redactUrl = (input) =>
  String(input ?? "").replace(/([?&])([^=&#\s"']+)=([^&#\s"']*)/g, (all, sep, name, value) => {
    let decoded = name;
    try {
      decoded = decodeURIComponent(name);
    } catch {
      /* keep the raw name */
    }
    return SECRET_PARAM.test(decoded) && value ? `${sep}${name}=${REDACTED}` : all;
  });

/** Redact secrets that appear in free text (an email body, an error message). */
export const redactText = (input) =>
  redactUrl(input)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, `$1 ${REDACTED}`)
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, REDACTED) // JWTs
    .replace(/(mongodb(?:\+srv)?:\/\/[^:/\s]+:)[^@\s]+@/g, `$1${REDACTED}@`); // connection strings

/** Deep copy of a value with secret-looking keys blanked and strings scrubbed. */
export const redactValue = (value, depth = 0, seen = new WeakSet()) => {
  if (value == null) return value;
  if (typeof value === "string") return redactText(value);
  if (typeof value !== "object") return value;
  if (depth > 6) return "[…]";
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1, seen));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEY.test(k) && v != null && v !== "" ? REDACTED : redactValue(v, depth + 1, seen);
  }
  return out;
};

/** The parts of an error worth logging, redacted. Never the request config or headers it may carry. */
export const redactError = (err) => {
  if (!err || typeof err !== "object") return { message: redactText(String(err)) };
  const out = {
    name: err.name,
    message: redactText(err.message || ""),
    ...(err.code !== undefined && { code: err.code }),
    ...(err.status !== undefined && { status: err.status }),
    ...(err.stack && { stack: redactText(err.stack) }),
  };
  if (err.cause) out.cause = redactError(err.cause);
  return out;
};

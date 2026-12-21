// Structured logging. In production every line is one JSON object (time, level, msg, request
// id and fields) so a log collector can index it; in development it stays human-readable.
// Everything is redacted on the way out (services/redact.js).
import crypto from "node:crypto";
import morgan from "morgan";
import env from "../config/env.js";
import { redactError, redactText, redactUrl, redactValue } from "./redact.js";

const json = () => env.isProd || process.env.LOG_FORMAT === "json";

/** Where lines go; replaced in tests to capture output. */
let sink = (level, line) => (level === "error" || level === "warn" ? process.stderr : process.stdout).write(`${line}\n`);
export const setLogSink = (fn) => {
  const previous = sink;
  sink = fn;
  return previous;
};

const write = (level, msg, fields = {}) => {
  if (env.isTest && !process.env.LOG_IN_TESTS) return;
  const { err, ...rest } = fields;
  const clean = redactValue(rest);
  if (err) clean.err = redactError(err);
  if (json()) {
    sink(level, JSON.stringify({ time: new Date().toISOString(), level, msg: redactText(msg), ...clean }));
  } else {
    const extra = Object.keys(clean).length ? ` ${JSON.stringify(clean)}` : "";
    sink(level, `[${level}] ${redactText(msg)}${extra}`);
  }
};

export const log = {
  info: (msg, fields) => write("info", msg, fields),
  warn: (msg, fields) => write("warn", msg, fields),
  error: (msg, fields) => write("error", msg, fields),
};

/**
 * Give every request an id: the caller's X-Request-Id when it looks like one (a proxy or the
 * load balancer set it), otherwise a new one. Echoed in the response and in every log line,
 * so a user's error report can be matched to the server's log.
 */
export const requestId = (req, res, next) => {
  const incoming = req.get("x-request-id");
  req.id = incoming && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
};

// Morgan's built-in formats print the full URL and referrer; these replace both tokens with
// redacted versions, so even the "dev" format never shows a signed link or a reset token.
morgan.token("url", (req) => redactUrl(req.originalUrl || req.url));
morgan.token("referrer", (req) => redactUrl(req.get("referer") || req.get("referrer") || ""));
morgan.token("id", (req) => req.id || "-");

const accessJson = (tokens, req, res) =>
  JSON.stringify({
    time: new Date().toISOString(),
    level: "info",
    msg: "request",
    reqId: req.id,
    method: req.method,
    url: tokens.url(req, res),
    status: Number(tokens.status(req, res)) || null,
    ms: Number(tokens["response-time"](req, res)) || null,
    bytes: Number(tokens.res(req, res, "content-length")) || 0,
    ip: req.ip,
    ua: req.get("user-agent") || "",
    referrer: tokens.referrer(req, res) || undefined,
  });

/** The access log middleware (none in tests). */
export const accessLog = () =>
  morgan(json() ? accessJson : ":id :method :url :status :response-time ms", {
    stream: { write: (line) => sink("info", line.replace(/\n$/, "")) },
  });

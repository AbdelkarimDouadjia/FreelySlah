// Logs never carry signed links, reset or verification tokens, passwords or credentials.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { redactError, redactText, redactUrl, redactValue } from "../services/redact.js";
import { accessLog, requestId, setLogSink } from "../services/log.js";
import { errorHandler } from "../middleware/error.js";
import { sendMail } from "../services/mailer.js";
import { app as realApp } from "./helpers.js";

const SECRET = "S3cr3tValue_abcdef0123456789";
let lines = [];
let previous;
before(() => {
  process.env.LOG_FORMAT = "json";
  process.env.LOG_IN_TESTS = "1";
  previous = setLogSink((level, line) => lines.push({ level, line }));
});
after(() => {
  delete process.env.LOG_FORMAT;
  delete process.env.LOG_IN_TESTS;
  setLogSink(previous);
});
const logged = () => lines.map((l) => l.line).join("\n");

test("URLs: secret parameters are redacted, the rest stays readable", () => {
  const cases = [
    [`/api/files/abc?exp=17&u=u1&m=0&sig=${SECRET}`, "/api/files/abc?exp=17&u=u1&m=0&sig=[redacted]"],
    [`https://x.dz/reset-password?token=${SECRET}&email=a%40b.dz`, "https://x.dz/reset-password?token=[redacted]&email=[redacted]"],
    [`/verify-email?token=${SECRET}`, "/verify-email?token=[redacted]"],
    [`/cb?code=${SECRET}&state=ok`, "/cb?code=[redacted]&state=ok"],
    [`/x?access_token=${SECRET}#frag`, "/x?access_token=[redacted]#frag"],
    [`/x?%73ig=${SECRET}`, "/x?%73ig=[redacted]"], // an encoded parameter name
    ["/api/gigs?q=logo&wilaya=16", "/api/gigs?q=logo&wilaya=16"],
  ];
  for (const [input, want] of cases) assert.equal(redactUrl(input), want, input);
});

test("text and objects: tokens, JWTs, database passwords and secret keys are blanked", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyJ9.c2lnbmF0dXJlLXZhbHVl";
  const text = redactText(`Authorization: Bearer ${SECRET} cookie ${jwt} mongodb://root:${SECRET}@mongo:27017/db`);
  assert.ok(!text.includes(SECRET) && !text.includes(jwt), text);
  assert.match(text, /mongodb:\/\/root:\[redacted\]@mongo/);

  const v = redactValue({
    email: "a@b.dz",
    password: SECRET,
    newPassword: SECRET,
    nested: { accessToken: SECRET, apiKey: SECRET, totpCode: SECRET, recoveryCodes: [SECRET], note: `see ?token=${SECRET}` },
    headers: { authorization: `Bearer ${SECRET}`, cookie: `accessToken=${SECRET}` },
    amount: 1200,
  });
  assert.ok(!JSON.stringify(v).includes(SECRET), JSON.stringify(v));
  assert.equal(v.amount, 1200);
  assert.equal(v.email, "a@b.dz");

  const e = new Error(`upstream refused ?sig=${SECRET}`);
  e.config = { headers: { Authorization: `Bearer ${SECRET}` } }; // as an HTTP client error carries
  assert.ok(!JSON.stringify(redactError(e)).includes(SECRET));
  assert.equal(redactError(e).config, undefined);
});

const miniApp = () => {
  const a = express();
  a.use(requestId);
  a.use(accessLog());
  a.get("/api/files/:id", (req, res) => res.json({ ok: true }));
  a.get("/boom", () => {
    const err = new Error(`database said ?token=${SECRET}`);
    err.headers = { authorization: `Bearer ${SECRET}` };
    throw err;
  });
  a.use(errorHandler);
  return a;
};

test("access log: signed links, tokens in the URL and in the referrer are redacted; one JSON line per request", async () => {
  lines = [];
  const res = await request(miniApp())
    .get(`/api/files/0123456789abcdef01234567?exp=1&u=u1&m=0&sig=${SECRET}`)
    .set("Referer", `https://freelyslah.dz/reset-password?token=${SECRET}`);
  assert.equal(res.status, 200);
  await new Promise((r) => setImmediate(r));
  assert.ok(!logged().includes(SECRET), logged());
  const entry = JSON.parse(lines.at(-1).line);
  assert.equal(entry.url, "/api/files/0123456789abcdef01234567?exp=1&u=u1&m=0&sig=[redacted]");
  assert.equal(entry.referrer, "https://freelyslah.dz/reset-password?token=[redacted]");
  assert.equal(entry.status, 200);
  assert.equal(entry.reqId, res.headers["x-request-id"]);
});

test("error log: the URL, the message and what the error carries are redacted; the response gives the request id", async () => {
  lines = [];
  const res = await request(miniApp()).get(`/boom?token=${SECRET}`).set("X-Request-Id", "req-12345678");
  assert.equal(res.status, 500);
  assert.equal(res.headers["x-request-id"], "req-12345678");
  assert.equal(res.body.requestId, "req-12345678");
  await new Promise((r) => setImmediate(r));
  assert.ok(!logged().includes(SECRET), logged());
  const err = lines.map((l) => JSON.parse(l.line)).find((l) => l.level === "error");
  assert.equal(err.reqId, "req-12345678");
  assert.equal(err.url, "/boom?token=[redacted]");
});

test("request ids: a malformed incoming id is replaced, never echoed", async () => {
  const res = await request(miniApp()).get("/api/files/x").set("X-Request-Id", "bad id <script>");
  assert.match(res.headers["x-request-id"], /^[0-9a-f-]{36}$/);
  const real = await request(realApp).get("/api/health");
  assert.match(real.headers["x-request-id"], /^[0-9a-f-]{36}$/);
});

test("mail log: without SMTP, the reset link's token is not written to the log", async () => {
  lines = [];
  await sendMail({ to: "a@b.dz", subject: "Reset your password", text: `Open https://x.dz/reset-password?token=${SECRET}&email=a%40b.dz` });
  assert.ok(lines.length > 0, "the message is logged");
  assert.ok(!logged().includes(SECRET), logged());
  assert.ok(!logged().includes("a@b.dz"), "nor the recipient's address");
});

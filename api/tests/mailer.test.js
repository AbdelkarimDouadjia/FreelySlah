// Sending through Brevo's web API. No real request leaves the test: fetch is replaced.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import env from "../config/env.js";
import { mailEnabled, parseAddress, sendMail } from "../services/mailer.js";

const saved = { fetch: globalThis.fetch, key: env.BREVO_API_KEY, from: env.MAIL_FROM };
afterEach(() => {
  globalThis.fetch = saved.fetch;
  env.BREVO_API_KEY = saved.key;
  env.MAIL_FROM = saved.from;
});

test("with a Brevo key, mail goes to Brevo over HTTPS with the configured sender", async () => {
  env.BREVO_API_KEY = "test-key";
  env.MAIL_FROM = "FreelySlah <hello@example.dz>";
  let call;
  globalThis.fetch = async (url, init) => {
    call = { url, ...init, body: JSON.parse(init.body) };
    return new Response("{}", { status: 201 });
  };
  assert.equal(mailEnabled(), true);
  const out = await sendMail({ to: "a@b.dz", subject: "مرحبا", text: "Hi", html: "<p>Hi</p>", replyTo: "c@d.dz" });
  assert.deepEqual(out, { delivered: true });
  assert.equal(call.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(call.headers["api-key"], "test-key");
  assert.deepEqual(call.body, {
    sender: { name: "FreelySlah", email: "hello@example.dz" }, to: [{ email: "a@b.dz" }], subject: "مرحبا",
    htmlContent: "<p>Hi</p>", textContent: "Hi", replyTo: { email: "c@d.dz" },
  });
});

test("a refusal or a network failure is reported without throwing, and without the recipient", async () => {
  env.BREVO_API_KEY = "test-key";
  globalThis.fetch = async () => new Response(JSON.stringify({ code: "invalid_parameter", message: "a@b.dz is not valid" }), { status: 400 });
  const refused = await sendMail({ to: "a@b.dz", subject: "x", text: "y" });
  assert.equal(refused.delivered, false);
  assert.match(refused.error, /400 invalid_parameter/);
  assert.doesNotMatch(refused.error, /a@b\.dz/);
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  assert.equal((await sendMail({ to: "a@b.dz", subject: "x", text: "y" })).delivered, false);
});

test("sender addresses are read with or without a name", () => {
  assert.deepEqual(parseAddress("FreelySlah <a@b.dz>"), { name: "FreelySlah", email: "a@b.dz" });
  assert.deepEqual(parseAddress('"Freely, Slah" <a@b.dz>'), { name: "Freely, Slah", email: "a@b.dz" });
  assert.deepEqual(parseAddress("a@b.dz"), { email: "a@b.dz" });
});

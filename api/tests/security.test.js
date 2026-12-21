// Account security: password policy, email verification, email change,
// lockout, session revocation, TOTP two-factor authentication and the admin MFA gate.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, lastMailToken, PASSWORD, gigPayload } from "./helpers.js";
import User from "../models/user.model.js";
import Project from "../models/project.model.js";
import Conversation from "../models/conversation.model.js";
import { syncTeamChat, teamChatId } from "../services/teamChat.js";
import env from "../config/env.js";
import * as totp from "../services/totp.js";
import { capturedMail } from "../services/mailer.js";

before(setupDb);
after(teardownDb);

const register = (body) =>
  request(app)
    .post("/api/auth/register")
    .send({ fname: "Yacine", lname: "Benali", country: "Algeria", ...body });

test("password policy: length, common passwords and personal data are refused", async () => {
  const cases = [
    ["short1", /at least 10/],
    ["password123", /too common/],
    ["Password1234!", /too common/],
    ["azerty2024", /too common/],
    ["aaaaaaaaaaaa", /repeated/],
    ["yacine-is-great", /name or email/],
  ];
  for (const [password, rx] of cases) {
    const r = await register({ email: `p${Math.random()}@test.dz`, password });
    assert.equal(r.status, 400, password);
    assert.match(r.body.message, rx, password);
  }
  assert.equal((await register({ email: "ok@test.dz", password: "tea on the terrace" })).status, 201);
});

test("unverified accounts can browse but not order, post, propose, review or withdraw", async () => {
  const { agent, email } = await newUser({ verified: false });
  assert.equal((await agent.get("/api/auth/me")).body.emailVerified, false);
  for (const [method, url] of [
    ["post", "/api/orders/checkout"],
    ["post", "/api/projects"],
    ["post", "/api/proposals"],
    ["post", "/api/reviews"],
    ["post", "/api/wallet/withdrawals"],
  ]) {
    const r = await agent[method](url).send({});
    assert.equal(r.status, 403, url);
    assert.equal(r.body.details?.code, "EMAIL_NOT_VERIFIED", url);
  }
  assert.equal((await agent.get("/api/orders")).status, 200);

  const token = lastMailToken(email, /Verify/);
  assert.ok(token, "a verification email was captured");
  // Only the hash is stored
  const raw = await User.findOne({ email }).select("+emailToken.hash").lean();
  assert.notEqual(raw.emailToken.hash, token);
  assert.equal(JSON.stringify(raw).includes(token), false);

  const ok = await request(app).post("/api/auth/verify-email").send({ token });
  assert.equal(ok.status, 200);
  assert.equal((await agent.get("/api/auth/me")).body.emailVerified, true);
  // Single use
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token })).status, 400);
  // Now past the gate (fails validation instead)
  assert.equal((await agent.post("/api/orders/checkout").send({})).status, 400);
});

test("verification links expire, and random tokens are refused", async () => {
  const { email } = await newUser({ verified: false });
  const token = lastMailToken(email, /Verify/);
  await User.updateOne({ email }, { "emailToken.expires": new Date(Date.now() - 1000) });
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token })).status, 400);
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token: "a".repeat(64) })).status, 400);
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token: "not-hex" })).status, 400);
});

test("resending is rate limited per account", async () => {
  const { agent, email } = await newUser({ verified: false });
  // Registration just sent one: the cooldown applies
  assert.equal((await agent.post("/api/auth/resend-verification")).status, 429);
  // Past the cooldown, up to the hourly cap
  const old = (min) => new Date(Date.now() - min * 60 * 1000);
  await User.updateOne({ email }, { emailSends: [old(50), old(40), old(30), old(20)] });
  assert.equal((await agent.post("/api/auth/resend-verification")).status, 200);
  await User.updateOne({ email }, { emailSends: [old(50), old(40), old(30), old(20), old(10)] });
  const capped = await agent.post("/api/auth/resend-verification");
  assert.equal(capped.status, 429);
  assert.match(capped.body.message, /last hour/);
  // A new link replaces the old one
  await User.updateOne({ email }, { emailSends: [] });
  const before = lastMailToken(email, /Verify/);
  await agent.post("/api/auth/resend-verification");
  const after = lastMailToken(email, /Verify/);
  assert.notEqual(before, after);
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token: before })).status, 400);
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token: after })).status, 200);
});

test("email change needs the password and a confirmation from the new address", async () => {
  const { agent, user, email } = await newUser();
  const other = await newUser();
  const next = `new_${Date.now()}@test.dz`;

  // The profile endpoint can't change the email
  await agent.put(`/api/users/${user._id}`).send({ email: next });
  assert.equal((await User.findById(user._id)).email, email);

  assert.equal((await agent.post("/api/auth/change-email").send({ newEmail: next, password: "wrong one here" })).status, 400);
  assert.equal((await agent.post("/api/auth/change-email").send({ newEmail: other.email, password: PASSWORD })).status, 409);
  await User.updateOne({ _id: user._id }, { emailSends: [] });
  const r = await agent.post("/api/auth/change-email").send({ newEmail: next, password: PASSWORD });
  assert.equal(r.status, 200);
  // Nothing changes yet, and the old address is warned
  assert.equal((await User.findById(user._id)).email, email);
  assert.ok(capturedMail().some((m) => m.to === email && /change requested/i.test(m.subject)));

  const token = lastMailToken(next, /new FreelySlah email/);
  const done = await request(app).post("/api/auth/verify-email").send({ token });
  assert.equal(done.status, 200);
  assert.equal(done.body.changed, true);
  const updated = await User.findById(user._id);
  assert.equal(updated.email, next);
  assert.equal(updated.emailVerified, true);
  assert.ok(capturedMail().some((m) => m.to === email && /was changed/.test(m.subject)));
  // Existing sessions end; the new address logs in
  assert.equal((await agent.get("/api/auth/me")).status, 401);
  assert.equal((await request(app).post("/api/auth/login").send({ email: next, password: PASSWORD })).status, 200);
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token })).status, 400);
});

test("email change is refused if the address was taken meanwhile", async () => {
  const { agent, user } = await newUser();
  const next = `race_${Date.now()}@test.dz`;
  await User.updateOne({ _id: user._id }, { emailSends: [] });
  await agent.post("/api/auth/change-email").send({ newEmail: next, password: PASSWORD });
  const token = lastMailToken(next, /new FreelySlah email/);
  await register({ email: next, password: "someone else entirely" });
  assert.equal((await request(app).post("/api/auth/verify-email").send({ token })).status, 409);
  assert.notEqual((await User.findById(user._id)).email, next);
});

test("repeated wrong passwords lock the account for a while", async () => {
  const { email } = await newUser();
  for (let i = 0; i < env.LOGIN_MAX_FAILURES; i++) {
    assert.equal((await request(app).post("/api/auth/login").send({ email, password: "not my password" })).status, 400);
  }
  // Locked: even the right password is refused
  assert.equal((await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).status, 429);
  // A password reset unlocks it
  const f = await request(app).post("/api/auth/forgot-password").send({ email });
  await request(app).post("/api/auth/reset-password").send({ email, token: f.body.token, password: "back in business now" });
  assert.equal((await request(app).post("/api/auth/login").send({ email, password: "back in business now" })).status, 200);
});

test("password change ends other sessions; logout-all ends every session", async () => {
  const { agent, email } = await newUser();
  const laptop = request.agent(app);
  await laptop.post("/api/auth/login").send({ email, password: PASSWORD });
  assert.equal((await laptop.get("/api/auth/me")).status, 200);

  assert.equal((await agent.put("/api/auth/change-password").send({ currentPassword: PASSWORD, newPassword: "a second passphrase" })).status, 200);
  assert.equal((await agent.get("/api/auth/me")).status, 200, "the current session is renewed");
  assert.equal((await laptop.get("/api/auth/me")).status, 401, "other sessions end");

  await laptop.post("/api/auth/login").send({ email, password: "a second passphrase" });
  assert.equal((await agent.post("/api/auth/logout-all")).status, 200);
  assert.equal((await agent.get("/api/auth/me")).status, 401);
  assert.equal((await laptop.get("/api/auth/me")).status, 401);
});

test("password reset ends existing sessions and its token works once", async () => {
  const { agent, email } = await newUser();
  const f = await request(app).post("/api/auth/forgot-password").send({ email });
  const [a, b] = await Promise.all([
    request(app).post("/api/auth/reset-password").send({ email, token: f.body.token, password: "first concurrent try" }),
    request(app).post("/api/auth/reset-password").send({ email, token: f.body.token, password: "second concurrent try" }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

/** Enrol TOTP for an agent; returns the secret and recovery codes. */
const enrolMfa = async (agent) => {
  const s = await agent.post("/api/auth/mfa/setup").send({ password: PASSWORD });
  assert.equal(s.status, 200);
  assert.match(s.body.otpauthUrl, /^otpauth:\/\/totp\//);
  assert.equal((await agent.post("/api/auth/mfa/enable").send({ code: "000000" })).status, 400);
  // The first code uses the previous step so the next login can use the current one
  const e = await agent.post("/api/auth/mfa/enable").send({ code: totp.codeAt(s.body.secret, totp.currentStep() - 1) });
  assert.equal(e.status, 200);
  assert.equal(e.body.recoveryCodes.length, 8);
  return { secret: s.body.secret, recovery: e.body.recoveryCodes };
};

test("TOTP two-factor login: codes can't be replayed, recovery codes work once", async () => {
  const { agent, email, user } = await newUser();
  const { secret, recovery } = await enrolMfa(agent);
  const stored = await User.findById(user._id).select("+mfa.recoveryHashes").lean();
  assert.equal(stored.mfa.recoveryHashes.includes(recovery[0]), false, "recovery codes are stored hashed");
  assert.equal((await agent.get("/api/auth/me")).body.mfa.secret, undefined);

  const pw = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  assert.equal(pw.body.mfaRequired, true);
  assert.equal(pw.headers["set-cookie"], undefined, "no session before the second factor");
  // The challenge token is not a session
  assert.equal((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${pw.body.mfaToken}`)).status, 401);

  assert.equal((await request(app).post("/api/auth/mfa/login").send({ mfaToken: pw.body.mfaToken, code: "123456" })).status, 400);
  const code = totp.codeAt(secret, totp.currentStep());
  const browser = request.agent(app);
  const ok = await browser.post("/api/auth/mfa/login").send({ mfaToken: pw.body.mfaToken, code });
  assert.equal(ok.status, 200);
  assert.equal((await browser.get("/api/auth/me")).status, 200);
  // Same code again: refused (replay)
  const pw2 = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  assert.equal((await request(app).post("/api/auth/mfa/login").send({ mfaToken: pw2.body.mfaToken, code })).status, 400);
  // A recovery code works once
  assert.equal((await request(app).post("/api/auth/mfa/login").send({ mfaToken: pw2.body.mfaToken, code: recovery[0] })).status, 200);
  const pw3 = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  assert.equal((await request(app).post("/api/auth/mfa/login").send({ mfaToken: pw3.body.mfaToken, code: recovery[0] })).status, 400);
});

test("admin routes need a two-factor session when ADMIN_MFA_REQUIRED is on", async () => {
  const admin = await newUser({ admin: true });
  const saved = env.ADMIN_MFA_REQUIRED;
  env.ADMIN_MFA_REQUIRED = true;
  try {
    const denied = await admin.agent.get("/api/admin/stats");
    assert.equal(denied.status, 403);
    assert.equal(denied.body.details?.code, "MFA_REQUIRED");
    // Enrolling renews this session with the second factor
    const { secret } = await enrolMfa(admin.agent);
    assert.equal((await admin.agent.get("/api/admin/stats")).status, 200);
    // A fresh login goes through the code
    const pw = await request(app).post("/api/auth/login").send({ email: admin.email, password: PASSWORD });
    const browser = request.agent(app);
    await browser.post("/api/auth/mfa/login").send({ mfaToken: pw.body.mfaToken, code: totp.codeAt(secret, totp.currentStep()) });
    assert.equal((await browser.get("/api/admin/stats")).status, 200);
  } finally {
    env.ADMIN_MFA_REQUIRED = saved;
  }
});

test("the development mail capture is available outside production", async () => {
  const { email } = await newUser({ verified: false });
  const r = await request(app).get(`/api/dev/mail?to=${encodeURIComponent(email)}`);
  assert.equal(r.status, 200);
  assert.match(r.body[0].subject, /Verify/);
});

test("rate limits count per signed-in account, per IP address for visitors", async () => {
  const { userOrIp } = await import("../middleware/security.js");
  const { signToken } = await import("../middleware/jwt.js");
  const token = signToken({ _id: "64b000000000000000000001", tokenVersion: 0 });
  assert.equal(userOrIp({ cookies: { accessToken: token }, ip: "41.100.1.1" }), "user:64b000000000000000000001");
  // two visitors behind the same carrier address share a budget; a forged token doesn't help
  assert.equal(userOrIp({ cookies: {}, ip: "41.100.1.1" }), userOrIp({ cookies: { accessToken: `${token}x` }, ip: "41.100.1.1" }));
  assert.match(userOrIp({ cookies: {}, ip: "41.100.1.1" }), /^ip:/);
});

test("no response ever carries a password hash, wherever user cards are embedded", async () => {
  const client = await newUser();
  const seller = await newUser({ seller: true });
  const gig = (await seller.agent.post("/api/gigs").send(gigPayload({ title: "I will write your bakery's website texts" }))).body;
  const project = (await client.agent.post("/api/projects").send({ title: "Website texts", description: "Texts for a bakery website in Blida.", category: "Writing & Translation", budgetType: "fixed", fixedPrice: 20000 })).body;
  const prop = (await seller.agent.post("/api/proposals").send({ projectId: project._id, coverLetter: "I write for bakeries every month.", hourlyPrice: 20000 })).body;
  const hire = (await client.agent.post(`/api/proposals/${prop._id}/accept`).send({ provider: "mock", milestones: [{ title: "Texts", amount: 20000 }] })).body;
  await client.agent.post(`/api/payments/${hire.paymentId}/mock`).send({ outcome: "success" });
  await client.agent.post("/api/messages").send({ to: seller.user._id, desc: "Hello" });

  const responses = await Promise.all([
    request(app).get("/api/gigs"),
    request(app).get(`/api/gigs/${gig._id}`),
    request(app).get(`/api/users/${seller.user._id}`),
    request(app).get("/api/users?isSeller=true"),
    client.agent.get(`/api/proposals?projectId=${project._id}`),
    client.agent.get("/api/contracts"),
    client.agent.get("/api/orders"),
    client.agent.get(`/api/workspace/${project._id}`),
    client.agent.get("/api/conversations"),
    client.agent.get("/api/auth/me"),
  ]);
  for (const r of responses) {
    const text = JSON.stringify(r.body);
    assert.ok(!/"password"\s*:/.test(text) && !/\$2[aby]\$\d\d\$/.test(text), `${r.req.path} leaks a password hash`);
  }
  const contracts = (await client.agent.get("/api/contracts")).body;
  const c = await client.agent.get(`/api/contracts/${(contracts.items || contracts)[0]._id}`);
  assert.equal(c.status, 200);
  assert.ok(!/\$2[aby]\$\d\d\$/.test(JSON.stringify(c.body)), "contract view leaks a password hash");
  // and the schema keeps it out of any projection unless asked for
  const card = await User.findById(seller.user._id).select("username").lean();
  assert.equal(card.password, undefined);
  assert.ok((await User.findById(seller.user._id).select("+password").lean()).password);
});

test("profile settings: experience level and linked accounts are checked, a verified identity is locked", async () => {
  const { agent, user } = await newUser();
  const put = (body) => agent.put(`/api/users/${user._id}`).send(body);
  assert.equal((await put({ experienceLevel: "guru" })).status, 400);
  assert.equal((await put({ linkedAccounts: { github: "javascript:alert(1)" } })).status, 400);
  const ok = await put({ experienceLevel: "expert", linkedAccounts: { github: "https://github.com/yacine", twitter: "" } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.experienceLevel, "expert");
  assert.equal(ok.body.linkedAccounts.github, "https://github.com/yacine");

  assert.equal((await put({ userIdType: "Passport", userIdNumber: "A123" })).status, 200);
  await User.updateOne({ _id: user._id }, { isIdVerified: true });
  const locked = await put({ userIdNumber: "B999" });
  assert.equal(locked.status, 409);
  assert.equal((await User.findById(user._id)).userIdNumber, "A123");
  assert.equal((await put({ userIdNumber: "A123", experienceLevel: "entry" })).status, 200, "sending the same identity again is fine");
  // onboarding is the other door to the same fields
  const viaOnboarding = await agent.post("/api/stepper/welcome").send({ userIdNumber: "C777" });
  assert.equal(viaOnboarding.status, 409);
  assert.equal((await User.findById(user._id)).userIdNumber, "A123");
});

test("a project chat follows its members: a supervisor who leaves loses the chat", async () => {
  const client = await newUser();
  const supervisor = await newUser({ seller: true });
  const project = await Project.create({
    userId: client.user._id, title: "Shop redesign", description: "A new shop front", category: "Programming & Tech",
    budgetType: "fixed", fixedPrice: 10000, supervisor: { enabled: true, userId: String(supervisor.user._id) },
  });
  await syncTeamChat(project);
  const id = teamChatId(project._id);
  assert.equal((await supervisor.agent.get(`/api/messages/${id}`)).status, 200);

  project.supervisor.userId = null;
  await project.save();
  await syncTeamChat(project); // what refunds and ended contracts call after releasing the seat
  assert.deepEqual((await Conversation.findOne({ id })).participants, [String(client.user._id)]);
  assert.equal((await supervisor.agent.get(`/api/messages/${id}`)).status, 404);
  assert.equal((await supervisor.agent.post("/api/messages").send({ conversationId: id, desc: "still here?" })).status, 404);
});

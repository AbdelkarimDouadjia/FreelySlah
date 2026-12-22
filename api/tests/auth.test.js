import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, PASSWORD } from "./helpers.js";
import User from "../models/user.model.js";

before(setupDb);
after(teardownDb);

test("register logs the user in and never returns the password", async () => {
  const { agent, user } = await newUser();
  assert.ok(user._id);
  assert.equal(user.password, undefined);
  const me = await agent.get("/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.body._id, user._id);
});

test("register rejects duplicates, short passwords and bad emails", async () => {
  const { email } = await newUser();
  const dup = await request(app).post("/api/auth/register").send({ fname: "a", lname: "b", email, password: PASSWORD });
  assert.equal(dup.status, 409);
  const short = await request(app).post("/api/auth/register").send({ fname: "a", lname: "b", email: "x@y.dz", password: "123" });
  assert.equal(short.status, 400);
  const bad = await request(app).post("/api/auth/register").send({ fname: "a", lname: "b", email: "nope", password: PASSWORD });
  assert.equal(bad.status, 400);
});

test("login / logout / wrong password", async () => {
  const { email, password } = await newUser();
  const agent = request.agent(app);
  assert.equal((await agent.post("/api/auth/login").send({ email, password: "wrongpass1" })).status, 400);
  const ok = await agent.post("/api/auth/login").send({ email: email.toUpperCase(), password });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.isOnline, true);
  assert.equal((await agent.get("/api/auth/me")).status, 200);
  await agent.post("/api/auth/logout");
  assert.equal((await agent.get("/api/auth/me")).status, 401);
});

test("NoSQL operator injection in login is neutralised", async () => {
  await newUser();
  const res = await request(app).post("/api/auth/login").send({ email: { $gt: "" }, password: { $gt: "" } });
  assert.equal(res.status, 400);
});

test("google sign-in requires a verified ID token", async () => {
  const res = await request(app).post("/api/auth/google").send({ email: "victim@test.dz", name: "x" });
  assert.equal(res.status, 400);
  const res2 = await request(app).post("/api/auth/google").send({ idToken: "forged" });
  assert.ok([401, 503].includes(res2.status));
});

test("forgot + reset password", async () => {
  const { email } = await newUser();
  const f = await request(app).post("/api/auth/forgot-password").send({ email });
  assert.equal(f.status, 200);
  assert.ok(f.body.token);
  const bad = await request(app).post("/api/auth/reset-password").send({ email, token: "x".repeat(64), password: "a brand new passphrase" });
  assert.equal(bad.status, 400);
  const r = await request(app).post("/api/auth/reset-password").send({ email, token: f.body.token, password: "a brand new passphrase" });
  assert.equal(r.status, 200);
  assert.equal((await request(app).post("/api/auth/login").send({ email, password: "a brand new passphrase" })).status, 200);
  // token is single use
  const again = await request(app).post("/api/auth/reset-password").send({ email, token: f.body.token, password: "yet another passphrase" });
  assert.equal(again.status, 400);
  // unknown email gets the same answer
  assert.equal((await request(app).post("/api/auth/forgot-password").send({ email: "nobody@x.dz" })).status, 200);
});

test("change password requires the current one", async () => {
  const { agent, email } = await newUser();
  assert.equal((await agent.put("/api/auth/change-password").send({ currentPassword: "nope", newPassword: "a fresh passphrase" })).status, 400);
  assert.equal((await agent.put("/api/auth/change-password").send({ currentPassword: PASSWORD, newPassword: "a fresh passphrase" })).status, 200);
  assert.equal((await request(app).post("/api/auth/login").send({ email, password: "a fresh passphrase" })).status, 200);
});

test("profile update ignores privileged fields and protects other users", async () => {
  const { agent, user } = await newUser();
  const other = await newUser();
  const res = await agent.put(`/api/users/${user._id}`).send({
    displayName: "Karim",
    role: "admin",
    balance: 999999,
    isSuspended: false,
    password: "hacked123",
    isSeller: "true",
    freelancerType: "undefined",
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.displayName, "Karim");
  assert.equal(res.body.role, "user");
  assert.equal(res.body.balance, 0);
  assert.equal(res.body.isSeller, true);
  assert.equal(res.body.freelancerType, "");
  assert.equal((await agent.put(`/api/users/${other.user._id}`).send({ displayName: "x" })).status, 403);
});

test("public profiles and directory hide private data", async () => {
  const { user } = await newUser({ seller: true });
  const list = await request(app).get("/api/users");
  assert.equal(list.status, 200);
  assert.ok(list.body.length >= 1);
  for (const u of list.body) {
    assert.equal(u.password, undefined);
    assert.equal(u.email, undefined);
    assert.equal(u.userIdNumber, undefined);
  }
  const one = await request(app).get(`/api/users/${user._id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.email, undefined);
});

test("suspended users are locked out", async () => {
  const { agent, user, email, password } = await newUser();
  await User.updateOne({ _id: user._id }, { isSuspended: true });
  assert.equal((await agent.get("/api/auth/me")).status, 403);
  assert.equal((await request(app).post("/api/auth/login").send({ email, password })).status, 403);
});

test("onboarding needs nothing but the intent: skipping keeps the account usable", async () => {
  const { agent, user } = await newUser();
  const res = await agent.post("/api/stepper/welcome").send({ isSeller: true, freelancerType: "service" });
  assert.equal(res.status, 200);
  assert.equal(res.body.profileCompleted, true);
  assert.ok(res.body.username, "the username is made by the server");
  const listed = async () => (await request(app).get(`/api/users?limit=100`)).body.some((u) => u._id === user._id);
  assert.equal(await listed(), false, "a seller who has not said what they do is not in the directory");
  await agent.put(`/api/users/${user._id}`).send({ profileTitle: "Plumber" });
  assert.equal(await listed(), true);
});

test("onboarding stepper completes the profile", async () => {
  const { agent } = await newUser();
  const res = await agent.post("/api/stepper/welcome").send({
    username: "karim_dz",
    displayName: "Karim",
    isSeller: "true",
    freelancerType: "service",
    img: "null",
    userStore: { storeName: "undefined" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.profileCompleted, true);
  assert.equal(res.body.isSeller, true);
  assert.equal(res.body.username, "karim_dz");
});

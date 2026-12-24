// A session follows the person who keeps using the site, within limits.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app, setupDb, teardownDb, newUser, PASSWORD } from "./helpers.js";
import EndedSession from "../models/endedSession.model.js";
import User from "../models/user.model.js";
import env from "../config/env.js";

before(setupDb);
after(teardownDb);

const DAY = 24 * 3600;
const now = () => Math.floor(Date.now() / 1000);
/** The cookie of someone who signed in `age` days ago (and whose session was last renewed `renewed` days ago). */
const cookieOf = async (user, { age, renewed = age, ...claims }) => {
  const u = await User.findById(user._id);
  const iat = now() - renewed * DAY;
  return jwt.sign(
    { id: String(u._id), isSeller: u.isSeller, role: u.role, v: u.tokenVersion || 0, mfa: false, iat, exp: iat + 7 * DAY, ...(renewed !== age && { since: now() - age * DAY }), ...claims },
    env.JWT_KEY
  );
};
const visit = async (token, path = "/api/auth/session") => {
  const res = await request(app).get(path).set("Cookie", `accessToken=${token}`);
  const line = (res.headers["set-cookie"] || []).find((c) => c.startsWith("accessToken="));
  const value = line?.match(/^accessToken=([^;]*)/)[1];
  return { res, line, next: value ? jwt.verify(value, env.JWT_KEY) : null };
};

test("someone who comes back is not signed out a week after signing in", async () => {
  const { user } = await newUser();
  const { res, line, next } = await visit(await cookieOf(user, { age: 6, mfa: true }));
  assert.equal(res.body.user._id, String(user._id));
  assert.ok(next, "a new cookie");
  assert.ok(Math.abs(next.exp - (now() + 7 * DAY)) < 5, "valid for a week from now");
  assert.ok(Math.abs(next.since - (now() - 6 * DAY)) < 5, "remembers the real sign-in");
  assert.equal(next.mfa, true, "two-factor is still recorded");
  assert.match(line, /HttpOnly/);
  assert.match(line, /Max-Age=6048\d\d|Max-Age=60479\d/);
});

test("the cookie is renewed at most once a day, and only by the session check", async () => {
  const { user } = await newUser();
  assert.equal((await visit(await cookieOf(user, { age: 0.5 }))).next, null);
  assert.equal((await visit(await cookieOf(user, { age: 3 }), "/api/auth/me")).next, null);
});

test("nobody stays signed in for more than 30 days without their password", async () => {
  const { user } = await newUser();
  const late = await visit(await cookieOf(user, { age: 28, renewed: 6 }));
  assert.ok(Math.abs(late.next.exp - (now() + 2 * DAY)) < 5, "ends 30 days after the sign-in");
  // the last one, which already ends on day 30
  const last = await visit(await cookieOf(user, { age: 29.5, renewed: 5, exp: now() + DAY / 2 }));
  assert.equal(last.res.body.user._id, String(user._id));
  assert.equal(last.next, null);
});

test("administrators sign in again every week", async () => {
  const { user } = await newUser({ admin: true });
  const { res, next } = await visit(await cookieOf(user, { age: 6 }));
  assert.equal(res.body.user._id, String(user._id));
  assert.equal(next, null);
});

test("an ended session is never renewed", async () => {
  const { user } = await newUser();
  const token = await cookieOf(user, { age: 6 });
  await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } }); // "log out everywhere"
  const { res, next } = await visit(token);
  assert.equal(res.body.user, null);
  assert.equal(next, null);
  const expired = await visit(await cookieOf(user, { age: 8 }));
  assert.equal(expired.res.body.user, null);
  assert.equal(expired.next, null);
});

test("a sign-in sets a cookie that lasts as long as its session", async () => {
  const { user } = await newUser();
  const res = await request(app).post("/api/auth/login").send({ email: user.email, password: PASSWORD });
  const line = res.headers["set-cookie"].find((c) => c.startsWith("accessToken="));
  const { iat, exp } = jwt.decode(line.match(/^accessToken=([^;]*)/)[1]);
  const age = Number(line.match(/Max-Age=(\d+)/)[1]);
  assert.ok(Math.abs(age - (exp - iat)) <= 1);
});

test("signing out ends the session itself, not only the cookie in that browser", async () => {
  const { user, agent } = await newUser();
  const login = () => request(app).post("/api/auth/login").send({ email: user.email, password: PASSWORD });
  const tokenOf = (res) => res.headers["set-cookie"].find((c) => c.startsWith("accessToken=")).match(/^accessToken=([^;]*)/)[1];
  const [here, elsewhere] = [tokenOf(await login()), tokenOf(await login())]; // even within the same second
  assert.equal((await visit(here)).res.body.user._id, String(user._id));

  assert.equal((await request(app).post("/api/auth/logout").set("Cookie", `accessToken=${here}`)).status, 200);
  assert.equal((await visit(here)).res.body.user, null, "a copy of the cookie is refused");
  assert.equal((await request(app).get("/api/auth/me").set("Cookie", `accessToken=${here}`)).status, 401);
  assert.equal((await visit(elsewhere)).res.body.user._id, String(user._id), "another device stays signed in");
  assert.equal((await agent.get("/api/auth/me")).status, 200);
});

test("a renewed cookie that arrives after signing out is worth nothing", async () => {
  const { user } = await newUser();
  const old = await cookieOf(user, { age: 3 }); // from before sessions had an id of their own
  const line = (await visit(old)).line;
  const renewed = line.match(/^accessToken=([^;]*)/)[1];
  await request(app).post("/api/auth/logout").set("Cookie", `accessToken=${old}`);
  assert.equal((await visit(renewed)).res.body.user, null);
  assert.equal((await visit(old)).res.body.user, null);
});

test("a database that doesn't answer never looks like a signed-out visitor", async (t) => {
  const { agent } = await newUser();
  t.mock.method(EndedSession, "exists", () => Promise.reject(new Error("database down")));
  assert.equal((await agent.get("/api/auth/session")).status, 500);
  t.mock.restoreAll();
  assert.ok((await agent.get("/api/auth/session")).body.user);
});

test("a sign-out the server could not record says so", async (t) => {
  const { agent } = await newUser();
  t.mock.method(EndedSession, "updateOne", () => Promise.reject(new Error("database down")));
  const res = await agent.post("/api/auth/logout");
  assert.equal(res.status, 500);
  t.mock.restoreAll();
  assert.equal((await agent.get("/api/auth/me")).status, 200, "still signed in, as the page says");
});

// A session follows the person who keeps using the site, within limits.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app, setupDb, teardownDb, newUser } from "./helpers.js";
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
  const { user, email, password } = await newUser();
  const { PASSWORD } = await import("./helpers.js");
  const res = await request(app).post("/api/auth/login").send({ email: email || user.email, password: password || PASSWORD });
  const line = res.headers["set-cookie"].find((c) => c.startsWith("accessToken="));
  const { iat, exp } = jwt.decode(line.match(/^accessToken=([^;]*)/)[1]);
  const age = Number(line.match(/Max-Age=(\d+)/)[1]);
  assert.ok(Math.abs(age - (exp - iat)) <= 1);
});

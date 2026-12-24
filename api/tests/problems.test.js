import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { app, newUser, setupDb, teardownDb } from "./helpers.js";
import Notification from "../models/notification.model.js";
import Once from "../models/once.model.js";
import Problem from "../models/problem.model.js";
import User from "../models/user.model.js";
import { MAX_PER_KIND, PROBLEMS_LINK, browserOf, placeOf, recordProblem } from "../services/problems.js";

const PHONE = "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
let admin;
before(async () => {
  await setupDb();
  admin = await newUser({ admin: true });
});
after(teardownDb);
beforeEach(() => Promise.all([Problem.deleteMany({}), Once.deleteMany({}), Notification.deleteMany({ link: PROBLEMS_LINK })]));

const report = (body) => request(app).post("/api/meta/problems").set("User-Agent", PHONE).send({ path: "/orders/64f0c0ffee64f0c0ffee64f0?token=abc", message: "TypeError: x is undefined", stack: "at Orders (/assets/index.js:1:2)", ...body });
const notices = () => Notification.countDocuments({ userId: String(admin.user._id), link: PROBLEMS_LINK });

test("the same crash is one entry, counted, without anything about who met it", async () => {
  await report().expect(204);
  await report({ path: "/orders/74f0c0ffee64f0c0ffee64f1" }).expect(204);
  const [p, ...others] = await Problem.find().lean();
  assert.equal(others.length, 0);
  assert.equal(p.count, 2);
  assert.equal(p.place, "/orders/:id");
  assert.equal(p.browser, "Chrome 140 · Android");
  assert.deepEqual(Object.keys(p).sort(), ["_id", "browser", "count", "firstAt", "fixedAt", "kind", "lastAt", "message", "place", "stack", "version"]);
  assert.equal(await notices(), 1, "the administrators hear about it once");
});

test("secrets and email addresses are removed", async () => {
  await report({ message: "Failed for amina@example.dz at /reset?token=SECRET", stack: "Bearer abcdef123456\nkarim@example.dz" }).expect(204);
  const p = await Problem.findOne().lean();
  assert.doesNotMatch(p.message + p.stack, /example\.dz|SECRET|abcdef123456/);
});

test("a malformed report is refused", async () => {
  await report({ message: "" }).expect(400);
  await report({ message: { a: 1 } }).expect(400);
  await report({ path: "https://evil.example" }).expect(400);
  assert.equal(await Problem.countDocuments(), 0);
});

test("made-up reports can't fill the list or push a repeated error out", async () => {
  const letters = (i) => String.fromCharCode(103 + (i % 17)) + String.fromCharCode(103 + Math.floor(i / 17));
  for (let i = 0; i < 3; i++) await recordProblem({ kind: "page", place: "/real", message: "real" });
  await recordProblem({ kind: "server", place: "GET /api/x", message: "server" });
  for (let i = 0; i < MAX_PER_KIND + 20; i++) await recordProblem({ kind: "page", place: "/x", message: letters(i) });
  assert.equal(await Problem.countDocuments({ kind: "page" }), MAX_PER_KIND);
  assert.equal((await Problem.findOne({ message: "real" })).count, 3);
  assert.equal(await Problem.countDocuments({ kind: "server" }), 1);
  assert.equal(await notices(), 1, "one notice for a whole flood");
});

test("a burst of errors at the same moment keeps the limit and gives one notice", async () => {
  const at = new Date();
  const fill = (n, count) => Array.from({ length: n }, (_, i) => ({ _id: `old${count}-${i}`, kind: "page", message: "m", count, firstAt: at, lastAt: at }));
  await Problem.insertMany([...fill(MAX_PER_KIND - 11, 1), ...fill(10, 5)]); // one place left
  const kinds = [..."ghijklmnopqrstuvwxyz"];
  await Promise.all(kinds.map((message) => recordProblem({ kind: "page", place: "/burst", message })));
  assert.ok((await Problem.countDocuments()) <= MAX_PER_KIND);
  assert.equal(await Problem.countDocuments({ count: 5 }), 10, "the repeated ones stay");
  assert.equal(await notices(), 1);
  const before = await Problem.countDocuments();
  await Promise.all(kinds.map(() => recordProblem({ kind: "page", place: "/burst", message: "the same new one" })));
  assert.equal((await Problem.findOne({ message: "the same new one" })).count, kinds.length);
  assert.ok((await Problem.countDocuments()) >= Math.min(before, MAX_PER_KIND - 1), "one new kind takes one place");
});

test("the next notice comes after six hours", async () => {
  await recordProblem({ kind: "page", place: "/a", message: "a" }, new Date(Date.now() - 7 * 3600_000));
  await recordProblem({ kind: "page", place: "/b", message: "b" });
  await recordProblem({ kind: "page", place: "/c", message: "c" });
  assert.equal(await notices(), 2);
});

test("a request the server fails is recorded with its route; a refused one is not", async (t) => {
  await request(app).get("/api/gigs/64f0c0ffee64f0c0ffee64f0").expect(404);
  t.mock.method(User, "countDocuments", () => { throw new Error("boom"); });
  await request(app).get("/api/meta/stats").expect(500);
  t.mock.restoreAll();
  for (let i = 0; i < 40 && !(await Problem.countDocuments()); i++) await new Promise((r) => setTimeout(r, 50));
  const all = await Problem.find().lean();
  assert.deepEqual(all.map((p) => [p.kind, p.place, p.message]), [["server", "GET /api/meta/stats", "boom"]]);
});

test("an administrator lists the errors and marks one as fixed; it comes back if it happens again", async () => {
  await report().expect(204);
  await request(app).get("/api/admin/errors").expect(401);
  await (await newUser()).agent.get("/api/admin/errors").expect(403);
  const { items, total } = (await admin.agent.get("/api/admin/errors").expect(200)).body;
  assert.equal(total, 1);
  assert.equal((await admin.agent.get("/api/admin/stats")).body.errors, 1);
  await admin.agent.put(`/api/admin/errors/${items[0]._id}`).expect(200);
  assert.equal((await admin.agent.get("/api/admin/errors")).body.total, 0);
  assert.equal((await admin.agent.get("/api/admin/errors?status=fixed")).body.total, 1);
  await report().expect(204);
  assert.equal((await admin.agent.get("/api/admin/errors")).body.items[0].count, 2);
  await admin.agent.put("/api/admin/errors/nothing").expect(404);
});

test("reporting never throws, even with the database down", async (t) => {
  t.mock.method(Problem, "findOneAndUpdate", () => { throw new Error("no"); });
  await recordProblem({ kind: "page", place: "/", message: "x" });
  assert.equal(mongoose.connection.readyState, 1);
});

test("addresses and browsers are reduced to what is useful", () => {
  assert.equal(placeOf("/services/plumbing/alger"), "/services/plumbing/alger");
  assert.equal(placeOf("/agents/runs/64f0c0ffee64f0c0ffee64f0#x"), "/agents/runs/:id");
  assert.equal(browserOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E Safari/604"), "Safari 18 · iOS");
  assert.equal(browserOf(""), "");
});

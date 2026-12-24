// How a request reaches the controllers: what the framework must not let through or leave undefined.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import express from "express";
import { sanitize } from "../middleware/security.js";
import { setupDb, teardownDb, app } from "./helpers.js";

before(setupDb);
after(teardownDb);

test("a query cleaned of operators stays clean each time it is read", async () => {
  for (const parser of ["simple", "extended"]) {
    const probe = express();
    probe.set("query parser", parser);
    probe.use(sanitize);
    probe.get("/", (req, res) => res.json({ first: req.query, again: { ...req.query } }));
    const { first, again } = (await request(probe).get("/?a[$ne]=1&$where=1&a.b=2&tag=x&tag=y&q=clay")).body;
    assert.deepEqual(first, again);
    assert.equal(first.q, "clay");
    assert.equal(first.tag, "x,y", "a repeated value is one text");
    assert.equal(first.$where, undefined);
    assert.equal(first["a.b"], undefined);
    assert.equal(Object.values(first).every((v) => typeof v === "string"), true, "never an object");
  }
});

test("a request without a body is refused in words, never a crash", async () => {
  for (const path of ["/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password"]) {
    const res = await request(app).post(path);
    assert.ok(res.status >= 400 && res.status < 500, `${path}: ${res.status}`);
    assert.ok(res.body.message, path);
  }
  const odd = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{oops");
  assert.equal(odd.status, 400);
});

test("a badly written address is a wrong page, not a crash", async () => {
  const res = await request(app).get("/api/gigs/%E0%A4%A");
  assert.ok(res.status >= 400 && res.status < 500, String(res.status));
});

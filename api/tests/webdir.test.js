// One-service hosting: with WEB_DIR set, the API serves the web app's pages and assets, never in place of the API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { setupDb, teardownDb } from "./helpers.js";
import env from "../config/env.js";
import { createApp } from "../app.js";

before(setupDb);
after(teardownDb);

test("WEB_DIR serves the web app for page paths, assets as files, and leaves the API alone", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-web-"));
  fs.mkdirSync(path.join(dir, "assets"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>FreelySlah</title>");
  fs.writeFileSync(path.join(dir, "assets", "app-1.js"), "console.log(1)");
  const saved = env.WEB_DIR;
  env.WEB_DIR = dir;
  try {
    const app = createApp();
    const page = await request(app).get("/orders/123");
    assert.equal(page.status, 200);
    assert.match(page.text, /<title>FreelySlah<\/title>/);
    assert.equal(page.headers["cache-control"], "no-cache");
    const asset = await request(app).get("/assets/app-1.js");
    assert.equal(asset.status, 200);
    assert.match(asset.headers["cache-control"], /immutable/);
    assert.equal((await request(app).get("/assets/missing.js")).status, 404, "a missing asset is not answered with the page");
    const api = await request(app).get("/api/does-not-exist");
    assert.equal(api.status, 404);
    assert.match(api.headers["content-type"], /json/);
    assert.equal((await request(app).get("/api/health")).status, 200);
  } finally {
    env.WEB_DIR = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("public stats tell pages the platform fee and the minimum withdrawal", async () => {
  const res = await request(createApp()).get("/api/meta/stats");
  assert.equal(res.status, 200);
  assert.equal(res.body.feePercent, env.PLATFORM_FEE_PERCENT);
  assert.equal(res.body.minWithdrawal, env.MIN_WITHDRAWAL);
  for (const k of ["freelancers", "gigs", "products", "projects"]) assert.equal(typeof res.body[k], "number");
});

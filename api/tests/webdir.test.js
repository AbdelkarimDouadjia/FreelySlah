// One-service hosting: with WEB_DIR set, the API serves the web app's pages and assets, never in place of the API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { gigPayload, newUser, setupDb, teardownDb } from "./helpers.js";
import env from "../config/env.js";
import { createApp } from "../app.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";
import { updateDemo } from "../scripts/updateDemo.js";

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
    assert.match(page.text, /<title>FreelySlah: freelancers/);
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

test("site info says whether email works, without leaking settings", async () => {
  const res = await request(createApp()).get("/api/meta/site");
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ["demo", "emailEnabled", "emailVerificationRequired", "feePercent", "minWithdrawal"]);
});

test("public stats tell pages the platform fee and the minimum withdrawal", async () => {
  const res = await request(createApp()).get("/api/meta/stats");
  assert.equal(res.status, 200);
  assert.equal(res.body.feePercent, env.PLATFORM_FEE_PERCENT);
  assert.equal(res.body.minWithdrawal, env.MIN_WITHDRAWAL);
  for (const k of ["freelancers", "gigs", "products", "projects"]) assert.equal(typeof res.body[k], "number");
});

test("a shared link shows the service itself; closed accounts and hostile text give nothing away", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-web-"));
  fs.writeFileSync(path.join(dir, "index.html"), '<!doctype html><meta name="description" content="old" /><title>FreelySlah</title>');
  const saved = env.WEB_DIR;
  env.WEB_DIR = dir;
  try {
    const web = request(createApp());
    const seller = await newUser({ seller: true });
    const gig = (await seller.agent.post("/api/gigs").send(gigPayload({ title: 'I will fix "$&" <script>alert(1)</script> taps' }))).body;
    assert.ok(gig._id);
    const page = (await web.get(`/service/${gig._id}`)).text;
    assert.match(page, /<title>I will fix &quot;\$&amp;&quot;/);
    assert.doesNotMatch(page, /<script>alert|content="old"/);
    assert.match(page, new RegExp(`og:url" content="${env.FRONTEND_URL}/service/${gig._id}"`));
    assert.match(page, /og:image" content="https?:\/\//);
    assert.match(page, /From [\d,]+ DA/);
    const map = await web.get("/sitemap.xml");
    assert.match(map.headers["content-type"], /xml/);
    assert.ok(map.text.includes(`/service/${gig._id}`) && map.text.includes("/findservice"));
    assert.match((await web.get("/robots.txt")).text, /Disallow: \/api\/[\s\S]*Sitemap: http/);
    for (const url of ["/service/nope", "/service/64b000000000000000000000", "/orders/1"]) {
      const other = await web.get(url);
      assert.equal(other.status, 200);
      assert.match(other.text, /<title>FreelySlah: freelancers/);
    }
    await User.updateOne({ _id: gig.userId }, { isSuspended: true });
    assert.match((await web.get(`/service/${gig._id}`)).text, /<title>FreelySlah: freelancers/, "a suspended seller's service is not described");
    assert.ok(!(await web.get("/sitemap.xml")).text.includes(gig._id));
  } finally {
    env.WEB_DIR = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("updating the demo adds and corrects without touching visitors, and is repeatable", async () => {
  await assert.rejects(updateDemo(), /no demo data/);
  const demo = (key, extra = {}) => User.create({ username: key, fname: key, lname: "Demo", email: `${key}@demo.freelyslah.com`, password: "x".repeat(60), country: "Algeria", city: "Blida", ...extra });
  await demo("client");
  const ahmed = await demo("ahmed", { isSeller: true });
  await demo("yasmine", { isSeller: true });
  const base = { description: "Old text", images: ["/images/product/bag1.jpg"], category: "Bags & Accessories", price: 10, stock: 1 };
  const old = await Product.create({ ...base, userId: String(ahmed._id), title: "Leather travel bag" });
  const visitor = await newUser({ seller: true });
  const own = await Product.create({ ...base, userId: String(visitor.user?._id || visitor.id), title: "My own bag" });
  const first = await updateDemo();
  assert.equal(first.corrected, 1);
  assert.ok(first.people >= 7 && first.services >= 7 && first.products >= 5);
  assert.equal((await Product.findById(old._id)).title, "Taupe leather shoulder bag");
  assert.equal((await Product.findById(own._id)).title, "My own bag");
  assert.deepEqual(await updateDemo(), { corrected: 0, people: 0, services: 0, products: 0, projects: 0, news: 0 });
});

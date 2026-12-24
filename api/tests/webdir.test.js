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
import mongoose from "mongoose";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import User from "../models/user.model.js";
import { updateDemo } from "../scripts/updateDemo.js";
import { pageMeta } from "../services/pageMeta.js";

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
    for (const [url, status] of [["/service/nope", 404], ["/service/64b000000000000000000000", 404], ["/no-such-page", 404], ["/services/no-such-trade", 404], ["/orders/1", 200], ["/login", 200]]) {
      const other = await web.get(url);
      assert.equal(other.status, status, url);
      assert.match(other.text, /<title>FreelySlah: freelancers/);
      assert.match(other.text, /name="robots" content="noindex"/, `${url} stays out of search results`);
    }
    assert.doesNotMatch(page, /noindex/);
    // the address, not the title, tells a search engine where the service belongs
    const trail = JSON.parse(page.match(/<script type="application\/ld\+json">(\{[^<]*BreadcrumbList[^<]*\})<\/script>/)[1]);
    assert.equal(trail.itemListElement.at(-1).item, `${env.FRONTEND_URL}/service/${gig._id}`);
    assert.match(page, /"@type":"Offer","priceCurrency":"DZD","price":5000/);
    env.DEMO_MODE = true;
    assert.doesNotMatch((await web.get(`/service/${gig._id}`)).text, /"Offer"|aggregateRating/, "sample listings are not declared as offers");
    env.DEMO_MODE = false;
    assert.ok(map.text.includes("/services/web-development") && map.text.includes(`/profile/${gig.userId}`));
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

test("a trade page speaks the language of its address and has its own security policy", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-web-"));
  fs.writeFileSync(path.join(dir, "index.html"), '<!doctype html><html lang="en"><title>FreelySlah</title>');
  const saved = env.WEB_DIR;
  env.WEB_DIR = dir;
  try {
    const web = request(createApp());
    const en = await web.get("/services/plumbing/algiers");
    assert.equal(en.status, 200);
    assert.match(en.text, /<title>Plumbing in Algiers: prices and reviews · FreelySlah/);
    assert.match(en.text, /hreflang="fr" href="[^"]*\/services\/plumbing\/algiers\?lang=fr"/);
    const fr = (await web.get("/services/plumbing/algiers?lang=fr")).text;
    assert.match(fr, /<html lang="fr"[\s\S]*<title>Plomberie à Alger : prix et avis/);
    assert.match(fr, /rel="canonical" href="[^"]*\?lang=fr"/);
    assert.match((await web.get("/?lang=ar")).text, /<html lang="ar" dir="rtl"/);
    assert.match((await web.get('/?lang="><script>')).text, /<html lang="en"/);
    const csp = en.headers["content-security-policy"];
    assert.match(csp, /script-src 'self' https:\/\/apis\.google\.com;/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.equal(en.headers["cross-origin-opener-policy"], "same-origin-allow-popups");
  } finally {
    env.WEB_DIR = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a running project keeps its page; it is indexed only while it has a seat to fill", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-web-"));
  fs.writeFileSync(path.join(dir, "index.html"), '<!doctype html><html lang="en"><title>FreelySlah</title>');
  const saved = env.WEB_DIR;
  env.WEB_DIR = dir;
  try {
    const web = request(createApp());
    const client = await newUser();
    const base = { userId: String(client.user?._id || client.id), description: "An app for a bakery", category: "Programming & Tech", budgetType: "fixed", budget: 50000, status: "in_progress" };
    const seat = await Project.create({ ...base, title: "Seat to fill", hiredFreelancerId: null });
    const full = await Project.create({ ...base, title: "Seat filled", hiredFreelancerId: String(new mongoose.Types.ObjectId()) });
    const [a, b, map, list] = await Promise.all([web.get(`/project/${seat._id}`), web.get(`/project/${full._id}`), web.get("/sitemap.xml"), web.get("/api/projects")]);
    assert.equal(a.status, 200);
    assert.doesNotMatch(a.text, /noindex/);
    assert.equal(b.status, 200);
    assert.match(b.text, /<title>Seat filled · FreelySlah[\s\S]*noindex/);
    assert.ok(map.text.includes(seat._id) && !map.text.includes(full._id));
    assert.deepEqual(list.body.map((p) => p.title).filter((x) => x.startsWith("Seat")), ["Seat to fill"]);
  } finally {
    env.WEB_DIR = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("every address of the web app is known to the server", { skip: !fs.existsSync(new URL("../../frontend/src/routes/Router.jsx", import.meta.url)) }, async () => {
  const source = fs.readFileSync(new URL("../../frontend/src/routes/Router.jsx", import.meta.url), "utf8");
  const items = /^\/(service|project|product|profile|store|news|services)\/:[^/]+(\/:[^/]+\?)?$/; // answered from the database
  const paths = [...source.matchAll(/path: "(\/[^"]*)"/g)].map((m) => m[1]).filter((p) => !items.test(p));
  assert.ok(paths.length > 50);
  for (const p of paths) {
    const address = p.replace("/*", "/users").replace(/:[^/]+/g, "64b000000000000000000000");
    assert.equal((await pageMeta(address)).status, 200, p);
  }
});

test("the price guide needs enough prices, and only knows our trades", async () => {
  const web = request(createApp());
  const seller = await newUser({ seller: true });
  const at = "/api/meta/guide?category=Agriculture%20%26%20Animals&subCategory=Veterinary%20Care";
  const add = (price) => seller.agent.post("/api/gigs").send(gigPayload({ category: "Agriculture & Animals", subCategory: "Veterinary Care", pricingTiers: [{ title: "Basic", description: "x", deliveryDays: 1, revisions: 0, price }] }));
  for (const p of [3000, 9000]) assert.equal((await add(p)).status, 201);
  assert.equal((await web.get(at)).body.prices, null);
  await add(4000);
  const guide = (await web.get(at)).body;
  assert.deepEqual(guide.prices, { low: 3000, median: 4000, high: 9000, from: 3 });
  assert.equal(guide.professionals, 1);
  assert.equal((await web.get("/api/meta/guide?category=Nope")).status, 400);
  assert.equal((await web.get(`${at}&location=Paris`)).status, 400);
});

test("saved items: ids per kind, merged after sign-in, private, and loadable with ?ids=", async () => {
  const web = request(createApp());
  const seller = await newUser({ seller: true });
  const buyer = await newUser();
  const [a, b] = await Promise.all([1, 2].map(async () => (await seller.agent.post("/api/gigs").send(gigPayload())).body._id));
  assert.equal((await web.get("/api/users/me/saved")).status, 401);
  assert.deepEqual((await buyer.agent.put(`/api/users/me/saved/gigs/${a}`)).body, { gigs: [a], products: [], users: [] });
  await buyer.agent.put(`/api/users/me/saved/gigs/${a}`); // twice is once
  const merged = (await buyer.agent.post("/api/users/me/saved").send({ gigs: [a, b, "nope", { $ne: 1 }, "64b000000000000000000000"], users: [String(seller.user._id)] })).body;
  assert.deepEqual(merged, { gigs: [a, b], products: [], users: [String(seller.user._id)] });
  assert.equal((await buyer.agent.put("/api/users/me/saved/__proto__/x")).status, 404);
  assert.equal((await buyer.agent.put("/api/users/me/saved/gigs/64b000000000000000000000")).status, 404);
  assert.deepEqual((await web.get(`/api/gigs?ids=${b}`)).body.map((g) => g._id), [b]);
  assert.deepEqual((await web.get("/api/gigs?ids=")).body, []);
  assert.deepEqual((await buyer.agent.delete(`/api/users/me/saved/gigs/${a}`)).body.gigs, [b]);
  assert.equal((await web.get(`/api/users/${buyer.user._id}`)).body.saved, undefined, "nobody else sees them");
});

test("the session check answers a visitor without an error", async () => {
  const none = await request(createApp()).get("/api/auth/session");
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, { user: null });
  const someone = await newUser();
  const mine = await someone.agent.get("/api/auth/session");
  assert.equal(mine.body.user._id, String(someone.user._id));
  assert.equal(mine.body.user.password, undefined);
});

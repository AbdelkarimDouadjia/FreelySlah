#!/usr/bin/env node
// Load test for the FreelySlah API. No dependencies beyond the API's own (mongoose for fixtures).
//
//   node load/run.mjs [--base http://localhost:8801] [--duration 20] [--concurrency 16]
//                     [--max-error-rate 0.01] [--max-p95-ms 2000] [--label laptop] [--no-save]
//
// Scenarios:
//   browse    anonymous listing, search and detail pages (gigs, products, projects)
//   matching  a signed-in client opening the ranked freelancer matches of their projects
//   checkout  N buyers racing for a product with little stock: the API must sell exactly the
//             stock, never more, refuse the rest with a 4xx, and leave the stock at zero
//
// The API under test must allow this many requests from one address (start it with a high
// API_RATE_LIMIT and AUTH_RATE_LIMIT: see docs/OPERATIONS.md, "Load tests"), have test payments
// on (ENABLE_MOCK_PAYMENTS, never in production) and the demo data loaded (scripts/seed.js).
// Fixtures (load-test users and products, all @load.test) are created through MONGO and deleted
// at the end. Refuses to run against a database with LIVE_PAYMENTS_APPROVED or NODE_ENV=production.
//
// Results are written to load/results/ with the machine they ran on. They describe that machine
// and that synthetic data only: they are not a measure of production capacity.
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import env from "../config/env.js";
import User from "../models/user.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const BASE = opt("base", process.env.LOAD_BASE_URL || "http://localhost:8801").replace(/\/$/, "");
const DURATION_S = Number(opt("duration", 20));
const CONCURRENCY = Number(opt("concurrency", 16));
const MAX_ERROR_RATE = Number(opt("max-error-rate", 0.01));
const MAX_P95_MS = Number(opt("max-p95-ms", 2000));
const LABEL = opt("label", "local");
const BUYERS = Number(opt("buyers", 40));
const STOCK = Number(opt("stock", 7));
const SAVE = !args.includes("--no-save");
const RUN_TAG = `load${Date.now().toString(36)}`;
const PASSWORD = "load-test-password-1";

if (env.isProd || env.LIVE_PAYMENTS_APPROVED) {
  console.error("Refusing to run: this looks like a production configuration.");
  process.exit(2);
}

// ---- HTTP with timing ----
const call = async (method, url, { body, cookie } = {}) => {
  const t0 = performance.now();
  let status = 0;
  let json = null;
  let setCookie = [];
  try {
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: { ...(body && { "content-type": "application/json" }), ...(cookie && { cookie }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    setCookie = res.headers.getSetCookie?.() || [];
    const text = await res.text();
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
  } catch (e) {
    status = 0; // connection error
    json = { error: e.message };
  }
  return { status, json, ms: performance.now() - t0, setCookie };
};

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);

/** Run `next()` from `concurrency` workers for `seconds`; each call returns { status, ms }. */
const drive = async (name, next, { seconds = DURATION_S, concurrency = CONCURRENCY } = {}) => {
  const times = [];
  const statuses = {};
  const end = Date.now() + seconds * 1000;
  const t0 = performance.now();
  const worker = async () => {
    while (Date.now() < end) {
      const r = await next();
      times.push(r.ms);
      statuses[r.status] = (statuses[r.status] || 0) + 1;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsed = (performance.now() - t0) / 1000;
  times.sort((a, b) => a - b);
  const errors = Object.entries(statuses).filter(([s]) => Number(s) === 0 || Number(s) >= 500 || Number(s) === 429).reduce((n, [, c]) => n + c, 0);
  return {
    scenario: name,
    concurrency,
    seconds: Math.round(elapsed * 10) / 10,
    requests: times.length,
    throughputPerSec: Math.round((times.length / elapsed) * 10) / 10,
    latencyMs: { p50: Math.round(pct(times, 50)), p95: Math.round(pct(times, 95)), p99: Math.round(pct(times, 99)), max: Math.round(times.at(-1) || 0) },
    statuses,
    errorRate: times.length ? Math.round((errors / times.length) * 10000) / 10000 : 1,
  };
};

const login = async (email, password) => {
  const r = await call("POST", "/api/auth/login", { body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  return r.setCookie.map((c) => c.split(";")[0]).join("; ");
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// ---- Scenarios ----
const browse = async () => {
  const gigs = (await call("GET", "/api/gigs")).json;
  const products = (await call("GET", "/api/products")).json;
  const ids = (x) => (Array.isArray(x) ? x : x?.items || x?.gigs || x?.products || []).map((g) => g._id).filter(Boolean);
  const gigIds = ids(gigs);
  const productIds = ids(products);
  if (!gigIds.length || !productIds.length) throw new Error("No demo gigs or products: run `node scripts/seed.js --reset` first.");
  const searches = ["logo", "site web", "تصميم", "plombier", "traduction", "mobile app", "wordpress"];
  const wilayas = ["Alger", "Oran", "Blida", "Aïn Defla", "Constantine"];
  const requests = [
    () => call("GET", `/api/gigs?search=${encodeURIComponent(pick(searches))}`),
    () => call("GET", `/api/gigs?location=${encodeURIComponent(pick(wilayas))}&sort=sales`),
    () => call("GET", `/api/gigs/single/${pick(gigIds)}`),
    () => call("GET", "/api/products"),
    () => call("GET", `/api/products/single/${pick(productIds)}`),
    () => call("GET", "/api/projects"),
    () => call("GET", `/api/users?search=${encodeURIComponent(pick(searches))}`),
  ];
  return drive("browse", () => pick(requests)());
};

const matching = async () => {
  const client = await User.findOne({ email: "client@demo.freelyslah.com" }).lean();
  if (!client) throw new Error("The demo client is missing: run `node scripts/seed.js --reset` first.");
  const projects = await Project.find({ userId: String(client._id) }).select("_id").lean();
  if (!projects.length) throw new Error("The demo client has no projects.");
  const cookie = await login("client@demo.freelyslah.com", "password123");
  return drive("matching", () => call("GET", `/api/projects/${pick(projects)._id}/matches`, { cookie }), { concurrency: Math.max(2, Math.floor(CONCURRENCY / 2)) });
};

const address = { fullName: "Load Test", phone: "0550000000", address: "1 rue du test", city: "Blida", state: "Blida" };

/** One race: every buyer asks for `qty` of a product with `stock` units at the same moment. */
const race = async (buyers, seller, { stock, qty }) => {
  const product = await Product.create({
    userId: String(seller._id),
    title: `${RUN_TAG} contention product`,
    description: "Load-test fixture; deleted at the end of the run.",
    images: ["/images/service6.png"],
    category: "Electronics",
    price: 1000,
    stock,
    location: "Blida",
    shippingFee: 0,
    deliveryDays: 1,
  });
  const t0 = performance.now();
  const results = await Promise.all(
    buyers.map((b) =>
      call("POST", "/api/orders/checkout", {
        cookie: b.cookie,
        body: { type: "product", items: [{ productId: String(product._id), qty }], shippingAddress: address, provider: "mock" },
      })
    )
  );
  const wall = performance.now() - t0;
  const after = await Product.findById(product._id).lean();
  const orders = await Order.find({ "items.productId": String(product._id) }).lean();
  const sold = orders.reduce((n, o) => n + o.items.filter((i) => String(i.productId) === String(product._id)).reduce((m, i) => m + i.qty, 0), 0);
  const won = results.filter((r) => r.status === 201).length;
  const statuses = {};
  for (const r of results) statuses[r.status] = (statuses[r.status] || 0) + 1;
  const serverErrors = results.filter((r) => r.status === 0 || r.status >= 500).length;
  const expectedWins = Math.floor(stock / qty);
  const problems = [];
  if (sold > stock) problems.push(`oversold: ${sold} units sold of ${stock}`);
  if (after.stock < 0) problems.push(`stock went negative: ${after.stock}`);
  if (after.stock !== stock - sold) problems.push(`stock ${after.stock} doesn't match ${stock} - ${sold} sold`);
  if (won !== orders.length) problems.push(`${won} checkouts answered 201 but ${orders.length} orders exist`);
  if (won !== expectedWins) problems.push(`expected exactly ${expectedWins} successful checkouts, got ${won}`);
  if (serverErrors) problems.push(`${serverErrors} server errors (5xx or no answer) instead of a clean refusal`);
  return {
    stock,
    qtyPerBuyer: qty,
    buyers: buyers.length,
    successfulCheckouts: won,
    unitsSold: sold,
    stockLeft: after.stock,
    statuses,
    wallMs: Math.round(wall),
    latencyMs: (() => {
      const t = results.map((r) => r.ms).sort((a, b) => a - b);
      return { p50: Math.round(pct(t, 50)), p95: Math.round(pct(t, 95)), max: Math.round(t.at(-1)) };
    })(),
    productId: String(product._id),
    problems,
  };
};

const checkout = async () => {
  const hash = bcrypt.hashSync(PASSWORD, 8);
  const mk = (i, extra = {}) => ({
    username: `${RUN_TAG}u${i}`,
    fname: "Load",
    lname: `Buyer${i}`,
    email: `${RUN_TAG}.${i}@load.test`,
    password: hash,
    emailVerified: true,
    emailVerifiedAt: new Date(),
    country: "Algeria",
    ...extra,
  });
  const seller = await User.create(mk("s", { isSeller: true, freelancerType: "product" }));
  const buyerDocs = await User.insertMany(Array.from({ length: BUYERS }, (_, i) => mk(i)));
  const buyers = [];
  for (const b of buyerDocs) buyers.push({ id: String(b._id), cookie: await login(b.email, PASSWORD) });
  const rounds = [await race(buyers, seller, { stock: STOCK, qty: 1 }), await race(buyers, seller, { stock: STOCK, qty: 2 })];
  return { scenario: "checkout-contention", rounds };
};

const cleanup = async () => {
  const users = await User.find({ email: new RegExp(`^${RUN_TAG}\\..*@load\\.test$`) }).select("_id").lean();
  const ids = users.map((u) => String(u._id));
  const orders = await Order.find({ buyerId: { $in: ids } }).select("_id").lean();
  await Payment.deleteMany({ buyerId: { $in: ids } });
  await Order.deleteMany({ _id: { $in: orders.map((o) => o._id) } });
  await Product.deleteMany({ title: new RegExp(`^${RUN_TAG} `) });
  await User.deleteMany({ _id: { $in: users.map((u) => u._id) } });
  return { users: users.length, orders: orders.length };
};

// ---- Main ----
const main = async () => {
  const health = await call("GET", "/api/health");
  if (health.status !== 200) throw new Error(`API not reachable at ${BASE} (${health.status || "no answer"})`);
  await mongoose.connect(env.MONGO, { serverSelectionTimeoutMS: 10000 });
  const build = await mongoose.connection.db.admin().command({ buildInfo: 1 });

  const machine = {
    label: LABEL,
    cpu: os.cpus()[0]?.model || "unknown",
    cpus: os.cpus().length,
    memoryGb: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
    platform: `${os.platform()} ${os.release()}`,
    node: process.version,
    mongodb: build.version,
    note: "Load generator, API and MongoDB all on this one machine.",
  };
  console.log(`Load test against ${BASE}: ${DURATION_S}s per scenario, ${CONCURRENCY} workers\n`, machine);

  const report = { startedAt: new Date().toISOString(), base: BASE, machine, thresholds: { maxErrorRate: MAX_ERROR_RATE, maxP95Ms: MAX_P95_MS }, scenarios: [], failures: [] };
  try {
    for (const scenario of [browse, matching]) {
      const r = await scenario();
      report.scenarios.push(r);
      console.log(`${r.scenario.padEnd(9)} ${r.requests} req  ${r.throughputPerSec}/s  p50 ${r.latencyMs.p50} ms  p95 ${r.latencyMs.p95} ms  p99 ${r.latencyMs.p99} ms  errors ${(r.errorRate * 100).toFixed(2)} %  ${JSON.stringify(r.statuses)}`);
      if (r.errorRate > MAX_ERROR_RATE) report.failures.push(`${r.scenario}: error rate ${r.errorRate} > ${MAX_ERROR_RATE}`);
      if (r.latencyMs.p95 > MAX_P95_MS) report.failures.push(`${r.scenario}: p95 ${r.latencyMs.p95} ms > ${MAX_P95_MS} ms`);
      if (r.statuses[429]) report.failures.push(`${r.scenario}: ${r.statuses[429]} answers were rate-limited (429): raise API_RATE_LIMIT for the API under test`);
    }
    const c = await checkout();
    report.scenarios.push(c);
    for (const r of c.rounds) {
      console.log(`checkout  ${r.buyers} buyers × ${r.qtyPerBuyer} for ${r.stock} in stock: ${r.successfulCheckouts} won, ${r.unitsSold} sold, ${r.stockLeft} left, ${r.wallMs} ms  ${JSON.stringify(r.statuses)}`);
      for (const p of r.problems) report.failures.push(`checkout (stock ${r.stock}, qty ${r.qtyPerBuyer}): ${p}`);
    }
  } finally {
    report.cleanup = await cleanup().catch((e) => ({ error: e.message }));
    await mongoose.disconnect();
  }

  report.passed = report.failures.length === 0;
  if (SAVE) {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "results");
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${report.startedAt.slice(0, 10)}-${LABEL}.json`);
    await fs.writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
  }
  if (!report.passed) {
    console.error("\nFAILED:\n - " + report.failures.join("\n - "));
    process.exit(1);
  }
  console.log("\nAll thresholds met (synthetic data on this machine; not a production capacity figure).");
};

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

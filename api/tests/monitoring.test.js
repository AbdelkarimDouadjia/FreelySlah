// Monitoring: readiness, Prometheus metrics and background-job tracking.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import request from "supertest";
import { app, setupDb, teardownDb, newUser } from "./helpers.js";
import env from "../config/env.js";
import Withdrawal from "../models/withdrawal.model.js";
import { scheduleJob, staleJobs, jobStatus, recordReconciliation, resetMetrics } from "../services/metrics.js";

before(setupDb);
after(teardownDb);

const saved = { METRICS_TOKEN: env.METRICS_TOKEN, isProd: env.isProd, MALWARE_SCAN: env.MALWARE_SCAN, CLAMAV_HOST: env.CLAMAV_HOST, CLAMAV_PORT: env.CLAMAV_PORT };
afterEach(() => Object.assign(env, saved));

/** Value of one sample line, e.g. metric(text, 'freelyslah_x{a="b"}'). */
const metric = (text, prefix) => {
  const line = text.split("\n").find((l) => l.startsWith(`${prefix} `));
  return line === undefined ? undefined : Number(line.slice(prefix.length + 1));
};

test("metrics count requests by route template, never by raw URL", async () => {
  resetMetrics();
  const id = "64b000000000000000000001";
  await request(app).get(`/api/gigs/single/${id}`);
  await request(app).get(`/api/gigs/single/64b000000000000000000002`);
  await request(app).get("/api/no-such-route");
  const res = await request(app).get("/api/metrics");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /text\/plain/);
  const text = res.text;
  assert.ok(!text.includes(id), "ids must not become labels (unbounded series)");
  const lines = text.split("\n").filter((l) => l.startsWith("freelyslah_http_requests_total{") && l.includes('route="/api/gigs/single/:id"'));
  assert.equal(lines.length, 1, text);
  assert.equal(Number(lines[0].split(" ").pop()), 2);
  assert.ok(text.includes('route="unmatched",status="404"'));

  // histogram: +Inf bucket equals the count and buckets never decrease
  const labels = lines[0].slice(lines[0].indexOf("{") + 1, lines[0].indexOf("}"));
  const buckets = text.split("\n").filter((l) => l.startsWith(`freelyslah_http_request_duration_seconds_bucket{${labels},`)).map((l) => Number(l.split(" ").pop()));
  assert.equal(buckets.at(-1), 2);
  for (let i = 1; i < buckets.length; i += 1) assert.ok(buckets[i] >= buckets[i - 1]);
  assert.equal(metric(text, `freelyslah_http_request_duration_seconds_count{${labels}}`), 2);
  assert.ok(metric(text, "freelyslah_process_resident_memory_bytes") > 0);
  assert.equal(metric(text, "freelyslah_db_up"), 1);
});

test("metrics need the token when one is set, and are off in production without one", async () => {
  env.METRICS_TOKEN = "s3cret-metrics-token";
  assert.equal((await request(app).get("/api/metrics")).status, 401);
  assert.equal((await request(app).get("/api/metrics").set("Authorization", "Bearer wrong")).status, 401);
  assert.equal((await request(app).get("/api/metrics").set("Authorization", "Bearer s3cret-metrics-token")).status, 200);

  env.METRICS_TOKEN = "";
  env.isProd = true;
  assert.equal((await request(app).get("/api/metrics")).status, 404);
});

test("business gauges show work waiting for a person", async () => {
  const user = await newUser({ seller: true });
  const before = metric((await request(app).get("/api/metrics")).text, "freelyslah_withdrawals_pending") ?? 0;
  await Withdrawal.create({ userId: String(user.user._id), amount: 1000, method: "ccp", accountName: "A", accountNumber: "1" });
  resetMetrics(); // drop the 30 s cache
  const text = (await request(app).get("/api/metrics")).text;
  assert.equal(metric(text, "freelyslah_withdrawals_pending"), before + 1);
  for (const name of ["freelyslah_orders_disputed", "freelyslah_refunds_manual_required", "freelyslah_reports_open", "freelyslah_quarantined_files"]) {
    assert.notEqual(metric(text, name), undefined, name);
  }
  recordReconciliation({ exceptions: [{ severity: "high" }, { severity: "low" }] });
  const after = (await request(app).get("/api/metrics")).text;
  assert.equal(metric(after, "freelyslah_reconciliation_exceptions"), 2);
  assert.equal(metric(after, "freelyslah_reconciliation_high_exceptions"), 1);
});

test("a failing job is counted and keeps its schedule; stale jobs are reported", async () => {
  let calls = 0;
  const run = scheduleJob("test_flaky", 3_600_000, async () => {
    calls += 1;
    if (calls === 1) throw new Error("boom");
  }, { runNow: false });
  await run();
  let status = jobStatus().test_flaky;
  assert.equal(status.failures, 1);
  assert.equal(status.lastSuccess, null);
  assert.match(status.lastError, /boom/);
  const ready = await request(app).get("/api/health/ready");
  assert.equal(ready.body.jobs.test_flaky.failures, 1);
  assert.equal(ready.body.jobs.test_flaky.lastError, undefined, "error text is not public");
  // never succeeded and three intervals have passed: stale
  assert.ok(staleJobs(Date.now() + 4 * 3_600_000).includes("test_flaky"));
  await run();
  status = jobStatus().test_flaky;
  assert.ok(status.lastSuccess);
  assert.ok(!staleJobs(Date.now() + 3_600_000).includes("test_flaky"));
  assert.ok(staleJobs(Date.now() + 4 * 3_600_000).includes("test_flaky"));

  const text = (await request(app).get("/api/metrics")).text;
  assert.equal(metric(text, 'freelyslah_job_failures_total{job="test_flaky"}'), 1);
  assert.ok(metric(text, 'freelyslah_job_last_success_timestamp_seconds{job="test_flaky"}') > 0);
});

test("readiness checks the database and, with scanning on, the virus scanner", async () => {
  const ok = await request(app).get("/api/health/ready");
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.checks.db, "ok");
  assert.equal(ok.body.checks.malwareScan, undefined);
  // the health check says which version is running (the local start scripts print it)
  const health = await request(app).get("/api/health");
  assert.equal(health.body.version, env.APP_VERSION);
  assert.ok(health.body.version.length > 0);

  // scanner on but nothing listening: not ready (uploads would all be refused)
  const dead = net.createServer();
  await new Promise((r) => dead.listen(0, "127.0.0.1", r));
  const deadPort = dead.address().port;
  await new Promise((r) => dead.close(r));
  Object.assign(env, { MALWARE_SCAN: "clamav", CLAMAV_HOST: "127.0.0.1", CLAMAV_PORT: deadPort });
  const down = await request(app).get("/api/health/ready");
  assert.equal(down.status, 503);
  assert.equal(down.body.checks.malwareScan, "unreachable");

  // a clamd that answers PING
  const clamd = net.createServer((s) =>
    s.on("data", (d) => {
      assert.equal(d.toString(), "zPING\0");
      s.end("PONG\0");
    })
  );
  await new Promise((r) => clamd.listen(0, "127.0.0.1", r));
  env.CLAMAV_PORT = clamd.address().port;
  const up = await request(app).get("/api/health/ready");
  await new Promise((r) => clamd.close(r));
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.equal(up.body.checks.malwareScan, "ok");
});

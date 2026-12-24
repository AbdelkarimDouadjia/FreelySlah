// Operational metrics in the Prometheus text format, without a client library:
//   - HTTP requests: count and latency per method, route template and status;
//   - the process: memory, event-loop lag, uptime;
//   - background jobs: last start, success and failure, run time, failure count;
//   - the business: money stuck in a state that needs a person (computed on scrape, cached).
// Served at GET /api/metrics (see app.js: token-protected, off in production without a token).
import { monitorEventLoopDelay } from "node:perf_hooks";
import mongoose from "mongoose";
import env from "../config/env.js";
import { log } from "./log.js";

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const started = Date.now();
const loop = monitorEventLoopDelay({ resolution: 20 });
loop.enable();

// ---- HTTP ----
const http = new Map(); // key -> { labels, count, sum, buckets[] }

/**
 * Label requests with the route template (`/api/orders/:id`), never the raw URL: ids would make
 * every path a new series. The template is taken when Express matches the route, because a
 * router puts req.baseUrl back when a handler passes an error on.
 */
const trackRoute = (req) => {
  let route;
  Object.defineProperty(req, "route", {
    configurable: true,
    enumerable: true,
    get: () => route,
    set: (r) => {
      route = r;
      if (r?.path) req.routeTemplate = `${req.baseUrl}${r.path === "/" ? "" : r.path}`;
    },
  });
};

export const httpMetrics = (req, res, next) => {
  const t0 = process.hrtime.bigint();
  trackRoute(req);
  res.on("finish", () => {
    const seconds = Number(process.hrtime.bigint() - t0) / 1e9;
    const labels = { method: req.method, route: req.routeTemplate || "unmatched", status: String(res.statusCode) };
    const key = `${labels.method} ${labels.route} ${labels.status}`;
    let h = http.get(key);
    if (!h) http.set(key, (h = { labels, count: 0, sum: 0, buckets: BUCKETS.map(() => 0) }));
    h.count += 1;
    h.sum += seconds;
    BUCKETS.forEach((b, i) => {
      if (seconds <= b) h.buckets[i] += 1;
    });
  });
  next();
};

// ---- Background jobs ----
const jobs = new Map(); // name -> { intervalSec, lastStart, lastSuccess, lastFailure, failures, lastDuration, lastError }

/**
 * Run `fn` now and every `intervalMs`, recording each run. A failure is logged and counted;
 * the job keeps its schedule. Returns the run function (tests call it directly).
 */
export const scheduleJob = (name, intervalMs, fn, { runNow = true } = {}) => {
  const j = { intervalSec: intervalMs / 1000, lastStart: 0, lastSuccess: 0, lastFailure: 0, failures: 0, lastDuration: 0, lastError: "" };
  jobs.set(name, j);
  const run = async () => {
    j.lastStart = Date.now();
    try {
      await fn();
      j.lastSuccess = Date.now();
    } catch (e) {
      j.lastFailure = Date.now();
      j.failures += 1;
      j.lastError = String(e?.message || e).slice(0, 200);
      log.warn(`job ${name} failed`, { job: name, err: e });
    } finally {
      j.lastDuration = (Date.now() - j.lastStart) / 1000;
    }
  };
  setInterval(run, intervalMs).unref();
  if (runNow) run();
  return run;
};

/** Jobs whose last success is older than three intervals (after a start-up grace period). */
export const staleJobs = (now = Date.now()) =>
  [...jobs].filter(([, j]) => now - started > 3 * j.intervalSec * 1000 && now - (j.lastSuccess || started) > 3 * j.intervalSec * 1000).map(([name]) => name);

export const jobStatus = () =>
  Object.fromEntries(
    [...jobs].map(([name, j]) => [
      name,
      {
        everySeconds: j.intervalSec,
        lastSuccess: j.lastSuccess ? new Date(j.lastSuccess).toISOString() : null,
        lastFailure: j.lastFailure ? new Date(j.lastFailure).toISOString() : null,
        failures: j.failures,
        lastError: j.lastError || undefined,
      },
    ])
  );

// ---- Business gauges: what a person must look at. Cached so a scrape storm can't load the DB. ----
let reconciliation = { at: 0, exceptions: null, high: null };
export const recordReconciliation = (report) => {
  reconciliation = {
    at: Date.now(),
    exceptions: report.exceptions.length,
    high: report.exceptions.filter((e) => ["critical", "high"].includes(e.severity)).length,
  };
};

let business = { at: 0, values: {} };
const BUSINESS_TTL_MS = 30_000;
const businessGauges = async () => {
  if (Date.now() - business.at < BUSINESS_TTL_MS) return business.values;
  const m = (name) => mongoose.models[name];
  const count = async (name, filter) => (m(name) ? m(name).countDocuments(filter) : 0);
  const hourAgo = new Date(Date.now() - 3600_000);
  const values = {
    freelyslah_orders_disputed: await count("Order", { status: "disputed" }),
    freelyslah_orders_pending_payment_over_1h: await count("Order", { status: "pending_payment", createdAt: { $lt: hourAgo } }),
    freelyslah_refunds_manual_required: await count("Order", { "refund.status": "manual_required" }),
    freelyslah_withdrawals_pending: await count("Withdrawal", { status: "pending" }),
    freelyslah_reports_open: await count("Report", { status: "open" }),
    freelyslah_quarantined_files: await count("QuarantinedFile", { erasedAt: null }),
    freelyslah_errors_open: await count("Problem", { fixedAt: null }),
  };
  business = { at: Date.now(), values };
  return values;
};

// ---- Rendering ----
const esc = (v) => String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
const lbl = (o) => `{${Object.entries(o).map(([k, v]) => `${k}="${esc(v)}"`).join(",")}}`;

export const renderMetrics = async () => {
  const out = [];
  const gauge = (name, help, value, labels) => {
    if (help) out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`);
    out.push(`${name}${labels ? lbl(labels) : ""} ${Number.isFinite(value) ? value : 0}`);
  };

  out.push("# HELP freelyslah_http_requests_total HTTP requests by method, route template and status.", "# TYPE freelyslah_http_requests_total counter");
  for (const h of http.values()) out.push(`freelyslah_http_requests_total${lbl(h.labels)} ${h.count}`);
  out.push("# HELP freelyslah_http_request_duration_seconds Time to answer, by route.", "# TYPE freelyslah_http_request_duration_seconds histogram");
  for (const h of http.values()) {
    BUCKETS.forEach((b, i) => out.push(`freelyslah_http_request_duration_seconds_bucket${lbl({ ...h.labels, le: b })} ${h.buckets[i]}`));
    out.push(`freelyslah_http_request_duration_seconds_bucket${lbl({ ...h.labels, le: "+Inf" })} ${h.count}`);
    out.push(`freelyslah_http_request_duration_seconds_sum${lbl(h.labels)} ${h.sum.toFixed(6)}`);
    out.push(`freelyslah_http_request_duration_seconds_count${lbl(h.labels)} ${h.count}`);
  }

  const mem = process.memoryUsage();
  gauge("freelyslah_process_resident_memory_bytes", "Resident memory.", mem.rss);
  gauge("freelyslah_process_heap_used_bytes", "V8 heap in use.", mem.heapUsed);
  gauge("freelyslah_event_loop_lag_p99_seconds", "Event-loop delay, 99th percentile since the last scrape.", loop.percentile(99) / 1e9);
  loop.reset();
  gauge("freelyslah_uptime_seconds", "Seconds since the API started.", (Date.now() - started) / 1000);
  gauge("freelyslah_db_up", "1 when the MongoDB connection is open.", mongoose.connection.readyState === 1 ? 1 : 0);
  gauge("freelyslah_malware_scan_enabled", "1 when uploads are scanned.", env.MALWARE_SCAN === "clamav" ? 1 : 0);

  out.push("# HELP freelyslah_job_last_success_timestamp_seconds Last successful run of a background job (0: never).", "# TYPE freelyslah_job_last_success_timestamp_seconds gauge");
  for (const [name, j] of jobs) out.push(`freelyslah_job_last_success_timestamp_seconds${lbl({ job: name })} ${Math.floor(j.lastSuccess / 1000)}`);
  out.push("# HELP freelyslah_job_interval_seconds How often a background job runs.", "# TYPE freelyslah_job_interval_seconds gauge");
  for (const [name, j] of jobs) out.push(`freelyslah_job_interval_seconds${lbl({ job: name })} ${j.intervalSec}`);
  out.push("# HELP freelyslah_job_failures_total Failed runs of a background job.", "# TYPE freelyslah_job_failures_total counter");
  for (const [name, j] of jobs) out.push(`freelyslah_job_failures_total${lbl({ job: name })} ${j.failures}`);
  out.push("# HELP freelyslah_job_last_duration_seconds Run time of the last run.", "# TYPE freelyslah_job_last_duration_seconds gauge");
  for (const [name, j] of jobs) out.push(`freelyslah_job_last_duration_seconds${lbl({ job: name })} ${j.lastDuration}`);

  if (reconciliation.at) {
    gauge("freelyslah_reconciliation_exceptions", "Exceptions found by the last financial reconciliation.", reconciliation.exceptions);
    gauge("freelyslah_reconciliation_high_exceptions", "Critical or high exceptions in the last reconciliation.", reconciliation.high);
    gauge("freelyslah_reconciliation_last_run_timestamp_seconds", "When the reconciliation last ran.", Math.floor(reconciliation.at / 1000));
  }
  if (mongoose.connection.readyState === 1) {
    const helps = {
      freelyslah_orders_disputed: "Orders in dispute, waiting for an admin.",
      freelyslah_orders_pending_payment_over_1h: "Orders still unpaid an hour after checkout (the expiry job should close them).",
      freelyslah_refunds_manual_required: "Refunds an admin must send by hand.",
      freelyslah_withdrawals_pending: "Withdrawals waiting to be paid.",
      freelyslah_reports_open: "Moderation reports not handled yet.",
      freelyslah_quarantined_files: "Uploads flagged as malware and not erased yet.",
      freelyslah_errors_open: "Kinds of page crash and server error not marked as fixed.",
    };
    try {
      for (const [name, v] of Object.entries(await businessGauges())) gauge(name, helps[name], v);
    } catch (e) {
      log.warn("metrics: business gauges failed", { err: e });
    }
  }
  return `${out.join("\n")}\n`;
};

/** Test helper: forget recorded requests and jobs. */
export const resetMetrics = () => {
  http.clear();
  business = { at: 0, values: {} };
};

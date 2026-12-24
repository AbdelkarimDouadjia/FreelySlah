# Operations

## Daily

- **Refunds to settle:** go to Admin → Orders → "Refunds to settle". This covers:
  - Chargily refunds, which always need an admin to send the money and record the reference.
  - Failed Stripe refunds (retry them).
  - Late payments for cancelled orders.
- **Errors:** Admin → Errors lists the pages that crashed for a visitor and the requests the server failed. Fix the most frequent first, then mark them as fixed; an error that happens again comes back by itself. Administrators get a notice (and an email when they are away) at most every 6 hours.
- **Payments in review:** an admin is notified when a provider reports an amount, currency or reference that doesn't match. Check the payment in the provider's dashboard before acting.
- **Withdrawals:** Admin → Withdrawals. Send the transfer, then mark it paid. A rejection returns the amount to the seller's balance through the ledger.
- **Disputes:** Admin → Orders → Disputed. Choose "Release to seller" or "Refund buyer".

## Financial reconciliation

Admin → **Reconciliation** shows the totals and an exception queue. The same check runs from the shell:

```bash
docker compose exec api node scripts/reconcile.js
```

It cross-checks provider payments against orders (amounts, fee split), orders against the ledger (earnings exist only for released orders, with the right amount), refunds against evidence, withdrawals against ledger entries, and every wallet against the sum of its entries. Each exception has a severity and a suggested action. The script exits 1 on any critical or high exception. Run it after every restore, and daily from cron. Don't pay out while a critical exception is open.

Every 5 minutes the API also:
- resumes payments marked paid but not yet fulfilled (for example after a crash);
- re-checks stale pending payments with the provider;
- cancels expired reservations, but only after the provider checkout has been closed.

## Backups

```bash
deploy/backup.sh backup                  # database + all uploaded files, one backup id
deploy/backup.sh verify backups/<id>     # checksums only, changes nothing
deploy/backup.sh restore backups/<id>    # replaces the database AND the files (asks first; FORCE=yes skips)
```

A backup is a directory `backups/<id>/` (id = UTC time and a random suffix):

| File | What |
|---|---|
| `manifest.json` | format version (1), backup id, start and end times, app version and git commit, MongoDB version, consistency method, encryption (method, recipient, key fingerprint), retention, and for each part its size, SHA-256 and what it holds; document counts per collection |
| `SHA256SUMS` | the same checksums, for `sha256sum -c` |
| `db.tar.gpg` | MongoDB dump (`mongodump --oplog`, gzip per collection) |
| `files.tar.gz.gpg` | public uploads and private storage (credentials, deliverables, chat and workspace files, migration quarantine) |

- **Consistency.** The database dump is point in time: the oplog captured while dumping is replayed on restore, so orders, payments and the ledger agree with each other. Files are archived after the dump, while a lock (`private_uploads/.backup-lock`) keeps every file in place: an erasure during the backup only marks the record, and the bytes go at the next sweep. So every file the dump refers to is in the archive. A stale lock (crashed backup) stops counting after 6 hours.
- **Encryption.** Set `BACKUP_GPG_RECIPIENT` (a public key in the server's keyring). Both parts are encrypted and nothing readable is left on disk. Keep the private key **off the server**: whoever can restore can read every identity document.
  - **Fails closed.** Outside the local demo (`DEMO_MODE=true` in the running API), a backup without `BACKUP_GPG_RECIPIENT` stops before anything is dumped. `BACKUP_REQUIRE_ENCRYPTION=yes` makes that true everywhere. If the API can't be asked, the stack counts as production.
  - A recipient whose key is missing, expired or can't encrypt is caught by a probe encryption before any data is read.
  - If anything fails half-way, the unfinished backup directory is deleted and the erasure lock released, so a clear dump is never left on disk.
  - `deploy/backup-test.sh` (CI) checks all three, plus the encrypted backup and restore.
- **Retention.** Backups older than `BACKUP_KEEP_DAYS` (14) are deleted, but never the newest `BACKUP_KEEP_MIN` (3), so a server that stopped backing up doesn't delete its last good copies.
- **Restore.** Checks the format version and every checksum, decrypts both parts before touching anything (a wrong key or a damaged archive stops it there), stops the API, drops and restores the database with the oplog replayed, replaces both file volumes, starts the API, then checks every private file against its record (size and SHA-256) and runs the financial reconciliation.
- **Off-site.** Copy `backups/` to another machine or object storage. Nothing here does that for you.
- Backups taken before December 2026 (`freelyslah-<timestamp>.archive.gz`) can still be restored, database only: `deploy/backup.sh restore <file>`.

Nightly from cron:

```
17 3 * * * cd /opt/freelyslah && deploy/backup.sh backup >> backups/backup.log 2>&1
```

### Restore test

`deploy/backup-test.sh` runs a full test against a running stack (it replaces its data: never on production):

1. creates a private file with its record, fingerprints every collection and every file;
2. takes an encrypted backup with a throwaway GPG key; checks the manifest, that no clear part is left and that the private bytes don't appear in the encrypted files;
3. deletes every user, rewrites every order price, adds a collection, erases all private files and adds a junk upload;
4. checks that a backup with one byte changed is refused (checksum), and that a restore without the private key fails;
5. restores, and requires the fingerprint to be identical to step 1 (every collection and every file byte for byte, the junk gone), with every private file matching its record;
6. checks retention.

It runs in CI on every push (job *Docker stack, backup and full restore*), on the production images started with `deploy/local/start.sh`. It also passed on 2026-12-09 against the local demo stack.

Limits: Cloudinary-hosted files are not in the archive (they stay at Cloudinary; the restore check counts them as "not checked"). The restore needs the same `MONGO_ROOT_*` credentials as the backup's server.

## Background jobs (inside the API)

Each job is run through `scheduleJob` (`api/services/metrics.js`): every run is timed, a failure is logged and counted, and the job tries again at its next interval.

| Job | Every | What it does |
|---|---|---|
| `payment_maintenance` | 5 min | Resumes paid but unfulfilled payments, re-checks stale pending ones, expires unpaid orders whose reservation ended (the checkout is closed at the provider first; if that fails it's retried next run). |
| `booking_expiry` | 5 min | Frees slots of unanswered appointment requests and settles fees of visits that ended. |
| `orphan_file_purge` | 1 h | Erases private uploads never attached to anything within a day. |
| `seller_index_prune` | 1 h | Removes sellers who are no longer eligible from the matching index. |
| `reconciliation` | 1 h | Runs the financial reconciliation and publishes the exception counts as metrics (it changes nothing). |

`GET /api/health/ready` lists each job's last success, last failure and failure count.

## Monitoring

Three endpoints:

| Endpoint | Use | Answer |
|---|---|---|
| `/api/health` | Liveness (Docker `HEALTHCHECK`, restarts). | 200 while the process answers. |
| `/api/health/ready` | Readiness (load balancer, uptime monitor). | 200 when MongoDB has a writable primary and, with `MALWARE_SCAN=clamav`, clamd answers `PING`; otherwise 503 with the failing check. Also lists background jobs and the ones that are stale (no success for three intervals). Stale jobs don't fail readiness: restarting the API wouldn't fix them, the alert does its job. |
| `/api/metrics` | Prometheus. | Needs `Authorization: Bearer $METRICS_TOKEN`. Off (404) in production without a token, open in development. |

The metrics (all prefixed `freelyslah_`):
- `http_requests_total` and `http_request_duration_seconds` (histogram), labelled by method, **route template** (`/api/orders/:id`, never an id) and status;
- process: resident memory, heap, event-loop delay (p99), uptime, `db_up`, `malware_scan_enabled`;
- jobs: last success timestamp, interval, failures, last duration;
- money and queues (computed at most every 30 s): disputed orders, orders unpaid for over an hour, refunds an admin must send, pending withdrawals, open reports, quarantined files, and the last reconciliation's exception counts.

### Setting it up

1. Generate a token: `openssl rand -hex 32`. Put it in `.env` as `METRICS_TOKEN=…` and, alone on one line, in `deploy/monitoring/metrics_token` (git-ignored, `chmod 600`).
2. `docker compose --profile monitoring up -d`. Prometheus (`deploy/monitoring/prometheus.yml`) scrapes the API every 30 s and evaluates `deploy/monitoring/alerts.yml`. Its UI listens on `127.0.0.1:9090` only: reach it with `ssh -L 9090:127.0.0.1:9090 server`.
3. Prometheus evaluates alerts but doesn't send them anywhere yet: that needs an Alertmanager with an email, Telegram or SMS receiver, which needs an account the owner chooses (see [REMAINING_BLOCKERS.md](REMAINING_BLOCKERS.md)). Until then, check `http://127.0.0.1:9090/alerts` daily, and point an external uptime monitor at `https://your-domain/api/health/ready`.

The rules are checked by `promtool` in CI, and `deploy/monitoring/alerts.test.yml` has unit tests for the main ones (a stale job pages after three intervals but not in the first hours after a start; a 5 % error rate pages and 1 % doesn't; a high reconciliation exception pages at once; slow p95). The thresholds are starting points for a small deployment, not tuned on real traffic.

### Is the public site up?

`.github/workflows/uptime.yml` checks the live site from GitHub every hour: the server and its database are ready, no background job has stopped, a page opens and its code loads. It tries for several minutes first, because the free host sleeps and a deployment restarts it. When it fails, GitHub emails the person who last changed the schedule, if "Actions" is on in their [notification settings](https://github.com/settings/notifications).

- By hand: `node .github/scripts/check-site.mjs`, or "Run workflow" on the repository's Actions page.
- GitHub starts scheduled checks a little late when it is busy, and stops them after 60 days without a commit in a public repository: turn it back on from the Actions page.
- If the address changes, change `SITE` in the workflow.

### Runbook

#### API down
`docker compose ps` and `docker compose logs --tail 200 api`. A crash loop at start is almost always configuration: the API refuses to start in production with unsafe settings and prints which ones (`assertProductionConfig`). Then check MongoDB (below).

#### Database disconnected
`docker compose ps mongo`, `docker compose logs --tail 100 mongo`. Check disk space (`df -h`): MongoDB stops writing on a full disk. With a replica set, `docker compose exec mongo mongosh -u … --eval 'rs.status().members.map(m => m.stateStr)'` must show `PRIMARY`.

#### Errors or slow responses
In Prometheus, `topk(5, sum by (route) (rate(freelyslah_http_requests_total{status=~"5.."}[5m])))` names the failing routes; `histogram_quantile(0.95, sum by (le, route) (rate(freelyslah_http_request_duration_seconds_bucket[5m])))` the slow ones. Each 5xx is logged with its `reqId` and stack (see Logs). High event-loop delay with normal database times points at CPU work in the API (matching or team formation on a very large project); high memory that keeps growing points at a leak: restart, and keep the logs.

#### Background job stale
`curl -s https://your-domain/api/health/ready | jq .jobs` shows the failure count; the error is in the log (`job <name> failed`). A job that fails because MongoDB is unreachable recovers by itself. `payment_maintenance` stuck means expired orders keep their stock and budget reserved: fix it the same day.

#### Reconciliation exceptions
Open Admin → Reconciliation, or run `docker compose exec api node scripts/reconcile.js`. Each exception says what to do. **Stop paying withdrawals while a critical or high exception is open.** Many orders unpaid for over an hour mean the provider's checkout or its webhooks are failing: check the provider's status page and the `[payments]` warnings.

#### People queues
Refunds to send, withdrawals, disputes, reports and quarantined files wait for an admin (see Daily). The alerts only fire when something has waited for days.

## Load tests

`api/load/run.mjs` drives an API with three scenarios:
- **browse**: anonymous listings, searches (French, Arabic, English), detail pages;
- **matching**: the demo client opening the ranked matches of their projects;
- **checkout race**: 40 buyers ask for the same product with 7 units in stock at the same instant, first one unit each, then two each. It passes only if exactly 7 (then 3) checkouts succeed, the units sold never exceed the stock, the stock ends at stock − sold and never below zero, every refusal is a clean 4xx and there are as many orders as successes.

It reports throughput, p50/p95/p99 latency and the error rate (5xx, 429 and no answer count as errors), fails above the thresholds (`--max-error-rate`, `--max-p95-ms`), creates its fixtures (`@load.test` users, a product) through `MONGO` and deletes them at the end. It refuses to run with a production configuration.

```bash
# in api/, against a local or staging stack seeded with scripts/seed.js and test payments on;
# a second API without rate limits, because all the load comes from one address
PORT=8801 AUTH_RATE_LIMIT=100000 API_RATE_LIMIT=1000000 node server.js &
node load/run.mjs --base http://localhost:8801 --duration 30 --concurrency 16 --label my-laptop
```

CI runs it on every push (15 s per scenario, p95 under 3 s, under 1 % errors) on the shared runner, then runs the reconciliation again.

The checkout race was checked against a broken stock guard: with the `stock >= qty` condition removed, the run fails with "oversold: 40 units sold of 7" and a negative stock.

### Recorded results

Results are saved in `api/load/results/` with the machine they ran on. **They describe that machine and the small demo data set (12 gigs, 10 products, 8 projects, a dozen accounts), not production capacity**: the generator, the API and MongoDB share one machine, there is no network between them, no TLS and no nginx.

| Date | Machine | Scenario | Throughput | p50 | p95 | p99 | Errors |
|---|---|---|---|---|---|---|---|
| 2026-12-10 | 4 vCPU Xeon 2.3 GHz container, 16 GB, Node 22, MongoDB 7.0 single-node replica set ([file](../api/load/results/2026-12-10-dev-container.json)) | browse, 16 workers | 477 req/s | 34 ms | 54 ms | 65 ms | 0 % |
| | | matching, 8 workers | 135 req/s | 57 ms | 88 ms | 111 ms | 0 % |
| | | checkout race, 40 buyers | 7 of 7 units sold; 3 orders of 2 (6 of 7) | | | | 0 (refusals are 400) |

Not measured yet: a production-sized data set (thousands of sellers: the matching index has its own synthetic scale benchmark, `api/eval/matching-scale.js`), websockets (chat), uploads with ClamAV, and a run through nginx on the target server. Run the script on the staging server before the public beta and add the row here.

## Logs

```bash
docker compose logs -f api
```

Watch for `[payments]` and `[db]` warnings.

In production the API writes one JSON object per line: every request (`msg: "request"`, with method, URL, status, duration, IP and user agent) and every server error (`msg: "request failed"`, with the error and stack). Each line carries `reqId`, which is also sent back in the `X-Request-Id` header and in the body of 5xx responses: ask a user for it and `grep` the log. nginx passes its own request id to the API, so its access line (`rid=…`) and the API's line match. Set `LOG_FORMAT=json` to get the same format in development.

Server errors and page crashes are also kept in the database for 30 days after the last time, one entry per kind of error, without the person or their address (`api/services/problems.js`; pages report through `POST /api/meta/problems`, limited to 20 per 10 minutes and 200 kinds). The built site is minified: the file and position in "Technical details" are those of the build.

Logs are redacted before they are written (`api/services/redact.js`): signed-link signatures, reset and verification tokens, email addresses in URLs, passwords, cookies, `Authorization` headers, JWTs, API keys and database passwords. The nginx access log keeps no query strings and no referrers. Don't add `console.log(req.body)` style debugging: use `log.info(msg, fields)` from `services/log.js`, which redacts fields too.

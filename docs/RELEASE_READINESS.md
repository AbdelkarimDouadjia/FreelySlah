# Release readiness

Re-assessed on 2026-12-10 for the functional release candidate ([RELEASE_CANDIDATE.md](RELEASE_CANDIDATE.md)). It replaces the 2026-12-09 version.

The assessment is a judgement per release level, not a percentage score. Every "verified" item names the evidence: a test, a CI job or a script anyone can re-run. Synthetic or seeded data is labelled as such and is not presented as real-world performance.

## Release levels

| Level | Ready? | Gates still open |
|---|---|---|
| **Local demonstration** (jury, investors, recruiters) | **Yes** | None. Seeded demo data, test payments, every main journey runs in a browser. |
| **Private beta** (invited users, Chargily **test** mode, no real money) | **No** | <ul><li>A domain with HTTPS.</li><li>SMTP.</li><li>A Chargily test-mode run end to end with real webhooks.</li><li>Error tracking.</li><li>Off-site backups.</li><li>Release approval.</li></ul> |
| **Public beta, no payments** | **No** | <ul><li>Everything for the private beta.</li><li>Privacy notice and terms reviewed.</li><li>Malware scanning of uploads checked against a real ClamAV in staging (done in code, see FILE_STORAGE.md).</li><li>A load test on the staging server (the script exists and runs in CI, see OPERATIONS.md).</li><li>An alert receiver (Alertmanager to email or Telegram) and an external uptime monitor; the rules exist and are tested.</li><li>Native review of the French and Arabic texts.</li></ul> |
| **Live commercial operation** (real money) | **No** | <ul><li>Everything above.</li><li>Written confirmation that holding funds and paying out is legal (Chargily, lawyer or accountant).</li><li>Live keys tested with small amounts.</li><li>A practised refund procedure.</li><li>Accounting export.</li><li>`LIVE_PAYMENTS_APPROVED` set only after approval.</li></ul> |

## Implemented and verified

Every item below runs in CI on each push to `develop`. The last fully green run before this update was on `4974622` (team discovery and scheduling acceptance scenario, run 48586326784); the current state is in the commit history.

| Area | Evidence |
|---|---|
| API: auth, marketplace, orders, escrow ledger, refunds, crash recovery, milestones, workspace, supervision, private files, lifecycle, availability and capacity, team formation and discovery, matching index, evaluation kits, appointments, visits, quotes and offers, product variants, parcel tracking, returns and cash-order fees, supervisor qualifications, malware scanning and quarantine, readiness and metrics | `cd api && npm test`, 249 tests on a MongoDB replica set |
| Hiring reserves exactly the schedule chosen in team options, after the freelancer agrees to any change. Start, deadline, dependencies and capacity are re-checked at hiring. | `api/tests/scheduleAgreement.test.js`, mutation-checked ([TEAM_FORMATION.md](TEAM_FORMATION.md)) |
| Team discovery: versioned terms, reconfirmation after a member's price or schedule changes, one active team per project (enforced by a unique index), proposal conversion in one transaction, eligibility re-checked at every step | `api/tests/discovery.test.js`, mutation-checked |
| Appointments: free times in Algerian time, no double booking under concurrent requests, expiry, two-sided rescheduling, travel radius | `api/tests/booking.test.js` (concurrency mutation-checked), `e2e/booking.mjs` ([APPOINTMENTS.md](APPOINTMENTS.md)) |
| Paid inspection visits (fee in escrow, refunded or released by how the visit ends, late payments refunded, crash catch-up) and versioned quotes (one open version, visit credit once, accept creates an escrow order) | `api/tests/visits.test.js` (locks and late payment mutation-checked), `e2e/booking.mjs` |
| Custom offers from a conversation and negotiation (counter-offer, accept or refuse, new version with an agreed adjustment, 10-version cap) | `api/tests/offers.test.js`, `e2e/booking.mjs` |
| Product variants (own stock and price, no overselling the last unit of a variant, restock on cancel, failure and refund) and parcel tracking (allowed steps only, concurrent updates, a returned parcel cancels COD or refunds a prepaid order) | `api/tests/products.test.js` (variant stock guard mutation-checked), `e2e/shop.mjs` ([SHOP.md](SHOP.md)) |
| Supervisor qualifications (only verified, unexpired certificates that back the profile count; a project can require one for invites, proposals and the hire, re-checked at hire) | `api/tests/qualifications.test.js` (hire re-check mutation-checked), `e2e/supervision.mjs` with admin credentials ([SUPERVISION.md](SUPERVISION.md)) |
| Uploads scanned for malware (ClamAV, required in production, refused when the scanner is down; flagged files quarantined for admins); backups refuse to run in clear outside the local demo and leave nothing behind on failure | `api/tests/malware.test.js` (scan and fail-closed mutation-checked), `deploy/backup-test.sh` in CI ([FILE_STORAGE.md](FILE_STORAGE.md), [OPERATIONS.md](OPERATIONS.md)) |
| Returns before completion with partial refunds (fee split recomputed, one open return, concurrent receipts refund once, full refund after partial sends only the rest) and platform fees on cash-on-delivery orders (charged to the seller's wallet, negative balance, withdrawals blocked, reconciliation) | `api/tests/returns.test.js` (fee recomputation and COD fee mutation-checked), `e2e/shop.mjs` ([SHOP.md](SHOP.md), [PAYMENTS.md](PAYMENTS.md)) |
| Ranking policy without experience (equal to the studied variant) and an "Emerging talent" option within all constraints | `api/tests/teamPolicy.test.js` |
| Matching past 3,000 sellers, with an exact index and eligibility enforced at write, sync, read and prune | `api/tests/sellerIndex.test.js`; scale benchmark `api/eval/matching-scale.js` (synthetic sellers) |
| Matching when the candidate pool is truncated: deterministic scored selection, the top k certified exact or labelled approximate (`X-Match-Coverage`) | `api/tests/sellerIndex.test.js`; CI step "Matching under a truncated candidate pool"; harder synthetic evaluation at 20,000 and 50,000 sellers ([AI_EVALUATION.md](AI_EVALUATION.md#matching-under-a-truncated-pool-apievalmatching-truncationjs)): agreement with the exhaustive ranking, not relevance |
| Team solver: exact vs greedy, cross-checked with OR-Tools CP-SAT | CI evaluation steps (synthetic instances) |
| Browser journeys | CI suites:<ul><li>smoke;</li><li>collaboration;</li><li>account security (verification email, 2FA);</li><li>milestones;</li><li>workspace;</li><li>supervision;</li><li>Arabic RTL and French;</li><li>geo search;</li><li>local professions;</li><li>appointments, visits and quotes, with negative checks;</li><li>shop variants, delivery, returns and refunds, with negative checks;</li><li>FR acceptance scenario;</li><li>flagship team scenario with negative checks;</li><li>team discovery and scheduling scenario (versioned terms, deadline-aware team, agreed schedule, booking race) with negative checks.</li></ul> |
| Production Docker stack: Mongo with auth and a replica set, nginx | CI "Docker stack" job |
| Encrypted backup, damage, full restore, byte-for-byte comparison, matching index rebuilt | CI "Docker stack" job, `deploy/backup-test.sh` |
| Provider-to-ledger reconciliation after the browser runs | CI step "Reconciliation after the browser tests" |
| Every screen translated (French, Arabic, 100 % of 2,197 strings; no English outside `t()`), not yet reviewed by native speakers | `frontend/scripts/i18n-check.mjs --strict` in CI, `e2e/i18n.mjs` ([I18N.md](I18N.md)) |
| Monitoring: readiness (database, ClamAV), Prometheus metrics by route template behind a token, background jobs timed and counted, hourly reconciliation as a metric; alert rules with unit tests | `api/tests/monitoring.test.js`; `promtool check` and `promtool test rules deploy/monitoring/alerts.test.yml` in CI (rules mutation-checked) ([OPERATIONS.md](OPERATIONS.md#monitoring)) |
| Load test: browse, matching, and a 40-buyer race for 7 units (exactly the stock sold, no negative stock, clean refusals) | CI step "Load test" (shared runner, generous thresholds); one recorded run on a 4 vCPU container with demo data, not a production figure ([OPERATIONS.md](OPERATIONS.md#load-tests)). Oversell detection mutation-checked. |
| Local demo scripts: generated secrets, localhost only, data kept across updates, version shown, reset only after typing `RESET`, clear errors (Docker down, busy port, failed build or seed) | CI "Docker stack" job runs `deploy/local/start.sh` twice and checks the version, the published ports, a marker account across the rerun, and that reset refuses without confirmation; error paths tested by hand: `start.sh` with bash, `start.ps1` with PowerShell 7 on Linux (not yet on Windows PowerShell 5.1); a full `start.ps1` build could not run in the development container (Docker Hub rate limit, then its TLS proxy) ([RUN_LOCALLY.md](RUN_LOCALLY.md)) |
| Dependency audit, high and above | CI, API and frontend |

## Known limitations (by design or accepted for now)

- **Capacity** is summed over the whole window, not day by day. This is conservative.
- **Dependencies** are finish-to-start only, with no lag or overlap.
- **Distances** are between wilaya capitals, not addresses or roads.
- **Self-declared timing:** freelancers declare their own timing, and nothing measures whether they keep to it.
- **Quality weights** in team formation are set by hand. A sensitivity study exists (`api/eval/team-sensitivity.js`, synthetic), but nothing has been learned from outcomes.
- **Experience term:** the default quality score includes experience, which disadvantages newcomers (measured on synthetic data, see [TEAM_FORMATION.md](TEAM_FORMATION.md)). The client can choose a ranking without it, and an "Emerging talent" option is offered. The default stays unchanged until real hiring data supports a change.
- **Matching latency** when the candidate pool is truncated: p95 0.56 s at 20,000 sellers and 1.4 s at 50,000 (synthetic). Faster selection is open work ([AI_EVALUATION.md](AI_EVALUATION.md#still-to-do)).
- **Translations** cover every screen but are by the developer and not native-reviewed. Emails are still in English.

## Externally untested

- Real Chargily checkouts and webhooks. Only signed test events have been used.
- Email delivery through a real SMTP provider. Mail is captured locally.
- The Claude path of the requirements analysis: no API key was used in CI. The deterministic fallback is tested.
- Embedding-based matching on a GPU: the plumbing is tested in fake mode, but no real model run is recorded.
- Matching and AI quality with independent annotators: the kit exists ([INDEPENDENT_EVALUATION.md](INDEPENDENT_EVALUATION.md)), but no independent labels have been collected yet.
- Performance under load on the target server, with production-sized data, through nginx and TLS. Only a same-machine run on demo data is recorded.
- Alert delivery: rules are evaluated, but no receiver is configured.
- Security beyond the listed controls: no penetration test has been done.

## Missing (engineering work still to do)

- A native-speaker review of the French and Arabic; emails in the user's language.
- The visual redesign, planned last.

## Blocked (needs someone outside the code)

See [REMAINING_BLOCKERS.md](REMAINING_BLOCKERS.md) for the details:
- legality of holding funds and paying out;
- Chargily test keys and a public HTTPS URL;
- an SMTP provider;
- `ANTHROPIC_API_KEY`;
- a domain and server;
- independent annotators;
- release approval.

None of these is worked around in code. Each feature they gate stays in test mode or switched off.

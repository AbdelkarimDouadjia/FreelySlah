# Release readiness

Assessed on 2026-12-08 from the evidence in [audit/BASELINE.md](audit/BASELINE.md) and [audit/CURRENT_STATE.md](audit/CURRENT_STATE.md). This is a judgement per release level, not a percentage score.

| Level | Ready? | What it means | Gates still open |
|---|---|---|---|
| **Local demonstration** (university jury, investors, recruiters) | **Yes** | Seeded demo data, test payments, every main journey works in the browser | none |
| **Private beta** (invited users, Chargily **test** mode, no real money) | **Almost** | A real server and real accounts, with fake money | Deploy to a domain; SMTP for password reset; email verification; run the Chargily test-mode flow end to end |
| **Public beta, no payments** (open signup, browsing, projects and proposals; hiring uses test mode or is turned off) | **No** | Strangers can sign up | All private-beta gates, plus: admin 2FA, upload checks, admin audit log, privacy notice and account deletion, error tracking and monitoring, nightly off-site backups |
| **Live commercial operation** (real money) | **No** | Real payments, payouts and commission | All of the above, plus: set `LIVE_PAYMENTS_APPROVED` and `LIVE_PAYMENT_PROVIDERS` only after approval; written confirmation that the payment and payout model is legal (Chargily, lawyer or accountant); live Chargily keys tested with small real amounts; a refund procedure the team has practised; accounting export; terms of service |

## What was proven (2026-12-08)

| Check | Result |
|---|---|
| API tests (`cd api && npm test`, MongoDB replica set) | 47 of 47 pass, including 13 financial-integrity and 10 crash/recovery tests that were failing before |
| Frontend lint and production build | clean, passes |
| Browser: `e2e/smoke.mjs` (public pages, service checkout, product cash on delivery, orders, admin) | 16 of 16 steps |
| Browser: `e2e/collaboration.mjs` (AI-assisted team project, invite, apply, hire within budget, team chat) | 5 of 5 steps |
| Docker production stack: Mongo with auth and a replica set, API in production mode | starts; a transaction succeeds; unauthenticated access is refused; refuses to start with test payments on |
| Backup, then damage, then restore, then reconcile | data restored; ledger matches |
| Post-login open redirect | fixed and checked in a browser |
| Crash after a payment is marked paid; interrupted webhook; seat race; missing provider evidence; crash during cancel | each reproduced by a test, then fixed |
| Provider-to-ledger reconciliation (admin tab and script) | no critical or high exceptions after the e2e runs |
| Frontend dependency audit (high and above) | 0 after the React Router 7, Firebase 13 and Quill-fork upgrades |
| CI on GitHub Actions (API on a replica set, lint, build, audits, browser e2e) | all jobs pass on `e1e8728` |

## Not proven

- Real Chargily or Stripe checkouts and webhooks: only simulated with signed test events.
- Performance under load.
- The Claude path of the AI planner: no key was available in this environment.
- The quality of the AI and matching suggestions: no evaluation yet.
- Security beyond the listed controls: no penetration test.

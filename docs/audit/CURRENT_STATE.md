# FreelySlah: current state audit

> The latest baseline (round 3: crash safety, reconciliation, CI, dependency upgrades) is in [BASELINE.md](BASELINE.md). This file keeps the round-1 findings.

Date: 2026-12-08 · Branch `develop` · Baseline commit `31f1246`, fixes in `efc7de1` and later.

This audit was done independently of earlier completion reports. Every "confirmed" finding below was reproduced with an automated test before it was fixed. Every "fixed" finding has a test that now passes. Nothing here is a production-readiness score.

## How to reproduce the evidence

```bash
docker run -d --name mongo -p 27017:27017 mongo:7 --replSet rs0 --bind_ip_all
```

```bash
docker exec mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
```

```bash
cd api && npm ci && npm test
```

```bash
cd frontend && npm ci && npm run lint && npx vite build
```

```bash
BASE_URL=http://localhost:5173 ADMIN_EMAIL=… ADMIN_PASSWORD=… node e2e/smoke.mjs
```

```bash
BASE_URL=http://localhost:5173 node e2e/collaboration.mjs
```

Results on 2026-12-08:
- API: 37 tests, 37 pass, across 4 files. 13 of them are new financial-integrity tests.
- Frontend lint: clean.
- Frontend build: passes.
- `e2e/smoke.mjs`: 16 of 16 steps pass.
- `e2e/collaboration.mjs`: 5 of 5 steps pass.
- Docker production stack (Mongo with a password and a replica set, plus the API): starts, and a multi-document transaction succeeds.
- Backup → damage → restore → reconcile: data is restored and the ledger matches.

## Baseline (before this round)

`tests/financial.test.js` was run against the baseline code: **11 of 13 tests failed**. The clearest case: five simultaneous `POST /orders/:id/complete` requests all returned 200, and the seller was credited **22,500 DZD instead of 4,500 DZD**.

## Findings

Severity: C = critical, H = high, M = medium. These were the external review's findings, re-checked against the code.

| # | Finding | Sev | Reproduced | Status | Fix / evidence |
|---|---|---|---|---|---|
| 1 | Budget check and order creation were separate steps, so concurrent hires could overspend | C | yes (test "concurrent hires…") | **Fixed** | `acceptProposal` runs in a transaction that bumps `project.hireSeq`, so concurrent hires conflict and retry. Unpaid hires reserve budget until `reservedUntil`. |
| 2 | Re-hiring cancelled the earlier order but left its checkout payable (double payment) | C | yes | **Fixed** | `closePayment()` expires the checkout at the provider (Chargily `POST /checkouts/{id}/expire`, Stripe `sessions.expire`) before a new hire. If that fails, the request returns 409. |
| 3 | Late payment for a cancelled order was silently kept | C | yes | **Fixed** | `markPaymentPaid({fromProvider})` records the payment, sets `needsRefund`, puts the order in `paymentStatus: refund_pending` and notifies admins. |
| 4 | Mock payments only produced a warning in production | C | yes | **Fixed** | `assertProductionConfig` throws. Verified: the production container refuses to start with `ENABLE_MOCK_PAYMENTS=true`. |
| 5 | Wallet balance, withdrawal and ledger rows were written separately | C | partly: no drift seen under the test load, but not atomic | **Fixed** | `services/ledger.js`: each balance change is a ledger entry with a unique `key`, written in the same transaction as the balance. `npm run reconcile` checks for drift. |
| 6 | Order completion could credit the seller twice | C | **yes (5× credit)** | **Fixed** | Conditional claim (`status ∈ open → completed`) plus a unique ledger key `earning:<orderId>`, both in one transaction. |
| 7 | Orders marked refunded before the money moved; Chargily has no refund flow | C | yes | **Fixed** | Refund lifecycle: `refund_pending` until the provider confirms, or until an admin records a manual refund with its reference (`POST /admin/orders/:id/refund`). |
| 8 | "Escrow" is internal accounting, not a legally held escrow | C | n/a | **Open: business/legal blocker** | See [PAYMENTS.md](../PAYMENTS.md) and [REMAINING_BLOCKERS.md](../REMAINING_BLOCKERS.md). The UI and docs must not promise regulated escrow. |
| 9 | Stock could go negative and was then reset to 0 | H | yes (3 buyers, 1 item) | **Fixed** | Stock is reserved atomically at checkout (`stock ≥ qty` guard, in a transaction) and returned on failure, expiry or refund. |
| 10 | Webhooks didn't check amount, currency or reference | H | yes | **Fixed** | `paymentMismatch()` puts a mismatched payment in `review` status (admin notified, nothing activated). Event ids are stored (`WebhookEvent`, unique index) so replays are ignored. |
| 11 | MongoDB had no authentication in production compose | H | yes | **Fixed** | Root user and password, keyfile, replica set, no published port. Verified that unauthenticated commands are refused. |
| 12 | Role budgets weren't enforced individually | H | yes | **Fixed (policy: hard limit)** | A hire above the role budget is refused; the client edits the role split explicitly. |
| 13 | The supervisor can only recommend | H | n/a | **Fixed** | Supervisor marketplace: profiles, advice, reports, conflict rules, reputation ([SUPERVISION.md](../SUPERVISION.md)). |
| 14 | AI is one LLM call plus a keyword fallback, with no evaluation | H | n/a | **Mostly fixed** | Matching, team formation and the analysis have evaluations that run in CI, on synthetic data ([AI_EVALUATION.md](../AI_EVALUATION.md)). Independent labels are still missing. |
| 15 | Matching is a hand-weighted keyword score | M | n/a | **Fixed** | Concept-expanded BM25 across the three languages, compared with embeddings and other rankings before it was chosen ([AI_EVALUATION.md](../AI_EVALUATION.md)). |
| 16 | Location means a wilaya filter, not distance | M | n/a | **Fixed** | Distances between wilaya capitals in search and matching ([GEO_SEARCH.md](../GEO_SEARCH.md)). |
| 17 | Project completion ignored an unfilled supervisor seat | M | yes | **Fixed** | `maybeCompleteProject` waits for the seat, or for the client to turn the supervisor off. |
| 18 | Budget could be lowered below what's already committed | H | yes | **Fixed** | Checked under the same per-project lock as hiring. |
| 19 | Money stored as floats rounded to 0.01 | M | — | **Fixed** | Whole dinars (integers) everywhere; `roundMoney` rounds to integers. Chargily only takes integer DZD. |

## Other findings from this audit

| Finding | Sev | Status |
|---|---|---|
| Frontend dependencies with advisories that need major upgrades: `react-router-dom` 6 → 7 (open redirect), `swiper` 11 → 14 (prototype pollution), `react-quill` (quill XSS), `firebase` 10 (bundled undici/grpc advisories) | H | **Fixed in `e1e8728`**: React Router 7, Firebase 13, `react-quill-new`, Swiper removed. 2 low advisories remain (quill). |
| Login `?next=` accepted `//evil.com` and `/\evil.com` (open redirect after login) | H | **Fixed**: `safeNextPath` in `utils/format.js`, used by Login and GuestOnly; checked in a browser. |
| No email verification at signup | H | **Fixed in `d017604`**: expiring single-use links, resend limits, verified email required to pay, post or withdraw. |
| No milestones: one order per hire, paid in full up front | H | **Fixed**: milestone contracts ([MILESTONES.md](../MILESTONES.md)). |
| Backups: none existed | H | **Fixed**: `deploy/backup.sh` (gzip archive, optional GPG encryption, retention). Restore tested. |
| Seed script could load demo accounts into production | M | **Fixed**: in production only with `DEMO_MODE=true`, which can't be combined with live payments (round 3; the `ALLOW_DEMO_SEED` override was removed). |
| No CI pipeline | M | **Fixed in `e1e8728`**: `.github/workflows/ci.yml`. |
| No structured logging or error tracking (Sentry) | M | **Fixed**: structured logs, and Admin → Errors (OPERATIONS.md). |

## Remediation backlog (prioritised)

**P0: before any real money**
1. Legal and payment model: confirm with Chargily (and a lawyer or accountant) that holding client funds and paying freelancers or supervisors is allowed, or switch to a licensed model. *External blocker.*
2. Run the payment flows against the Chargily **test** environment with real webhooks (needs test keys and a public URL).

**P1: private beta**
1. Email verification, and a password policy and lockout review.
2. **Done** (React Router 7, Firebase 13, react-quill-new; Swiper removed). Upgrade React Router, Swiper and Firebase; replace react-quill.
3. **Done** ([MILESTONES.md](../MILESTONES.md)). Milestones: split a hire into funded milestones, each released on its own.
4. **Done** ([SUPERVISION.md](../SUPERVISION.md)). Supervisor workflow: progress reports, deliverable review (approve or request changes), per-project permissions, conflict-of-interest rule (a supervisor can't also be hired for a role on the same project; *already enforced only for duplicate work proposals*).
5. **Done.** CI (GitHub Actions): API tests against a replica-set Mongo, lint, build.
6. Admin views: payments in `review`, the `needsRefund` queue, and reconciliation drift.

**P2: public non-financial beta**
1. Matching evaluation set, a BM25 baseline, then multilingual embeddings. Adopt them only if the metrics improve.
2. Budget-constrained team formation, compared against greedy.
3. Approximate distance search (wilaya centroid coordinates).
4. Arabic and French interface, right-to-left layout.
5. Sentry, structured logs, uptime monitoring.

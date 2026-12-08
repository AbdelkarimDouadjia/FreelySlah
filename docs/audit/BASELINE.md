# FreelySlah: baseline report (round 3)

Date: 2026-12-08 · Branch `claude/amazing-pascal-8rvoex`.

Commits since the previous report (`aaa7bd5`, `bfd27ec`):
- `b25d555`: crash-safe payment activation, webhook leases, seat and budget races, provider reconciliation, release gate.
- `00896cb`: CI, plus React Router 7, Firebase 13 and the Quill fork; Swiper removed.

This report is evidence, not a score. "Fixed" means a test reproduced the problem first and now passes. "Open" means not done. Nothing here says the application is production-ready.

## 1. Test results at `00896cb`

| Check | Result | Command |
|---|---|---|
| API tests (Mongo 7 replica set) | **47 of 47 pass**, across 5 files | `cd api && npm test` |
| Of which crash and recovery tests (new in this round) | 10 of 10 pass; 7 failed or could not run against `bfd27ec` | `api/tests/recovery.test.js` |
| Frontend lint | clean | `cd frontend && npx eslint .` |
| Frontend production build | passes | `npx vite build` |
| `npm audit --omit=dev --audit-level=high`, API | 0 vulnerabilities | |
| Same, frontend | 0 high or critical; 2 low (quill, via `react-quill-new`) | |
| Browser smoke (`e2e/smoke.mjs`) | 16 of 16 | needs seeded data and mock payments |
| Browser collaboration (`e2e/collaboration.mjs`) | 5 of 5 | |
| Reconciliation after the e2e runs (`node api/scripts/reconcile.js`) | no critical or high exceptions | |
| GitHub Actions CI | run 48111527870 on `00896cb`: all three jobs (API, web, browser e2e) **passed** | `.github/workflows/ci.yml` |

## 2. Second external review: findings and outcome

Each finding was turned into a failing test before the fix. These tests are in `api/tests/recovery.test.js`.

| # | Finding | Reproduced? | Outcome |
|---|---|---|---|
| 1 | `markPaymentPaid` committed "paid" before activating the orders. A crash in between left a paid, unfulfilled order, and a retry saw "already paid" and did nothing. | **Yes** | **Fixed.** The payment status, the order claims, stock sales, project seats and proposal changes are now written in one transaction. `fulfilledAt` is set only when all of that is done. A payment that is `paid` with no `fulfilledAt` is claimable again. `recoverPayments()` runs every 5 minutes and resumes such payments. Notifications and chat updates run after the commit and are allowed to be lost; money and seats are not. |
| 2 | The webhook event was recorded before it was processed. A crash after recording made every provider retry a "duplicate". | **Yes** | **Fixed.** An event is a lease: `processing` with `lockedUntil` (2 min), then `processed` or `failed`. A retry takes over a `failed` event or an expired lease, gets 409 (so the provider retries later) while a lease is live, and gets `duplicate` only after `processed`. The business step is idempotent anyway (issue 1), so a takeover can't double-apply. |
| 3 | An expired reservation released budget even when the checkout couldn't be closed at the provider. | **Yes** | **Fixed.** The budget counts every `pending_payment` order, expired or not. Capacity is freed only after `closePayment()` confirms the checkout is closed (or there was none). A payment that settles anyway becomes `refund_pending` and is never activated over budget. |
| 4 | Payment activation changed seats and proposals outside the budget transaction, so two payments for the same seat could both activate. | **Yes** (2 active orders on 1 seat) | **Fixed.** `startProjectHire` takes the per-project lock (`hireSeq`) and checks the seat, the role budget and the project budget (committed + held supervisor fee + price ≤ budget) in the payment transaction. The loser is refunded (`refund_pending`). |
| 5 | `paymentMismatch` accepted missing amount, currency or reference. | **Yes** | **Fixed.** Provider-funded activation needs the amount, currency and provider reference to all be present and equal. Missing evidence sends the payment to `review` (admin notified, nothing activated). For Chargily the fields come from the checkout object in the signed webhook body; for Stripe, from the Checkout Session. |
| 6 | An order cancel and its stock return were separate writes. | **Yes** (crash injected between them) | **Fixed.** Each order's cancel and its stock return run in one transaction. |
| 7 | No separate commercial gate for live payments. A live key alone enabled real money. | **Yes** | **Fixed.** `LIVE_PAYMENTS_APPROVED=true` **and** the provider listed in `LIVE_PAYMENT_PROVIDERS` are required before a live-mode provider is offered. Withdrawals in production need the same approval. |
| 8 | `ALLOW_DEMO_SEED` allowed demo data in production. | **Yes** | **Fixed.** The override is gone. The seed runs in production only with `DEMO_MODE=true`, and `DEMO_MODE` together with live payments refuses to start. `ENABLE_MOCK_PAYMENTS` in production also needs `DEMO_MODE`. |
| 9 | Reconciliation only compared wallets with the ledger. | n/a (missing feature) | **Implemented.** `services/reconciliation.js` cross-checks payments ↔ orders ↔ fee split ↔ ledger earnings ↔ refunds ↔ withdrawals ↔ wallets, with 16 exception kinds, a severity and a suggested action for each. The admin panel has a **Reconciliation** tab (totals plus an exception queue). `npm run reconcile` exits 1 on critical or high exceptions. |
| 10 | A pending supervisor payment was counted on top of the reserved supervisor fee. | **Yes** (a valid hire was refused) | **Fixed.** The reserved fee is `max(0, fee − pending supervisor orders)`. |

## 3. Correction: intermediary vs platform commission

The thesis intermediary is an **optional, independent, experienced supervisor hired by the client**. It is not FreelySlah. The supervision fee (a % of the project budget) and FreelySlah's platform commission are different fees. The commission is a business-model choice, not a thesis requirement.

[REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md) (R7, R9, "Who gets paid what"), [PAYMENTS.md](../PAYMENTS.md) and the README are corrected.

## 4. Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request. It has a read-only token, no secrets and no deploy step.

- **api**: Mongo 7 started as a single-node replica set (transactions need one), then `npm ci`, `npm test` and `npm audit --audit-level=high`.
- **web**: `npm ci`, ESLint, the production build and the audit.
- **e2e**: runs after both jobs pass. It:
  - seeds demo data into a throwaway database;
  - creates a throwaway admin with a random password, masked in the logs;
  - runs both browser suites and the reconciliation script;
  - uploads screenshots and logs only when a step fails.

## 5. Dependency upgrades

| Package | Before | After | Why / how verified |
|---|---|---|---|
| react-router-dom | 6 | 7.18 | Open-redirect advisory. API compatible here. It exposed a real bug: the checkout's empty-cart guard fired during the transition, so COD orders landed on an empty cart. Fixed; e2e passes. |
| firebase | 10 | 13.4 | Bundled undici and grpc advisories. Only Google sign-in is used; the modular API is unchanged. `@grpc/grpc-js` and `ws` are pinned with overrides. |
| react-quill | 2 (unmaintained, quill XSS) | `react-quill-new` 3.8 | Maintained fork on Quill 2. Same component API. Checked in a browser: the editor renders and accepts input on the service editor. Two **low** quill advisories remain upstream. |
| swiper | 11 | removed | Only a leftover CSS import; no component used it. |

## 6. Open requirements (from the traceability table)

| Area | State |
|---|---|
| Milestone contracts and payments | **done** after this baseline: see [MILESTONES.md](../MILESTONES.md) |
| Collaborative workspace: tasks, dependencies, deliverables, revisions, approvals, scope changes, replacement, risks, acceptance | **done** after this baseline: see [WORKSPACE.md](../WORKSPACE.md) |
| Intermediary as a professional service: permissions, deliverable review, reports, conflict-of-interest rules, reputation | partial at baseline: the intermediary could only recommend and chat. **Now done**, see [SUPERVISION.md](../SUPERVISION.md) |
| Email verification, password policy review, admin MFA, admin audit log, account deletion, moderation reports | **done** after this baseline: see [SECURITY.md](../SECURITY.md) |
| AI requirements analysis with clarification questions, multilingual | partial: one structured LLM call plus a keyword planner |
| Matching beyond the hand-weighted baseline; evaluation harness | missing |
| Budget-constrained team formation | missing |
| French and Arabic, RTL | missing |
| Distance-based local search, local professions, regulated-profession checks | partial: same-wilaya only |
| Returns for products | missing |

## 7. Failure scenarios still possible (known, not yet covered)

- **Webhooks while the database is down.** The provider retries; nothing is lost as long as retries last longer than the outage. Chargily's retry policy is not verified against its test environment.
- **Notification and chat side effects.** These run after commit and can be lost on a crash. They are not financial.
- **Manual refunds (Chargily has no refund API).** They depend on an admin recording the bank transfer reference. Reconciliation shows any refund still waiting.
- **Concurrency coverage.** Seat and budget races are tested with 2–5 concurrent requests on one node, not under sustained load.

## 8. External blockers (need the owner)

| Blocker | Needed for | What to do | Free option |
|---|---|---|---|
| Legal and payment model (holding client funds, paying freelancers and supervisors) | Any real money | Ask Chargily and an Algerian lawyer or accountant | — |
| Chargily **test** keys and a public HTTPS URL for webhooks | Real end-to-end test of the provider flow | Create a Chargily Pay account in test mode; put keys in the server `.env`, never in chat or git | Test mode is free |
| SMTP account | Real email delivery | Any transactional SMTP provider; until then a local capture is used | Most have a free tier |
| Anthropic API key (optional) | The LLM path of AI planning and its evaluation | Console account; set `ANTHROPIC_API_KEY` in the server `.env` | The keyword and deterministic fallbacks work without it |

## 9. Priorities (in this order)

1. Email verification with a local mail capture, password policy, admin MFA, admin audit log, account deletion.
2. Milestone contracts: a state machine bounded by the budget, test payments, no duplicate release.
3. Collaborative workspace: tasks, dependencies, deliverables, revisions, approvals, activity.
4. The intermediary as a professional service: permissions, review, reports, conflict-of-interest controls, reputation.
5. AI requirements analysis with clarification questions.
6. Budget-constrained team formation (greedy vs exact) and matching baselines, with an evaluation harness.
7. i18n/RTL, geographic search, local professions.
8. A full end-to-end acceptance scenario.
9. Visual redesign (last).

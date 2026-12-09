# Acceptance scenario

`e2e/acceptance.mjs` is one continuous story, driven in a real browser (Playwright, Chromium), that follows the money from the first search to the payout. It runs in CI after the other browser suites (`.github/workflows/ci.yml`, step "Acceptance scenario"), followed by `api/scripts/reconcile.js`.

The story: a pastry shop owner in Aïn Defla, using the site **in French**, looks for local professionals, then hires a freelance writer (Leila, Blida) for 30 000 DA. Leila applies, is hired with a test payment held in escrow, and delivers. The client accepts the work and leaves a review. Leila is credited exactly the price minus the platform commission and asks for a withdrawal to her CCP account. An admin marks it paid, and the books reconcile.

## Steps and the requirements they exercise

| # | Step | What is checked | Requirements |
|---|------|-----------------|--------------|
| 1 | Client switches to French and searches services that **cover Aïn Defla** | The interface is in French. The tailor (Aïn Defla, 30 km) is listed and the Algiers plumber (Aïn Defla is beyond his 60 km radius) is not. | R16, R5, R17 |
| 2 | Client posts a 30 000 DA project (set up through the API) | — | R3 |
| 3 | Writer applies with her price in the UI | The proposal is created (`POST /api/proposals` returns 2xx). | R3 |
| 4 | Client hires her **in French** and pays with a test payment | French labels ("Recruter", "Payer … et recruter", "Paiement réussi !"). The order exists and its payment is **held** in escrow. | R3, R10, R17 |
| 5 | Writer delivers | Delivery recorded. | R3 |
| 6 | Client accepts the delivery and reviews it, in French | "Commande terminée", "Merci pour votre avis !" | R13, R17 |
| 7 | Wallet credit | The balance increases by **exactly 27 000 DA** (30 000 minus 10 %). The order is released with the correct fee, and the writer's rating count increases by 1. | R9, R11 |
| 8 | Writer saves a CCP payout method and requests a withdrawal | The available balance returns to its value before the credit. | R11 |
| 9 | Admin marks the withdrawal paid | The writer sees "Paid" in Earnings → Withdrawals. | R11, R14 |
| 10 | Admin reconciliation page | "Everything reconciles" (payments, orders, commission, ledger, withdrawals, balances). | R11, R14 |

Steps 9 and 10 run only when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set. CI creates a throwaway admin with a random, masked password.

## Results (local, seeded database)

Two consecutive runs on the same database passed all 10 steps, and `node api/scripts/reconcile.js` reported "Everything reconciles" with 0 withdrawals pending.

Over the session the scenario uncovered three issues, all fixed:
- French strings were missing on the pay, test payment, review, orders and notifications screens. About 42 keys were added in `fr.json` and `ar.json`. These screens are now part of the strict i18n check, so a missing translation fails CI.
- The order action messages in `OrderDetails.jsx` were not extractable for translation; they are now wrapped with `N_()`.
- In the test itself, the payout status shows on the Withdrawals tab of the Earnings page, not on the default Transactions tab. The test now opens that tab.

## Run it

```bash
BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... SHOT_DIR=shots node e2e/acceptance.mjs
```

It needs the seeded demo data (`npm run seed -- --reset` in `api`) and test payments enabled (non-production). Each run creates a new project with a unique title, so it can be repeated on the same database.

## What it does not cover

- **Real payment providers.** Chargily and Stripe need merchant accounts and live keys that have not been provided. The scenario uses the built-in test payment, which production refuses (see `REMAINING_BLOCKERS.md`).
- **Real bank or CCP transfers.** "Mark paid" records a transfer that an operator made outside the platform.
- **Arabic and RTL.** The Arabic UI is covered by `e2e/i18n.mjs`, not by this story.

# Flagship scenario: the collaborative marketplace

`e2e/flagship.mjs` covers the full product in one run: a team, a supervisor, milestones, the
workspace and the books. It sits next to the single-writer scenario above, which stays as is.

**The story.** A clothing shop in Blida wants its online store within 30 days, for at most
150 000 DA. The owner registers and describes the project in French. The analysis asks about
languages and hosting; she answers (she already has a host, so no hosting role is added). It extracts the skills and splits the budget into three roles
(e-commerce developer, graphic designer, photographer), keeping 10 % for a supervisor. She invites
a recommended developer and hires an independent supervisor from the directory; the supervisor
declares any conflict of interest. Several candidates apply, and the supervisor recommends one. The
team builder first explains that no photographer has applied yet. Once one does, it proposes a
complete team and moves budget between roles; she approves. She hires the developer on two dated
milestones and the others in one payment, all with test payments.

In the workspace the supervisor plans the tasks: the store waits for the logo and the photos. The
photos task is already late and shows as overdue. The client shares the brief as a private file,
and the supervisor sends an "at risk" report that the client acknowledges. The designer's logo goes
through one revision before approval. Deliveries are accepted, and a failed payment for the second
milestone is retried. The client accepts the project, with the supervisor's order listed as still
open, then releases it and reviews the supervisor and the designer. Each seller is credited exactly
their price minus the commission, and the admin reconciliation page balances.

## The 28 requested steps

| # | Step | How |
|---|---|---|
| 1 | Client registration and email verification | Browser (signup form, emailed link) |
| 2–7 | Description, analysis, questions and answers, skills, roles, publication | Browser (project form) |
| 8–9 | Recommendations, invitation, application | Browser |
| 10–11 | Supervisor selection, conflict-of-interest declaration | Browser (supervisor profile, directory, invitation, application) |
| 12 | Several candidate proposals | API for the second developer, the designer and the photographer; browser for the first developer and the supervisor |
| 13–14 | Complete team, budget reallocation approved by the client | Browser (team builder) |
| 15 | Contracts and funded test-mode milestones | Browser for the developer's two-milestone hire; API for the supervisor, designer and photographer hires |
| 16–17 | Every member sees their assignment and the workspace | Browser, with the membership checked through the API |
| 18 | Task dependencies | Browser (two tasks created by the supervisor); API for the late task and the extra dependency |
| 19 | Document sharing | Browser upload; the download is checked for a member and an outsider |
| 20 | Supervisor recommendation and status report | Browser |
| 21–22 | Deliverable submission and revision request | Browser for the logo; API for the photos and the store |
| 23–24 | Milestone approval and payment release | Browser for milestone 1; API for the remaining deliveries |
| 25 | Final project acceptance | Browser (workspace, lifecycle panel) |
| 26 | Supervisor and freelancer reviews | Browser |
| 27 | Seller wallet credits | API: each wallet's change equals its released orders' earnings |
| 28 | Administrative financial reconciliation | Browser (admin reconciliation page) |

## Negative checks

| Case | Check |
|---|---|
| Insufficient budget | A team whose roles and supervisor fee exceed the budget is refused (400). Hiring the developer for more than his role's budget, before reallocation, is refused. |
| Infeasible team | The team builder says no complete team fits and names the role without proposals. |
| Unauthorised approvals | The supervisor can't hire herself or release a delivery. A freelancer can't hire, can't approve another member's task and can't accept the project. A freelancer outside the team can't open the workspace or its files. |
| Missed deadlines | A milestone due in the past is refused. A late task shows as overdue. Acceptance stays blocked while tasks are open (`TASKS_OPEN`, `WORK_UNDELIVERED`). |
| Duplicate operations | Completing an order twice credits the seller once. Replaying a paid test payment creates no second order. Accepting the project twice is refused, and no task can be added after acceptance. |
| Failed payment | A failed payment leaves the milestone unfunded; the retry funds it. |

## Isolation

Every run creates its own client, five freelancers and project, under a run suffix. Runs therefore
share no stock, budget or moderation state and don't depend on other suites. At the end the fixture
freelancers leave seller mode and the supervisor leaves the directory, so later runs' recommendations
aren't crowded by old fixtures. The run needs test payments and the development mail capture
(non-production); it doesn't use the seeded demo accounts.

A profile change now clears the matching index cache, which was kept for up to 60 seconds. Before
that, a freelancer who had just completed their profile didn't appear in recommendations for up to a
minute.

## Run it

```bash
BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... SHOT_DIR=shots node e2e/flagship.mjs
```

Without the admin variables, step 28 is skipped and reported as skipped. After the first failure
the remaining steps are reported as skipped too, because each builds on the previous one.

## Limits

- The AI analysis runs on the deterministic fallback, so the roles and questions it produces are
  fixed. The scenario checks the integration, not the quality of a language model.
- Test payments only, as in the single-writer scenario.
- One browser: Chromium.

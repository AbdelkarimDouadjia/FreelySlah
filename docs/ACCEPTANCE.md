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

# Team scenario: discovery, versioned terms and the agreed schedule

`e2e/teamflow.mjs` covers what the flagship doesn't: a team put together before anyone bids, its
terms versioned and reconfirmed, and its schedule checked against the deadline, agreed and reserved.

**The story.** A dental practice in Blida wants a showcase site with online booking in 30 days, for
at most 120 000 DA. It needs a UI designer first, then a web developer who starts once the design is
done. The designer and the developer declare their availability. The client posts the project with
a start date, a deadline and the dependency between the roles. She opens "Find a team" and sees both
suggested before anyone applied. Each says they're interested, with a price and a plan. She proposes
the team and both accept version 1.

The designer then raises her price. The team goes back to "proposed" as version 2, and an answer to
version 1 is refused. The developer accepts again and the client confirms the new terms. Each member
turns their place into a formal proposal.

A cheaper designer who can't start for two weeks also applies. His team would cost less but finish
after the deadline, and the team builder never offers it. The client uses the feasible team. The
developer's slot starts when the design ends, so he must agree to it before he can be hired.

Another client tries to book the designer for the same weeks at the same moment. One booking wins
and the other is refused. The designer's order reserves exactly her agreed slot. The developer is
hired on two milestones, and his contract reserves his slot. The work runs in the workspace, where
the integration task waits for the approved design. Every delivery is accepted, each seller is
credited exactly their price minus the commission, and the books reconcile.

## The 15 requested steps

| # | Step | How |
|---|---|---|
| 1 | Several professionals declare availability | Browser (Settings → Availability) for the designer and the developer; API for the late designer |
| 2 | Project with a deadline | Browser (project form: start date, deadline, two roles, "Starts after") |
| 3 | The system discovers potential professionals | Browser ("Find a team": both suggested before any application) |
| 4 | Freelancers express interest | Browser (interest form with price, start date, days and hours) |
| 5 | The client proposes a team | Browser ("Propose this team") |
| 6 | Every member accepts the same version | Browser for both members; the confirmed team is checked at version 1 |
| 7 | A material change requires reconfirmation | API for the price change; browser for the developer's new acceptance and the client's "Confirm the new terms"; version 2 checked |
| 8 | Formal proposals | Browser ("Send my proposal"), checked at the version 2 price |
| 9 | The optimizer rejects a cheaper but late team | API for the late proposal; browser and API show that no option uses it and every option finishes by the deadline |
| 10 | The client chooses a feasible team | Browser ("Use this team") |
| 11 | Hiring reserves the agreed schedule | Browser for the developer's schedule agreement; the designer's order plan and the developer's contract plan equal their slots |
| 12 | A concurrent incompatible booking is refused | API: two clients hire the designer at the same moment; exactly one succeeds and the other gets 409 `CAPACITY_FULL` or `CAPACITY_MAX_JOBS` |
| 13 | A dependency delays the next role | The developer's slot starts on or after the design's end |
| 14 | Milestones and workspace follow the plan | Browser for the two-milestone hire and the first payment; API for the tasks, where integration can't be submitted before the design is approved |
| 15 | Payments and reconciliation | Browser for delivering and accepting milestone 1 and funding milestone 2; wallets checked through the API; browser for the admin reconciliation page |

The race in step 12 has no fixed winner. When the other client wins, its unpaid order is cancelled
and our client hires the designer; the run says which happened. Making `reserveCapacity` a no-op
makes step 12 fail (both bookings succeed), so the step detects a missing capacity check.

## Negative checks

| Case | Check |
|---|---|
| Team with someone not interested | Refused |
| Answer to an outdated version | 409 `TEAM_CHANGED` |
| Proposal while a new version waits | Refused |
| Hire before the freelancer agreed to a changed schedule | 409 `SCHEDULE_NOT_AGREED` |
| Concurrent booking of the same weeks | 409 for the loser; a retry by the loser is refused too |
| The late designer hired for a filled seat; a second team for the project | Refused |
| Submitting a task before the task it depends on is approved | Refused |

## Set up through the API (disclosed)

- Accounts and profiles: registration, email verification and skills.
- The late designer's availability and proposal.
- The designer's price change.
- The other client's project and the designer's proposal there.
- The simultaneous bookings: they must be simultaneous, so they can't be clicks.
- The designer's hire payment, delivery and acceptance.
- The workspace tasks and their reviews.
- The second milestone's delivery and acceptance.
- Every negative check (HTTP status codes).

## Further scenarios requested

| Journey | Suite | Through the frontend |
|---|---|---|
| Traditional professional booking and quotation | `e2e/booking.mjs`: appointment settings, a free time in Algerian time, a paid inspection visit, confirmation, rescheduling, a quote that deducts the visit fee, a custom offer with a counter-offer; `e2e/local.mjs`: on-site search, travel radius, credentials verified by an admin | Yes. Negative checks through the API: a taken time (409 `SLOT_TAKEN`), booking one's own service, the seller accepting their own quote (403), a superseded offer and an already paid quote |
| Product variants, delivery, returns and refunds | `e2e/shop.mjs`: variants with their own stock and price, cash on delivery, tracking, a failed delivery that restocks each variant, a prepaid order, a partial return that is restocked and refunded | Yes. Negative checks through the API: an order without a variant or above a variant's stock (stock untouched), the client updating the parcel, returning more than bought, confirming while a return is open or approving it, and receiving the same return twice (refunded and restocked once) |

## Run it

```bash
BASE_URL=http://localhost:5173 ADMIN_EMAIL=... ADMIN_PASSWORD=... SHOT_DIR=shots node e2e/teamflow.mjs
```

Each run creates its own five accounts and two projects under a run suffix. At the end the
freelancers leave seller mode. Local runs: 23 steps passed, in about 45 seconds. Both outcomes of the booking race have been seen.

## Limits

- Test payments only.
- One browser: Chromium.
- The schedule uses whole days in UTC.

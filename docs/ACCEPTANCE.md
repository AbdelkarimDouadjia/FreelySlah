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

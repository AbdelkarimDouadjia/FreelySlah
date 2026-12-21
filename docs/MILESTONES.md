# Milestone contracts

A client can hire a freelancer in one of two ways:

- **Pay in full** (unchanged): one order for the whole price, held in escrow and released on acceptance.
- **Split into milestones**: a **contract** for the agreed price, divided into 1–20 milestones that
  add up to that price exactly. The client funds milestones one at a time; each is reviewed and
  released on its own.

Code: `api/models/contract.model.js`, `api/services/contracts.js`, `api/services/contractHooks.js`,
`api/controllers/contract.controller.js`, `api/routes/contract.route.js`.
UI: `frontend/src/components/Contracts.jsx` (hire dialog in `ProjectProposals.jsx`, panel on the
project page and on Manage project).
Tests: `api/tests/milestones.test.js` (7 tests), `e2e/milestones.mjs` (browser, in CI).

## Design choice: one escrow order per funded milestone

Each funded milestone is an ordinary project **order** with `contractId` and `milestoneId`.
Everything that already handles money is reused unchanged:

- payment, webhooks, expiry and reservations;
- escrow, the ledger with its unique key, and release exactly once;
- delivery, change requests, acceptance and disputes;
- refunds and reconciliation.

A milestone's state is **derived from its order**, never stored twice, so the two can't disagree.

Rejected alternatives:

- **A sub-document "milestones" inside one order, with partial releases.** This would need new
  partial release and partial refund paths in the ledger, which is the riskiest code in the
  project.
- **Charge the whole contract up front and release in parts.** This is simpler for escrow, but
  the client would pay for work that may never be ordered, and Chargily refunds are manual.

## States

| Milestone state | Meaning | Derived from |
|---|---|---|
| `draft` | agreed, not funded | no order, or its order was cancelled unpaid |
| `awaiting_funding` | checkout open | order `pending_payment` |
| `in_progress` | funded, freelancer working | order `active` |
| `changes_requested` | the client asked for changes | order `active` with a revision after the last delivery |
| `submitted` | delivered, waiting for the client | order `delivered` |
| `disputed` | an admin decides | order `disputed` |
| `released` | accepted, the freelancer is paid | order `completed` |
| `refund_pending` / `refunded` | the money goes back to the client | order refund state |
| `cancelled` | removed by an amendment or by ending the contract | `milestone.cancelled` |

A milestone is also flagged `overdue` when its due date has passed and it isn't submitted yet.

| Contract state | Meaning |
|---|---|
| `pending` | the first milestone's payment isn't confirmed yet; the seat and the whole amount are reserved |
| `active` | the first payment was confirmed and the freelancer is hired |
| `completed` | every live milestone was released |
| `ended` | ended early by either party (paid milestones stay paid) |
| `cancelled` | the first payment never arrived (expired, failed or replaced) |

## Rules

- **Budget.**
  - The whole contract amount, not only the funded part, counts against the project budget and
    the role budget while the contract is `pending` or `active` (`contractUse` in
    `contractHooks.js`).
  - The client therefore can't hire past the budget with milestones they never fund.
- **Same lock as hiring.** Accepting an amendment and ending a contract take the project's
  `hireSeq` lock, so they serialise with hires.
- **Funding.**
  - Only the client funds, and only an unfunded milestone of an active contract.
  - The contract's `rev` counter is bumped inside the transaction, so two funding requests can't
    both create an order.
  - Paying a checkout that has since been closed queues a refund instead of starting work, which
    is the existing late-payment rule.
- **Amendments.**
  - Either party proposes; the other accepts or rejects; the proposer may withdraw.
  - Only one amendment may be open at a time.
  - An amendment can add milestones, and can edit or cancel milestones that aren't funded yet.
    Funded milestones change only through acceptance, a refund or a dispute.
  - On acceptance, the new total is re-checked against the role budget and against the project
    budget minus every other commitment (including a supervisor fee not yet hired).
  - A supervisor's fee is never changed through an amendment.
- **Cancelling a funded milestone** (work not submitted yet):
  - The freelancer can cancel it, and the money is refunded at once.
  - The client can only *ask*. The freelancer then accepts, which refunds, or declines, and the
    client can open a dispute.
  - A refunded milestone leaves the contract total, which frees the budget.
- **Ending a contract** (either party):
  - Refused while any funded milestone is still open (in progress, submitted or disputed).
  - Any open funding checkout is closed at the provider first.
  - Unfunded milestones are cancelled, and the contract keeps only what was paid.
  - The seat is freed, so the client can **hire a replacement** for the rest of the budget.
- **No duplicate release.** Acceptance goes through the order engine's single conditional
  transition and the ledger's unique key. The lifecycle test sends two accept clicks at once and
  checks that there is exactly one earning entry.
- **Reconciliation** (`npm run reconcile`, Admin → Reconciliation) also checks that:
  - the contract amount equals the sum of its live milestones;
  - each funding order's price equals its milestone's amount;
  - no milestone has two live funding orders.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/api/proposals/:id/accept` `{ provider, milestones: [{title, amount, dueDate?, scope?, deliverable?}] }` | client (hire on milestones; pays milestone 1) |
| GET | `/api/contracts?projectId=` | client, the project's supervisor (read-only) and admins see all; a freelancer sees their own |
| GET | `/api/contracts/:id` | parties, the project supervisor, admins |
| POST | `/api/contracts/:id/milestones/:mid/fund` `{ provider }` | client |
| POST | `/api/contracts/:id/amendments` `{ note, add[], edit[], cancel[] }` | client or freelancer |
| POST | `/api/contracts/:id/amendments/:aid/accept \| reject \| withdraw` | the other party; withdraw is for the proposer |
| POST | `/api/contracts/:id/milestones/:mid/cancel` `{ reason }` | freelancer (refunds) or client (request) |
| POST | `/api/contracts/:id/milestones/:mid/cancel-answer` `{ accept }` | freelancer |
| POST | `/api/contracts/:id/end` `{ reason }` | client or freelancer |
| POST | `/api/orders/:orderId/deliver \| revision \| complete \| dispute` | existing order actions, used per milestone |

## Demonstration with test payments

`api/tests/milestones.test.js` runs these scenarios with the `mock` provider:

- A plan must add up to the price, and each milestone is at least 100 DZD.
- **The full lifecycle:**
  - hire on 3 milestones and pay the first;
  - submit, request changes, resubmit, then send two accept clicks at once, which still release
    the money once;
  - fund the second milestone; a second funding attempt is refused;
  - release all three; the contract completes;
  - the wallet equals the ledger, and reconciliation reports no contract exceptions.
- **Amendments:**
  - proposing an amendment above the role budget is allowed, but accepting it is refused;
  - an amendment above the project budget is refused even when the role budget allows it;
  - one that fits is accepted: one milestone cancelled, one repriced, one added.
- **Cancelling funded milestones:**
  - the client's request is declined, the client disputes, and the dispute blocks ending the
    contract;
  - the freelancer cancels a milestone: it is refunded and the contract total drops.
- **Ending and replacing:**
  - ending closes an open funding checkout, and paying that checkout afterwards does not revive
    it;
  - the seat is freed and a replacement is hired for the remaining budget;
  - a hire above the budget is still refused.
- **Unpaid first milestone:** the contract is cancelled and its budget freed, both when the seat
  is re-hired and when the reservation expires.
- Access: strangers get 403; admins and the project supervisor have read access.

`e2e/milestones.mjs` runs the same flow through the UI:

1. Hire with two milestones and pay the first.
2. The freelancer submits.
3. The client accepts.
4. The client funds the second milestone.

## Limitations

- **Supervisor seats** are paid in one go. This is deliberate, because the fee is a percentage
  of the budget.
- **Partial acceptance of one milestone** (for example, releasing 60% of it) is not supported. To
  split work, the parties propose an amendment that splits the unfunded part. For a funded
  milestone, they use a dispute, and an admin can refund.
- **Dispute resolution** is the existing admin flow: refund or release in full. There is no
  split ruling yet.
- **Hourly contracts** use the same plan, entered as amounts. There is no time tracking.
- **Notifications** are in-app (plus email where the notify service sends it). There is no
  reminder before a due date yet.

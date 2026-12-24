# Architecture

A modular monolith, on purpose. One Express API, one React single-page app, and MongoDB, deployed with Docker Compose on one VPS. The team is small, so separate services would add work without adding value yet.

```
Browser (React 19 + Vite 8, TanStack Query)
   │  HTTPS (Caddy, optional)  ─ nginx (static build, proxies /api, /uploads, /socket.io)
   ▼
API (Node 24, Express 5, Mongoose 9, socket.io)
   ├─ controllers/   HTTP layer: validation (zod), authorization
   ├─ services/      business logic
   │    orders.js        payment → order lifecycle, completion, refunds, expiry sweep
   │    ledger.js        append-only wallet ledger + reconciliation
   │    db.js            transaction helper (needs a replica set)
   │    projectBudget.js committed / pending / remaining for a project
   │    matching.js      freelancer ↔ project scoring
   │    ai.js            project planner (Claude structured output, or keyword planner)
   │    teamChat.js      group conversation for a team
   │    payments/        chargily.js, stripe.js
   └─ models/        Mongoose schemas
MongoDB 7 (single-node replica set, auth)
```

## Decisions

| Decision | Why | Rejected alternatives |
|---|---|---|
| Keep MERN | It works, the team knows it, and nothing concrete calls for a change | Rewrite in another stack |
| Single-node replica set | Multi-document transactions for money; same cost as a standalone | Standalone Mongo, which has no transactions; Postgres migration, which is too big for now |
| Ledger as the source of truth, cached balance on the user | Cheap reads and auditable history; drift can be detected with `npm run reconcile` | Balance only, which can't be audited; full double-entry with platform accounts (a possible next step once accounting needs it) |
| Whole dinars (integers) | DZD centimes aren't used in practice, and Chargily only takes integer DZD | Decimal128, which is heavier for little gain |
| Per-project lock via `hireSeq` increment in a transaction | Serialises hires on one project without a separate lock service | Redis locks, an extra dependency |
| Time-limited reservations (`reservedUntil`) plus a 5-minute sweep | Abandoned checkouts don't block budget or stock forever | Reserve only on payment, which allows overselling and overspending |
| Keyword fallback for AI, labelled `source: "keywords"` | The app works without an API key, and it never pretends to be AI | Hiding the fallback |

## Data model (main collections)

`users`, `gigs`, `products`, `projects` (roles, supervisor, budget), `proposals` (kind work or supervisor, roleId), `orders` (gig, project or product; status; paymentStatus; refund; reservedUntil), `payments`, `transactions` (ledger), `withdrawals`, `webhookevents`, `conversations` (private or group), `messages`, `notifications`, `reviews`, `news`, `contacts`.

## Order states

`pending_payment → active → delivered → completed`, plus these branches:
- `revision` returns the order to `active`.
- `disputed` is followed by `completed` (released) or `refund_pending → refunded`.
- `cancelled`, when the order was unpaid or paid by cash on delivery.

# Payments

FreelySlah supports four payment methods. Keep them apart: only two of them move real money.

| Method | What it is | Real money? | Where it's allowed |
|---|---|---|---|
| `mock` | Test payment button for demos and automated tests | **No** | Development and tests only. Production **refuses to start** if `ENABLE_MOCK_PAYMENTS=true`. |
| `chargily` | Chargily Pay V2 checkout (CIB / EDAHABIA, DZD) | Yes in `CHARGILY_MODE=live`; no in `test` mode | Services, projects, products |
| `stripe` | Stripe Checkout (international cards), with DZD converted at `STRIPE_DZD_RATE` | Yes with live keys | Only if you hold an eligible Stripe account (see below) |
| `cod` | Cash on delivery | Collected by the seller | Products only |

## What "escrow" means here (read before going live)

When a client pays, the money arrives in **the platform's own Chargily or Stripe merchant account**. FreelySlah then tracks it internally:
- `paymentStatus: held` while the work is under way.
- `released` when the buyer confirms. At that point the seller's **internal wallet** is credited.
- Sellers then request withdrawals, which an admin pays out by hand (CCP, BaridiMob or bank).

That is **internal accounting, not a regulated escrow service**. Neither Chargily Pay nor ordinary Stripe accounts provide escrow, split payments or automatic payouts to third parties. Before taking real money you must confirm that this model is allowed:
- **Chargily:** contact Chargily and describe the marketplace model. You collect money on behalf of freelancers and supervisors and pay them later, and the platform keeps a commission.
- **Legal and tax:** have an Algerian lawyer or accountant confirm whether holding third-party funds needs a licence, and how to invoice the commission.
- **Stripe:** Algeria isn't a supported country for Stripe merchant accounts. You would need an eligible company abroad, and Stripe Connect for marketplace payouts.

Until that's confirmed, run Chargily in **test mode** only (see [RELEASE_READINESS.md](RELEASE_READINESS.md)).

## Lifecycle

```
checkout → Payment(pending) + Order(pending_payment, reservedUntil = now + RESERVATION_MINUTES)
         ├─ provider says paid (webhook / status check) and amount, currency and reference match
         │      → Payment(paid), Order(active, paymentStatus held) → … → completed (seller credited once)
         ├─ amount / currency / reference mismatch → Payment(review), nothing activated, admins notified
         ├─ failed / expired / cancelled → Order(cancelled), stock and budget released
         ├─ reservation runs out → expiry sweep (every 5 min) closes the checkout at the provider, then cancels
         └─ paid AFTER we cancelled → Payment(paid, needsRefund), Order(cancelled, refund_pending), admins notified
```

What each guarantee rests on:
- **Exactly once.** State changes are conditional updates (`status: "pending"` → `paid`; `pending_payment` → `active`; `active|delivered|disputed` → `completed`). Seller credits go into an append-only ledger with a unique key (`earning:<orderId>`). The status change and the credit run in one MongoDB transaction.
- **Webhook replays.** Every accepted event id is stored in `webhookevents` (unique `provider + eventId`). A repeated event gets `200 {duplicate: true}` and isn't processed again. If processing fails, the record is removed so the provider's retry can go through.
- **Signatures.**
  - Chargily: HMAC-SHA256 of the raw body with the secret key, sent in the `signature` header. This is the same check as Chargily's official SDK, compared in constant time.
  - Stripe: `stripe.webhooks.constructEvent` with `STRIPE_WEBHOOK_SECRET`.
- **Budget and stock reservations.** An unpaid project hire counts against the project budget, and an unpaid product order holds its stock, until `reservedUntil`. The default is 60 minutes (`RESERVATION_MINUTES`). Stripe checkouts are created with a matching `expires_at`. Stripe's minimum is 30 minutes.

## Refunds

| Provider | How the money goes back | Order states |
|---|---|---|
| mock | Nothing to move | `refund_pending` → `refunded` immediately |
| Stripe | `refunds.create` with idempotency key `refund-<orderId>` (a partial amount when one payment covered several orders) | `succeeded` → `refunded`. `pending` stays `refund_pending`; an admin can **Check status**. A failure stays `refund_pending` with the error; an admin can **Retry**. |
| Chargily | **Chargily Pay V2 has no refund API.** Checked against the official SDK `@chargily/chargily-pay` 2.1.0, which exposes balance, customers, products, prices, checkouts (create, retrieve, list, expire) and payment links, but nothing for refunds. | `refund.status: manual_required`. The admin sends the money back outside the platform (Chargily dashboard, or a bank or CCP transfer), then uses **Admin → Orders → Refunds to settle → "I refunded the buyer"** with the reference. Only then does the order become `refunded`. |

The buyer is told "refund on its way" while it's pending, and "refunded" only once it's confirmed.

## Commission

`PLATFORM_FEE_PERCENT` (default 10) is taken from each order: `platformFee = round(price × p / 100)` and `sellerEarning = price − platformFee`, in whole dinars. For team projects, the optional supervisor (an independent intermediary hired by the client, not FreelySlah) is paid through a separate order from the client's budget (`feePercent` of the budget, 1–30 %). The supervision fee and the platform commission are different things. The commission is a configurable business choice (`PLATFORM_FEE_PERCENT`, `0` to disable) and is currently deducted from every payee's earnings, the supervisor's included, so the client pays only the agreed amounts.

## Webhook URLs

| Provider | URL | Events |
|---|---|---|
| Chargily | `https://<domain>/api/payments/webhook/chargily` | `checkout.paid`, `checkout.failed`, `checkout.canceled`, `checkout.expired` |
| Stripe | `https://<domain>/api/payments/webhook/stripe` | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` |

## Not done yet

- Payments in `review` and the `needsRefund` queue appear only in Admin → Orders ("Refunds to settle") and in notifications. There's no dedicated payments review screen yet.
- Nothing has been tested against the real Chargily test environment: that needs test keys and a public webhook URL.
- No accounting export (commission and VAT reports).
- Cash-on-delivery reconciliation is manual: the seller collects the cash and the order is marked "cash collected" on completion.

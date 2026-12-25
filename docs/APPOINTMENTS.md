# Appointments

A seller can let clients book a time for a service: a consultation online, or a visit by an
on-site tradesperson.
- **Free appointments:** for ordinary services.
- **Paid inspection visits:** for services priced on quote. The visit fee is held in escrow, and
  the seller then sends a versioned quote (see [Paid inspection visits](#paid-inspection-visits)
  and [Quotes](#quotes)).

## Seller settings (per service)

The service page shows the owner an **Appointment settings** card (`gig.booking`):

| Setting | Default | Meaning |
|---|---|---|
| `enabled` | off | Clients can book |
| `days` | Sun–Thu (`[0,1,2,3,4]`) | Working weekdays, 0 = Sunday |
| `from`, `to` | 09:00, 17:00 | Daily hours, Algerian time |
| `slotMinutes` | 60 (15–480) | Length of one appointment |
| `leadHours` | 12 (0–168) | Nothing closer than this is offered |
| `horizonDays` | 30 (1–90) | Nothing further ahead than this is offered |

Settings may be sent in part; the ones not sent are kept. Invalid hours, or hours shorter than one
slot, are refused with 400. The seed turns appointments on for the on-site trades (08:00–16:00).

## Time zone

All bookings are stored in UTC.
- **On-site services (Algeria):** slots are computed and shown in Algerian time (`Africa/Algiers`, UTC+1 all year) by default so the client and tradesperson read the same local clock at the site; visitors in another time zone can toggle to their own clock.
- **Remote services:** slots are computed in the seller's declared IANA time zone (defaulting to `Africa/Algiers`, with full daylight-saving support). The booking panel and Appointments page show remote appointments in the visitor's own time zone (saved profile time zone or browser clock) with an explicit zone/offset label and a one-click toggle to view in the seller's zone. Reminders and notifications format remote appointment times in each recipient's own time zone.

## Free times

`GET /api/bookings/slots?gigId=…&from=ISO&days=7` (public) returns the free starts. It never says
who holds the other times. A time is free when:

- it is on a working day, between the hours, on a slot boundary;
- it is within the lead time and horizon;
- it does not overlap an absence the seller declared in their availability (`workPlan.absences`);
- it does not overlap a **held** time of the same seller, on any of their services. A time is held
  by a confirmed booking, by a request that has not expired, and by a new time proposed for either
  of those.

## Lifecycle

```
requested ──seller confirms──▶ confirmed ──after the start──▶ completed | no_show
   │                               │
   ├─▶ declined (seller)           └─▶ cancelled (either side; "late" under 24 h)
   ├─▶ expired (no answer in 48 h, or by the start)
   └─▶ cancelled (client)
```

| Endpoint | Who | Rule |
|---|---|---|
| `POST /api/bookings {gigId, start, where, note}` | verified client, not the seller | `start` must be a free time; `where` is checked against the service |
| `POST /:id/confirm` | seller | request not expired, start in the future |
| `POST /:id/decline {reason}` | seller | request only |
| `POST /:id/cancel {reason}` | client (request or confirmed), seller (confirmed) | before the start; under 24 h is recorded as `lateCancel` |
| `POST /:id/reschedule {start}` | either side | one proposal at a time; the new time must be free and is held at once |
| `POST /:id/reschedule/accept` | the other side | re-checked under the lock; accepting confirms a request |
| `POST /:id/reschedule/reject` | either side | the other side refuses, or the proposer withdraws |
| `POST /:id/complete` | either side | confirmed, after the start |
| `POST /:id/no-show` | either side | confirmed, 15 min after the start; the other side is recorded as absent |
| `GET /api/bookings?as=buyer\|seller&status=…` | participants | expired requests are marked on read |

Each change is written to `history` and the other side is notified. Unanswered requests are also
expired every 5 minutes by the server. A proposed time that nobody answered before the meeting
starts is dropped.

**Where.** A remote-only service takes remote appointments only. An on-site-only service takes
on-site appointments only, with a wilaya. The distance from the seller's wilaya must be within
their travel radius (`OUT_OF_AREA` otherwise). The address details are shown to the seller only.

## No double booking

Creating, rescheduling and accepting a new time run in one transaction. That transaction first
increments the seller's lock counter (`User.capacitySeq`, the same lock that hires use), then
recomputes the free times and checks the chosen one. Two clients booking the same time at once
conflict on the lock: one wins, and the other is retried, sees the first booking and gets
`409 SLOT_TAKEN`.

The test `concurrent requests for the same time: exactly one wins` sends 5 requests in parallel.
Removing the lock makes it fail; this was checked by mutation.

## Paid inspection visits

A service with **price on quote** (`gig.priceOnQuote`, the default of the seeded trades) books
paid visits. Its first package's price is the visit fee.

**Booking.** In one transaction, the request creates the booking (`kind: "visit"`,
`payment: "pending"`) and an escrow order (`order.bookingId`, `pending_payment`). Then the payment
starts. While unpaid, the request holds the time only until the payment window closes
(`RESERVATION_MINUTES`). The seller can't confirm it yet and isn't notified yet.

**Payment.** The payment is applied in the order engine's transaction (`startVisit` in
`services/bookingHooks.js`). The booking becomes `payment: "paid"`, and the request then waits
48 h for the seller. A payment that arrives after the request expired or was cancelled can't use
the time any more: the order is cancelled and queued for refund, like any late payment.

**Who keeps the fee** (`services/visits.js`):

| How the visit ends | Fee |
|---|---|
| Took place (`completed`) | released to the seller |
| Client cancels less than 24 h before | released to the seller |
| Client did not come | released to the seller |
| Seller declines, or does not answer in 48 h | refunded |
| Seller cancels (at any time) | refunded |
| Client cancels 24 h or more before | refunded |
| Seller did not come | refunded |

The fee is settled after the booking change is committed, through `completeOrder` and
`refundOrder`, which only act on an order in the right state. The maintenance sweep (every
5 minutes) settles any final visit not yet marked `settled`, so a crash between the two steps is
caught up. A disputed fee order is left for an admin. The client sees the policy before paying.

## Quotes

After a confirmed or completed appointment or visit, the seller sends a quote (`/api/quotes`).
- **Content:** lines (label and amount, 1 to 30), the days to deliver, how long it stays valid
  (1 to 30 days) and a note.
- **Visit credit (optional):** the visit fee already paid is deducted. This is only possible when
  the fee was really paid (held or released, not refunded), and at most once per visit.

```
sent ──client accepts──▶ accepted ──paid──▶ paid (an ordinary escrow order runs the work)
 │                          └─ payment abandoned ─▶ sent again, or expired after its date
 ├─▶ declined (client) │ withdrawn (seller) │ superseded (seller sends a new version) │ expired
```

- **Versions.** `POST /quotes/:id/revise` replaces the open version with version n+1 in one
  transaction. All versions share a `thread`. A unique partial index keeps at most one open
  (`sent` or `accepted`) version per thread. A lock on the appointment keeps at most one open
  quote per appointment: two quotes sent at the same moment conflict, and one gets
  `409 QUOTE_OPEN`.
- **Accept.** The client accepts a quote that is still `sent` and not past its date (a
  conditional update). This creates an escrow order with `order.quoteId` for the quote's price
  and starts the payment. A revision and an acceptance at the same moment: exactly one wins.
- **Paid.** The payment marks the quote `paid` in the order engine's transaction (`onQuotePaid`).
  From then on the order runs like any service order: delivery, revision, completion or dispute.

## Custom offers and negotiation

**Custom offer.** A seller sends a quote without an appointment, from a one-to-one conversation:
the "Send a custom offer" button on the Messages page.
- Request: `POST /api/quotes { gigId, buyerId, items, deliveryDays, validDays, note }`.
- It must be for one of the seller's own active services, sent to someone the seller already has
  a conversation with (`NO_CONVERSATION` otherwise).
- Several offers to the same client may be open at once (different work).

**Counter-offer.** The client may answer an open (`sent`) quote with other terms:
`POST /quotes/:id/counter { price, deliveryDays, note }`. The quote becomes `countered`. While it
is countered, the client can't accept it or counter again. The seller then does one of three
things:
- **accepts** (`/counter/accept`): a new version on the client's terms. The lines stay as quoted;
  the difference is shown as an "agreed adjustment" (`adjustment`, negative for a discount) and
  the version is marked `fromCounter`. The client then pays it like any quote.
- **refuses** (`/counter/refuse`): the quote is `sent` again, unchanged. The refusal is recorded
  on it.
- **sends another version** (`/revise`): the counter is recorded as refused.

- **Limits.** A negotiation stops after 10 versions (`MAX_VERSIONS`). After that, the client can
  still accept or decline. A countered quote still expires on its date.
- **Races.** Accepting a counter and revising at the same moment give exactly one new version:
  the same conditional claim and the one-open-version index as for revisions.

## Tests

- `api/tests/booking.test.js` (8 tests, free appointments):
  - settings validation and merge;
  - local-time slots;
  - working days, lead, horizon and absences;
  - holds across the seller's services;
  - roles;
  - concurrency;
  - expiry;
  - rescheduling;
  - late cancel, done and no-show;
  - remote and on-site rules with the travel radius.
- `api/tests/offers.test.js` (4 tests):
  - custom offers (own service only, conversation required, several open);
  - counter, refuse, counter again, accept, then payment at the agreed price;
  - the seller answering with their own version;
  - withdrawal of a countered quote;
  - the version cap;
  - an expired quote that can't be countered;
  - accepting a counter racing a revision.
- `api/tests/visits.test.js` (8 tests):
  - escrow at request time, and confirmation only once paid;
  - the fee outcome for each of the seven ways a visit ends, with the seller's balance;
  - a late payment refunded;
  - crash catch-up by the sweep;
  - quote versions, roles, acceptance and payment;
  - an abandoned payment reopening the quote;
  - declined, withdrawn and expired quotes;
  - the visit credit given once and only when paid;
  - concurrent sends, and accept racing a revision.
- **Mutation checks:**
  - removing the seller's lock fails the booking concurrency test;
  - removing the appointment lock fails the quote concurrency test;
  - letting a late visit payment through fails the late-payment test.
- `e2e/booking.mjs` (in CI):
  - the plumber changes their settings;
  - a client in another time zone sees Algerian times and pays the visit fee into escrow;
  - the plumber confirms;
  - the time is moved by agreement;
  - the plumber sends a quote that deducts the fee;
  - the client accepts and pays it;
  - the plumber sends a custom offer from a conversation;
  - the client counters;
  - the plumber accepts the counter-offer;
  - the client pays the agreed price.
- The CI reconciliation step runs after the browser tests and checks the ledger.

## Reminders

- Both sides are reminded once, in the last 24 hours before a confirmed appointment, on the site and by email when they are away (`remindBookings`, every 10 minutes). A new agreed time gets its own reminder. A server that was asleep catches up until the start.
- "Add to calendar" gives an `.ics` file with its own alarms one day and two hours before, so the phone reminds its owner even when the server sleeps. The address is only in the seller's file.

## Not done

- No per-day exceptions besides declared absences, and no buffer time between appointments.
- The fee policy (24 h, whole fee) is fixed, not set by each seller.
- Real payment providers have not been exercised for visits: the tests and the browser run use the
  test payment provider.

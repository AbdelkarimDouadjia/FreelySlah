# Appointments

A seller can let clients book a time for a service: a consultation online, or a visit by an
on-site tradesperson. Appointments carry no payment yet. Paid inspection visits and quotations
are built on top of them (see the next section of the roadmap).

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

Algeria is UTC+1 all year, with no daylight saving. Slots are computed in that local time and
stored in UTC. The pages always show Algerian time (`Africa/Algiers`), whatever the visitor's own
zone, so the client and the seller read the same hour. The browser test checks this from a browser
set to New York time.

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

## Tests

- `api/tests/booking.test.js` (8 tests):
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
- `e2e/booking.mjs` (in CI):
  - the plumber changes their settings;
  - a client in another time zone sees Algerian times and requests a visit;
  - the plumber confirms;
  - the client proposes another time;
  - the plumber accepts;
  - the old time is free again and the new one is no longer offered.

## Not done

- No payment, deposit or penalty is tied to an appointment. Late cancellations and no-shows are
  recorded but not acted on. Paid visits come with quotations.
- No calendar export (ICS) and no email or SMS reminders; notifications are in-app only.
- No per-day exceptions besides declared absences, and no buffer time between appointments.

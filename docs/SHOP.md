# Shop: product variants, parcel tracking and returns

## Variants

A product can have up to 50 variants (size, colour, model…). Each variant has:

| Field | Meaning |
|---|---|
| `label` | the name buyers choose, unique within the product (case-insensitive) |
| `price` | its own price, or empty (`null`) to use the product's price |
| `stock` | a whole number of units, 0 or more |
| `sku` | the seller's own reference (optional) |

When a product has variants, its `stock` is the sum of the variants' stock. The seller does
not edit it; every stock change moves the variant and the total in the same atomic update
(`api/services/stock.js`).

- **Checkout** (`POST /api/orders/checkout`): a product with variants needs a `variantId` on
  each line, and a product without variants refuses one. The order line keeps `variantId`,
  `variantLabel` and the variant's price at the time of purchase.
- **No overselling.** Reserving a unit is a single conditional update on that variant's stock
  (`$elemMatch` on the variant with `stock >= qty`), inside the checkout transaction. When
  several buyers race for the last unit of a variant, only one gets it. Removing the stock
  condition makes `tests/products.test.js` fail.
- **Stock comes back** to the right variant when a payment fails or expires, when an order is
  cancelled or refunded, and when a parcel is returned.
- **Editing variants.** An existing variant keeps its id, so orders that point at it stay
  valid. An id the product doesn't have is treated as a new variant.

In the web app, the seller edits variants in the product form. The buyer chooses one on the
product page, which then shows that variant's price and stock. The cart keeps one line per
product and variant. Product cards send buyers to the product page to choose.

## Parcel tracking

Product orders carry `shipment { status, carrier, trackingNumber, events[] }`. The seller moves
the parcel forward with `POST /api/orders/:id/shipment { status, carrier?, trackingNumber?, note? }`:

| From | Allowed next steps |
|---|---|
| (not shipped) | preparing, shipped |
| preparing | shipped |
| shipped | in_transit, out_for_delivery, delivered, delivery_failed, returned_to_sender |
| in_transit | out_for_delivery, delivered, delivery_failed, returned_to_sender |
| out_for_delivery | delivered, delivery_failed, returned_to_sender |
| delivery_failed | in_transit, out_for_delivery, delivered, returned_to_sender |
| delivered, returned_to_sender | final |

- Only the seller updates the parcel, and only while the order is active or delivered: not
  before payment, and not after completion, cancellation or refund.
- **Shipping is the delivery.** Marking an active order as shipped sets the order to
  `delivered`, so the buyer can confirm reception (which releases escrow or marks cash on
  delivery as collected). The older "Mark as shipped" action (`/deliver`) also records the
  parcel as shipped.
- Each update is conditional on the parcel state the seller saw, so two updates at once can't
  both apply (the second gets 409).
- The buyer is notified at each step, with the tracking number when there is one.
- **Returned parcel.** `returned_to_sender` means nothing reached the buyer: a cash-on-delivery
  order is cancelled (nothing was paid), a prepaid order is refunded in full through the normal
  refund flow, and the stock goes back to each variant in both cases.

The carrier and tracking number are free text. FreelySlah does not call any carrier's API.

## Returns and partial refunds

Before confirming a **prepaid** product order that has been shipped, the buyer can send items
back. The steps are `POST /api/orders/:id/return…`:

| Step | Who | Call | Result |
|---|---|---|---|
| Ask | buyer | `/return { items: [{ index, qty }], reason }` | `requested`; the refund is the items' price, not the shipping |
| Answer | seller | `/return/approve { note }` or `/return/refuse { note }` (a reason is required) | `approved` or `refused` (the buyer can still open a dispute) |
| Send back | buyer | `/return/shipped { trackingNumber }` | `shipped_back` |
| Receive | seller | `/return/received` | `received`: units back in stock, partial refund sent |

- One return is open at a time. The buyer can't confirm the order while it is open. Each line
  can only return what is left of it (`items[].returnedQty`).
- Cash-on-delivery orders aren't returned: the buyer refuses the parcel at the door, and the
  seller marks it **returned to the seller**.
- **Receiving** happens in one transaction: re-check the quantities, restock, log the partial
  refund, and recompute the fee split on what stays in escrow. Concurrent "received" calls
  refund once. The refund is then sent: test payments at once, Stripe through its API, Chargily
  by an admin (see [PAYMENTS.md](PAYMENTS.md#partial-refunds-returned-items)).
- When every item has come back, the order completes on its own. The seller earns the shipping
  fee, or nothing when shipping was free (then no ledger entry is posted).
- A later full refund (dispute or cancellation) refunds only what is left. It restocks only
  the units that were not already returned, and closes any open return.
- Reconciliation checks `platformFee + sellerEarning + refundedAmount = price`. It also checks
  that the partial refunds add up to `refundedAmount`, and that `refundedAmount` equals the
  value of the returned units. Partial refunds that are waiting are listed for the admin.

## Tests

- `api/tests/products.test.js`: variant validation and id keeping, checkout rules and
  variant prices, stock returned on failed payment, concurrent last-unit purchases, restock on
  seller cancellation, allowed parcel steps and roles, concurrent parcel updates, the old
  deliver action, and returned parcels for both COD and prepaid orders, ending with ledger
  reconciliation.
- `api/tests/returns.test.js`: the full return flow with the recomputed fee split and the
  seller paid on what was kept, refusals and invalid quantities, concurrent receipts, returning
  everything (with and without a shipping fee), a full refund after a partial one, a Chargily
  partial refund recorded by an admin, and cash-on-delivery fees. The COD tests cover a
  negative balance, blocked withdrawals, payoff from later earnings, and a missing fee reported
  by reconciliation. The fee recomputation and the COD fee debit are mutation-checked.
- `e2e/shop.mjs` (browser): the store adds variants in the product form. The client must
  choose a variant, sees its price, and checks out two variants with cash on delivery. The
  store ships with a tracking number, the delivery fails and the parcel is returned (order
  cancelled, stock restored). Then a prepaid order of two units is prepared, shipped and
  delivered. The client returns one (accepted, sent back, received: restocked and refunded) and
  confirms the rest, and the seller is paid on what was kept.

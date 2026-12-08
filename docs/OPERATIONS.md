# Operations

## Daily

- **Refunds to settle:** go to Admin → Orders → "Refunds to settle". This covers:
  - Chargily refunds, which always need an admin to send the money and record the reference.
  - Failed Stripe refunds (retry them).
  - Late payments for cancelled orders.
- **Payments in review:** an admin is notified when a provider reports an amount, currency or reference that doesn't match. Check the payment in the provider's dashboard before acting.
- **Withdrawals:** Admin → Withdrawals. Send the transfer, then mark it paid. A rejection returns the amount to the seller's balance through the ledger.
- **Disputes:** Admin → Orders → Disputed. Choose "Release to seller" or "Refund buyer".

## Ledger reconciliation

```bash
docker compose exec api node scripts/reconcile.js
```

This compares every wallet balance with the sum of its ledger entries. It exits with code 1 and prints a table when they differ. Run it after every restore, and ideally daily from cron. Any drift means a bug or a manual database edit. Investigate before paying out.

## Backups

```bash
deploy/backup.sh backup
```

This writes `backups/freelyslah-<timestamp>.archive.gz`:
- Backups older than 14 days are deleted (`BACKUP_KEEP_DAYS`).
- Set `BACKUP_GPG_RECIPIENT` to encrypt each backup with your public key.
- Copy backups **off the server** (another machine, or object storage).

Nightly from cron:

```
17 3 * * * cd /opt/freelyslah && deploy/backup.sh backup >> backups/backup.log 2>&1
```

Restore (asks for confirmation; `FORCE=yes` skips the question):

```bash
deploy/backup.sh restore backups/freelyslah-20261208-155255.archive.gz
```

Tested on 2026-12-08:
1. Seeded data: 3 orders, 3 ledger entries.
2. Took a backup.
3. Deleted the orders and the ledger.
4. Restored: 3 orders, 3 ledger entries, and reconcile reported no drift.

Uploaded files live in the `uploads` volume (or on Cloudinary). Back that volume up too if you don't use Cloudinary.

## Background jobs (inside the API)

- Every 5 minutes, unpaid orders whose reservation ended are expired: the checkout is closed at the provider, and the budget and stock are released. If a checkout can't be closed, it's retried on the next run and a warning is logged.

## Logs

```bash
docker compose logs -f api
```

Watch for `[payments]` and `[db]` warnings.

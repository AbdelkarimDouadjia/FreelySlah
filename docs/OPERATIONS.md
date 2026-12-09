# Operations

## Daily

- **Refunds to settle:** go to Admin → Orders → "Refunds to settle". This covers:
  - Chargily refunds, which always need an admin to send the money and record the reference.
  - Failed Stripe refunds (retry them).
  - Late payments for cancelled orders.
- **Payments in review:** an admin is notified when a provider reports an amount, currency or reference that doesn't match. Check the payment in the provider's dashboard before acting.
- **Withdrawals:** Admin → Withdrawals. Send the transfer, then mark it paid. A rejection returns the amount to the seller's balance through the ledger.
- **Disputes:** Admin → Orders → Disputed. Choose "Release to seller" or "Refund buyer".

## Financial reconciliation

Admin → **Reconciliation** shows the totals and an exception queue. The same check runs from the shell:

```bash
docker compose exec api node scripts/reconcile.js
```

It cross-checks provider payments against orders (amounts, fee split), orders against the ledger (earnings exist only for released orders, with the right amount), refunds against evidence, withdrawals against ledger entries, and every wallet against the sum of its entries. Each exception has a severity and a suggested action. The script exits 1 on any critical or high exception. Run it after every restore, and daily from cron. Don't pay out while a critical exception is open.

Every 5 minutes the API also:
- resumes payments marked paid but not yet fulfilled (for example after a crash);
- re-checks stale pending payments with the provider;
- cancels expired reservations, but only after the provider checkout has been closed.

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

Uploaded files live in two volumes: `uploads` (public images) and `private-uploads` (messages, deliverables, proposals, workspace and credential documents; see [FILE_STORAGE.md](FILE_STORAGE.md)). `deploy/backup.sh backup` archives both next to the database dump; set `BACKUP_GPG_RECIPIENT` so that archive is encrypted, because it holds private documents. To restore them: `gpg -d <file>.gpg | docker compose exec -T api tar xzf - -C /app` (or without `gpg -d` for an unencrypted archive).

## Background jobs (inside the API)

- Every 5 minutes, unpaid orders whose reservation ended are expired: the checkout is closed at the provider, and the budget and stock are released. If a checkout can't be closed, it's retried on the next run and a warning is logged.

## Logs

```bash
docker compose logs -f api
```

Watch for `[payments]` and `[db]` warnings.

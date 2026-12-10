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
deploy/backup.sh backup                  # database + all uploaded files, one backup id
deploy/backup.sh verify backups/<id>     # checksums only, changes nothing
deploy/backup.sh restore backups/<id>    # replaces the database AND the files (asks first; FORCE=yes skips)
```

A backup is a directory `backups/<id>/` (id = UTC time and a random suffix):

| File | What |
|---|---|
| `manifest.json` | format version (1), backup id, start and end times, app version and git commit, MongoDB version, consistency method, encryption (method, recipient, key fingerprint), retention, and for each part its size, SHA-256 and what it holds; document counts per collection |
| `SHA256SUMS` | the same checksums, for `sha256sum -c` |
| `db.tar.gpg` | MongoDB dump (`mongodump --oplog`, gzip per collection) |
| `files.tar.gz.gpg` | public uploads and private storage (credentials, deliverables, chat and workspace files, migration quarantine) |

- **Consistency.** The database dump is point in time: the oplog captured while dumping is replayed on restore, so orders, payments and the ledger agree with each other. Files are archived after the dump, while a lock (`private_uploads/.backup-lock`) keeps every file in place: an erasure during the backup only marks the record, and the bytes go at the next sweep. So every file the dump refers to is in the archive. A stale lock (crashed backup) stops counting after 6 hours.
- **Encryption.** Set `BACKUP_GPG_RECIPIENT` (a public key in the server's keyring). Both parts are encrypted and nothing readable is left on disk. Keep the private key **off the server**: whoever can restore can read every identity document.
  - **Fails closed.** Outside the local demo (`DEMO_MODE=true` in the running API), a backup without `BACKUP_GPG_RECIPIENT` stops before anything is dumped. `BACKUP_REQUIRE_ENCRYPTION=yes` makes that true everywhere. If the API can't be asked, the stack counts as production.
  - A recipient whose key is missing, expired or can't encrypt is caught by a probe encryption before any data is read.
  - If anything fails half-way, the unfinished backup directory is deleted and the erasure lock released, so a clear dump is never left on disk.
  - `deploy/backup-test.sh` (CI) checks all three, plus the encrypted backup and restore.
- **Retention.** Backups older than `BACKUP_KEEP_DAYS` (14) are deleted, but never the newest `BACKUP_KEEP_MIN` (3), so a server that stopped backing up doesn't delete its last good copies.
- **Restore.** Checks the format version and every checksum, decrypts both parts before touching anything (a wrong key or a damaged archive stops it there), stops the API, drops and restores the database with the oplog replayed, replaces both file volumes, starts the API, then checks every private file against its record (size and SHA-256) and runs the financial reconciliation.
- **Off-site.** Copy `backups/` to another machine or object storage. Nothing here does that for you.
- Backups taken before December 2026 (`freelyslah-<timestamp>.archive.gz`) can still be restored, database only: `deploy/backup.sh restore <file>`.

Nightly from cron:

```
17 3 * * * cd /opt/freelyslah && deploy/backup.sh backup >> backups/backup.log 2>&1
```

### Restore test

`deploy/backup-test.sh` runs a full test against a running stack (it replaces its data: never on production):

1. creates a private file with its record, fingerprints every collection and every file;
2. takes an encrypted backup with a throwaway GPG key; checks the manifest, that no clear part is left and that the private bytes don't appear in the encrypted files;
3. deletes every user, rewrites every order price, adds a collection, erases all private files and adds a junk upload;
4. checks that a backup with one byte changed is refused (checksum), and that a restore without the private key fails;
5. restores, and requires the fingerprint to be identical to step 1 (every collection and every file byte for byte, the junk gone), with every private file matching its record;
6. checks retention.

It runs in CI on every push (job *Docker stack, backup and full restore*), on the production images started with `deploy/local/start.sh`. It also passed on 2026-12-09 against the local demo stack.

Limits: Cloudinary-hosted files are not in the archive (they stay at Cloudinary; the restore check counts them as "not checked"). The restore needs the same `MONGO_ROOT_*` credentials as the backup's server.

## Background jobs (inside the API)

- Every 5 minutes, unpaid orders whose reservation ended are expired: the checkout is closed at the provider, and the budget and stock are released. If a checkout can't be closed, it's retried on the next run and a warning is logged.

## Logs

```bash
docker compose logs -f api
```

Watch for `[payments]` and `[db]` warnings.

In production the API writes one JSON object per line: every request (`msg: "request"`, with method, URL, status, duration, IP and user agent) and every server error (`msg: "request failed"`, with the error and stack). Each line carries `reqId`, which is also sent back in the `X-Request-Id` header and in the body of 5xx responses: ask a user for it and `grep` the log. nginx passes its own request id to the API, so its access line (`rid=…`) and the API's line match. Set `LOG_FORMAT=json` to get the same format in development.

Logs are redacted before they are written (`api/services/redact.js`): signed-link signatures, reset and verification tokens, email addresses in URLs, passwords, cookies, `Authorization` headers, JWTs, API keys and database passwords. The nginx access log keeps no query strings and no referrers. Don't add `console.log(req.body)` style debugging: use `log.info(msg, fields)` from `services/log.js`, which redacts fields too.

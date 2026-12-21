#!/usr/bin/env bash
# Full backup-and-restore test against a running compose stack (it REPLACES its data, so never
# point it at production). Takes an encrypted backup, damages the database and the files,
# restores, and checks that every collection and every file is byte-for-byte what it was.
# Also checks that a tampered backup and a wrong key are refused, that nothing readable is
# left on disk, and the retention rule.
#
#   COMPOSE="docker compose --env-file .env.local -p freelyslah-local -f docker-compose.yml \
#     -f deploy/local/docker-compose.local.yml" ENV_FILE=.env.local deploy/backup-test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
read -r -a COMPOSE_ARR <<< "${COMPOSE:-docker compose}"
dc() { "${COMPOSE_ARR[@]}" "$@"; }
pass() { echo "  ok   $*"; }
fail() { echo "  FAIL $*" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export BACKUP_DIR="$work/backups" GNUPGHOME="$work/gnupg"
mkdir -p "$GNUPGHOME" && chmod 700 "$GNUPGHOME"
gpg --batch --quiet --passphrase '' --quick-gen-key "FreelySlah backup test <backup-test@localhost>" default default never 2>/dev/null
export BACKUP_GPG_RECIPIENT="backup-test@localhost"

fingerprint() { dc exec -T api node scripts/backupCheck.js fingerprint; }
echo "Backup and restore test"

# Fails closed: no clear backup where encryption is required, no backup to a key that can't encrypt,
# and nothing left behind when a backup fails half-way
if BACKUP_GPG_RECIPIENT= BACKUP_REQUIRE_ENCRYPTION=yes deploy/backup.sh backup > "$work/clear.log" 2>&1; then fail "backed up in clear although encryption is required"; fi
grep -q "refusing to back up in clear" "$work/clear.log" && [ -z "$(ls -A "$BACKUP_DIR" 2>/dev/null)" ] || fail "clear backup not refused cleanly: $(cat "$work/clear.log")"
pass "a backup without a key is refused where encryption is required, before anything is written"
if BACKUP_GPG_RECIPIENT=nobody@example.invalid deploy/backup.sh backup > "$work/badkey.log" 2>&1; then fail "backed up to a key that is not in the keyring"; fi
grep -q "cannot encrypt to" "$work/badkey.log" && [ -z "$(ls -A "$BACKUP_DIR" 2>/dev/null)" ] || fail "unknown key not refused cleanly: $(cat "$work/badkey.log")"
pass "a recipient whose key is missing is refused before anything is written"
if MONGO_DB=no_such_database deploy/backup.sh backup > "$work/half.log" 2>&1; then fail "a backup of a missing database succeeded"; fi
grep -q "unfinished backup" "$work/half.log" && [ -z "$(ls -A "$BACKUP_DIR" 2>/dev/null)" ] || fail "a failed backup left files behind: $(ls -R "$BACKUP_DIR")"
dc exec -T api sh -c 'test ! -e /app/private_uploads/.backup-lock' || fail "a failed backup left the erasure lock in place"
pass "a backup that fails half-way leaves no files and no lock behind"

# A private file with its record must exist for the test to mean anything
dc exec -T api node --input-type=module -e '
  import mongoose from "mongoose";
  import env from "./config/env.js";
  import { storePrivateBuffer } from "./services/storage.js";
  import StoredFile from "./models/storedFile.model.js";
  await mongoose.connect(env.MONGO);
  const rec = await storePrivateBuffer({ buffer: Buffer.from("%PDF-1.4 private bytes " + Math.random()), fileName: "backup-test.pdf", fileType: "application/pdf", ownerId: "000000000000000000000000", folder: "credentials" });
  await StoredFile.updateOne({ _id: rec._id }, { $push: { bindings: { kind: "credential", id: "000000000000000000000000" } } });
  await mongoose.disconnect();'
before="$(fingerprint)"
[ -n "$before" ] || fail "no fingerprint"

deploy/backup.sh backup > "$work/backup.log"
dir="$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d | sort | tail -1)"
[ -f "$dir/manifest.json" ] || fail "no manifest"
grep -q '"formatVersion": 1,' "$dir/manifest.json" && grep -q '"method": "gpg"' "$dir/manifest.json" && grep -q '"backupId": "'"$(basename "$dir")"'"' "$dir/manifest.json" \
  || fail "manifest fields"
pass "backup $(basename "$dir") written with a manifest (format 1, gpg, shared id)"
[ -z "$(find "$dir" -name '*.tar' -o -name '*.tar.gz')" ] || fail "an unencrypted part was left on disk"
! grep -aq "private bytes" "$dir"/*.gpg || fail "private bytes readable in the encrypted parts"
pass "both parts encrypted, nothing readable left"
deploy/backup.sh verify "$dir" > /dev/null && pass "checksums verify"

# Damage everything the restore must bring back
dc exec -T -e MU="$(grep -E '^MONGO_ROOT_USER=' "${ENV_FILE:-.env}" | cut -d= -f2-)" -e MP="$(grep -E '^MONGO_ROOT_PASSWORD=' "${ENV_FILE:-.env}" | cut -d= -f2-)" mongo sh -c \
  'mongosh --quiet -u "$MU" -p "$MP" --authenticationDatabase admin --eval "const d = db.getSiblingDB(\"freelyslah\"); d.users.deleteMany({}); d.orders.updateMany({}, { \$set: { price: 1 } }); d.junk_after_backup.insertOne({ x: 1 })"' > /dev/null
dc exec -T api sh -c 'find /app/private_uploads -mindepth 1 -delete; echo junk > /app/uploads/junk-after-backup.txt'
[ "$(fingerprint)" != "$before" ] || fail "the damage did not change anything"
pass "database and files damaged"

# A tampered backup is refused before anything is touched
cp -r "$dir" "$work/tampered"
printf 'x' >> "$work/tampered/$(basename "$(compgen -G "$work/tampered/db.tar*")")"
if FORCE=yes deploy/backup.sh restore "$work/tampered" > "$work/tampered.log" 2>&1; then fail "a tampered backup was restored"; fi
grep -q "checksum mismatch" "$work/tampered.log" || fail "tampering not reported: $(cat "$work/tampered.log")"
pass "tampered backup refused"

# Without the key nothing can be restored
if GNUPGHOME="$work/empty-gnupg" FORCE=yes deploy/backup.sh restore "$dir" > "$work/nokey.log" 2>&1; then fail "restored without the key"; fi
pass "restore without the private key refused"

FORCE=yes deploy/backup.sh restore "$dir" > "$work/restore.log" 2>&1 || { cat "$work/restore.log"; fail "restore failed"; }
grep -q '"problems":0' "$work/restore.log" && ! grep -q '"checked":0,' "$work/restore.log" || fail "file check after restore: $(grep problems "$work/restore.log")"
after="$(fingerprint)"
if [ "$after" != "$before" ]; then
  diff <(echo "$before" | tr ',' '\n') <(echo "$after" | tr ',' '\n') | head -20 >&2
  fail "the restored data differs from the backup"
fi
pass "restore: every collection and every file is identical to before (junk removed)"

# Derived data (the matching index) is rebuilt from the restored users and gigs when the API starts
for i in $(seq 1 30); do derived="$(dc exec -T api node scripts/backupCheck.js derived 2>/dev/null)" && break; sleep 2; done
echo "$derived" | grep -q '"missing":0,"extra":0' || fail "matching index not rebuilt after restore: $derived"
pass "matching index rebuilt to exactly the restored sellers"

# Retention: old backups go, but never the newest BACKUP_KEEP_MIN
for d in 20200101T000000Z-aaaaaa 20200102T000000Z-bbbbbb; do mkdir -p "$BACKUP_DIR/$d" && touch -d '2020-01-03' "$BACKUP_DIR/$d"; done
BACKUP_KEEP_MIN=1 deploy/backup.sh backup > /dev/null
[ ! -d "$BACKUP_DIR/20200101T000000Z-aaaaaa" ] && [ ! -d "$BACKUP_DIR/20200102T000000Z-bbbbbb" ] && [ -d "$dir" ] || fail "retention"
pass "retention removes expired backups and keeps recent ones"
echo "Backup and restore test passed."

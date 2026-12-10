#!/usr/bin/env bash
# Back up or restore the whole platform (docker compose stack): the database and every
# uploaded file, as one backup with one id.
#
#   deploy/backup.sh backup                    -> backups/<id>/ (see below)
#   deploy/backup.sh restore backups/<id>      -> replaces the database AND the files (asks first)
#   deploy/backup.sh verify backups/<id>       -> checks the checksums, changes nothing
#   deploy/backup.sh restore <old>.archive.gz  -> database-only restore of a pre-2026-12 backup
#
# A backup is a directory named after its id (UTC time + random suffix):
#   manifest.json   format version, backup id, times, app version and commit, MongoDB version,
#                   consistency method, encryption, retention, sizes, SHA-256 and document counts
#   SHA256SUMS      the same checksums, for `sha256sum -c`
#   db.tar[.gpg]    point-in-time MongoDB dump (mongodump --oplog, per-collection gzip)
#   files.tar.gz[.gpg]  public uploads and private files (credentials, deliverables…)
#
# Consistency: the dump is point-in-time (the oplog captured during the dump is replayed on
# restore). The files are archived after the dump, while a lock keeps every file in place
# (erasures are put off until the backup ends), so every file the dump refers to is in the
# archive. Files uploaded after the dump may be in the archive too; they are unattached on
# restore and the hourly sweep removes them.
#
# Encryption: set BACKUP_GPG_RECIPIENT (a public key in the server's keyring) and both parts are
# encrypted; nothing readable is left on disk. Private files include identity documents, so a
# real deployment refuses to back up in clear: unless the stack runs the local demo
# (DEMO_MODE=true), a backup without BACKUP_GPG_RECIPIENT stops before anything is dumped.
# BACKUP_REQUIRE_ENCRYPTION=yes demands it everywhere. A recipient whose key isn't in the keyring,
# or can't encrypt, also stops the backup before it starts. If anything fails half-way, the
# unfinished backup directory is deleted, so no clear dump is left behind.
#
# Settings (environment or the env file): MONGO_ROOT_USER, MONGO_ROOT_PASSWORD, MONGO_DB,
#   BACKUP_DIR (backups), BACKUP_KEEP_DAYS (14), BACKUP_KEEP_MIN (3: the newest backups are never
#   deleted, whatever their age), ENV_FILE (.env), COMPOSE (docker compose; e.g. with -p/-f for
#   another stack). Run nightly from cron, e.g.
#     17 3 * * * cd /opt/freelyslah && deploy/backup.sh backup >> backups/backup.log 2>&1
# and copy backups off the server.
set -euo pipefail
cd "$(dirname "$0")/.."

FORMAT_VERSION=1
ENV_FILE="${ENV_FILE:-.env}"
read -r -a COMPOSE <<< "${COMPOSE:-docker compose}"
dc() { "${COMPOSE[@]}" "$@"; }
die() { echo "backup: $*" >&2; exit 1; }
# Read single keys from the env file (a docker env file, not a shell script)
envval() { [ -f "$ENV_FILE" ] && grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true; }
MONGO_ROOT_USER="${MONGO_ROOT_USER:-$(envval MONGO_ROOT_USER)}"
MONGO_ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:-$(envval MONGO_ROOT_PASSWORD)}"
: "${MONGO_ROOT_USER:?MONGO_ROOT_USER missing in $ENV_FILE}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD missing in $ENV_FILE}"
DB="${MONGO_DB:-freelyslah}"
BACKUP_DIR="${BACKUP_DIR:-backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
KEEP_MIN="${BACKUP_KEEP_MIN:-3}"
export MU="$MONGO_ROOT_USER" MP="$MONGO_ROOT_PASSWORD" DB

# Inside the mongo container the password goes in a temporary config file, never on a command line
MONGO_CFG='umask 077; printf "password: \"%s\"\n" "$MP" > /tmp/fs-mongo.yaml'
MONGO_AUTH='--config /tmp/fs-mongo.yaml -u "$MU" --authenticationDatabase admin'

encrypt() {
  if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
    gpg --batch --yes --quiet --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$1.gpg" "$1"
    rm -f "$1"
    echo "$1.gpg"
  else
    echo "$1"
  fi
}
decrypt() { if [[ "$1" == *.gpg ]]; then gpg --batch --quiet --decrypt "$1"; else cat "$1"; fi; }
sha() { sha256sum "$1" | cut -d' ' -f1; }
size() { wc -c < "$1" | tr -d ' '; }
part() { compgen -G "$1/$2*" | head -1; }

wait_api() {
  for _ in $(seq 1 60); do
    dc exec -T api node -e "fetch('http://localhost:8800/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && return 0
    sleep 2
  done
  die "the API did not come back after the restore"
}

verify_dir() {
  local dir="$1"
  [ -f "$dir/manifest.json" ] && [ -f "$dir/SHA256SUMS" ] || die "$dir is not a backup (no manifest.json / SHA256SUMS)"
  grep -q "\"formatVersion\": $FORMAT_VERSION," "$dir/manifest.json" || die "$dir: unsupported backup format (this script reads version $FORMAT_VERSION)"
  (cd "$dir" && sha256sum --quiet -c SHA256SUMS) || die "$dir: checksum mismatch, the backup is damaged or was altered"
}

# A real deployment must encrypt: everything except the local demo stack, or anywhere when asked
encryption_required() {
  [ "${BACKUP_REQUIRE_ENCRYPTION:-}" = "yes" ] && return 0
  [ "$(dc exec -T api printenv DEMO_MODE 2>/dev/null | tr -d '\r')" != "true" ]
}
check_encryption() {
  if [ -z "${BACKUP_GPG_RECIPIENT:-}" ]; then
    if encryption_required; then
      die "refusing to back up in clear: set BACKUP_GPG_RECIPIENT (private files include identity documents)"
    fi
    echo "Warning: local demo stack, this backup will NOT be encrypted (set BACKUP_GPG_RECIPIENT)." >&2
    return 0
  fi
  command -v gpg >/dev/null || die "BACKUP_GPG_RECIPIENT is set but gpg is not installed"
  # Encrypt a probe first: a missing, expired or revoked key fails here, before any data is read
  echo probe | gpg --batch --quiet --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" > /dev/null 2>&1 \
    || die "cannot encrypt to '$BACKUP_GPG_RECIPIENT': is its public key in the keyring (GNUPGHOME) and still valid?"
}

case "${1:-}" in
  backup)
    check_encryption
    id="$(date -u +%Y%m%dT%H%M%SZ)-$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')"
    dir="$BACKUP_DIR/$id"
    mkdir -p "$dir"
    chmod 700 "$dir"
    started="$(date -u +%FT%TZ)"

    # Keep every file in place until the archive is written (services/storage.js). If anything
    # fails before the backup is complete, its directory goes: no half backup, no clear dump.
    complete=no
    cleanup() {
      dc exec -T api sh -c 'rm -f /app/private_uploads/.backup-lock' >/dev/null 2>&1 || true
      if [ "$complete" != yes ]; then rm -rf "$dir"; echo "backup: failed, the unfinished backup $dir was removed" >&2; fi
    }
    trap cleanup EXIT
    dc exec -T api sh -c 'touch /app/private_uploads/.backup-lock'

    # 1. Database, point in time
    dc exec -T -e MU -e MP mongo sh -c "set -e; $MONGO_CFG; rm -rf /tmp/fs-dump
      mongodump $MONGO_AUTH --oplog --gzip --quiet --out /tmp/fs-dump
      rm -f /tmp/fs-mongo.yaml; tar cf - -C /tmp/fs-dump .; rm -rf /tmp/fs-dump" > "$dir/db.tar"
    tar tf "$dir/db.tar" | grep "^./$DB/" > /dev/null || die "the dump has no '$DB' database"
    counts="$(dc exec -T api node scripts/backupCheck.js counts)"

    # 2. Files (public uploads and private storage, quarantine included)
    dc exec -T api tar czf - -C /app --exclude=.backup-lock uploads private_uploads > "$dir/files.tar.gz"
    dc exec -T api sh -c 'rm -f /app/private_uploads/.backup-lock'
    finished="$(date -u +%FT%TZ)"

    # 3. Encrypt, checksum, describe
    dbf="$(encrypt "$dir/db.tar")"
    ff="$(encrypt "$dir/files.tar.gz")"
    if [ -z "${BACKUP_GPG_RECIPIENT:-}" ]; then
      enc='{ "method": "none", "allowedBecause": "local demo stack (DEMO_MODE=true)" }'
    else
      fpr="$(gpg --batch --with-colons --fingerprint "$BACKUP_GPG_RECIPIENT" 2>/dev/null | awk -F: '/^fpr/ { print $10; exit }')"
      enc="{ \"method\": \"gpg\", \"recipient\": \"$BACKUP_GPG_RECIPIENT\", \"fingerprint\": \"${fpr:-unknown}\" }"
    fi
    (cd "$dir" && sha256sum "$(basename "$dbf")" "$(basename "$ff")" > SHA256SUMS)
    app_version="$(dc exec -T api node -p "require('./package.json').version" | tr -d '\r')"
    commit="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
    mongo_version="$(dc exec -T mongo mongod --version | head -1 | sed 's/.*v//' | tr -d '\r')"
    cat > "$dir/manifest.json" <<JSON
{
  "formatVersion": $FORMAT_VERSION,
  "backupId": "$id",
  "startedAt": "$started",
  "finishedAt": "$finished",
  "app": { "version": "$app_version", "commit": "$commit" },
  "database": { "name": "$DB", "mongodbVersion": "$mongo_version", "consistency": "point-in-time: mongodump --oplog, replayed on restore", "countsAfterDump": $counts },
  "files": { "consistency": "archived after the dump with erasures paused (.backup-lock)" },
  "encryption": $enc,
  "retention": { "keepDays": $KEEP_DAYS, "keepAtLeast": $KEEP_MIN },
  "parts": [
    { "name": "$(basename "$dbf")", "contains": "database", "bytes": $(size "$dbf"), "sha256": "$(sha "$dbf")" },
    { "name": "$(basename "$ff")", "contains": "files", "bytes": $(size "$ff"), "sha256": "$(sha "$ff")" }
  ]
}
JSON
    chmod 600 "$dir"/*
    complete=yes
    trap - EXIT

    # 4. Retention: older than KEEP_DAYS, but never the newest KEEP_MIN backups
    mapfile -t all < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z-*' | sort -r)
    for old in "${all[@]:$KEEP_MIN}"; do
      [ -n "$(find "$old" -maxdepth 0 -mtime +"$KEEP_DAYS")" ] && rm -rf "$old" && echo "Removed old backup $old"
    done
    find "$BACKUP_DIR" -maxdepth 1 -name 'freelyslah-*' -mtime +"$KEEP_DAYS" -delete # pre-2026-12 format
    echo "Backup $id written to $dir ($(du -sh "$dir" | cut -f1))"
    ;;

  verify)
    verify_dir "${2:?usage: deploy/backup.sh verify <backup directory>}"
    echo "Checksums match: ${2}"
    ;;

  restore)
    src="${2:?usage: deploy/backup.sh restore <backup directory>}"
    if [ -f "$src" ]; then
      # Pre-2026-12 single-file database backup
      if [ "${FORCE:-}" != "yes" ]; then
        read -r -p "This REPLACES the '$DB' database with $src. Type 'restore' to continue: " ok
        [ "$ok" = "restore" ] || { echo "Cancelled."; exit 1; }
      fi
      decrypt "$src" | dc exec -T -e MU -e MP mongo sh -c "set -e; $MONGO_CFG; mongorestore $MONGO_AUTH --archive --gzip --drop --nsInclude '$DB.*'; rm -f /tmp/fs-mongo.yaml"
      echo "Restored $src into $DB. Run: docker compose exec api node scripts/reconcile.js"
      exit 0
    fi
    verify_dir "$src"
    dbf="$(part "$src" db.tar)"
    ff="$(part "$src" files.tar.gz)"
    [ -n "$dbf" ] && [ -n "$ff" ] || die "$src is missing a part"
    if [ "${FORCE:-}" != "yes" ]; then
      echo "Backup $(grep -o '"backupId": "[^"]*"' "$src/manifest.json" | cut -d'"' -f4), taken $(grep -o '"startedAt": "[^"]*"' "$src/manifest.json" | cut -d'"' -f4)."
      read -r -p "This REPLACES the '$DB' database AND all uploaded files. Type 'restore' to continue: " ok
      [ "$ok" = "restore" ] || { echo "Cancelled."; exit 1; }
    fi
    # Decrypt both parts first, so a wrong key fails before anything is touched
    tmp="$(mktemp -d)"
    trap 'rm -rf "$tmp"' EXIT
    decrypt "$dbf" > "$tmp/db.tar"
    decrypt "$ff" > "$tmp/files.tar.gz"
    tar tf "$tmp/db.tar" | grep "^./$DB/" > /dev/null || die "the dump has no '$DB' database"
    gzip -t "$tmp/files.tar.gz" || die "the files archive is damaged"

    # Nothing may write while the data is replaced
    dc stop api
    dc exec -T -e MU -e MP -e DB mongo sh -c "set -e; $MONGO_CFG
      rm -rf /tmp/fs-restore; mkdir /tmp/fs-restore; tar xf - -C /tmp/fs-restore; cd /tmp/fs-restore
      for d in */; do [ \"\${d%/}\" = \"\$DB\" ] || rm -rf \"\$d\"; done
      # collections created after the backup must go too (as the healthcheck does, inside the container)
      mongosh --quiet -u \"\$MU\" -p \"\$MP\" --authenticationDatabase admin --eval \"db.getSiblingDB('\$DB').dropDatabase()\" >/dev/null
      mongorestore $MONGO_AUTH --gzip --oplogReplay --drop --quiet --dir /tmp/fs-restore
      rm -rf /tmp/fs-restore /tmp/fs-mongo.yaml" < "$tmp/db.tar"
    dc run --rm --no-deps -T api sh -c 'set -e; find /app/uploads /app/private_uploads -mindepth 1 -delete; tar xzf - -C /app' < "$tmp/files.tar.gz"
    dc start api
    wait_api
    echo "Restored $src. Checking every private file against its record…"
    dc exec -T api node scripts/backupCheck.js verify
    dc exec -T api node scripts/reconcile.js || echo "Reconciliation reported exceptions: review them before reopening." >&2
    ;;

  *)
    echo "usage: deploy/backup.sh backup | verify <dir> | restore <dir>" >&2
    exit 1
    ;;
esac

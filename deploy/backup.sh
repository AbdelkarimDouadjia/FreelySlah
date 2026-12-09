#!/usr/bin/env bash
# Back up or restore the bundled MongoDB (docker compose stack).
#
#   deploy/backup.sh backup            -> backups/freelyslah-YYYYmmdd-HHMMSS.archive.gz
#   deploy/backup.sh restore <file>    -> replaces the database with the backup (asks first)
#
# Optional: set BACKUP_GPG_RECIPIENT to encrypt each backup with that public key
# (the .gpg file is kept, the plain archive is deleted). Keep copies off the server.
# Run nightly from cron, e.g.:  17 3 * * * cd /opt/freelyslah && deploy/backup.sh backup
set -euo pipefail
cd "$(dirname "$0")/.."

# Read single keys from .env (a docker env file, not a shell script)
envval() { [ -f .env ] && grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
MONGO_ROOT_USER="${MONGO_ROOT_USER:-$(envval MONGO_ROOT_USER)}"
MONGO_ROOT_PASSWORD="${MONGO_ROOT_PASSWORD:-$(envval MONGO_ROOT_PASSWORD)}"
: "${MONGO_ROOT_USER:?MONGO_ROOT_USER missing in .env}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD missing in .env}"
DB="${MONGO_DB:-freelyslah}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
AUTH=(--username "$MONGO_ROOT_USER" --password "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin)

case "${1:-}" in
  backup)
    mkdir -p backups
    out="backups/freelyslah-$(date +%Y%m%d-%H%M%S).archive.gz"
    docker compose exec -T mongo mongodump "${AUTH[@]}" --db "$DB" --archive --gzip > "$out"
    if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
      gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$out.gpg" "$out" && rm -f "$out"
      out="$out.gpg"
    fi
    # Uploaded files (public and private) unless they live on Cloudinary. Private files hold
    # credential documents and deliverables: set BACKUP_GPG_RECIPIENT so this copy is encrypted.
    files="backups/freelyslah-files-$(date +%Y%m%d-%H%M%S).tar.gz"
    docker compose exec -T api tar czf - -C /app uploads private_uploads > "$files"
    if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
      gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$files.gpg" "$files" && rm -f "$files"
      files="$files.gpg"
    else
      echo "Warning: the files backup is not encrypted (set BACKUP_GPG_RECIPIENT)." >&2
    fi
    echo "Files written: $files ($(du -h "$files" | cut -f1))"
    find backups -name 'freelyslah-*' -mtime +"$KEEP_DAYS" -delete
    echo "Backup written: $out ($(du -h "$out" | cut -f1))"
    ;;
  restore)
    file="${2:?usage: deploy/backup.sh restore <backup file>}"
    [ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
    if [ "${FORCE:-}" != "yes" ]; then
      read -r -p "This REPLACES the '$DB' database with $file. Type 'restore' to continue: " ok
      [ "$ok" = "restore" ] || { echo "Cancelled."; exit 1; }
    fi
    if [[ "$file" == *.gpg ]]; then reader=(gpg --batch --decrypt "$file"); else reader=(cat "$file"); fi
    "${reader[@]}" | docker compose exec -T mongo mongorestore "${AUTH[@]}" --archive --gzip --drop --nsInclude "$DB.*"
    echo "Restored $file into $DB. Run: docker compose exec api node scripts/reconcile.js"
    ;;
  *)
    echo "usage: deploy/backup.sh backup | restore <file>" >&2
    exit 1
    ;;
esac

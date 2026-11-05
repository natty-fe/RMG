#!/usr/bin/env bash
# Restores a backup over the current database. This replaces everything in it.
#   rmg-backend/deploy/restore.sh /var/backups/gebeta/gebeta-2026-10-31_0300
# Encrypted backups (.gpg) are decrypted first: gpg -o gebeta-...dump -d gebeta-...dump.gpg
set -euo pipefail

cd "$(dirname "$0")/.."
base="${1:?Give the backup path without its ending, e.g. /var/backups/gebeta/gebeta-2026-10-31_0300}"
[ -s "$base.dump" ] || { echo "No backup at $base.dump"; exit 1; }
if [ -f "$base-files.tar.gz" ]; then
  gzip -t "$base-files.tar.gz" || { echo "The files backup $base-files.tar.gz is damaged"; exit 1; }
fi

read -r -p "This replaces the live database with $base. Type RESTORE to go on: " answer
[ "$answer" = RESTORE ] || exit 1

docker compose stop odoo
docker compose exec -T db dropdb -U odoo --if-exists gebeta
docker compose exec -T db createdb -U odoo gebeta
docker compose exec -T db pg_restore -U odoo -d gebeta --no-owner < "$base.dump"
# The old database's files go first, or photos removed since the backup would linger. Only this
# database's folder: the volume may hold others.
if [ -f "$base-files.tar.gz" ]; then
  docker compose run --rm -T --entrypoint sh odoo -c 'rm -rf /var/lib/odoo/filestore/gebeta && tar -C /var/lib/odoo -xzf -' < "$base-files.tar.gz"
fi
docker compose start odoo
echo "Restored from $base"

#!/usr/bin/env bash
# Restores a backup over the current database. This replaces everything in it.
#   yenebet-backend/deploy/restore.sh /var/backups/gebeta/gebeta-2026-10-31_0300
set -euo pipefail

cd "$(dirname "$0")/.."
base="${1:?Give the backup path without its ending, e.g. /var/backups/gebeta/gebeta-2026-10-31_0300}"
[ -s "$base.dump" ] || { echo "No backup at $base.dump"; exit 1; }

read -r -p "This replaces the live database with $base. Type RESTORE to go on: " answer
[ "$answer" = RESTORE ] || exit 1

docker compose stop odoo
docker compose exec -T db dropdb -U odoo --if-exists gebeta
docker compose exec -T db createdb -U odoo gebeta
docker compose exec -T db pg_restore -U odoo -d gebeta --no-owner < "$base.dump"
[ -f "$base-files.tar.gz" ] && docker compose run --rm -T odoo tar -C /var/lib/odoo -xzf - < "$base-files.tar.gz"
docker compose start odoo
echo "Restored from $base"

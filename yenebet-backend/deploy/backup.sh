#!/usr/bin/env bash
# Backs up the database and Odoo's stored files (dish photos). Run it every night from cron:
#   0 3 * * * BACKUP_DIR=/var/backups/gebeta /opt/yenebet/yenebet-backend/deploy/backup.sh >> /var/log/gebeta-backup.log 2>&1
# Copy the backups off this machine too: a backup on the same disk doesn't survive that disk.
set -euo pipefail

cd "$(dirname "$0")/.."
dir="${BACKUP_DIR:-./backups}"
keep_days="${KEEP_DAYS:-30}"
stamp="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$dir"

docker compose exec -T db pg_dump -U odoo -Fc gebeta > "$dir/gebeta-$stamp.dump"
docker compose exec -T odoo tar -C /var/lib/odoo -czf - filestore > "$dir/gebeta-$stamp-files.tar.gz"

# An empty dump means the backup failed, whatever the exit code said
[ -s "$dir/gebeta-$stamp.dump" ] || { echo "Backup is empty: $dir/gebeta-$stamp.dump"; exit 1; }

find "$dir" -name 'gebeta-*' -mtime "+$keep_days" -delete
echo "Backed up to $dir/gebeta-$stamp.*"

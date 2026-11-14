
#!/usr/bin/env bash
# Backs up the database and Odoo's stored files (dish photos). Run it every night from cron:
#   0 3 * * * BACKUP_DIR=/var/backups/gebeta /opt/rmg/rmg-backend/deploy/backup.sh >> /var/log/gebeta-backup.log 2>&1
# Copy the backups off this machine too: a backup on the same disk doesn't survive that disk.
#   BACKUP_GPG_RECIPIENT=ops@example.com   encrypt each file to that gpg key (its public key must be imported)
#   BACKUP_REMOTE=b2:rmg-backups/gebeta     copy the new files there with rclone (an rclone remote:path)
#   BACKUP_COPY_CMD='scp "$@" backup@host:gebeta/'   or run your own command; the new files are its arguments
set -euo pipefail
umask 077  # backups hold every customer's details and the staff's password hashes

cd "$(dirname "$0")/.."
dir="${BACKUP_DIR:-./backups}"
keep_days="${KEEP_DAYS:-30}"
stamp="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$dir"
db="$dir/gebeta-$stamp.dump"
files="$dir/gebeta-$stamp-files.tar.gz"

docker compose exec -T db pg_dump -U odoo -Fc gebeta > "$db"
docker compose exec -T odoo tar -C /var/lib/odoo -czf - filestore > "$files"

# An empty file means the backup failed, whatever the exit code said
[ -s "$db" ] || { echo "Backup is empty: $db"; exit 1; }
[ -s "$files" ] && gzip -t "$files" || { echo "Files backup is empty or damaged: $files"; exit 1; }

made=("$db" "$files")
if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  for f in "$db" "$files"; do
    gpg --batch --yes --trust-model always -r "$BACKUP_GPG_RECIPIENT" -o "$f.gpg" -e "$f"
    rm -f "$f"
  done
  made=("$db.gpg" "$files.gpg")
fi

if [ -n "${BACKUP_REMOTE:-}" ]; then
  for f in "${made[@]}"; do rclone copy "$f" "$BACKUP_REMOTE"; done
fi
if [ -n "${BACKUP_COPY_CMD:-}" ]; then
  bash -c "$BACKUP_COPY_CMD" copy "${made[@]}"
fi

find "$dir" -name 'gebeta-*' -mtime "+$keep_days" -delete
echo "Backed up to ${made[*]}"

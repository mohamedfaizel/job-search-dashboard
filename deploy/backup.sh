#!/usr/bin/env bash
# Nightly database backup. Saves a compressed copy to deploy/backups and keeps the last 14 days.
# Run every night by cron (see docs/deploy.md):
#   15 3 * * * /opt/jobsearch/deploy/backup.sh >> /opt/jobsearch/deploy/backups/backup.log 2>&1
# Restore one copy (this replaces the current data!):
#   docker compose -f docker-compose.prod.yml exec -T postgres \
#     pg_restore -U jobsearch -d jobsearch --clean --if-exists < backups/jobsearch-DATE.dump
set -euo pipefail

cd "$(dirname "$0")"
mkdir -p backups
file="backups/jobsearch-$(date +%F).dump"

# pg_dump inside the postgres container; -Fc = compressed format that pg_restore reads.
# Writes to a temporary file first, so a failed run never leaves a half backup behind.
docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$file.part"
mv "$file.part" "$file"

# Keep 14 days.
find backups -name 'jobsearch-*.dump' -mtime +14 -delete
echo "$(date -Is) backup ok: $file ($(du -h "$file" | cut -f1))"

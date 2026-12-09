#!/bin/sh
# Nightly database backup for a Docker Compose server (run from cron as the
# deploy user, from the repository root). Writers stop for the dump and are
# always started again, also after a failed backup. Old dumps are pruned only
# after a new one succeeded.
#
#   30 3 * * * cd /opt/iz2 && sh deploy/backup.sh >> artifacts/backups/cron.log 2>&1
#
# Environment: ENV_FILE (.env.docker), PROJECT (iz2), KEEP_DAYS (14), PYTHON (python3).
set -eu

ENV_FILE=${ENV_FILE:-.env.docker}
PROJECT=${PROJECT:-iz2}
KEEP_DAYS=${KEEP_DAYS:-14}
OUT=artifacts/backups

[ -f "$ENV_FILE" ] || { echo "backup: $ENV_FILE not found; run from the repository root" >&2; exit 1; }
mkdir -p "$OUT"
# One backup at a time: a slow run must not overlap the next cron start.
exec 9>"$OUT/.lock"
flock -n 9 || { echo "backup: another backup is running" >&2; exit 1; }

echo "backup: start $(date -u +%Y-%m-%dT%H:%M:%SZ)"
docker compose --env-file "$ENV_FILE" stop beat worker ai-worker web
status=0
"${PYTHON:-python3}" scripts/deploy_database.py --env-file "$ENV_FILE" --project "$PROJECT" backup --output-dir "$OUT" || status=$?
docker compose --env-file "$ENV_FILE" up -d --wait || { [ "$status" -ne 0 ] || status=1; }

if [ "$status" -eq 0 ]; then
    find "$OUT" -maxdepth 1 -type f -name 'database_*' -mtime +"$KEEP_DAYS" -delete
    echo "backup: done $(date -u +%Y-%m-%dT%H:%M:%SZ)"
else
    echo "backup: FAILED with status $status; older dumps were kept" >&2
fi
exit "$status"

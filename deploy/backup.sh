#!/usr/bin/env bash
# Backs up the database (mongodump of MONGODB_URI) and the uploaded files. Keeps the newest 7 of each.
# setup-server.sh runs it daily at 03:00. Run by hand any time:  ~/hiremind/deploy/backup.sh
# Restore: see docs/DEPLOY.md, "Backups".
set -euo pipefail
cd "$(dirname "$0")"
DEST="${BACKUP_DIR:-$HOME/hiremind-backups}"
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$DEST"
URI=$(grep '^MONGODB_URI=' api.env | cut -d= -f2- | sed "s/^'\(.*\)'$/\1/")  # setup writes values in single quotes

docker run --rm -v "$DEST:/backup" mongo:7 mongodump --quiet --uri="$URI" --gzip --archive="/backup/db-$STAMP.archive.gz"
docker run --rm -v hiremind_uploads:/data:ro -v "$DEST:/backup" alpine tar czf "/backup/uploads-$STAMP.tgz" -C /data .

ls -1t "$DEST"/db-*.archive.gz | tail -n +8 | xargs -r rm --
ls -1t "$DEST"/uploads-*.tgz | tail -n +8 | xargs -r rm --
echo "$(date '+%F %T') backup ok: $(du -sh "$DEST" | cut -f1) in $DEST"

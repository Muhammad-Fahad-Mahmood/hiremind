#!/usr/bin/env bash
# Start or update HireMind on the server: pull the latest main, rebuild what changed, restart, check health.
#   cd ~/hiremind/deploy && ./deploy.sh            (latest main)
#   ./deploy.sh v1.0.0                              (a tag or commit instead)
set -euo pipefail
cd "$(dirname "$0")"
for f in .env api.env ai.env; do [ -f "$f" ] || { echo "Missing deploy/$f. Run setup-server.sh first (see docs/DEPLOY.md)."; exit 1; }; done
DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2-)

echo "==> Getting the code"
git fetch --quiet origin
git checkout --quiet "${1:-main}"
[ -z "${1:-}" ] && git pull --quiet --ff-only origin main
echo "    $(git log --oneline -1)"

echo "==> Building and starting (the first time takes 10-15 minutes)"
docker compose up -d --build --remove-orphans

echo "==> Waiting for the services to be healthy"
for _ in $(seq 1 60); do
  api=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)" 2>/dev/null || echo starting)
  ai=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q ai)" 2>/dev/null || echo starting)
  [ "$api" = healthy ] && [ "$ai" = healthy ] && break
  sleep 5
done
docker compose ps
if [ "$api" != healthy ] || [ "$ai" != healthy ]; then
  echo "Something didn't start (api: $api, ai: $ai). Last log lines:"; docker compose logs --tail=40 api ai; exit 1
fi

echo "==> Checking https://$DOMAIN"
if curl -fsS --max-time 20 "https://$DOMAIN/api/health" >/dev/null; then
  echo "    Live: https://$DOMAIN"
else
  echo "    The app is running, but https://$DOMAIN isn't answering yet. The first certificate can take a minute;"
  echo "    if it keeps failing, check ports 80/443 (DEPLOY.md step 3) and: docker compose logs caddy"
fi
docker image prune -f >/dev/null

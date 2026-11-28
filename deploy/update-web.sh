#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/apps/tobedone"
DEPLOY_DIR="$APP_DIR/deploy"
ARCHIVE="$APP_DIR/web-dist-update.zip"

if [[ ! -s "$ARCHIVE" ]]; then
  echo "Missing web bundle: $ARCHIVE" >&2
  exit 1
fi
if [[ ! -d "$APP_DIR/dist" || ! -f "$DEPLOY_DIR/docker-compose.yml" ]]; then
  echo "The To Be Done deployment was not found under $APP_DIR" >&2
  exit 1
fi
if ! command -v unzip >/dev/null 2>&1; then
  echo "unzip is required to extract the web bundle" >&2
  exit 1
fi
docker inspect tobedone-web >/dev/null

stamp="$(date -u +%Y%m%d%H%M%S)"
staging="$APP_DIR/dist-release-$stamp"
backup="$APP_DIR/dist-backup-$stamp"
failed="$APP_DIR/dist-failed-$stamp"
mkdir "$staging"
unzip -q "$ARCHIVE" -d "$staging"

for asset in index.html favicon.ico manifest.json icon-192.png icon-512.png apple-touch-icon.png; do
  if [[ ! -s "$staging/$asset" ]]; then
    echo "Web bundle is missing $asset" >&2
    exit 1
  fi
done
if ! grep -q 'rel="manifest"' "$staging/index.html"; then
  echo "Web bundle does not link to the PWA manifest" >&2
  exit 1
fi

mv "$APP_DIR/dist" "$backup"
if ! mv "$staging" "$APP_DIR/dist"; then
  mv "$backup" "$APP_DIR/dist"
  exit 1
fi

if ! (cd "$DEPLOY_DIR" && docker compose up -d --no-deps --force-recreate web); then
  mv "$APP_DIR/dist" "$failed"
  mv "$backup" "$APP_DIR/dist"
  (cd "$DEPLOY_DIR" && docker compose up -d --no-deps --force-recreate web) || true
  exit 1
fi

healthy=false
for attempt in {1..30}; do
  if docker exec tobedone-web wget -qO- http://127.0.0.1:8080/ >/dev/null; then
    healthy=true
    break
  fi
  sleep 1
done
if [[ "$healthy" != true ]] || ! docker exec tobedone-web wget -qO- http://127.0.0.1:8080/manifest.json | grep -q 'To Be Done'; then
  mv "$APP_DIR/dist" "$failed"
  mv "$backup" "$APP_DIR/dist"
  (cd "$DEPLOY_DIR" && docker compose up -d --no-deps --force-recreate web) || true
  echo "New web bundle failed its health check; restored the previous bundle at $backup" >&2
  exit 1
fi

rm -f "$ARCHIVE"
echo "To Be Done web bundle deployed successfully."
echo "Previous bundle kept at: $backup"

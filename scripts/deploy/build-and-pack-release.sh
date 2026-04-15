#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

APP_VERSION="${APP_VERSION:-$(date +%Y%m%d%H%M%S)}"
TARGET_PLATFORM="${TARGET_PLATFORM:-linux/amd64}"
APP_IMAGE_REPO="${APP_IMAGE_REPO:-poverty-app}"
APP_IMAGE="${APP_IMAGE:-${APP_IMAGE_REPO}:${APP_VERSION}}"
POSTGRES_IMAGE="${POSTGRES_IMAGE:-postgres:16}"
NODE_IMAGE="${NODE_IMAGE:-node:22-bookworm-slim}"
BUILD_DATABASE_URL="${BUILD_DATABASE_URL:-postgresql://build:build@127.0.0.1:5432/build}"
BUILD_BETTER_AUTH_SECRET="${BUILD_BETTER_AUTH_SECRET:-build-only-secret-change-me-0123456789abcdef}"
BUILD_BETTER_AUTH_URL="${BUILD_BETTER_AUTH_URL:-http://127.0.0.1:3000}"
POSTGRES_PLATFORM="${POSTGRES_PLATFORM:-$TARGET_PLATFORM}"
OUT_DIR="${OUT_DIR:-$ROOT_DIR/dist/releases/$APP_VERSION}"
WITH_POSTGRES=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --with-postgres)
      WITH_POSTGRES=1
      shift
      ;;
    --node-image)
      if [[ $# -lt 2 ]]; then
        echo "[pack] --node-image requires a value" >&2
        exit 1
      fi
      NODE_IMAGE="$2"
      shift 2
      ;;
    *)
      echo "[pack] unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

mkdir -p "$OUT_DIR"

echo "[pack] building app image..."
echo "[pack] APP_IMAGE=$APP_IMAGE"
echo "[pack] TARGET_PLATFORM=$TARGET_PLATFORM"
echo "[pack] NODE_IMAGE=$NODE_IMAGE"
echo "[pack] BUILD_DATABASE_URL=$BUILD_DATABASE_URL"
echo "[pack] BUILD_BETTER_AUTH_URL=$BUILD_BETTER_AUTH_URL"
docker buildx build \
  --platform "$TARGET_PLATFORM" \
  --pull=false \
  --build-arg "NODE_IMAGE=$NODE_IMAGE" \
  --build-arg "BUILD_DATABASE_URL=$BUILD_DATABASE_URL" \
  --build-arg "BUILD_BETTER_AUTH_SECRET=$BUILD_BETTER_AUTH_SECRET" \
  --build-arg "BUILD_BETTER_AUTH_URL=$BUILD_BETTER_AUTH_URL" \
  -t "$APP_IMAGE" \
  --load \
  .

APP_ARCHIVE="$OUT_DIR/poverty-app_${APP_VERSION}_linux_amd64.tar.gz"
echo "[pack] saving app image -> $APP_ARCHIVE"
docker save "$APP_IMAGE" | gzip -c > "$APP_ARCHIVE"

if [[ "$WITH_POSTGRES" -eq 1 ]]; then
  echo "[pack] pulling postgres image for platform=$POSTGRES_PLATFORM: $POSTGRES_IMAGE"
  docker pull --platform "$POSTGRES_PLATFORM" "$POSTGRES_IMAGE"
  POSTGRES_ARCHIVE="$OUT_DIR/postgres_16.tar.gz"
  echo "[pack] saving postgres image -> $POSTGRES_ARCHIVE"
  docker save "$POSTGRES_IMAGE" | gzip -c > "$POSTGRES_ARCHIVE"
fi

cp "$ROOT_DIR/docker-compose.prod.yml" "$OUT_DIR/docker-compose.prod.yml"
cp "$ROOT_DIR/docker-compose.cloud.yml" "$OUT_DIR/docker-compose.cloud.yml"
cp "$ROOT_DIR/deploy/env.prod.example" "$OUT_DIR/.env.prod.example"
cp "$ROOT_DIR/deploy/env.dokply.example" "$OUT_DIR/.env.dokply.example"
cp "$ROOT_DIR/scripts/deploy/remote-release.sh" "$OUT_DIR/remote-release.sh"

cat >"$OUT_DIR/release.env" <<EOF
APP_VERSION=$APP_VERSION
APP_IMAGE=$APP_IMAGE
POSTGRES_IMAGE=$POSTGRES_IMAGE
NODE_IMAGE=$NODE_IMAGE
BUILD_DATABASE_URL=$BUILD_DATABASE_URL
BUILD_BETTER_AUTH_URL=$BUILD_BETTER_AUTH_URL
POSTGRES_PLATFORM=$POSTGRES_PLATFORM
EOF

echo "[pack] release package ready: $OUT_DIR"
echo "[pack] next step example:"
echo "       bash scripts/deploy/scp-release.sh $APP_VERSION <user@host> /opt/poverty"

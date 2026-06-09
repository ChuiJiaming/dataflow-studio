#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: remote-ghcr-deploy.sh <image_ref> [--run-init] [--skip-migrate]

Options:
  --run-init      Run app-init once after migrate (manual first-init only)
  --skip-migrate  Skip app-migrate step

Environment:
  DEPLOY_BASE_DIR   Base deployment directory (default: /opt/poverty)
  ENV_FILE          Runtime env file (default: $DEPLOY_BASE_DIR/shared/.env.prod)
  COMPOSE_FILE      Compose file path (default: $DEPLOY_BASE_DIR/shared/docker-compose.prod.yml)
  RUNTIME_ENV_FILE  Generated runtime env file (default: $DEPLOY_BASE_DIR/shared/.runtime.env)
  RETAIN_SHA_TAGS   Number of sha-* image tags to keep locally (default: 3)
EOF
}

if [[ $# -lt 1 ]]; then
  usage
  exit 1
fi

IMAGE_REF="$1"
shift

RUN_INIT=0
SKIP_MIGRATE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --run-init)
      RUN_INIT=1
      shift
      ;;
    --skip-migrate)
      SKIP_MIGRATE=1
      shift
      ;;
    *)
      echo "[cloud-release] unknown argument: $1" >&2
      usage
      exit 1
      ;;
  esac
done

DEPLOY_BASE_DIR="${DEPLOY_BASE_DIR:-/opt/poverty}"
SHARED_DIR="$DEPLOY_BASE_DIR/shared"
ENV_FILE="${ENV_FILE:-$SHARED_DIR/.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-$SHARED_DIR/docker-compose.prod.yml}"
RUNTIME_ENV_FILE="${RUNTIME_ENV_FILE:-$SHARED_DIR/.runtime.env}"
RETAIN_SHA_TAGS="${RETAIN_SHA_TAGS:-3}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[cloud-release] env file not found: $ENV_FILE" >&2
  exit 1
fi

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "[cloud-release] compose file not found: $COMPOSE_FILE" >&2
  exit 1
fi

if ! [[ "$RETAIN_SHA_TAGS" =~ ^[0-9]+$ ]]; then
  echo "[cloud-release] RETAIN_SHA_TAGS must be a non-negative integer." >&2
  exit 1
fi

mkdir -p "$SHARED_DIR"

cat "$ENV_FILE" >"$RUNTIME_ENV_FILE"
echo "APP_IMAGE=$IMAGE_REF" >>"$RUNTIME_ENV_FILE"

echo "[cloud-release] runtime env: $RUNTIME_ENV_FILE"
echo "[cloud-release] APP_IMAGE=$IMAGE_REF"

if ! docker image inspect "$IMAGE_REF" >/dev/null 2>&1; then
  echo "[cloud-release] image not found locally, pulling: $IMAGE_REF"
  docker pull "$IMAGE_REF"
fi

docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" up -d db

if [[ "$SKIP_MIGRATE" -eq 0 ]]; then
  docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm app-migrate
fi

if [[ "$RUN_INIT" -eq 1 ]]; then
  docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm app-init
fi

docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" up -d app

IMAGE_REPO="${IMAGE_REF%:*}"
mapfile -t SHA_IMAGES < <(
  docker image ls "$IMAGE_REPO" --format '{{.Repository}}:{{.Tag}}' \
    | awk '/:sha-[0-9a-f]+$/ {print}' \
    | awk '!seen[$0]++'
)

if [[ "${#SHA_IMAGES[@]}" -gt "$RETAIN_SHA_TAGS" ]]; then
  for old_image in "${SHA_IMAGES[@]:$RETAIN_SHA_TAGS}"; do
    if [[ "$old_image" == "$IMAGE_REF" ]]; then
      continue
    fi
    echo "[cloud-release] removing old image tag: $old_image"
    docker image rm "$old_image" >/dev/null 2>&1 || true
  done
fi

echo "[cloud-release] deployment completed."
docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" ps

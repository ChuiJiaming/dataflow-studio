#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: remote-release.sh <app_version> <first|update> [--skip-load] [--skip-migrate] [--load-postgres]

Options:
  --skip-load      Skip docker load for app image tar
  --skip-migrate   Skip app-migrate step
  --load-postgres  Force loading postgres_16.tar.gz when present
  --fresh-db       (first only) Drop existing compose volume before deploy

Environment:
  DEPLOY_BASE_DIR  Base deployment directory (default: /opt/poverty)
  ENV_FILE         Runtime env file (default: $DEPLOY_BASE_DIR/shared/.env.prod)
EOF
}

if [[ $# -lt 2 ]]; then
  usage
  exit 1
fi

APP_VERSION="$1"
MODE="$2"
shift 2

if [[ "$MODE" != "first" && "$MODE" != "update" ]]; then
  echo "[release] mode must be first or update, got: $MODE" >&2
  exit 1
fi

SKIP_LOAD=0
SKIP_MIGRATE=0
FORCE_LOAD_POSTGRES=0
FRESH_DB=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-load)
      SKIP_LOAD=1
      shift
      ;;
    --skip-migrate)
      SKIP_MIGRATE=1
      shift
      ;;
    --load-postgres)
      FORCE_LOAD_POSTGRES=1
      shift
      ;;
    --fresh-db)
      FRESH_DB=1
      shift
      ;;
    *)
      echo "[release] unknown argument: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [[ "$FRESH_DB" -eq 1 && "$MODE" != "first" ]]; then
  echo "[release] --fresh-db can only be used with mode=first" >&2
  exit 1
fi

DEPLOY_BASE_DIR="${DEPLOY_BASE_DIR:-/opt/poverty}"
RELEASE_DIR="$DEPLOY_BASE_DIR/releases/$APP_VERSION"
SHARED_DIR="$DEPLOY_BASE_DIR/shared"
ENV_FILE="${ENV_FILE:-$SHARED_DIR/.env.prod}"
COMPOSE_FILE="$RELEASE_DIR/docker-compose.prod.yml"
RELEASE_ENV_FILE="$RELEASE_DIR/release.env"
RUNTIME_ENV_FILE="$RELEASE_DIR/.runtime.env"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "[release] compose file not found: $COMPOSE_FILE" >&2
  exit 1
fi
if [[ ! -f "$RELEASE_ENV_FILE" ]]; then
  echo "[release] release.env not found: $RELEASE_ENV_FILE" >&2
  exit 1
fi
if [[ ! -f "$ENV_FILE" ]]; then
  echo "[release] env file not found: $ENV_FILE" >&2
  echo "[release] create it from template: $RELEASE_DIR/.env.prod.example" >&2
  exit 1
fi

APP_IMAGE="$(grep '^APP_IMAGE=' "$RELEASE_ENV_FILE" | head -n1 | cut -d= -f2-)"
POSTGRES_IMAGE="$(grep '^POSTGRES_IMAGE=' "$RELEASE_ENV_FILE" | head -n1 | cut -d= -f2-)"
if [[ -z "$APP_IMAGE" ]]; then
  echo "[release] APP_IMAGE is missing in $RELEASE_ENV_FILE" >&2
  exit 1
fi
if [[ -z "$POSTGRES_IMAGE" ]]; then
  POSTGRES_IMAGE="postgres:16"
fi

APP_TAR="$(find "$RELEASE_DIR" -maxdepth 1 -type f -name 'poverty-app_*_linux_amd64.tar.gz' | sort | tail -n1)"
POSTGRES_TAR="$RELEASE_DIR/postgres_16.tar.gz"

if [[ "$SKIP_LOAD" -eq 0 ]]; then
  if [[ -z "$APP_TAR" ]]; then
    echo "[release] app image archive not found in $RELEASE_DIR" >&2
    exit 1
  fi
  echo "[release] loading app image from $APP_TAR"
  gunzip -c "$APP_TAR" | docker load
fi

if [[ "$MODE" == "first" || "$FORCE_LOAD_POSTGRES" -eq 1 ]]; then
  if [[ -f "$POSTGRES_TAR" ]]; then
    echo "[release] loading postgres image from $POSTGRES_TAR"
    gunzip -c "$POSTGRES_TAR" | docker load
  fi
fi

cat "$ENV_FILE" >"$RUNTIME_ENV_FILE"
{
  echo "APP_IMAGE=$APP_IMAGE"
  echo "POSTGRES_IMAGE=$POSTGRES_IMAGE"
} >>"$RUNTIME_ENV_FILE"

echo "[release] runtime env: $RUNTIME_ENV_FILE"
echo "[release] APP_IMAGE=$APP_IMAGE"

if [[ "$FRESH_DB" -eq 1 ]]; then
  echo "[release] fresh-db enabled: removing existing containers and volume..."
  docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" down -v --remove-orphans || true
fi

docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" up -d db

if [[ "$SKIP_MIGRATE" -eq 0 ]]; then
  docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm app-migrate
fi

if [[ "$MODE" == "first" ]]; then
  docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" --profile ops run --rm app-init
fi

docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" up -d app

ln -sfn "$RELEASE_DIR" "$DEPLOY_BASE_DIR/current"

echo "[release] deployment completed."
docker compose --env-file "$RUNTIME_ENV_FILE" -f "$COMPOSE_FILE" ps

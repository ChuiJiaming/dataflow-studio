#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

mkdir -p "$ROOT_DIR/data/postgres" "$ROOT_DIR/data/db/snapshots"

echo "[local-db] starting local postgres with docker compose..."
docker compose -f docker-compose.local-db.yml up -d

echo "[local-db] waiting for postgres to be ready..."
for _ in {1..60}; do
  if docker exec poverty-local-pg pg_isready -U proverty -d proverty >/dev/null 2>&1; then
    echo "[local-db] postgres is ready on localhost:${LOCAL_DB_PORT:-5432}"
    exit 0
  fi
  sleep 1
done

echo "[local-db] postgres did not become ready in time." >&2
exit 1

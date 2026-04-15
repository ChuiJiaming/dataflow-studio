#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

SNAPSHOT_DIR="$ROOT_DIR/data/db/snapshots"
INPUT_FILE="${1:-}"
LOCAL_DB_PORT="${LOCAL_DB_PORT:-5432}"
LOCAL_DATABASE_URL="${LOCAL_DATABASE_URL:-postgresql://proverty:proverty20260311@127.0.0.1:${LOCAL_DB_PORT}/proverty}"

if [[ -z "$INPUT_FILE" ]]; then
  shopt -s nullglob
  CANDIDATES=(
    "$SNAPSHOT_DIR"/proverty_*.snapshot.ndjson
    "$SNAPSHOT_DIR"/proverty_*.snapshot.json
  )
  shopt -u nullglob

  if [[ ${#CANDIDATES[@]} -gt 0 ]]; then
    INPUT_FILE="$(ls -1t "${CANDIDATES[@]}" | head -n 1)"
  fi
fi

if [[ -z "$INPUT_FILE" || ! -f "$INPUT_FILE" ]]; then
  echo "[import] no snapshot dump found. expected under: $SNAPSHOT_DIR" >&2
  exit 1
fi

echo "[import] using snapshot: $INPUT_FILE"

if ! docker ps --format '{{.Names}}' | rg -q '^poverty-local-pg$'; then
  echo "[import] local db is not running, starting it first..."
  "$ROOT_DIR/scripts/db/start-local-db.sh"
fi

echo "[import] syncing prisma schema to local db..."
DATABASE_URL="$LOCAL_DATABASE_URL" npx prisma db push --force-reset >/dev/null

echo "[import] restoring snapshot into local postgres..."
node "$ROOT_DIR/scripts/db/import-snapshot-to-local.mjs" "$INPUT_FILE" "$LOCAL_DATABASE_URL"

echo "[import] restore completed."

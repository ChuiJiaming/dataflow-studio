#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "[export] .env not found at $ROOT_DIR/.env" >&2
  exit 1
fi

set -a
source .env
set +a

EXPORT_DATABASE_URL="${EXPORT_DATABASE_URL:-${REMOTE_DATABASE_URL:-${DATABASE_URL:-}}}"

if [[ -z "${EXPORT_DATABASE_URL}" ]]; then
  echo "[export] EXPORT_DATABASE_URL / REMOTE_DATABASE_URL / DATABASE_URL is not set in .env" >&2
  exit 1
fi

export EXPORT_DATABASE_URL

SNAPSHOT_DIR="${1:-$ROOT_DIR/data/db/snapshots}"
mkdir -p "$SNAPSHOT_DIR"

STAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="$SNAPSHOT_DIR/proverty_${STAMP}.snapshot.ndjson"

echo "[export] exporting remote database to: $OUT_FILE"
node "$ROOT_DIR/scripts/db/export-remote-db.mjs" "$OUT_FILE"

echo "[export] done: $OUT_FILE"

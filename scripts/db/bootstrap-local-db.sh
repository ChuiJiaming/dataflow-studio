#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

SNAPSHOT_DIR="$ROOT_DIR/data/db/snapshots"
mkdir -p "$SNAPSHOT_DIR"

"$ROOT_DIR/scripts/db/export-remote-db.sh" "$SNAPSHOT_DIR"
"$ROOT_DIR/scripts/db/start-local-db.sh"
"$ROOT_DIR/scripts/db/import-latest-snapshot.sh"

echo "[bootstrap] all done."
echo "[bootstrap] local DATABASE_URL example:"
echo "postgresql://proverty:proverty20260311@127.0.0.1:${LOCAL_DB_PORT:-5432}/proverty"

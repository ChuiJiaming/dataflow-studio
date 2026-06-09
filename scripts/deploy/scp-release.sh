#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: $0 <app_version> <user@host> [remote_base_dir]" >&2
  echo "Example: $0 20260325103000 root@10.0.0.5 /opt/poverty" >&2
  exit 1
fi

APP_VERSION="$1"
REMOTE_HOST="$2"
REMOTE_BASE_DIR="${3:-/opt/poverty}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RELEASE_DIR="$ROOT_DIR/dist/releases/$APP_VERSION"

if [[ ! -d "$RELEASE_DIR" ]]; then
  echo "[scp] release directory not found: $RELEASE_DIR" >&2
  exit 1
fi

REMOTE_RELEASE_DIR="$REMOTE_BASE_DIR/releases/$APP_VERSION"

echo "[scp] creating remote directories..."
ssh "$REMOTE_HOST" "mkdir -p '$REMOTE_RELEASE_DIR' '$REMOTE_BASE_DIR/shared'"

echo "[scp] uploading release files..."
scp -r "$RELEASE_DIR/." "$REMOTE_HOST:$REMOTE_RELEASE_DIR/"

echo "[scp] done."
echo "[scp] remote release dir: $REMOTE_RELEASE_DIR"
echo "[scp] first deploy example:"
echo "      ssh $REMOTE_HOST 'bash $REMOTE_RELEASE_DIR/remote-release.sh $APP_VERSION first'"

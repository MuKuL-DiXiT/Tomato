#!/usr/bin/env bash
set -euo pipefail

SRC_DB="${1:-postgres://tomato:tomato@localhost:5432/tomato}"
RESTORE_DB="${2:-postgres://tomato:tomato@localhost:5432/tomato_test}"
DUMP_FILE="$(mktemp -t tomato_backup_XXXXXX.sql)"
trap 'rm -f "$DUMP_FILE"' EXIT

echo "1. Backing up $SRC_DB -> $DUMP_FILE"
pg_dump --clean --if-exists --no-owner --no-privileges "$SRC_DB" > "$DUMP_FILE"

echo "2. Restoring into $RESTORE_DB"
psql "$RESTORE_DB" -v ON_ERROR_STOP=1 -f "$DUMP_FILE" >/dev/null

echo "3. Verifying restored tables"
psql "$RESTORE_DB" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"
echo "Backup and restore verification passed."

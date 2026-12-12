#!/usr/bin/env bash
# Sobe um PostgreSQL 16 temporário, aplica as migrations e roda os testes SQL.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-55432}"
chown -R postgres "$TMP" 2>/dev/null || true
RUN() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
RUN "$PGBIN/initdb -D $TMP/data -U postgres -A trust >/dev/null"
RUN "$PGBIN/pg_ctl -D $TMP/data -o '-p $PORT -k $TMP' -l $TMP/log start -w >/dev/null"
trap 'RUN "$PGBIN/pg_ctl -D $TMP/data stop -m immediate >/dev/null"; rm -rf "$TMP"' EXIT
PSQL="psql -h $TMP -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f "$DIR/00_supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ $(basename "$f")"
  $PSQL -f "$f"
done
for f in "$DIR"/1*_test.sql; do
  echo "▶ $(basename "$f")"
  $PSQL -o /dev/null -f "$f"
done
echo "→ seed.sql (demonstração)"
$PSQL -o /dev/null -f "$ROOT/supabase/seed.sql"
for f in "$DIR"/2*_test.sql; do
  echo "▶ $(basename "$f")"
  $PSQL -o /dev/null -f "$f"
done
echo "✔ Todos os testes de banco passaram"

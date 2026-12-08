#!/usr/bin/env bash
# Starts a project-local PostgreSQL cluster on port 5433 (trust auth, localhost only).
# Uses whatever `initdb`/`pg_ctl` is on PATH (e.g. Postgres.app). Data lives in ./.pgdata.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-/Applications/Postgres.app/Contents/Versions/16/bin}"
export PATH="$PGBIN:$PATH"
DATA=".pgdata"
PORT="${PGPORT_LOCAL:-5433}"
case "${1:-start}" in
  start)
    if [ ! -f "$DATA/PG_VERSION" ]; then
      initdb -D "$DATA" -U relay --auth=trust --encoding=UTF8 >/dev/null
    fi
    if ! pg_ctl -D "$DATA" status >/dev/null 2>&1; then
      pg_ctl -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=localhost" -l "$DATA/server.log" -w start
    fi
    psql -h localhost -p "$PORT" -U relay -d postgres -tc "SELECT 1 FROM pg_database WHERE datname='relay'" | grep -q 1 \
      || psql -h localhost -p "$PORT" -U relay -d postgres -c "CREATE DATABASE relay" >/dev/null
    echo "Postgres running on localhost:$PORT (db=relay user=relay)"
    ;;
  stop) pg_ctl -D "$DATA" stop ;;
  *) echo "usage: $0 [start|stop]"; exit 1 ;;
esac

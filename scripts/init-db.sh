#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data
sqlite3 data/fab_dashboard.sqlite < db/schema.sql
# A fresh database is the frozen baseline plus every migration, so it converges
# on the same shape as the live database, which only ever sees the migrations.
npx tsx scripts/migrate.ts
echo "DB initialized at data/fab_dashboard.sqlite"
sqlite3 data/fab_dashboard.sqlite ".tables"

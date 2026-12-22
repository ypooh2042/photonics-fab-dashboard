#!/usr/bin/env bash
# Runs the commit gates and prints one line for each.
#
#   scripts/gates.sh              all six
#   scripts/gates.sh tsc eslint   only the ones named
#                                 (tsc scripts eslint test clock build)
#
# ONE RUN AT A TIME ON THIS MACHINE, which is what the lock is for. Several
# worktrees run gates now, the live site shares the box, and each test suite
# takes every core it is given. Measured on 2026-12-23 with other projects
# running: five gates at once put the load at 45 on 12 cores with 2 GB of
# memory left, and tsc alone took 115 s. A second caller waits its turn.
#
# The three checks that hold one core each go together. The two suites and the
# build each go alone.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1
common="$(git rev-parse --path-format=absolute --git-common-dir)"
if [ "$PWD" = "$(dirname "$common")" ]; then
  echo "gates: this is the main checkout, where a build is a deploy. Run them in a worktree." >&2
  exit 2
fi
if [ ! -x node_modules/.bin/next ]; then
  echo "gates: no install here. Run scripts/setup-worktree.sh first." >&2
  exit 2
fi

wanted=("$@")
[ "${#wanted[@]}" -eq 0 ] && wanted=(tsc scripts eslint test clock build)
for name in "${wanted[@]}"; do
  case "$name" in
    tsc | scripts | eslint | test | clock | build) ;;
    *) echo "gates: no gate called '$name' (tsc scripts eslint test clock build)" >&2; exit 2 ;;
  esac
done
asked() { local n; for n in "${wanted[@]}"; do [ "$n" = "$1" ] && return 0; done; return 1; }

exec 9>"/tmp/fab-dashboard-gates-$(id -u).lock"
if ! flock -n 9; then
  echo "gates: another worktree is running gates; waiting for it" >&2
  flock 9
fi

logs="$(mktemp -d "/tmp/fab-gates-$(basename "$PWD")-XXXX")"
workers="${FAB_GATE_WORKERS:-6}"

# 9>&- so a process a gate leaves behind cannot hold the lock after this exits.
run() {
  local name="$1" began status
  shift
  began=$(date +%s)
  "$@" >"$logs/$name.log" 2>&1 9>&-
  status=$?
  echo "$status $(($(date +%s) - began))" >"$logs/$name.status"
}

asked tsc && run tsc npx tsc --noEmit -p apps/web &
asked scripts && run scripts npm run typecheck:scripts &
asked eslint && run eslint bash -c 'cd apps/web && npx eslint . --format json' &
wait
asked test && run test npm run test:web -- --maxWorkers="$workers"
asked clock && run clock npm run test:web:clock -- --maxWorkers="$workers"
asked build && run build bash -c 'cd apps/web && ../../node_modules/.bin/next build'

plain() { sed 's/\x1b\[[0-9;]*m//g' "$1"; }

failed=0
for name in tsc scripts eslint test clock build; do
  asked "$name" || continue
  read -r status took <"$logs/$name.status"
  note=""
  case "$name" in
    tsc)
      # The one stale generated file AGENTS.md says to ignore, and only it.
      real="$(grep 'error TS' "$logs/tsc.log" | grep -vc '^apps/web/\.next/types/validator\.ts.*TS2307')"
      [ "$real" -eq 0 ] && grep -q 'error TS' "$logs/tsc.log" && status=0
      note="$real errors"
      ;;
    eslint)
      # A warning exits 0, and the baseline is zero of both.
      count="$(node -e '
        const text = require("fs").readFileSync(process.argv[1], "utf8");
        const files = JSON.parse(text.slice(text.indexOf("[{"), text.lastIndexOf("]") + 1));
        console.log(files.reduce((n, f) => n + f.errorCount + f.warningCount, 0));
      ' "$logs/eslint.log" 2>/dev/null || echo "?")"
      note="$count problems"
      [ "$count" = "0" ] || status=1
      ;;
    test | clock)
      note="$(plain "$logs/$name.log" | grep -E '^ *Tests ' | tail -1 | sed 's/^ *Tests *//')"
      ;;
  esac
  [ "$status" -eq 0 ] && verdict=ok || { verdict=FAIL; failed=1; }
  printf '%-8s %-5s %4ss  %s\n' "$name" "$verdict" "$took" "$note"
done
echo "logs: $logs"
exit "$failed"

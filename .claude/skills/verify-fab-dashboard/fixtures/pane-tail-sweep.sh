#!/usr/bin/env bash
# `pane-tail.mjs` over the matrix the complaint actually lives in.
#
# One run of that script answers one cell: one pane, one step, one width, one
# theme. The flow editor's tail is none of those things alone. The detail pane
# holds whichever step the reader opened and an etch has eight boxes where a
# dicing has two, so a figure taken on the step a fresh load picks says nothing
# about the step beside it: measured on an eleven-step generated flow, the tail
# ran from 14px on the dicing to 301px on the etch. The rail's tail does not
# move with the step at all, so it is measured once per width and theme instead
# of once per cell, which is why the two scopes are separate loops here.
#
# The theme comes from a cookie rather than from an argument, because a reader
# who pressed the control is a cookie and `pane-tail.mjs` takes no theme. This
# appends one to a copy of the jar, which is what "The three
# theme states" in references/color-and-surface.md says to do.
#
# Usage, after `control-fab start --build` with a signed-in jar:
#
#   FAB_VERIFY_PORT=8111 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
#     .claude/skills/verify-fab-dashboard/fixtures/pane-tail-sweep.sh \
#       /chips/3 "1 칩 준비 · <k> 칸 미입력 · 값 없음" "3 레지스트 도포 · <k> 칸 미입력 · 값 없음"
#
# `<k>` is the debt badge unit 173 put into the row's name. It counts this
# scene's own empty boxes, so read each name off `drive buttons` rather than
# substituting a number.
#
# Every row is one `pane-tail.mjs` run. `paneTail` is the figure the complaint
# is about and `problems` must stay 0.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$HERE/../harness-paths.sh"

ROUTE="${1:?route, as in /chips/3}"
shift
STEPS=("$@")
if [ "${#STEPS[@]}" -eq 0 ]; then
  echo "name at least one rail row to press, as in '5 식각 · <k> 칸 미입력 · 값 없음'" >&2
  exit 2
fi

JAR_LIGHT="$DIR/jar.txt"
JAR_DARK="$DIR/jar-sweep-dark.txt"
cp "$JAR_LIGHT" "$JAR_DARK"
printf '127.0.0.1\tFALSE\t/\tFALSE\t1896283854\ttheme\tdark\n' >>"$JAR_DARK"

cell() {
  local scope="$1" theme="$2" width="$3" press="$4" jar
  jar="$JAR_LIGHT"
  [ "$theme" = dark ] && jar="$JAR_DARK"
  local out
  out="$(node "$HERE/pane-tail.mjs" "$ROUTE" "$scope" "$jar" "$width" "$press" 2>&1)"
  local status=$?
  if [ "$status" -eq 3 ]; then
    printf '%s\t%s\t%s\t%s\tNOTHING INKED\n' "$scope" "$theme" "$width" "${press:-<fresh load>}"
    return
  fi
  printf '%s' "$out" | node -e '
let raw = "";
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", () => {
  const m = /\{[\s\S]*\}/.exec(raw);
  if (m === null) { console.log(["?", "?", "?", "?", raw.trim().slice(0, 80)].join("\t")); return; }
  const r = JSON.parse(m[0]);
  console.log([
    process.argv[1],
    process.argv[2],
    r.width,
    r.press === "" ? "<fresh load>" : r.press,
    r.paneHeightPx,
    r.scrollHeightPx,
    r.scrolls ? "scrolls" : "fits",
    r.inkBottomPx,
    r.padTailPx,
    r.paneTailPx,
    r.documentOverflowX,
    r.problems.length,
  ].join("\t"));
});
' "$scope" "$theme"
}

printf 'scope\ttheme\twidth\tstep\tpaneH\tscrollH\tscrolls\tinkBottom\tpadTail\tpaneTail\toverflowX\tproblems\n'
for theme in light dark; do
  for width in 1440 400; do
    # The rail holds the same eleven rows whichever step is open, so one cell
    # per width and theme. At 400 the panes are one at a time and the rail is
    # the one a fresh load shows, so this needs no press and the detail below
    # needs one.
    cell .rail-scroll "$theme" "$width" ""
  done
done
for theme in light dark; do
  for width in 1440 400; do
    for press in "${STEPS[@]}"; do
      cell .flow-detail "$theme" "$width" "$press"
    done
  done
done

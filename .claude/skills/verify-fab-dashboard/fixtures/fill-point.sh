#!/usr/bin/env bash
# Both arms of `drive colors`' fill point, which is D348.
#
# NEEDS NO INSTANCE. Two bare pages, each recording what its save actually saw,
# because the only question here is where the typing landed and that is a fact
# about this verb's argument handling rather than about the app.
#
#   dialog arm  `펜,@fill,닫기,저장`  types inside a modal, closes it, saves
#   plain  arm  `저장`               no sentinel, so the split stays second-to-last
#
# Both must print `saved: 45`. A `saved: (empty)` on the dialog arm is the
# defect this exists for: the fill happened after 닫기 had shut the dialog, so
# the verb waited out its timeout on a box that was no longer there.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
read_text() {
  node "$HERE/../drive.mjs" colors "file://$HERE/$1" '{"out":"#out"}' "$2" - - light '{"durationS1":"45"}' |
    python3 -c 'import sys,json;d=json.load(sys.stdin);print("  text=%r clicked=%s filledBefore=%r problems=%s"%(d["colors"]["out"]["text"],d["clicked"],d["filledBefore"],d["problems"]))'
}

echo "dialog arm (@fill before 닫기)"
read_text fill-point-dialog.html "펜,@fill,닫기,저장"
echo "plain arm (no sentinel, old split)"
read_text fill-point-plain.html "저장"

#!/usr/bin/env bash
# The scene the flow-share recipe drives: an owner with two flows and somebody to
# read them. `링 공진기` holds a layout with a picture, a tag, five steps, one of
# them measured, and progress to the fourth; `빈 공정` holds nothing at all. No
# link is made, because making one is what the probe presses. Invented names only.
#
# Usage, after `control-fab start --build` on a fresh instance and
# make-exposure-layer-gds.py into $DIR/gds:
#   FAB_VERIFY_PORT=<port> .claude/skills/verify-fab-dashboard/fixtures/flow-share-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
PW='DesignPass_123'

flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }
signup() {
  "$CF" api POST /api/beta/account/signup \
    "{\"displayName\":\"$1\",\"displayNameEn\":\"$2\",\"username\":\"$3\",\"email\":\"$3@lab.example\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}" >/dev/null
}
step() { # step <type> <position> <planned> <actual> <note json>
  flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"$1\",\"atPosition\":$2}"
  local id
  id=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = $chip AND position = $2;")
  flows "{\"type\":\"set_step\",\"stepId\":$id,\"plannedParams\":$3,\"plannedMaterials\":{},\"actualParams\":$4,\"note\":$5}"
}
create() {
  flows "{\"type\":\"create_chip\",\"name\":\"$1\",\"layoutId\":$2,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
}

"$CF" login >/dev/null
signup "공유자" "Owner" owner_fs
signup "읽는이" "Reader" reader_fs
signup "대기자" "Waiting" pending_fs
"$CF" seed-admin owner_fs "$PW" >/dev/null
"$CF" account-login owner_fs "$PW" >/dev/null
reader=$("$CF" sql "SELECT id FROM users WHERE username = 'reader_fs';")
"$CF" api POST "/api/beta/admin/accounts/$reader/command" '{"type":"approve"}' >/dev/null

"$CF" drive upload "$BASE/layouts" file "$DIR/gds/three-layers.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/flow-share-upload.png" "$JAR" >/dev/null
layout=$("$CF" sql "SELECT MAX(id) FROM layouts;")
for _ in $(seq 60); do
  [ "$("$CF" sql "SELECT analysis_state FROM layouts WHERE id = $layout;")" = ready ] && break
  sleep 0.5
done

create "링 공진기" "$layout"
flows "{\"type\":\"set_chip_tags\",\"chipId\":$chip,\"tags\":[\"ring\",\"taper\"]}"
step cleaning 1 '{}' '{}' '"아세톤부터 시작"'
step ebeam_litho 2 '{"exposures":[{"doseUcCm2":300,"layers":[{"layer":1,"datatype":0}]}],"beamCurrentNa":5,"developS":60}' '{}' null
step etch 3 '{"durationS":120}' '{"stepHeightAfterStripNm":180}' '"첫 장은 짧게"'
step cleaning 4 '{}' '{}' null
step dicing 5 '{}' '{}' null
flows "{\"type\":\"set_flow_progress\",\"chipId\":$chip,\"doneThrough\":4}"
create "빈 공정" null

"$CF" sql "SELECT c.id, c.name, (SELECT COUNT(*) FROM flow_steps s WHERE s.chip_id = c.id) FROM chips c ORDER BY c.id;"

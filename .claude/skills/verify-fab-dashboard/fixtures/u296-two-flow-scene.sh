#!/usr/bin/env bash
# Unit 296's scene: one designer owning TWO flows, each carrying TWO e-beam
# steps on one layout, which is the smallest scene where `+` on a Batch with no
# origin offers other flows' steps and the same flow's other exposure of one GDS:
# `JobMaker에서 패턴 추가 누르면 왜 다른 공정 플로우 패턴이 같이 뜨는거야?`
#
# The designer and the flows only. The Batches are made by pressing `Batch 추가`
# on the page, once on bare /loadings and once from a step's own link,
# because which entry made a Batch is the whole of what this scene is about.
#
# Usage, after `control-fab start --build` and commission-scene.sh:
#   .claude/skills/verify-fab-dashboard/fixtures/u296-two-flow-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
GDS="$DIR/gds"
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }

say "a second designer, approved by the operator"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자2\",\"displayNameEn\":\"Designer2\",\"username\":\"designer_u296\",\"email\":\"designer.u296@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
designer=$("$CF" sql "SELECT id FROM users WHERE username = 'designer_u296';")
"$CF" account-login admin_u10 'AdminPass_123' >/dev/null
"$CF" api POST "/api/beta/admin/accounts/$designer/command" '{"type":"approve"}' >/dev/null

say "one layout, uploaded by that designer"
"$CF" login >/dev/null
"$CF" account-login designer_u296 "$DESIGN_PW" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/fits.gds" - \
  "$EVIDENCE/u296-upload-fits.png" "$JAR" >/dev/null
layout=$("$CF" sql "SELECT MAX(id) FROM layouts WHERE owner_user_id = $designer;")

for name in "플로우 A" "플로우 B"; do
  say "$name, self-run, two exposures of layout $layout"
  flows "{\"type\":\"create_chip\",\"name\":\"$name\",\"layoutId\":$layout,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  chip=$("$CF" sql "SELECT MAX(id) FROM chips WHERE owner_user_id = $designer;")
  flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"ebeam_litho\",\"atPosition\":1}"
  flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"etch\",\"atPosition\":2}"
  flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"ebeam_litho\",\"atPosition\":3}"
  for step in $("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = $chip AND step_type = 'ebeam_litho';"); do
    flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}"
  done
done

say "the designer's e-beam steps"
"$CF" sql "SELECT s.id, c.name, s.position FROM flow_steps s JOIN chips c ON c.id = s.chip_id
            WHERE c.owner_user_id = $designer AND s.step_type = 'ebeam_litho' ORDER BY s.id;"
printf '\nthe designer is logged in. bare way in: %s/loadings\n' "$BASE"

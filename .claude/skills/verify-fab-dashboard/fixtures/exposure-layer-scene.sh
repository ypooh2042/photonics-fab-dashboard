#!/usr/bin/env bash
# The scene the exposure-layer recipe drives, built entirely through the real
# HTTP surface: signup, approve, the operator grant, two e-beam windows, the
# three-layer layout, and one commissioned chip per thing to prove. Nothing here
# writes a row directly except seed-admin, which is scaffolding because
# ./admin_account is interactive.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration, so a rebuild to pick up a
# code change takes the whole scene with it.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/exposure-layer-scene.sh
#
# Expects FAB_VERIFY_PORT set to whatever the instance was started on, and
# FAB_VERIFY_PLAYWRIGHT, and the GDS fixtures already built by
# make-exposure-layer-gds.py into $DIR/gds. Setting the port is enough;
# harness-paths.sh derives the directory from it.
#
# WHY SIX CHIPS OFF ONE LAYOUT AND ONE MORE FOR THE PHOTOLITHO. They differ only
# in what their exposure step says, which is how many doses it names and which
# layers each dose writes, so every figure the recipe reads is attributable to
# that and to nothing else: same file, same markers, same window.
#
# The pair that matters is chip 3 against chips 2 and 5. Chip 3 writes the small
# layer at 1200 and the large one at 300, and chips 2 and 5 write both layers at
# 300 and at 1200. No single dose over the whole area can reach chip 3's figure,
# which is the whole content of several doses per step.
#
# Chip 7 is the photolitho, which this change leaves alone and which the recipe
# reads before and after for exactly that reason.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"
GDS="$DIR/gds"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }

say "two accounts, the second approved by the first"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u98\",\"email\":\"admin.u98@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u98\",\"email\":\"designer.u98@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u98 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u98 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"set_slot_operator","granted":true}' >/dev/null

say "two e-beam windows, both carrying the requirement set"
# DATES RELATIVE TO TODAY, NOT LITERALS, for the reason commission-scene.sh
# states: listOpenSlots drops a window whose end has passed, so a scene with
# literal dates stops offering any slot with every command still answering 200.
roomy_day="$(date -d '+14 days' +%F)"
tight_day="$(date -d '+15 days' +%F)"

# Slot 1, 180 minutes, so a choice can be widened and narrowed without the
# window's own ceiling getting in the way of the reading.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${roomy_day}\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"operatorMemo\":\"선폭 ±10 nm\",\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
# Slot 2, 30 minutes, which is the shortest window there is and the one a
# hot step dose has to be able to overrun.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${tight_day}\",\"durationMinutes\":30},\"beamCurrentNa\":5,\"operatorMemo\":null,\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null

say "the three-layer layout, uploaded through the real form by the designer"
"$CF" login >/dev/null
"$CF" account-login designer_u98 "$DESIGN_PW" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/three-layers.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/u98-scene-upload.png" "$JAR" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/three-layers-merged.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/u98-scene-upload-merged.png" "$JAR" >/dev/null

# One commissioned chip, one commission, and whatever the caller says the
# exposure writes. The exposure is 일반 노광 unless the caller's params say
# `alignment`, which since 0060 is the step's own answer.
chip_with() {
  local name="$1" layout="$2" params="$3" chip
  flows "{\"type\":\"create_chip\",\"name\":\"$name\",\"layoutId\":$layout,\"ebeamMode\":\"commissioned\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
  flows "{\"type\":\"add_commission\",\"chipId\":$chip,\"atPosition\":1}"
  local exposure
  exposure=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=$chip AND step_type='ebeam_litho';")
  flows "{\"type\":\"set_step\",\"stepId\":$exposure,\"plannedParams\":$params,\"plannedMaterials\":{},\"note\":null}"
  printf '  chip %s · step %s · %s\n' "$chip" "$exposure" "$name"
}

say "six chips off the same file, differing only in what their exposure writes"
# Chip 1 names one dose and no layers, which means every layer the set allows.
# Layer 3 overruns the 15 mm square, so this is the one the extent rule warns
# about.
chip_with "칩 1 전체" 1 '{"exposures":[{"doseUcCm2":300}]}'
# Chip 2 names one dose over the two layers that fit. Same file, and it books.
chip_with "칩 2 선택" 1 '{"exposures":[{"doseUcCm2":300,"layers":[{"layer":1,"datatype":0},{"layer":2,"datatype":0}]}]}'
# Chip 3 is the one this unit exists for: the small layer at 1200 and the large
# one at 300, in ONE step. Its minutes sit between chips 2 and 5 and are reachable
# from neither, which is what makes it the proof rather than an illustration.
chip_with "칩 3 두 도즈" 1 '{"exposures":[{"doseUcCm2":1200,"layers":[{"layer":1,"datatype":0}]},{"doseUcCm2":300,"layers":[{"layer":2,"datatype":0}]}]}'
# Chip 4 names only the field blocks, on the merged file that actually has them.
chip_with "칩 4 필드블록만" 2 '{"exposures":[{"doseUcCm2":300,"layers":[{"layer":100,"datatype":0}]}]}'
# Chip 5 is chip 3 flattened to its hotter dose, which is what the one-dose shape
# could say and which overruns the 180 minute window.
chip_with "칩 5 뜨거운 한 도즈" 1 '{"exposures":[{"doseUcCm2":1200,"layers":[{"layer":1,"datatype":0},{"layer":2,"datatype":0}]}]}'
# Chip 6 states layers on its first dose and none on its second, so the second
# writes every pattern layer and layer 1 is written at both doses.
chip_with "칩 6 겹친 레이어" 1 '{"exposures":[{"doseUcCm2":1200,"layers":[{"layer":1,"datatype":0}]},{"doseUcCm2":300}]}'

say "one photolitho chip, which this change leaves alone"
# Not a commission: a photolitho step is nobody's slot, so it is added straight
# onto a self-run chip's flow and the recipe reads the card on its pane.
flows "{\"type\":\"create_chip\",\"name\":\"칩 7 포토\",\"layoutId\":1,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
photo_chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
flows "{\"type\":\"add_step\",\"chipId\":$photo_chip,\"stepType\":\"photolitho\",\"atPosition\":1}"
photo_step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=$photo_chip AND step_type='photolitho';")
flows "{\"type\":\"set_step\",\"stepId\":$photo_step,\"plannedParams\":{\"exposureMjCm2\":90,\"exposedLayers\":[{\"layer\":1,\"datatype\":0}],\"developS\":45},\"plannedMaterials\":{},\"note\":null}"
printf '  chip %s · step %s · 포토리소그래피\n' "$photo_chip" "$photo_step"

say "one self-run chip whose exposure is its first step"
# WHY THIS CHIP EXISTS AND IT IS NOT ABOUT THE FEATURE. `drive fields`, `drive
# reach` and `shot` all select a step by clicking its rail row by exact
# accessible name, and `drive.mjs` truncates a computed name at 60 characters, so
# a filled-in exposure's row cannot be clicked at all. A commission's first
# member is its coating, which is the step a fresh load opens. Here the exposure
# is first, so every verb that measures a pane measures this card with nothing
# clicked.
flows "{\"type\":\"create_chip\",\"name\":\"칩 8 직접\",\"layoutId\":1,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
solo_chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
flows "{\"type\":\"add_step\",\"chipId\":$solo_chip,\"stepType\":\"ebeam_litho\",\"atPosition\":1}"
solo_step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=$solo_chip AND step_type='ebeam_litho';")
flows "{\"type\":\"set_step\",\"stepId\":$solo_step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":1200,\"layers\":[{\"layer\":1,\"datatype\":0}]},{\"doseUcCm2\":300,\"layers\":[{\"layer\":2,\"datatype\":0}]}],\"beamCurrentNa\":20,\"developS\":120},\"plannedMaterials\":{},\"note\":null}"
printf '  chip %s · step %s · 전자빔리소그래피가 첫 스텝\n' "$solo_chip" "$solo_step"

say "the layers the analyzer measured, per layout"
"$CF" sql "SELECT l.id, l.original_filename, j.value->>'layer', j.value->>'datatype',
                  ROUND((j.value->>'area_um2') / 1000000.0, 3)
             FROM layouts l, json_each(l.layers_json) j ORDER BY l.id, 3;"

say "the scene"
"$CF" sql "SELECT c.id, c.name, l.original_filename, s.position, s.planned_params
             FROM chips c JOIN layouts l ON l.id = c.layout_id
             JOIN flow_steps s ON s.chip_id = c.id AND s.step_type='ebeam_litho'
            ORDER BY c.id;"
"$CF" sql "SELECT id, step_type, on_date, duration_minutes, requirement_set FROM slots ORDER BY id;"
printf '\nthe designer is logged in. chip 1 is at %s/chips/1\n' "$BASE"

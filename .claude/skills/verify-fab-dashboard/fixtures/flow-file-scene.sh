#!/usr/bin/env bash
# What features/flow-files.md drives: the lists a flow file names things from,
# two layouts that differ by one layer, and a flow whose machine no name picks
# out. Everything after the first admin goes through HTTP.
#
#   보기 표준 세정   a cleaning recipe, whose figures the preview marks as filled in
#   보기 레지스트     a resist with a hard bake, which the editor gives an etch
#   보기 옛 노광      a photo recipe whose resist was made a protectant after it
#   보기 고정 막      a film the list fixes at 77 nm, which no file can empty
#   Twin             at Fab A and at Fab B, beside a machine whose own name is
#                    `Twin · Fab A`, so no spelling picks out the first and a
#                    download cannot say that a step is on it
#   Solo             one name at two places, which the place tells apart
#   겹친 이름         one solution's Korean name and another's English one
#   fits.gds         draws 1/0 and 99/0
#   no-markers.gds   draws 1/0 alone, so a dose on 99/0 is on nothing in it
#
# ONE PERSON, the site admin, because the probe corrects the recipe between the
# check and 공정 플로우 추가, and a plain designer may not.
#
# Usage, after `control-fab start --build` with the GDS fixtures in $DIR/gds,
# once per started instance:
#   .claude/skills/verify-fab-dashboard/fixtures/flow-file-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

PW='FlowFile_123'

say() { printf '\n== %s\n' "$1"; }
post() { "$CF" api POST "$1" "$2" >/dev/null; }
entry() { post /api/beta/admin/catalog "$1"; }
id_of() { "$CF" sql "SELECT id FROM step_catalog_options WHERE catalog_key = '$1' AND label = '$2';"; }
machine() { # machine <name> <institution>
  post /api/beta/equipment \
    "{\"group\":\"etch\",\"name\":\"$1\",\"institution\":\"$2\",\"info\":\"\",\"spec\":[],\"capabilities\":[],\"method\":null,\"directUse\":true,\"sampleSizes\":[],\"substrates\":[],\"etchMaterials\":[]}"
}

say "the site admin"
"$CF" login >/dev/null
post /api/beta/account/signup \
  "{\"displayName\":\"관리자\",\"displayNameEn\":\"Admin\",\"username\":\"admin_ff\",\"email\":\"admin.ff@lab.example\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}"
"$CF" seed-admin admin_ff "$PW" >/dev/null
"$CF" account-login admin_ff "$PW" >/dev/null

say "the lists"
entry '{"catalogKey":"substrate","label":"보기 기판","labelEn":"Example wafer"}'
entry '{"catalogKey":"resist","label":"보기 레지스트","labelEn":"Example resist","details":{"hardBake":"yes","hardBakeC":110,"hardBakeS":60}}'
entry '{"catalogKey":"developer","label":"보기 현상액","labelEn":"Example developer"}'
entry '{"catalogKey":"cleaning_chemistry","label":"보기 용액","labelEn":"Example solution"}'
entry '{"catalogKey":"cleaning_chemistry","label":"겹친 이름","labelEn":"First"}'
entry '{"catalogKey":"cleaning_chemistry","label":"둘째","labelEn":"겹친 이름"}'
entry '{"catalogKey":"film","label":"보기 고정 막","labelEn":"Example fixed film","details":{"fixedThicknessNm":77}}'
solution=$(id_of cleaning_chemistry '보기 용액')
entry "{\"catalogKey\":\"cleaning_recipe\",\"label\":\"보기 표준 세정\",\"labelEn\":\"Example clean\",\"details\":{\"stages\":[{\"cleaning_chemistry\":{\"kind\":\"listed\",\"optionId\":$solution},\"temperatureC\":80,\"durationMin\":10}]}}"
entry '{"catalogKey":"resist","label":"보기 옛 레지스트","labelEn":"Example old resist"}'
old=$(id_of resist '보기 옛 레지스트')
entry "{\"catalogKey\":\"photo_recipe\",\"label\":\"보기 옛 노광\",\"labelEn\":\"Example old exposure\",\"details\":{\"resist\":{\"kind\":\"listed\",\"optionId\":$old},\"developS\":60}}"
version=$("$CF" catalog-version "$old")
"$CF" api PATCH "/api/beta/admin/catalog/$old" \
  "{\"version\":\"$version\",\"label\":\"보기 옛 레지스트\",\"labelEn\":\"Example old resist\",\"details\":{\"coatClass\":\"protectant\"}}" >/dev/null
machine Twin "Fab A"
machine Twin "Fab B"
machine "Twin · Fab A" "Fab C"
machine Solo "Fab A"
machine Solo "Fab B"

say "two layouts"
for name in fits no-markers; do
  "$CF" drive upload "$BASE/layouts" file "$DIR/gds/$name.gds" "레이아웃 · 올리기" \
    "$EVIDENCE/flow-file-upload-$name.png" "$JAR" >/dev/null
done

say "a flow on a machine that no name picks out"
post /api/beta/flows '{"type":"create_chip","name":"쌍둥이 장비","layoutId":null,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"보기 기판 B"}}'
chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
post /api/beta/flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"etch\",\"atPosition\":1}"
step=$("$CF" sql "SELECT MAX(id) FROM flow_steps WHERE chip_id = $chip;")
twin=$("$CF" sql "SELECT MIN(id) FROM equipment WHERE name = 'Twin' AND institution = 'Fab A';")
post /api/beta/flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{},\"plannedMaterials\":{},\"note\":null,\"equipmentId\":$twin}"

"$CF" sql "SELECT id, original_filename, analysis_state FROM layouts;"
"$CF" sql "SELECT s.id, s.chip_id, e.name FROM flow_steps s JOIN equipment e ON e.id = s.equipment_id;"

#!/usr/bin/env bash
# The scene the booking recipe drives, built entirely through the real HTTP
# surface: signup, approve, the operator grant, open a slot, upload a layout,
# create a chip, add a step. Nothing here writes a row directly except
# seed-admin, which is scaffolding because ./admin_account is interactive.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration, so a rebuild to pick up a
# code change takes the whole scene with it.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/booking-scene.sh
#
# Expects FAB_VERIFY_PORT set to whatever the instance was started on, and
# FAB_VERIFY_PLAYWRIGHT, and the GDS fixtures already built by
# make-booking-gds.py into $DIR/gds, built with the ANALYZER'S OWN python
# because the default python3 has no klayout:
#   services/gds-analyzer/venv/bin/python \
#     .claude/skills/verify-fab-dashboard/fixtures/make-booking-gds.py "$FAB_VERIFY_DIR/gds"
# Setting the port is enough; harness-paths.sh derives the directory from it.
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
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u6\",\"email\":\"admin.u6@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u6\",\"email\":\"designer.u6@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u6 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u6 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"set_slot_operator","granted":true}' >/dev/null

say "three slots: one roomy, one too short for a single exposure to spare, one CVD"
# DATES RELATIVE TO TODAY, NOT LITERALS. listOpenSlots drops a window whose end
# has passed and a date before the lab's today, so a scene carrying literal
# dates stops offering any slot the day they go by, with every command still
# answering 200 and every panel simply empty. Two weeks out, which is further
# than any zone disagreement between this shell and LAB_TIME_ZONE.
roomy_day="$(date -d '+14 days' +%F)"
tight_day="$(date -d '+15 days' +%F)"
cvd_day="$(date -d '+16 days' +%F)"

# A 180 minute window, so several exposures fit and the band can cover a run.
# 0013 moved the schedule into its own object and replaced the end instant with
# the length the operator types; 0023 then dropped the separate budget, so the
# length is the whole of what a designer can book. 장비 이름 went with its
# column and 운영자 보장 내용 is now operatorMemo.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${roomy_day}\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"operatorMemo\":\"선폭 ±10 nm\",\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
# A 30 minute window against a 21 minute exposure, so the first booking fits
# and the second is refused with both numbers on screen. 30 is the shortest
# window there is: a slot's one number is its length, and a length is a whole
# number of half hours.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${tight_day}\",\"durationMinutes\":30},\"beamCurrentNa\":5,\"operatorMemo\":null,\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
# A date slot, which rations nothing. Until 0013 this was a CVD window with no
# cost model and the gate refused it as not_priced; now a booking into it
# reserves no minutes and the verdict clears with a place in that day's run.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"cvd\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$cvd_day\"},\"beamCurrentNa\":null,\"operatorMemo\":null,\"requirementSet\":null}" >/dev/null

say "six layouts, uploaded through the real form by the designer"
"$CF" login >/dev/null
"$CF" account-login designer_u6 "$DESIGN_PW" >/dev/null
for name in fits too-wide off-centre no-markers markers-inside breaks-everything; do
  "$CF" drive upload "$BASE/layouts" file "$GDS/$name.gds" "레이아웃 · 올리기" \
    "$EVIDENCE/scene-upload-$name.png" "$JAR" >/dev/null
  printf '  uploaded %s\n' "$name.gds"
done

say "chip A, a flow long enough to show two bands with a gap between them"
# ebeamMode is required from 0010 and has no default: the surface asks the
# designer outright rather than guessing from whether a layout is attached.
# Every chip here is commissioned, because an e-beam window takes a commission.
flows '{"type":"create_chip","name":"칩 A 도파로","layoutId":1,"ebeamMode":"commissioned","substrate":{"kind":"typed","text":"SiN300"}}'
position=1
for type in chip_prep cleaning resist_coating ebeam_litho ebeam_litho etch ebeam_litho ebeam_litho ebeam_litho; do
  flows "{\"type\":\"add_step\",\"chipId\":1,\"stepType\":\"$type\",\"atPosition\":$position}"
  position=$((position + 1))
done
# Steps 4, 5, 7 and 9 carry a dose. Step 8 deliberately does not, which is the
# state U4 allows and this unit has to refuse a booking for.
for step in $("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=1 AND position IN (4,5,7,9) ORDER BY position;"); do
  flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}],\"beamCurrentNa\":5},\"plannedMaterials\":{},\"note\":null}"
done

say "one chip per broken layout, plus one with no layout at all"
chip=2
for pair in "칩 B 넓음:2" "칩 C 치우침:3" "칩 D 마커없음:4" "칩 E 마커안쪽:5" "칩 F 전부위반:6"; do
  flows "{\"type\":\"create_chip\",\"name\":\"${pair%%:*}\",\"layoutId\":${pair##*:},\"ebeamMode\":\"commissioned\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"ebeam_litho\",\"atPosition\":1}"
  step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=$chip;")
  flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}"
  chip=$((chip + 1))
done
flows '{"type":"create_chip","name":"칩 G 레이아웃없음","layoutId":null,"ebeamMode":"commissioned","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_step","chipId":7,"stepType":"ebeam_litho","atPosition":1}'
step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=7;")
flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}"

say "the scene"
"$CF" sql "SELECT c.id, c.name, COALESCE(l.original_filename,'(레이아웃 없음)'), COUNT(s.id)
             FROM chips c LEFT JOIN layouts l ON l.id = c.layout_id
             LEFT JOIN flow_steps s ON s.chip_id = c.id GROUP BY c.id ORDER BY c.id;"
# Both schedule shapes in one read, so a run can see at a glance which rows are
# windows with a length and which is a bare date.
"$CF" sql "SELECT id, step_type,
                  on_date, COALESCE(duration_minutes,'-'),
                  COALESCE(on_date,'-'), COALESCE(requirement_set,'-')
             FROM slots ORDER BY id;"
printf '\nthe designer is logged in. chip A is at %s/chips/1\n' "$BASE"

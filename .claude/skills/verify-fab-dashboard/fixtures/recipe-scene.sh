#!/usr/bin/env bash
# The scene units 41 and 42 drive: one designer, the three kinds of slot, and a
# chip per case, every one of them built through the real HTTP surface.
#
# EVERY CHIP HERE STARTS WITH AN EMPTY FLOW, EXCEPT THE LAST. The generator is
# offered on an empty flow and refused on any other, so a scene that pre-filled
# these chips would have nothing to press. The last chip has one step for exactly
# that refusal.
#
# No layout and no GDS. A chip needs none, nothing in these two units reads one,
# and a scene that uploaded one would need make-booking-gds.py and the analyzer's
# venv to build a fixture neither unit looks at. features/bookings.md owns the
# cases that do.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/recipe-scene.sh
#
# Expects FAB_VERIFY_PORT set to whatever the instance was started on, and
# FAB_VERIFY_PLAYWRIGHT. Setting the port is enough; harness-paths.sh derives the
# directory from it.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }
chip() { flows "{\"type\":\"create_chip\",\"name\":\"$1\",\"layoutId\":null,\"ebeamMode\":\"$2\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"; }

say "two accounts, the second approved by the first"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u41\",\"email\":\"admin.u41@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u41\",\"email\":\"designer.u41@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u41 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u41 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"set_slot_operator","granted":true}' >/dev/null

say "three slots, one of each kind the lab opens"
# Dates relative to today, for the reason commission-scene.sh gives: a window
# whose end has passed is dropped from the offered list with every command still
# answering 200 and every panel simply empty.
ebeam_day="$(date -d '+14 days' +%F)"
cvd_day="$(date -d '+16 days' +%F)"
dicing_day="$(date -d '+17 days' +%F)"
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${ebeam_day}\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"operatorMemo\":\"선폭 ±10 nm, 측벽 85도 이상\",\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"cvd\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$cvd_day\"},\"beamCurrentNa\":null,\"operatorMemo\":\"두께 ±5 %\",\"requirementSet\":null}" >/dev/null
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"dicing\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$dicing_day\"},\"beamCurrentNa\":null,\"operatorMemo\":null,\"requirementSet\":null}" >/dev/null

say "the designer's chips, one per case"
"$CF" login >/dev/null
"$CF" account-login designer_u41 "$DESIGN_PW" >/dev/null

# 1 and 2 are unit 42's pair: the same press in the add tray, the two answers.
chip "칩 1 의뢰 빈 공정" commissioned
chip "칩 2 직접 빈 공정" self_run
# 3 to 6 are unit 41's four answer combinations, driven through the page.
chip "칩 3 추천 기본" self_run
chip "칩 4 추천 2회" self_run
chip "칩 5 추천 금속" self_run
chip "칩 6 의뢰 3회 금속" commissioned
# 7 is the refusal: a flow with a step in it is not a flow to lay a recipe over.
chip "칩 7 이미 시작함" self_run
flows '{"type":"add_step","chipId":7,"stepType":"cmp","atPosition":1}'

say "the scene"
"$CF" sql "SELECT c.id, c.name, c.ebeam_mode, COUNT(s.id)
             FROM chips c LEFT JOIN flow_steps s ON s.chip_id = c.id
             GROUP BY c.id ORDER BY c.id;"
"$CF" sql "SELECT id, step_type, on_date, COALESCE(requirement_set,'-') FROM slots ORDER BY id;"
printf '\nthe designer is logged in. chip 1 is at %s/chips/1\n' "$BASE"

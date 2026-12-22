#!/usr/bin/env bash
# The scene autosave-probe.mjs asks for, which is a flow on chip 1 holding one
# step per way an edit can be too incomplete to store.
#
# Every other scene here builds a flow for a different question and leaves out
# at least one of these four, so reproducing an autosave refusal meant hand
# typing four commands every time. The four steps are in the order the server
# refuses them:
#
#   1 레지스트 도포  a spin stage, whose rpm and seconds are both required
#                    inside the entry. The one the detail pane already names.
#   2 전자빔리소그래피 an exposure layer, whose layer and datatype are required
#                    inside the entry and whose dose is not.
#   3 금속 증착      a layer, which must name a metal.
#   4 표면 세정      a material box, which 기타(직접입력) can leave blank.
#
# Steps 5 and 6 are not among the four. The etch is the one step type whose
# `durationS` box autosave-probe.mjs's `digits` and `race` scenes type into, and
# the dicing is what its `refused` scene books from inside the page before
# typing at it. The dicing is the bookable one and the e-beam is not: a self-run
# chip's exposure is refused with `commission_required`, measured, so booking
# this flow's step 2 answers 409 before the step is ever frozen. A dicing date
# slot rations nothing and takes the booking.
#
# Self-run and not commissioned, so the exposure is one loose step rather than a
# body of three: this scene is about one step's boxes and a commission would put
# a booking panel and two siblings in front of them.
#
# One metal and one cleaning solution in the catalogs, because a layer that
# cannot name a listed metal cannot be driven into the complete state the fix
# has to be measured against.
#
# Re-runnable: `control-fab start` rebuilds the database from the baseline plus
# every migration, so this always runs against an empty one.
#
# Usage, after `control-fab start --build`:
#   FAB_VERIFY_PORT=8117 .claude/skills/verify-fab-dashboard/fixtures/autosave-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }

say "two accounts, the second approved by the first"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_a\",\"email\":\"admin.a@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_a\",\"email\":\"designer.a@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_a "$ADMIN_PW" >/dev/null
"$CF" account-login admin_a "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"set_slot_operator","granted":true}' >/dev/null

# NO `"type":"add"` HERE. `newCatalogOptionSchema` is a `strictObject` and has no
# such member, so the route answered 400, `set -e` stopped the scene on its
# first catalog write, and nobody could run this file at all. Measured by unit
# 165, which wrote its own scene rather than use this one.
say "one metal and one cleaning solution, so a complete answer is reachable"
"$CF" api POST /api/beta/admin/catalog '{"catalogKey":"metal","label":"Cr","labelEn":"Cr","details":null}' >/dev/null
"$CF" api POST /api/beta/admin/catalog '{"catalogKey":"cleaning_chemistry","label":"아세톤","labelEn":"Acetone","details":null}' >/dev/null

say "one open dicing date, for the refusal the page cannot order around"
# Dated forward, for the reason commission-scene.sh gives: a window whose end
# has passed is dropped from the offered list with every command still
# answering 200 and every panel simply empty.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"dicing\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$(date -d '+17 days' +%F)\"},\"beamCurrentNa\":null,\"operatorMemo\":null,\"requirementSet\":null}" >/dev/null

say "the designer's chip, one step per refusal"
"$CF" account-login designer_a "$DESIGN_PW" >/dev/null
flows '{"type":"create_chip","name":"자동저장 확인용 칩","layoutId":null,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_step","chipId":1,"stepType":"resist_coating","atPosition":1}'
flows '{"type":"add_step","chipId":1,"stepType":"ebeam_litho","atPosition":2}'
flows '{"type":"add_step","chipId":1,"stepType":"metal_deposition","atPosition":3}'
flows '{"type":"add_step","chipId":1,"stepType":"cleaning","atPosition":4}'
flows '{"type":"add_step","chipId":1,"stepType":"etch","atPosition":5}'
flows '{"type":"add_step","chipId":1,"stepType":"dicing","atPosition":6}'

say "the flow, as the rail names its rows"
"$CF" sql "SELECT position, step_type, planned_params FROM flow_steps WHERE chip_id=1 ORDER BY position;"
say "the slot, and the step the refused scene books into it"
"$CF" sql "SELECT id, step_type FROM slots;"
"$CF" sql "SELECT id, position, step_type FROM flow_steps WHERE chip_id=1 AND step_type='dicing';"

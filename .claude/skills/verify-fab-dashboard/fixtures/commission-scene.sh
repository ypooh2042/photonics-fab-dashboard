#!/usr/bin/env bash
# THE DOSE IS NESTED IN `exposures` AND USED TO BE A BARE KEY. A unit gave one
# e-beam step several doses, each owning its own layers, and the write schema
# moved with it. A bare `doseUcCm2` is now an unknown key: zod strips it, the
# route answers 200, this file pipes the body to /dev/null, and the step ends up
# with `planned_params = {}`. The booking half of this scene then dies on
# `dose_missing` with nothing having reported a failure. Measured by the unit
# 148 verification run, which hit the dead end and traced it.
# The scene the commission recipe drives, built entirely through the real HTTP
# surface: signup, approve, the operator grant, open three slots, upload a
# layout, and create the two chips the unit is about. Nothing here writes a row
# directly except seed-admin, which is scaffolding because ./admin_account is
# interactive.
#
# THE TWO CHIPS ARE THE POINT. Both own the same kind of GDS and both have one.
# One says the facility runs its electron beam and one says the designer does.
# Before 0010 the surface could not tell them apart, because it read the GDS as
# the answer.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/commission-scene.sh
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
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u10\",\"email\":\"admin.u10@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u10\",\"email\":\"designer.u10@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u10 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"set_slot_operator","granted":true}' >/dev/null

say "three slots, one of each kind the lab opens"
# DATES RELATIVE TO TODAY, NOT LITERALS. listOpenSlots drops a window whose end
# has passed and a date before the lab's today, so a scene carrying literal
# dates stops offering any slot the day they go by, with every command still
# answering 200 and every panel simply empty. Two weeks out, which is further
# than any zone disagreement between this shell and LAB_TIME_ZONE.
ebeam_day="$(date -d '+14 days' +%F)"
cvd_day="$(date -d '+16 days' +%F)"
dicing_day="$(date -d '+17 days' +%F)"

# The e-beam window, which from this unit on takes a commission and nothing
# else. 0013 moved the schedule into its own object and replaced the end instant
# with the length the operator types, and 0023 dropped the budget that sat
# beside it, so this is a start on the half-hour grid and a 180 minute length
# that is the whole of what a designer can book. 장비 이름 is gone with the
# column, and 운영자 보장 내용 is now operatorMemo, a note to whoever
# commissions in.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${ebeam_day}\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"operatorMemo\":\"선폭 ±10 nm, 측벽 85도 이상\",\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
# The two that stay open to every chip, commissioned or not. This is the rule
# that was got backwards once while the unit was specified.
#
# From 0013 each is a date and the whole of it: no start and no length, so the
# slot rations nothing, a booking into one reserves no minutes,
# and the verdict clears with a place in that day's run rather than with a
# price. That is what retired the not_priced refusal.
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"cvd\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$cvd_day\"},\"beamCurrentNa\":null,\"operatorMemo\":\"두께 ±5 %\",\"requirementSet\":null}" >/dev/null
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"dicing\",\"schedule\":{\"kind\":\"unrationed\",\"onDate\":\"$dicing_day\"},\"beamCurrentNa\":null,\"operatorMemo\":null,\"requirementSet\":null}" >/dev/null

say "one good layout, uploaded through the real form by the designer"
"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/fits.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/scene-upload-fits.png" "$JAR" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/breaks-everything.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/scene-upload-breaks.png" "$JAR" >/dev/null

# A TYPED SUBSTRATE, BECAUSE A LISTED ONE WOULD BE A PREREQUISITE. 0046 moved
# what the chip is made of onto the chip row and `flowCommandSchema`'s
# `create_chip` arm takes it with no default, so every scene that creates a chip
# names one from this unit on. `offersTypedChoice("substrate")` is true, and a
# freshly built verification database publishes no substrate at all, so the
# listed arm would make every scene depend on a catalog publish that only
# catalog-scene.sh performs. Measured by the fix that found this: before the
# substrate was sent, `create_chip` answered 400 and `api` exited 0, so the whole
# scene carried on and every later command worked on a chip that was never
# created.
say "chip 1, commissioned, with the designer's own lab work in front of it"
flows '{"type":"create_chip","name":"칩 1 의뢰","layoutId":1,"ebeamMode":"commissioned","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_step","chipId":1,"stepType":"chip_prep","atPosition":1}'
flows '{"type":"add_step","chipId":1,"stepType":"cleaning","atPosition":2}'
flows '{"type":"add_commission","chipId":1,"atPosition":3}'
flows '{"type":"add_step","chipId":1,"stepType":"cvd","atPosition":4}'
# The dose on the exposure member, which is what prices the whole body, and
# whether it is aligned, which since 0060 is the exposure step's own answer and
# not the commission's. Aligned here with two marks and plain on chip 3, so the
# scene offers one of each and a reader of the listing sees the breakdown rather
# than one kind twice.
exposure=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=1 AND step_type='ebeam_litho';")
flows "{\"type\":\"set_step\",\"stepId\":$exposure,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}],\"alignment\":\"aligned\",\"alignMarks\":{\"P\":{\"xUm\":-8000,\"yUm\":5000},\"Q\":{\"xUm\":8000,\"yUm\":5000}}},\"plannedMaterials\":{},\"note\":null}"

say "chip 2, self-run, same kind of GDS, same e-beam steps, loose"
flows '{"type":"create_chip","name":"칩 2 직접","layoutId":1,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_step","chipId":2,"stepType":"resist_coating","atPosition":1}'
flows '{"type":"add_step","chipId":2,"stepType":"ebeam_litho","atPosition":2}'
flows '{"type":"add_step","chipId":2,"stepType":"etch","atPosition":3}'
flows '{"type":"add_step","chipId":2,"stepType":"cvd","atPosition":4}'
flows '{"type":"add_step","chipId":2,"stepType":"dicing","atPosition":5}'
loose=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=2 AND step_type='ebeam_litho';")
flows "{\"type\":\"set_step\",\"stepId\":$loose,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}"

say "chip 3, commissioned on a layout that breaks every requirement"
flows '{"type":"create_chip","name":"칩 3 전부위반","layoutId":2,"ebeamMode":"commissioned","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_commission","chipId":3,"atPosition":1}'
broken=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id=3 AND step_type='ebeam_litho';")
flows "{\"type\":\"set_step\",\"stepId\":$broken,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}"

say "the scene"
"$CF" sql "SELECT c.id, c.name, c.ebeam_mode, COALESCE(l.original_filename,'(레이아웃 없음)'), COUNT(s.id)
             FROM chips c LEFT JOIN layouts l ON l.id = c.layout_id
             LEFT JOIN flow_steps s ON s.chip_id = c.id GROUP BY c.id ORDER BY c.id;"
"$CF" sql "SELECT c.id, s.position, s.step_type, COALESCE(s.commission_id,'-')
             FROM chips c JOIN flow_steps s ON s.chip_id = c.id ORDER BY c.id, s.position;"
# Both schedule shapes in one read, so a run can see at a glance that the e-beam
# row is a window and the other two are bare dates.
"$CF" sql "SELECT id, step_type,
                  on_date, COALESCE(duration_minutes,'-'),
                  COALESCE(on_date,'-'), COALESCE(operator_memo,'-'), COALESCE(requirement_set,'-')
             FROM slots ORDER BY id;"
printf '\nthe designer is logged in. the commissioned chip is at %s/chips/1\n' "$BASE"

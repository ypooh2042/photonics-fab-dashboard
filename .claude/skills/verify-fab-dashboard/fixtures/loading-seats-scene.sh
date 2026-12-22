#!/usr/bin/env bash
# The scene `features/loading-seats.md` and `features/slot-deferral.md` drive,
# on top of commission-scene.sh, built entirely through the real HTTP surface.
#
# ONE SCENE FOR BOTH FILES, because they need the same thing: commissioned
# bodies that can actually be booked. A body cannot be until its exposure
# carries a dose, which is the one figure a window prices, which is why pick()
# below writes one onto every body this scene makes. Until 0029 the same need
# was met by publishing a condition per member, and preset-scene.sh ran first.
#
# THE SEAT WINDOW IS 180 MINUTES AND CARRIES A REQUIREMENT SET. Both are
# load-bearing and neither is decoration. The length is so that time is never
# the ceiling that refuses: fits.gds at this scene's condition costs 17 minutes,
# so 180 holds ten by time and four by seats, and a seat refusal in a window
# that was also out of minutes would be a refusal nobody could attribute. The
# set is what excludes the marker layer from the exposed area -- measured
# without it, the same body prices at 37.48 mm2 and 363 minutes instead of
# 1.480 mm2 and 17, and every seat case comes back `over_capacity` instead.
#
# THE DEFERRAL HALF NEEDS PLACED SLOTS, because `다음번 런` is a fact only a
# timetable has. A hand-opened window is one person's single session and has no
# next occurrence at all, so this runs the placer. `--db` every time, for the
# reason scripts/place-slots.ts gives: its default is the live database.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration and takes every scene with it.
#
# Usage, after `control-fab start --build`:
#   services/gds-analyzer/venv/bin/python .claude/skills/verify-fab-dashboard/fixtures/make-booking-gds.py "$FAB_VERIFY_DIR/gds"
#   .claude/skills/verify-fab-dashboard/fixtures/commission-scene.sh
#   .claude/skills/verify-fab-dashboard/fixtures/loading-seats-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
REPO="$(cd "$HERE/../../../.." && pwd)"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }

# The dose that makes a body bookable, written onto its exposure member.
#
# This was one set_commission_presets naming three published conditions until
# 0029 withdrew that library. The dose is the only figure a window prices, so
# the exposure is the only member that needs one, and 240 is what the condition
# this scene used to apply carried.
#
# THE DOSE IS NESTED IN `exposures` AND USED TO BE A BARE KEY HERE, which is the
# same move `commission-scene.sh` records at its head. A step holds up to eight
# doses, each owning its own layers, and the write schema went with them:
# `ebeam_litho.params` has no top-level `doseUcCm2` and the route refuses an
# unknown key. So this line posted 240, took a 400, and left the step at
# `planned_params = {}` -- and every booking into this scene's window then failed
# on `dose_missing` with the table of dose cells printing empty and the run
# carrying on. `cmd_api` now exits non-zero on a 4xx, so the silence is gone too.
#
# THE KIND IS ON THE EXPOSURE MEMBER SINCE 0060, so this is also where a body
# becomes 정렬 노광: `alignment` and the two marks an aligned step needs. A
# set_step replaces the whole parameter bag, so a body called without `aligned`
# here is 일반 노광, which is the default.
pick() {
  local exposure kind=""
  exposure=$("$CF" sql "SELECT id FROM flow_steps WHERE commission_id = $1 AND step_type = 'ebeam_litho';")
  if [ "${2:-plain}" = aligned ]; then
    kind=',"alignment":"aligned","alignMarks":{"P":{"xUm":-8000,"yUm":5000},"Q":{"xUm":8000,"yUm":5000}}'
  fi
  flows "{\"type\":\"set_step\",\"stepId\":$exposure,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":240}],\"beamCurrentNa\":2,\"developS\":60$kind},\"plannedMaterials\":{},\"note\":null}"
}

# A commissioned chip on the layout that satisfies kanc_ebeam_v1, with its body
# asking for one kind of exposure and every member naming a condition.
body() {
  flows "{\"type\":\"create_chip\",\"name\":\"$1\",\"layoutId\":1,\"ebeamMode\":\"commissioned\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  local chip
  chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
  flows "{\"type\":\"add_commission\",\"chipId\":$chip,\"atPosition\":1}"
  pick "$("$CF" sql "SELECT MAX(id) FROM commissions;")" "$2"
}

say "a hand-opened window with one loading, which is what the seat ceilings are read off"
"$CF" login >/dev/null
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
seat_day="$(date -d '+21 days' +%F)"
"$CF" api POST /api/beta/slots "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"${seat_day}\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"ebeamLoadingCount\":1,\"operatorMemo\":\"로딩 1회\",\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
seat_slot=$("$CF" sql "SELECT MAX(id) FROM slots;")

say "the lab's standing runs, so the deferral has somewhere to move work to"
( cd "$REPO" && npm run --silent slots:place -- --db "$DIR/data/fab_dashboard.sqlite" >/dev/null )
"$CF" sql "SELECT id, placed_for_date, duration_minutes, beam_current_na, ebeam_loading_count
             FROM slots WHERE placed_by_timetable = 'ebeam_window' ORDER BY placed_for_date LIMIT 3;"

say "chip 1's own body gets its conditions, and five more bodies join it"
"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null
# Chip 1's body is the aligned one commission-scene.sh made.
pick 1 aligned
# Four for the seat ceilings: two aligned fill the restricted seats, two plain
# fill the rest, and the fifth aligned body is the one with nowhere to sit.
body "칩 4 정렬" aligned
body "칩 5 정렬" aligned
body "칩 6 일반" plain
body "칩 7 일반" plain
# One left deliberately unbooked and unused by the seat half, so a run always
# has a body in hand to read a refusal with.
body "칩 8 정렬" aligned

# THE DOSE IS READ OUT OF `exposures` TOO, AND THIS LINE WAS THE OTHER HALF OF
# THE SILENCE. It read a top-level `$.doseUcCm2`, so once the write schema nested
# the dose this column printed empty for every body -- which is what a run sees
# when the post above has failed, and is therefore indistinguishable from the
# defect. With the post fixed and this left alone it still printed empty, so a
# reader would have concluded the fix had not worked.
say "every body, its kind, and the dose its exposure carries"
"$CF" sql "SELECT m.id, c.name,
                  (SELECT COALESCE(json_extract(s.planned_params, '\$.alignment'), 'plain') FROM flow_steps s
                    WHERE s.commission_id = m.id AND s.step_type = 'ebeam_litho'),
                  (SELECT json_extract(s.planned_params, '\$.exposures[0].doseUcCm2') FROM flow_steps s
                    WHERE s.commission_id = m.id AND s.step_type = 'ebeam_litho')
             FROM commissions m JOIN chips c ON c.id = m.chip_id ORDER BY m.id;"

printf '\nthe one-loading window is slot %s\n' "$seat_slot"
printf 'the designer is logged in; the spare aligned body is on the last chip above\n'

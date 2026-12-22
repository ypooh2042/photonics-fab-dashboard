#!/usr/bin/env bash
# Six open e-beam windows in one designer's picker, every arm of the intake
# question represented, built on top of commission-scene.sh.
#
# The commission scene opens one window, which cannot show a full row beside an
# open one. So this scene opens five more and spends four of them.
#
# THE SUBJECT IS CHIP 1'S SECOND BODY. A chip whose commission is booked shows
# the standing guarantee and no picker at all, so chip 1 carries two bodies: the
# first committed into the held window, the second left open for a run to drive.
#
# Usage, after commission-scene.sh:
#   .claude/skills/verify-fab-dashboard/fixtures/slot-picker-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }
book() { "$CF" api POST /api/beta/bookings "$1" >/dev/null; }

say "the admin names two people on the column, so a row can show a 담당자"
"$CF" login >/dev/null
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
# ebeam_litho holds `owners: several`, which is what lets both accounts be named
# and what lets two rows in the picker differ by who is on them.
"$CF" api POST /api/beta/admin/accounts/1/command \
  '{"type":"set_equipment_owner","stepType":"ebeam_litho","named":true}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command \
  '{"type":"set_equipment_owner","stepType":"ebeam_litho","named":true}' >/dev/null

# RELATIVE DATES, for the reason commission-scene.sh writes down: listOpenSlots
# drops a window whose end has passed, so literal dates stop offering anything
# the day they go by with every command still answering 200.
day_named="$(date -d '+15 days' +%F)"
day_held="$(date -d '+18 days' +%F)"
day_drained="$(date -d '+19 days' +%F)"
day_seatless="$(date -d '+20 days' +%F)"
day_roomy="$(date -d '+21 days' +%F)"

open_window() {
  "$CF" api POST /api/beta/slots \
    "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"$1\",\"durationMinutes\":$2},\"beamCurrentNa\":$3,\"ebeamLoadingCount\":$4,\"inChargeUserId\":$5,\"operatorMemo\":$6,\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
}

say "five more windows, each one a different thing for a row to say"
open_window "$day_named"  180 20 2 1 '"정렬 마커 확인 후 진행합니다"'
open_window "$day_held"   180 10 2 2 'null'
open_window "$day_seatless" 180 2 1 1 'null'
open_window "$day_roomy"  180 0.5 3 2 '"급한 건은 메일로 먼저 알려주세요"'
# THE WINDOW THIS SCENE DRAINS, AND ITS THREE NUMBERS ARE ALL LOAD-BEARING.
#
# 30 minutes, because a length has to be a multiple of a half hour: the column
# CHECKs it and a 39 minute window answers 400 with every later command still
# succeeding, which is how this scene silently had no drained row at all.
#
# 10 nA, because the estimate is per exposure and scales with the current the
# window states. Measured in this scene: the same body and the same layout cost
# 10 minutes at 10 nA and 39 at 2 nA. So the three bodies below sum to exactly
# this window's length only while its current is the one they were priced at,
# and the arithmetic that makes a row read `남은 가용시간 0 분` is 3 × 10 = 30.
#
# 4 loadings, so the seats are not what refuses it. A drained window and a
# seatless one are two different rows, and a window short of both would prove
# neither.
open_window "$day_drained" 30 10 4 1 'null'

say "the bodies this scene commits, so a window can be full"
# Every body is aligned, the kind with a ceiling of its own: two seats per
# loading against four for the window. That is what makes a one-loading window
# refusable on `seatFit`'s `kind` bound while it still has room for a plain one.
# The dose every body this scene makes carries, which is what makes it
# bookable. One set_commission_presets naming three published conditions until
# 0029 withdrew that library; the dose is the only figure a window prices.
#
# EVERY BODY HERE IS 정렬 노광, which since 0060 is the exposure step's own
# answer: `alignment` and the two marks an aligned step needs ride on the same
# set_step, because a set_step replaces the whole parameter bag.
dose_for() {
  local exposure
  exposure=$("$CF" sql "SELECT id FROM flow_steps WHERE commission_id = $1 AND step_type = 'ebeam_litho';")
  flows "{\"type\":\"set_step\",\"stepId\":$exposure,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":240}],\"beamCurrentNa\":2,\"developS\":60,\"alignment\":\"aligned\",\"alignMarks\":{\"P\":{\"xUm\":-8000,\"yUm\":5000},\"Q\":{\"xUm\":8000,\"yUm\":5000}}},\"plannedMaterials\":{},\"note\":null}"
}

"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null

dose_for 1
# atPosition COUNTS BLOCKS AND NOT STEPS. Chip 1 holds six steps in four blocks,
# because a commission is one block of three, so 7 answers
# `{"atPosition":7,"blocks":4}` and 5 appends. Measured; the 400 is silent
# through this script's `>/dev/null`, and the scene then ran on with chip 1's
# only body booked and no picker anywhere to drive.
flows '{"type":"add_commission","chipId":1,"atPosition":5}'
second=$("$CF" sql "SELECT id FROM commissions WHERE chip_id = 1 ORDER BY id DESC LIMIT 1;")
dose_for "$second"

# Five more chips on the layout that satisfies every requirement, each one body,
# because a window is filled by other people's work and not by the chip under
# test. Two spend the seatless window's seats and three spend the drained
# window's minutes.
for n in 4 5 6 7 8; do
  flows "{\"type\":\"create_chip\",\"name\":\"칩 $n 채우기\",\"layoutId\":1,\"ebeamMode\":\"commissioned\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  flows "{\"type\":\"add_commission\",\"chipId\":$n,\"atPosition\":1}"
  body=$("$CF" sql "SELECT id FROM commissions WHERE chip_id = $n;")
  dose_for "$body"
done

held=$("$CF" sql "SELECT id FROM slots WHERE on_date = '${day_held}';")
seatless=$("$CF" sql "SELECT id FROM slots WHERE on_date = '${day_seatless}';")

say "chip 1's first body into the window this chip will then already be in"
book "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":1},\"slotId\":$held}"

say "two aligned bodies into the one-loading window, which spends both its seats"
for n in 4 5; do
  body=$("$CF" sql "SELECT id FROM commissions WHERE chip_id = $n;")
  book "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":$body},\"slotId\":$seatless}"
done

say "three aligned bodies into the 30 minute window, which spends every minute"
drained=$("$CF" sql "SELECT id FROM slots WHERE on_date = '${day_drained}';")
for n in 6 7 8; do
  body=$("$CF" sql "SELECT id FROM commissions WHERE chip_id = $n;")
  book "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":$body},\"slotId\":$drained}"
done

# THE ASSERTION, because `api` exits 0 on a refusal and every write above is
# piped to /dev/null: a scene whose `open` answered 400 and whose bookings
# answered 409 otherwise prints the same cheerful log as one that worked.
left=$("$CF" sql "SELECT s.duration_minutes - COALESCE(SUM(b.reserved_minutes),0)
                    FROM slots s LEFT JOIN bookings b ON b.slot_id = s.id
                   WHERE s.id = $drained;")
if [ "$left" != "0" ]; then
  printf '\nthe drained window has %s minutes left, not 0; the scene did not build\n' "$left" >&2
  exit 1
fi
seated=$("$CF" sql "SELECT COUNT(*) FROM bookings WHERE slot_id = $seatless;")
if [ "$seated" != "2" ]; then
  printf '\nthe seatless window holds %s bodies, not 2; the scene did not build\n' "$seated" >&2
  exit 1
fi
if [ "$second" = "1" ]; then
  printf '\nchip 1 got no second body, so there is no picker to drive\n' >&2
  exit 1
fi

say "the scene"
"$CF" sql "SELECT s.id, s.on_date, s.step_type,
                  COALESCE(s.duration_minutes,'-') AS len,
                  COALESCE((SELECT SUM(b.reserved_minutes) FROM bookings b WHERE b.slot_id = s.id),0) AS spent,
                  COALESCE(s.ebeam_loading_count,'-') AS loadings,
                  COALESCE(s.beam_current_na,'-') AS current,
                  COALESCE(o.display_name,'(담당자 없음)') AS in_charge,
                  (SELECT COUNT(*) FROM bookings b WHERE b.slot_id = s.id) AS held
             FROM slots s LEFT JOIN users o ON o.id = s.in_charge_user_id
            ORDER BY s.id;"
"$CF" sql "SELECT b.id, b.slot_id, b.commission_id, c.chip_id, b.reserved_minutes
             FROM bookings b LEFT JOIN commissions c ON c.id = b.commission_id
            ORDER BY b.id;"

printf '\nthe designer is logged in. chip 1 carries two bodies; the open one is commission %s\n' "$second"
printf 'chip 1 is at %s/chips/1 and the standalone cvd step is on chip 2 at %s/chips/2\n' "$BASE" "$BASE"

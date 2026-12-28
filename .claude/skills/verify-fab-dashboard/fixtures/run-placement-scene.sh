#!/usr/bin/env bash
# The four standing runs of /slots/timetables, each in a different state, for
# features/standing-runs.md. Everything after the first admin goes through HTTP.
#
#   LP Oxide   placing, none of its slots reserved, so a stop asks and closes all
#   PE Oxide   stopped before it was ever placed, so nothing of it is open
#   칩 다이싱   stopped with two slots left: one reserved, and one whose
#              reservation was withdrawn after the stop, so it is empty and open
#   e-beam     placing, as LP is
#
# The state just after a restart is the page's own and is not stored: press
# `PE Oxide 증착 · 정기 배치 다시 시작` on the page to see it.
#
# THREE PEOPLE, AND THE ADMIN HOLDS NO GRANT, which is the point of the scene. The
# office and the 공정 운영 권한 are independent, and the other scenes give their
# admin both, so neither one's refusal can be seen from there.
#
# Usage, after `control-fab start --build`, once per started instance:
#   .claude/skills/verify-fab-dashboard/fixtures/run-placement-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

PW='RunPlace_123'

say() { printf '\n== %s\n' "$1"; }
post() { "$CF" api POST "$1" "$2" >/dev/null; }
as() { "$CF" login >/dev/null; "$CF" account-login "$1" "$PW" >/dev/null; }
person() { # person <username> <korean name> <english name>
  post /api/beta/account/signup \
    "{\"displayName\":\"$2\",\"displayNameEn\":\"$3\",\"username\":\"$1\",\"email\":\"$1@lab.example\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}"
}
id_of() { "$CF" sql "SELECT id FROM users WHERE username = '$1';"; }
placing() { post /api/beta/slot-timetables/placement "{\"timetable\":\"$1\",\"placing\":$2}"; }

say "an admin without the grant, a manager with it, and a designer"
"$CF" login >/dev/null
person admin_rp 관리자 Admin
person manager_rp 담당자 Manager
person designer_rp 설계자 Designer
"$CF" seed-admin admin_rp "$PW" >/dev/null
as admin_rp
post "/api/beta/admin/accounts/$(id_of manager_rp)/command" '{"type":"approve"}'
post "/api/beta/admin/accounts/$(id_of designer_rp)/command" '{"type":"approve"}'
post "/api/beta/admin/accounts/$(id_of manager_rp)/command" '{"type":"set_slot_operator","granted":true}'

say "PE stopped before anything is placed, then the other three placed"
placing cvd_oxide_pe false
"$CF" api POST /api/beta/slot-placement '{}'

say "the designer reserves into the second and third dicing dates"
as designer_rp
post /api/beta/flows '{"type":"create_chip","name":"칩 1","layoutId":null,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"SiN300"}}'
chip=$("$CF" sql "SELECT MAX(id) FROM chips;")
for offset in 1 2; do
  post /api/beta/flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"dicing\",\"atPosition\":$offset}"
  step=$("$CF" sql "SELECT MAX(id) FROM flow_steps WHERE chip_id = $chip AND step_type = 'dicing';")
  slot=$("$CF" sql "SELECT id FROM slots WHERE placed_by_timetable = 'chip_dicing' ORDER BY on_date LIMIT 1 OFFSET $offset;")
  post /api/beta/bookings "{\"type\":\"book\",\"subject\":{\"kind\":\"step\",\"stepId\":$step},\"slotId\":$slot,\"shownMinutes\":null}"
done

say "dicing stopped, which closes its empty slots, and then one reservation withdrawn"
as admin_rp
"$CF" api POST /api/beta/slot-timetables/placement '{"timetable":"chip_dicing","placing":false}'
as designer_rp
post /api/beta/bookings "{\"type\":\"cancel\",\"bookingId\":$("$CF" sql "SELECT MAX(id) FROM bookings;")}"
as admin_rp

say "each run, whether it is placed, its open slots, its closed ones and the reservations"
"$CF" sql "SELECT t.timetable_key, t.placement_enabled,
                  (SELECT COUNT(*) FROM slots s WHERE s.placed_by_timetable = t.timetable_key AND s.closed_at IS NULL),
                  (SELECT COUNT(*) FROM slots s WHERE s.placed_by_timetable = t.timetable_key AND s.closed_at IS NOT NULL),
                  (SELECT COUNT(*) FROM bookings b JOIN slots s ON s.id = b.slot_id WHERE s.placed_by_timetable = t.timetable_key)
             FROM slot_timetable_schedules t ORDER BY t.timetable_key;"
printf '\nadmin_rp is logged in; every password is %s. %s/slots/timetables\n' "$PW" "$BASE"

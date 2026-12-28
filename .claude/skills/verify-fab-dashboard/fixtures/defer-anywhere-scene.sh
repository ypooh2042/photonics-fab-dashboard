#!/usr/bin/env bash
# Work waiting in one placed e-beam day and one hand-opened oxide day, for
# features/slot-deferral.md. On top of loading-seats-scene.sh, through HTTP.
#
#   the first e-beam day   placed, 20 nA, holding 칩 6 and 칩 4; every later
#                          placed one is empty, so stopping the run closes them
#   the oxide day          opened by the admin, holding 칩 2's deposition, with LP
#                          and PE days behind it, so the page asks which
#
# The two bodies get a chip prep step with a thickness first: a window that states
# a loading count seats nothing whose thickness it does not know.
#
# Usage, once per started instance, after:
#   ~/fab-dashboard/services/gds-analyzer/venv/bin/python <this dir>/make-booking-gds.py "$FAB_VERIFY_DIR/gds"
#   <this dir>/commission-scene.sh && <this dir>/loading-seats-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

post() { "$CF" api POST "$1" "$2" >/dev/null; }
as() { "$CF" login >/dev/null; "$CF" account-login "$1" "$2" >/dev/null; }

source_slot=$("$CF" sql "SELECT id FROM slots WHERE placed_by_timetable = 'ebeam_window' AND closed_at IS NULL ORDER BY on_date LIMIT 1;")
oxide_slot=$("$CF" sql "SELECT id FROM slots WHERE step_type = 'cvd' AND opened_by IS NOT NULL ORDER BY id LIMIT 1;")

as designer_u10 DesignPass_123
for name in "칩 6 일반" "칩 4 정렬"; do
  chip=$("$CF" sql "SELECT id FROM chips WHERE name = '$name';")
  post /api/beta/flows "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"chip_prep\",\"atPosition\":1}"
  prep=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = $chip AND step_type = 'chip_prep';")
  post /api/beta/flows "{\"type\":\"set_step\",\"stepId\":$prep,\"plannedParams\":{\"substrateThicknessUm\":525},\"plannedMaterials\":{},\"note\":null}"
  body=$("$CF" sql "SELECT id FROM commissions WHERE chip_id = $chip;")
  post /api/beta/bookings "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":$body},\"slotId\":$source_slot}"
done
deposition=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = 2 AND step_type = 'cvd';")
post /api/beta/bookings "{\"type\":\"book\",\"subject\":{\"kind\":\"step\",\"stepId\":$deposition},\"slotId\":$oxide_slot,\"shownMinutes\":null}"

"$CF" sql "SELECT b.id, b.slot_id, s.step_type, s.on_date, s.beam_current_na, b.reserved_minutes
             FROM bookings b JOIN slots s ON s.id = b.slot_id ORDER BY b.id;"
printf '\nthe designer is logged in. e-beam: %s/slots/%s  oxide: %s/slots/%s\n' "$BASE" "$source_slot" "$BASE" "$oxide_slot"

#!/usr/bin/env bash
# Unit 253's scene: ONE OPERATOR RUNNING TWO E-BEAM SLOTS, each holding a
# DIFFERENT designer's chip.
#
# A Batch is one day's loading of one cassette, and the commissioned picker
# offered every chip booked into any slot the operator runs. The live database
# cannot show that: measured read-only, two e-beam slots carry bookings and it is
# two steps and one chip across both, so every reading of the wide set and the
# narrow set is the same list. Two runs and two designers is the smallest scene
# where the two answers differ.
#
# Usage, after `control-fab start --build` and commission-scene.sh:
#   .claude/skills/verify-fab-dashboard/fixtures/u253-two-run-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
GDS="$DIR/gds"
ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'
OTHER_PW='OtherPass_123'

say() { printf '\n== %s\n' "$1"; }

# RE-RUNNABLE, which u251's scene needed by measurement and this one needs for
# the same reason: a second run that piles another designer, another run and
# another Batch on top of the first is a scene whose figures have nothing to do
# with the code under test. Everything this scene made is dropped first, and
# `users` is left alone because signup is guarded on the row instead.
say "anything an earlier run of this scene left"
"$CF" login >/dev/null
"$CF" sql "DELETE FROM ebeam_batches;
           DELETE FROM bookings;
           DELETE FROM flow_steps WHERE chip_id IN
             (SELECT id FROM chips WHERE name = '칩 253 타설계자');
           DELETE FROM chips WHERE name = '칩 253 타설계자';
           DELETE FROM slots WHERE step_type = 'ebeam_litho'
             AND id > (SELECT MIN(id) FROM slots WHERE step_type = 'ebeam_litho');"

say "a third account, approved by the operator, so two designers are in play"
if [ -z "$("$CF" sql "SELECT id FROM users WHERE username = 'designer_u253';")" ]; then
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자 253\",\"displayNameEn\":\"Designer 253\",\"username\":\"designer_u253\",\"email\":\"designer.u253@lab.example\",\"password\":\"$OTHER_PW\",\"passwordConfirm\":\"$OTHER_PW\"}" >/dev/null
fi
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
other_id=$("$CF" sql "SELECT id FROM users WHERE username = 'designer_u253';")
"$CF" api POST /api/beta/admin/accounts/"$other_id"/command '{"type":"approve"}' >/dev/null

say "a SECOND e-beam run, a week after the first, opened by the same operator"
later_day=$("$CF" sql "SELECT date(MAX(on_date), '+7 day') FROM slots WHERE step_type = 'ebeam_litho';")
"$CF" api POST /api/beta/slots \
  "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"$later_day\",\"durationMinutes\":180},\"beamCurrentNa\":5,\"operatorMemo\":null,\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null

say "the second designer's own chip, with one exposure on it"
"$CF" account-login designer_u253 "$OTHER_PW" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/fits.gds" - \
  "$EVIDENCE/u253-upload-other.png" "$JAR" >/dev/null
other_layout=$("$CF" sql "SELECT MAX(id) FROM layouts WHERE owner_user_id = $other_id;")
"$CF" api POST /api/beta/flows \
  "{\"type\":\"create_chip\",\"name\":\"칩 253 타설계자\",\"layoutId\":$other_layout,\"ebeamMode\":\"commissioned\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}" >/dev/null
other_chip=$("$CF" sql "SELECT MAX(id) FROM chips WHERE owner_user_id = $other_id;")
"$CF" api POST /api/beta/flows \
  "{\"type\":\"add_commission\",\"chipId\":$other_chip,\"atPosition\":1}" >/dev/null
other_step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = $other_chip AND step_type = 'ebeam_litho';")
"$CF" api POST /api/beta/flows \
  "{\"type\":\"set_step\",\"stepId\":$other_step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}]},\"plannedMaterials\":{},\"note\":null}" >/dev/null

say "each designer books their own exposure into a DIFFERENT run"
first_slot=$("$CF" sql "SELECT MIN(id) FROM slots WHERE step_type = 'ebeam_litho';")
later_slot=$("$CF" sql "SELECT MAX(id) FROM slots WHERE step_type = 'ebeam_litho';")
other_commission=$("$CF" sql "SELECT commission_id FROM flow_steps WHERE id = $other_step;")
"$CF" api POST /api/beta/bookings \
  "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":$other_commission},\"slotId\":$later_slot}" >/dev/null

"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null
first_commission=$("$CF" sql "SELECT commission_id FROM flow_steps WHERE chip_id = 1 AND step_type = 'ebeam_litho';")
"$CF" api POST /api/beta/bookings \
  "{\"type\":\"book\",\"subject\":{\"kind\":\"commission\",\"commissionId\":$first_commission},\"slotId\":$first_slot}" >/dev/null

say "what each run is holding"
"$CF" sql "SELECT b.slot_id, s.on_date, c.id, c.name, c.owner_user_id
             FROM bookings b
             JOIN flow_steps st ON st.commission_id = b.commission_id OR st.id = b.flow_step_id
             JOIN chips c ON c.id = st.chip_id
             JOIN slots s ON s.id = b.slot_id
            WHERE st.step_type = 'ebeam_litho' ORDER BY b.slot_id;"

say "one Batch per run, both the operator's"
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/ebeam-jobs "{\"type\":\"create_loading\",\"slotId\":$first_slot}" >/dev/null
first_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")
"$CF" api POST /api/beta/ebeam-jobs "{\"type\":\"create_loading\",\"slotId\":$later_slot}" >/dev/null
later_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")

"$CF" sql "SELECT id, name, slot_id, flow_step_id, owner_user_id FROM ebeam_batches ORDER BY id;"

printf '\nrun A: slot %s, Batch %s, way in %s/loadings?slot=%s\n' \
  "$first_slot" "$first_batch" "$BASE" "$first_slot"
printf 'run B: slot %s, Batch %s, way in %s/loadings?slot=%s\n' \
  "$later_slot" "$later_batch" "$BASE" "$later_slot"
printf 'the operator is logged in; the jar is %s\n' "$JAR"

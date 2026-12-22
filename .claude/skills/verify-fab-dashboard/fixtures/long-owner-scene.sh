#!/usr/bin/env bash
# Four 담당자 whose display names are long enough to put a picker row's prefix on
# the line boundary at 400px, each running a pair of e-beam windows of one day.
#
# A PAIR AND NOT ONE WINDOW, because a row standing alone states two facts and
# the run then has one separator, between the date and the 담당자, which no name
# length can push onto a second line. A colliding pair climbs to the current, so
# the run reads [날짜 · 담당자 · 전류] and the mark before the current sits at a
# position the name's own width decides.
#
# The four widths bracket the break window. Measured in the row's own font at
# 400: the line runs 46 to 354, a row's 담당자 fact starts at 143.2, and the
# U+00A0 plus the mark costs 6.3px, so a name between 204.5px and 210.8px wide
# leaves the mark no room on the line it belongs to. The Latin run is the ruler:
# one `i` is 3.63px, which is finer than the window.
#
# Usage, after slot-picker-scene.sh:
#   FAB_VERIFY_PORT=8096 u186-long-owner-scene.sh
set -euo pipefail

HERE=${FAB_VERIFY_SKILL:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
CF="$HERE/control-fab"
. "$HERE/harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'
OWNER_PW='OwnerPass_123'
BASE_NAME='전자빔리소그래피공정담당자'

say() { printf '\n== %s\n' "$1"; }

say "four accounts through the real signup route, one per candidate width"
"$CF" login >/dev/null
for k in 3 4 5 6; do
  pad=$(printf 'i%.0s' $(seq 1 "$k"))
  "$CF" api POST /api/beta/account/signup \
    "{\"displayName\":\"${BASE_NAME}${pad}\",\"displayNameEn\":\"Long owner $k\",\"username\":\"owner_w$k\",\"email\":\"owner.w$k@lab.example\",\"password\":\"$OWNER_PW\",\"passwordConfirm\":\"$OWNER_PW\"}" >/dev/null
done

say "the admin approves them and names each on the column"
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null
for k in 3 4 5 6; do
  id=$("$CF" sql "SELECT id FROM users WHERE username = 'owner_w$k';")
  "$CF" api POST "/api/beta/admin/accounts/$id/command" '{"type":"approve"}' >/dev/null
  "$CF" api POST "/api/beta/admin/accounts/$id/command" \
    '{"type":"set_equipment_owner","stepType":"ebeam_litho","named":true}' >/dev/null
done

open_window() {
  "$CF" api POST /api/beta/slots \
    "{\"type\":\"open\",\"stepType\":\"ebeam_litho\",\"schedule\":{\"kind\":\"rationed\",\"onDate\":\"$1\",\"durationMinutes\":180},\"beamCurrentNa\":$2,\"ebeamLoadingCount\":4,\"inChargeUserId\":$3,\"operatorMemo\":null,\"requirementSet\":\"kanc_ebeam_v1\"}" >/dev/null
}

say "a pair of windows per 담당자, one day each, differing only in the current"
offset=30
for k in 3 4 5 6; do
  id=$("$CF" sql "SELECT id FROM users WHERE username = 'owner_w$k';")
  day="$(date -d "+${offset} days" +%F)"
  open_window "$day" 2 "$id"
  open_window "$day" 20 "$id"
  offset=$((offset + 1))
done

say "back to the designer, whose picker this is"
"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null

say "the rows this adds"
"$CF" sql "SELECT s.id, s.on_date, s.beam_current_na, o.display_name
             FROM slots s JOIN users o ON o.id = s.in_charge_user_id
            WHERE o.username LIKE 'owner_w%' ORDER BY s.id;"

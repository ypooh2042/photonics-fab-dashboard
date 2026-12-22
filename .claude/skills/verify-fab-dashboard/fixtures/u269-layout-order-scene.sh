#!/usr/bin/env bash
# One designer holding more layouts than a 1440px shelf shows at once, which is
# the smallest scene where a card can be dragged to a place that starts out of
# view. The last upload is the merged three-layer file, so the exposure dialog's
# marker layer and field block are on the shelf too.
#
# Usage, after `control-fab start --build`, with FAB_VERIFY_PORT set:
#   .claude/skills/verify-fab-dashboard/fixtures/u269-layout-order-scene.sh <gds dir>
#
# <gds dir> holds what make-exposure-layer-gds.py and make-booking-gds.py write.
# Uploads go to the real route with curl rather than through `drive upload`,
# because the form is not what this scene proves and nine browser launches are
# most of a minute. Each upload waits for its analysis, so the shelf is all
# cards and no spinners by the time the scene ends.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
GDS="${1:?the directory make-exposure-layer-gds.py and make-booking-gds.py wrote}"

ADMIN_PW='AdminPass_269'
DESIGN_PW='DesignPass_269'

"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u269\",\"email\":\"admin.u269@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u269\",\"email\":\"designer.u269@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u269 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u269 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"다른 설계자\",\"displayNameEn\":\"Other\",\"username\":\"other_u269\",\"email\":\"other.u269@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" api POST /api/beta/admin/accounts/3/command '{"type":"approve"}' >/dev/null

"$CF" login >/dev/null
"$CF" account-login designer_u269 "$DESIGN_PW" >/dev/null

upload() {
  local source="$1" name="$2"
  curl -sS -b "$JAR" -F "file=@$source;filename=$name" "$BASE/api/beta/layouts" >/dev/null
}

i=0
for source in fits off-centre no-markers markers-inside too-wide fits off-centre no-markers; do
  i=$((i + 1))
  upload "$GDS/$source.gds" "order-$i.gds"
done
upload "$GDS/three-layers-merged.gds" "order-9-merged.gds"

for _ in $(seq 1 120); do
  pending=$("$CF" sql "SELECT COUNT(*) FROM layouts WHERE analysis_state IN ('waiting','analyzing');")
  [ "$pending" = "0" ] && break
  sleep 1
done

"$CF" sql "SELECT id, original_filename, analysis_state FROM layouts ORDER BY id;"

#!/usr/bin/env bash
# The scene the tone-conversion recipe drives, built through the real HTTP
# surface: one approved designer and one three-layer layout of theirs.
#
# It is the smallest scene the conversion can be driven on. The conversion acts
# on a layout and nothing else, so no chip, no slot and no commission is needed,
# and `exposure-layer-scene.sh` builds eight chips this recipe would never read.
#
# Re-runnable, and it has to be: `control-fab start` rebuilds the verification
# database from the baseline plus every migration, so a rebuild to pick up a code
# change takes the whole scene with it.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/tone-convert-scene.sh
#
# Expects FAB_VERIFY_PORT set to whatever the instance was started on, and
# FAB_VERIFY_PLAYWRIGHT, and the GDS fixtures already built by
# make-exposure-layer-gds.py into $DIR/gds. Setting the port is enough;
# harness-paths.sh derives the directory from it.
#
# WHY THE THREE-LAYER FIXTURE AND NOT THE MERGED ONE. The conversion's list hides
# the lab template's two layers, so what the dialog has to be driven against is a
# file drawing several pattern layers of different areas: 1/0 at 1.480 mm², 2/0 at
# 5.920 and 3/0 at 0.820, which come out as three distinguishable rows and three
# distinguishable moats. The merged file adds layer 100's 225 mm² of field
# blocks, and the recipe uploads it as well for the one case that needs a layer
# the list must NOT offer.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"
GDS="$DIR/gds"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }

say "two accounts, the designer approved by the admin"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u204\",\"email\":\"designer.u204@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u204\",\"email\":\"admin.u204@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" seed-admin admin_u204 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u204 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/1/command '{"type":"approve"}' >/dev/null

say "two layouts, uploaded through the real form by the designer"
"$CF" login >/dev/null
"$CF" account-login designer_u204 "$DESIGN_PW" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/three-layers.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/u204-scene-upload.png" "$JAR" >/dev/null
"$CF" drive upload "$BASE/layouts" file "$GDS/three-layers-merged.gds" "레이아웃 · 올리기" \
  "$EVIDENCE/u204-scene-upload-merged.png" "$JAR" >/dev/null

say "the layers the analyzer measured, per layout, and the tone each row carries"
# Every row is NULL here, which is what an upload stores: no reading of a GDS
# says which resist a designer drew it for. A tone appears only on a row the
# conversion wrote.
"$CF" sql "SELECT l.id, l.original_filename, COALESCE(l.tone, '(없음)'),
                  j.value->>'layer' || '/' || (j.value->>'datatype'),
                  ROUND((j.value->>'area_um2') / 1000000.0, 3)
             FROM layouts l, json_each(l.layers_json) j ORDER BY l.id, 4;"

printf '\nthe designer is logged in. the shelf is at %s/layouts\n' "$BASE"

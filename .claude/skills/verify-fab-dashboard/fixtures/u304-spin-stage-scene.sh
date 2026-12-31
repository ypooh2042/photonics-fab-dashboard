#!/usr/bin/env bash
# Three resists, a coating recipe and a chip with one coat step, for the spin
# curve a coat stage's popup draws beside its RPM box.
#
# One resist per answer the popup can give: a photo and a drawn curve, a photo
# alone, and neither. The photo goes up through the same upload route the
# catalog's pen uses, so the popup fetches real stored bytes.
#
# With a second PNG a fourth resist carries it as its photo, for a picture
# whose shape differs from the first: a tall one, say, against a wide one.
#
# Usage, after `control-fab start --build`:
#   FAB_VERIFY_PORT=8205 .claude/skills/verify-fab-dashboard/fixtures/u304-spin-stage-scene.sh <photo.png> [<second.png>]
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

PHOTO="${1:?a PNG to upload as the spin curve photo}"
SECOND="${2:-}"
ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
catalog() { "$CF" api POST /api/beta/admin/catalog "$1" >/dev/null; }
flows() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }
photo() { # photo <entry id> [png]
  local version
  version=$("$CF" catalog-version "$1")
  curl -sf -o /dev/null -b "$JAR" -c "$JAR" -X POST -F "file=@${2:-$PHOTO}" -F "version=$version" "$BASE/api/beta/admin/catalog/$1/image"
}

say "two accounts, the second approved by the first"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_s\",\"email\":\"admin.s@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_s\",\"email\":\"designer.s@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_s "$ADMIN_PW" >/dev/null
"$CF" account-login admin_s "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null

say "three resists: photo and curve, photo alone, neither"
catalog '{"catalogKey":"resist","label":"AZ5214E","labelEn":"AZ5214E","spinCurve":[{"rpm":2000,"thicknessNm":1900},{"rpm":4000,"thicknessNm":1350},{"rpm":6000,"thicknessNm":1100}]}'
catalog '{"catalogKey":"resist","label":"S1813","labelEn":"S1813"}'
catalog '{"catalogKey":"resist","label":"PMMA A4","labelEn":"PMMA A4"}'
photo 1
photo 2

say "a coating recipe whose one stage names the resist with both"
catalog '{"catalogKey":"coating_recipe","label":"표준 도포","labelEn":"Standard coat","details":{"stages":[{"resist":{"kind":"listed","optionId":1},"rpm":4000,"durationS":60}]}}'

if [ -n "$SECOND" ]; then
  say "a fourth resist whose photo is the second PNG"
  catalog '{"catalogKey":"resist","label":"AZ nLOF 2035","labelEn":"AZ nLOF 2035"}'
  photo 5 "$SECOND"
fi

say "the designer's chip, one coat step"
"$CF" account-login designer_s "$DESIGN_PW" >/dev/null
flows '{"type":"create_chip","name":"스핀 커브 확인용 칩","layoutId":null,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"SiN300"}}'
flows '{"type":"add_step","chipId":1,"stepType":"resist_coating","atPosition":1}'

say "the scene"
"$CF" sql "SELECT o.id, o.catalog_key, o.label, o.spin_curve_json IS NOT NULL, quote(f.id) FROM step_catalog_options o LEFT JOIN catalog_files f ON f.option_id = o.id ORDER BY o.id;"
"$CF" sql "SELECT id, position, step_type, planned_params FROM flow_steps WHERE chip_id=1;"

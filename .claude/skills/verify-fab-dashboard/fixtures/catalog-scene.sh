#!/usr/bin/env bash
# The vocabulary an admin publishes, on top of the commission scene.
#
# THE VOCABULARY IS WHAT A STEP'S MATERIALS ARE PICKED FROM, so the lab's
# materials have to exist before any step can name one. A run that picks a
# material against an empty catalog is the refusal this scene exists to be able
# to reproduce.
#
# This was preset-scene.sh until 0029 withdrew the condition library. The half
# that published conditions is gone; the half that publishes the catalog is
# what every recipe naming this scene actually needed, and is all that is left.
#
# Everything here goes through the real HTTP surface as the admin. There is no
# direct write, because publishing a catalog entry is a user path.
#
# Re-runnable only against a fresh instance: the live-label uniqueness index on
# step_catalog_options refuses a second publish under a name already offered.
#
# Usage, after commission-scene.sh:
#   .claude/skills/verify-fab-dashboard/fixtures/catalog-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }
catalog() { "$CF" api POST /api/beta/admin/catalog "$1" >/dev/null; }

say "the process manager signs in"
"$CF" login >/dev/null
"$CF" account-login admin_u10 "$ADMIN_PW" >/dev/null

say "the vocabulary a step will name"
catalog '{"catalogKey":"resist","label":"ZEP520A","labelEn":"ZEP520A","spinCurve":[{"rpm":2000,"thicknessNm":450},{"rpm":4000,"thicknessNm":300}]}'
catalog '{"catalogKey":"resist","label":"PMMA A4","labelEn":"PMMA A4"}'
catalog '{"catalogKey":"developer","label":"ZED-N50","labelEn":"ZED-N50"}'
catalog '{"catalogKey":"etch_chemistry","label":"CHF3/O2","labelEn":"CHF3/O2"}'

say "what the lab now offers"
"$CF" sql "SELECT id, catalog_key, label FROM step_catalog_options ORDER BY catalog_key, id;"

say "the designer signs back in"
"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null
printf '\nthe commissioned chip is at http://127.0.0.1:%s/chips/1\n' "$PORT"

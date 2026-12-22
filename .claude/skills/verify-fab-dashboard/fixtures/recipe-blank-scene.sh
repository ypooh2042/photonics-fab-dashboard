#!/usr/bin/env bash
# One chip holding one cleaning step, and a published cleaning recipe to pick
# into it. The smallest scene a recipe box can be driven on.
#
# THE CLEANING STEP IS THE SMALLEST OF THE SIX, which is why it is this one.
# `cleaning_recipe` publishes exactly one field, `stages`, so the step owns one
# slot and the three states a recipe box can be in are reachable in two gestures
# rather than seven. recipe-scene.sh builds chips with empty flows for the
# generator, which is a different question and leaves no step to open.
#
# THE SOLUTIONS EXIST BECAUSE A STAGE NAMES ONE. `cleaningStageSchema` demands a
# `cleaning_chemistry` choice per stage, so a recipe published against an empty
# catalog is refused rather than stored empty.
#
# Re-runnable only against a fresh instance: the live-label uniqueness index on
# step_catalog_options refuses a second publish under a name already offered,
# which is the line catalog-scene.sh draws.
#
# Usage, after `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/recipe-blank-scene.sh
#
# Expects FAB_VERIFY_PORT set to whatever the instance was started on. Setting
# the port is enough; harness-paths.sh derives the directory from it.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
# PORT, DIR, EVIDENCE, BASE and JAR, from the one file control-fab reads too.
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }

say "two accounts, the second approved by the first"
"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"운영자\",\"displayNameEn\":\"Operator\",\"username\":\"admin_u197\",\"email\":\"admin.u197@lab.example\",\"password\":\"$ADMIN_PW\",\"passwordConfirm\":\"$ADMIN_PW\"}" >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u197\",\"email\":\"designer.u197@lab.example\",\"password\":\"$DESIGN_PW\",\"passwordConfirm\":\"$DESIGN_PW\"}" >/dev/null
"$CF" seed-admin admin_u197 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u197 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null

say "two solutions and the recipe that sequences them"
"$CF" api POST /api/beta/admin/catalog \
  '{"catalogKey":"cleaning_chemistry","label":"피라냐","labelEn":"Piranha"}' >/dev/null
"$CF" api POST /api/beta/admin/catalog \
  '{"catalogKey":"cleaning_chemistry","label":"DI 린스","labelEn":"DI rinse"}' >/dev/null
"$CF" api POST /api/beta/admin/catalog \
  '{"catalogKey":"cleaning_recipe","label":"표준 피라냐 세정","labelEn":"Standard piranha clean",
    "details":{"stages":[
      {"cleaning_chemistry":{"kind":"listed","optionId":1},"ratioText":"H2SO4:H2O2 3:1","temperatureC":120,"durationMin":10},
      {"cleaning_chemistry":{"kind":"listed","optionId":2},"durationMin":5}]}}' >/dev/null

say "the designer's chip, holding one cleaning step and nothing written in it"
"$CF" login >/dev/null
"$CF" account-login designer_u197 "$DESIGN_PW" >/dev/null
"$CF" api POST /api/beta/flows \
  '{"type":"create_chip","name":"칩 1 세정","layoutId":null,"ebeamMode":"self_run","substrate":{"kind":"typed","text":"SiN300"}}' >/dev/null
"$CF" api POST /api/beta/flows '{"type":"add_step","chipId":1,"stepType":"cleaning","atPosition":1}' >/dev/null

say "the scene"
"$CF" sql "SELECT id, catalog_key, label, COALESCE(details_json,'-') FROM step_catalog_options ORDER BY id;"
"$CF" sql "SELECT id, chip_id, step_type, COALESCE(planned_params,'-'), COALESCE(planned_materials,'-') FROM flow_steps ORDER BY id;"
printf '\nthe designer is logged in. the chip is at %s/chips/1\n' "$BASE"

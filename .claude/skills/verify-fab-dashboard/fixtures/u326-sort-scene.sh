#!/usr/bin/env bash
# Unit 326's scene: one designer with four flows whose names, made times and
# modified times all order differently, so each sort button on the flow list
# gives its own order. `링 공진기` is closed, three carry tags. Invented names only.
#
# Usage, after `control-fab start --build` on a fresh instance:
#   FAB_VERIFY_PORT=<port> .claude/skills/verify-fab-dashboard/fixtures/u326-sort-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
PW='DesignPass_123'

"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u326\",\"email\":\"designer.u326@lab.example\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}" >/dev/null
"$CF" seed-admin designer_u326 "$PW" >/dev/null
"$CF" account-login designer_u326 "$PW" >/dev/null
me=$("$CF" sql "SELECT id FROM users WHERE username = 'designer_u326';")

post() { "$CF" api POST /api/beta/flows "$1" >/dev/null; }

# name, tags json, made, modified
flow() {
  post "{\"type\":\"create_chip\",\"name\":\"$1\",\"layoutId\":null,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}"
  local chip
  chip=$("$CF" sql "SELECT MAX(id) FROM chips WHERE owner_user_id = $me;")
  post "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"cleaning\",\"atPosition\":1}"
  post "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"etch\",\"atPosition\":2}"
  post "{\"type\":\"add_step\",\"chipId\":$chip,\"stepType\":\"cleaning\",\"atPosition\":3}"
  if [ "$2" != "[]" ]; then post "{\"type\":\"set_chip_tags\",\"chipId\":$chip,\"tags\":$2}"; fi
  if [ "${5:-}" = "closed" ]; then
    post "{\"type\":\"set_flow_progress\",\"chipId\":$chip,\"doneThrough\":3}"
    post "{\"type\":\"set_chip_completion\",\"chipId\":$chip,\"completed\":true}"
  fi
  "$CF" sql "UPDATE chips SET created_at = '$3', updated_at = '$4' WHERE id = $chip;" >/dev/null
}

flow "run 10" '["ring"]' '2026-12-01 09:00:00' '2026-12-02 09:00:00'
flow "run 2" '["taper"]' '2026-12-05 09:00:00' '2026-12-06 09:00:00'
flow "링 공진기" '["ring"]' '2026-12-10 09:00:00' '2026-12-11 09:00:00' closed
flow "Alpha" '[]' '2026-12-15 09:00:00' '2026-12-15 09:00:00'

"$CF" sql "SELECT c.id, c.name, c.created_at, c.updated_at, quote(c.completed_at), group_concat(t.tag, ', ')
             FROM chips c LEFT JOIN chip_tags t ON t.chip_id = c.id
            WHERE c.owner_user_id = $me GROUP BY c.id ORDER BY c.id;"

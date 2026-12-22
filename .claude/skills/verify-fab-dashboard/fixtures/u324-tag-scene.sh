#!/usr/bin/env bash
# Unit 324's scene: one designer with five flows, four of them tagged, so typing
# into the flow list's tag search has rows to narrow. Invented tags only.
#
# Usage, after `control-fab start --build` on a fresh instance:
#   FAB_VERIFY_PORT=<port> .claude/skills/verify-fab-dashboard/fixtures/u324-tag-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
PW='DesignPass_123'

"$CF" login >/dev/null
"$CF" api POST /api/beta/account/signup \
  "{\"displayName\":\"설계자\",\"displayNameEn\":\"Designer\",\"username\":\"designer_u324\",\"email\":\"designer.u324@lab.example\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}" >/dev/null
"$CF" seed-admin designer_u324 "$PW" >/dev/null
"$CF" account-login designer_u324 "$PW" >/dev/null
me=$("$CF" sql "SELECT id FROM users WHERE username = 'designer_u324';")

flow() {
  "$CF" api POST /api/beta/flows \
    "{\"type\":\"create_chip\",\"name\":\"$1\",\"layoutId\":null,\"ebeamMode\":\"self_run\",\"substrate\":{\"kind\":\"typed\",\"text\":\"SiN300\"}}" >/dev/null
  local chip
  chip=$("$CF" sql "SELECT MAX(id) FROM chips WHERE owner_user_id = $me;")
  if [ -n "$2" ]; then
    "$CF" api POST /api/beta/flows "{\"type\":\"set_chip_tags\",\"chipId\":$chip,\"tags\":$2}" >/dev/null
  fi
}

flow "run A" ''
flow "run B" '["taper"]'
flow "run C" '["Ring Bus","grating"]'
flow "run D" '["ring filter"]'
flow "run E" '["링 공진기"]'

"$CF" sql "SELECT c.name, group_concat(t.tag, ', ') FROM chips c LEFT JOIN chip_tags t ON t.chip_id = c.id
            WHERE c.owner_user_id = $me GROUP BY c.id ORDER BY c.id;"

#!/usr/bin/env bash
# The three people features/equipment.md drives the machine registry as, built
# through the real HTTP surface: a site admin (seed-admin is the one direct
# write), a 공정 운영 권한 holder granted through the admin's own route, and a
# plain designer. Leaves the jar signed in as the operator.
#
# Usage, after `control-fab start --build` on a fresh instance:
#   FAB_VERIFY_PORT=<port> .claude/skills/verify-fab-dashboard/fixtures/equipment-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"

ADMIN_PW='AdminPass_123'
OPERATOR_PW='OperatorPass_123'
DESIGN_PW='DesignPass_123'

signup() {
  "$CF" api POST /api/beta/account/signup \
    "{\"displayName\":\"$1\",\"displayNameEn\":\"$2\",\"username\":\"$3\",\"email\":\"$3@lab.example\",\"password\":\"$4\",\"passwordConfirm\":\"$4\"}" >/dev/null
}

"$CF" login >/dev/null
signup "관리자" "Admin" admin_u305 "$ADMIN_PW"
signup "운영자" "Operator" operator_u305 "$OPERATOR_PW"
signup "설계자" "Designer" designer_u305 "$DESIGN_PW"
"$CF" seed-admin admin_u305 "$ADMIN_PW" >/dev/null
"$CF" account-login admin_u305 "$ADMIN_PW" >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/3/command '{"type":"approve"}' >/dev/null
"$CF" api POST /api/beta/admin/accounts/2/command '{"type":"set_slot_operator","granted":true}' >/dev/null
"$CF" account-login operator_u305 "$OPERATOR_PW" >/dev/null

"$CF" sql "SELECT u.id, u.username, u.status, g.user_id IS NOT NULL AS operator, a.user_id IS NOT NULL AS admin
             FROM users u
             LEFT JOIN slot_operator_grants g ON g.user_id = u.id
             LEFT JOIN site_admin a ON a.user_id = u.id
            ORDER BY u.id;"

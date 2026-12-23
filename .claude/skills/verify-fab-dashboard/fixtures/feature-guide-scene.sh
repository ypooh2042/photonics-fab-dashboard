#!/usr/bin/env bash
# The first-use guides' scene: commission-scene.sh's two accounts, chips and
# slots, with a beam current on chip 2's e-beam step so that 모의 JobMaker there
# has a Job to offer. That press, 생성, is the only way to the result card.
#
# Usage, on a fresh `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/feature-guide-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
PY="$(cd "$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)/services/gds-analyzer/venv/bin/python"

"$PY" "$HERE/make-booking-gds.py" "$DIR/gds" >/dev/null
"$HERE/commission-scene.sh" >/dev/null

step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = 2 AND step_type = 'ebeam_litho';")
"$CF" api POST /api/beta/flows "{\"type\":\"set_step\",\"stepId\":$step,\"plannedParams\":{\"exposures\":[{\"doseUcCm2\":300}],\"beamCurrentNa\":2},\"plannedMaterials\":{},\"note\":null}" >/dev/null

printf 'the step whose 모의 JobMaker offers 생성: %s/chips/2?step=%s\n' "$BASE" "$step"

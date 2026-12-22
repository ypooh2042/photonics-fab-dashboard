#!/usr/bin/env bash
# The scene `pattern-row-edit-probe.mjs` drives: a pattern row with layers, a
# region and two placements, one of them with chip marks, and a legacy Batch
# whose list nobody curated.
#
# Batch 1 is filed under chip 2's own e-beam step and holds one upload,
# `three-layers-merged.gds`, as row `a`: three pattern layers of different
# extents, so ticking one moves the box the region has to hold. Job 1 places it
# twice, at (-12000, 3000) and (12000, -3000), and the first placement carries
# chip marks, so a read-back can show that a pattern edit kept both centres and
# that placement's marks.
#
# Batch 2 is filed under the same step and holds chips 1 and 3's e-beam steps
# as picks, and `pattern_list_curated = 0` makes it the legacy state: those two
# are the order hint over the front and chip 2's step, which is all its origin
# offers, is the live tail behind it. It used to name no origin, and a Batch
# with no origin now offers no flow step, so its tail would be empty.
#
# Usage, on a fresh `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/pattern-row-edit-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
PY="$(cd "$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)/services/gds-analyzer/venv/bin/python"
send() { "$CF" api POST /api/beta/ebeam-jobs "$1" >/dev/null; }

"$PY" "$HERE/make-booking-gds.py" "$DIR/gds" >/dev/null
"$PY" "$HERE/make-exposure-layer-gds.py" "$DIR/gds" >/dev/null
"$HERE/commission-scene.sh" >/dev/null

"$CF" drive upload "$BASE/layouts" file "$DIR/gds/three-layers-merged.gds" - \
  "$EVIDENCE/pattern-row-edit-upload.png" "$JAR" >/dev/null
layout=$("$CF" sql "SELECT id FROM layouts WHERE original_filename = 'three-layers-merged.gds';")
own_step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = 2 AND step_type = 'ebeam_litho';")

send "{\"type\":\"create_loading\",\"slotId\":null,\"flowStepId\":$own_step}"
own_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")
pattern="{\"kind\":\"layout\",\"layoutId\":$layout}"
send "{\"type\":\"set_pattern\",\"batchId\":$own_batch,\"pattern\":$pattern}"
send "{\"type\":\"add_job\",\"batchId\":$own_batch}"
job=$("$CF" sql "SELECT MAX(id) FROM ebeam_jobs;")
send "{\"type\":\"place_pattern\",\"jobId\":$job,\"pattern\":$pattern,\"centerXUm\":-12000,\"centerYUm\":3000}"
send "{\"type\":\"place_pattern\",\"jobId\":$job,\"pattern\":$pattern,\"centerXUm\":12000,\"centerYUm\":-3000}"
first=$("$CF" sql "SELECT MIN(id) FROM loading_placements WHERE job_id = $job;")
send "{\"type\":\"edit_placement\",\"placementId\":$first,\"centerXUm\":-12000,\"centerYUm\":3000,\"chipMarks\":{\"armUm\":50,\"widthUm\":2,\"p\":{\"xUm\":-6000,\"yUm\":6000},\"q\":{\"xUm\":6000,\"yUm\":6000},\"r\":null,\"s\":null}}"

send "{\"type\":\"create_loading\",\"slotId\":null,\"flowStepId\":$own_step}"
legacy_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")
for chip in 1 3; do
  step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = $chip AND step_type = 'ebeam_litho';")
  send "{\"type\":\"set_pattern\",\"batchId\":$legacy_batch,\"pattern\":{\"kind\":\"step\",\"stepId\":$step}}"
done
"$CF" sql "UPDATE ebeam_batches SET pattern_list_curated = 0 WHERE id = $legacy_batch;"

"$CF" sql "SELECT id, pattern_list_curated, pattern_list FROM ebeam_batches ORDER BY id;
           SELECT id, job_id, layout_id, center_x_um, center_y_um, chip_mark_arm_um FROM loading_placements;"
printf '\nrow a with a region to set:  %s/loadings?batch=%s\n' "$BASE" "$own_batch"
printf 'legacy Batch, rows a b c:    %s/loadings?batch=%s\n' "$BASE" "$legacy_batch"

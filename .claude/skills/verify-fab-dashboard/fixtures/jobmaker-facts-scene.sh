#!/usr/bin/env bash
# The scene `jobmaker-facts-probe.mjs` reads: one Batch whose every JobMaker row
# has a choice to state. A Job holding all four markers (one off the micrometre
# grid, so the decimals show), the upload `three-layers-merged.gds` narrowed to
# two of its layers, and a placement carrying chip marks P, Q and R. The chip is
# left to the probe, which adds it through the popup so the millimetre box is the
# thing under test.
#
# Usage, on a fresh `control-fab start --build` whose analyzer is reachable:
#   .claude/skills/verify-fab-dashboard/fixtures/jobmaker-facts-scene.sh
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
  "$EVIDENCE/jobmaker-facts-upload.png" "$JAR" >/dev/null
layout=$("$CF" sql "SELECT id FROM layouts WHERE original_filename = 'three-layers-merged.gds';")
two_layers=$("$CF" sql "SELECT json_group_array(json_object('layer', layer, 'datatype', datatype)) FROM
  (SELECT json_extract(value, '\$.layer') AS layer, json_extract(value, '\$.datatype') AS datatype
   FROM layouts, json_each(layouts.layers_json) WHERE layouts.id = $layout
   ORDER BY layer DESC, datatype DESC LIMIT 2);")

send '{"type":"create_loading","slotId":null}'
batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")
pattern="{\"kind\":\"layout\",\"layoutId\":$layout}"
send "{\"type\":\"set_pattern\",\"batchId\":$batch,\"pattern\":$pattern,\"layers\":$two_layers}"
send "{\"type\":\"add_job\",\"batchId\":$batch,\"markers\":{\"armUm\":1500,\"widthUm\":5,\"p\":{\"xUm\":-9000,\"yUm\":6000},\"q\":{\"xUm\":9000,\"yUm\":6000},\"r\":{\"xUm\":-9000,\"yUm\":-6000},\"s\":{\"xUm\":9000.5,\"yUm\":-6000}}}"
job=$("$CF" sql "SELECT MAX(id) FROM ebeam_jobs;")
send "{\"type\":\"place_pattern\",\"jobId\":$job,\"pattern\":$pattern,\"centerXUm\":-12000,\"centerYUm\":3000}"
send "{\"type\":\"place_pattern\",\"jobId\":$job,\"pattern\":$pattern,\"centerXUm\":12000,\"centerYUm\":-3000}"
first=$("$CF" sql "SELECT MIN(id) FROM loading_placements WHERE job_id = $job;")
send "{\"type\":\"edit_placement\",\"placementId\":$first,\"centerXUm\":-12000,\"centerYUm\":3000,\"chipMarks\":{\"armUm\":50,\"widthUm\":2,\"p\":{\"xUm\":-6000,\"yUm\":6000},\"q\":{\"xUm\":6000,\"yUm\":6000},\"r\":{\"xUm\":-6000,\"yUm\":-6000},\"s\":null}}"

"$CF" sql "SELECT id, pattern_list FROM ebeam_batches WHERE id = $batch;
           SELECT id, marker_s_x_um FROM ebeam_jobs WHERE id = $job;
           SELECT id, center_x_um, chip_mark_arm_um, chip_mark_r_x_um FROM loading_placements WHERE job_id = $job;"
printf '\nscene: %s/loadings?batch=%s\n' "$BASE" "$batch"

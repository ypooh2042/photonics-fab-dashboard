#!/usr/bin/env bash
# Unit 299's scene: a piece2 Batch whose window B holds one placement at a known
# centre and whose window D holds another, so the pattern preview's cursor line
# can be read against a typed centre in the window view and in the overview.
#
# Job 1 is in window B and places `three-layers-merged.gds` at (7250, -2500);
# Job 2 is in window D and places it at (-15000, 4000).
#
# Usage, on a fresh `control-fab start --build`:
#   .claude/skills/verify-fab-dashboard/fixtures/u299-batch-cursor-scene.sh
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
  "$EVIDENCE/u299-upload.png" "$JAR" >/dev/null
layout=$("$CF" sql "SELECT id FROM layouts WHERE original_filename = 'three-layers-merged.gds';")

send '{"type":"create_loading","slotId":null,"cassetteType":"piece2"}'
batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")
pattern="{\"kind\":\"layout\",\"layoutId\":$layout}"
send "{\"type\":\"set_pattern\",\"batchId\":$batch,\"pattern\":$pattern}"
send "{\"type\":\"add_job\",\"batchId\":$batch,\"windowKey\":\"B\"}"
job_b=$("$CF" sql "SELECT MAX(id) FROM ebeam_jobs;")
send "{\"type\":\"place_pattern\",\"jobId\":$job_b,\"pattern\":$pattern,\"centerXUm\":7250,\"centerYUm\":-2500}"
send "{\"type\":\"add_job\",\"batchId\":$batch,\"windowKey\":\"D\"}"
job_d=$("$CF" sql "SELECT MAX(id) FROM ebeam_jobs;")
send "{\"type\":\"place_pattern\",\"jobId\":$job_d,\"pattern\":$pattern,\"centerXUm\":-15000,\"centerYUm\":4000}"

"$CF" sql "SELECT b.id, b.cassette_type, j.id, j.name, j.window_key, p.center_x_um, p.center_y_um
             FROM ebeam_batches b JOIN ebeam_jobs j ON j.batch_id = b.id
             JOIN loading_placements p ON p.job_id = j.id WHERE b.id = $batch ORDER BY j.id;"
printf '\nBatch: %s/loadings?batch=%s\n' "$BASE" "$batch"

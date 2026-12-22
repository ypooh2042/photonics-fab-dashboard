#!/usr/bin/env bash
# Unit 251's scene: one designer holding SIX uploads, one Batch filed under
# their own flow step and one filed under a run, which is the whole of what
# `왜 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐` is about.
#
# SIX, AND TWO OF THEM SHARE A NAME. A picker that offers uploads has to let a
# reader tell two of them apart, and `unique-names.ts` records that two uploads
# of one name is not an error. `ring.gds` is uploaded twice from two different
# GDS files, so the pair differs only in its size, which is the fact
# `/layouts` already shows beside every name.
#
# Usage, after `control-fab start --build` and commission-scene.sh:
#   .claude/skills/verify-fab-dashboard/fixtures/u251-pattern-source-scene.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CF="$HERE/../control-fab"
. "$HERE/../harness-paths.sh"
GDS="$DIR/gds"
DESIGN_PW='DesignPass_123'

say() { printf '\n== %s\n' "$1"; }

# RE-RUNNABLE, which this needed by measurement: a second run piled four more
# uploads and another Batch on top of the first, and the picker then offered ten
# rows for a reason that had nothing to do with the code under test.
#
# THE FILE ROWS ARE DELETED BY WHAT STILL NAMES THEM AND NOT BY ID, and the
# first version of this did it by id. `DELETE FROM layout_files WHERE id > 2`
# took commission-scene's second layout's own two files with it, SQLite handed
# their ids to the next uploads, and layout 2 was left pointing at another
# layout's PNG -- so `/loadings` answered a 404 on `/api/beta/files/4` and
# the run read it as this harness's recorded missing-bytes exception rather than
# as a scene that had broken its own fixture.
say "anything an earlier run of this scene left"
"$CF" sql "DELETE FROM ebeam_batches;
           DELETE FROM layouts WHERE id > 2;
           DELETE FROM layout_files
            WHERE id NOT IN (SELECT gds_file_id FROM layouts WHERE gds_file_id IS NOT NULL)
              AND id NOT IN (SELECT svg_file_id FROM layouts WHERE svg_file_id IS NOT NULL)
              AND id NOT IN (SELECT pattern_svg_file_id FROM layouts
                              WHERE pattern_svg_file_id IS NOT NULL);"

say "four more uploads, so the designer holds six"
"$CF" login >/dev/null
"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null
mkdir -p "$DIR/u251"
cp "$GDS/fits.gds" "$DIR/u251/ring.gds"
cp "$GDS/no-markers.gds" "$DIR/u251/spiral.gds"
cp "$GDS/off-centre.gds" "$DIR/u251/grating.gds"
for f in ring spiral grating; do
  "$CF" drive upload "$BASE/layouts" file "$DIR/u251/$f.gds" - \
    "$EVIDENCE/u251-upload-$f.png" "$JAR" >/dev/null
done
# The second `ring.gds`, from a different file so the pair differs in size.
cp "$GDS/breaks-everything.gds" "$DIR/u251/ring.gds"
"$CF" drive upload "$BASE/layouts" file "$DIR/u251/ring.gds" - \
  "$EVIDENCE/u251-upload-ring2.png" "$JAR" >/dev/null

say "the designer's uploads, newest first, which is the order the picker offers"
"$CF" sql "SELECT l.id, l.original_filename, f.byte_size
             FROM layouts l JOIN layout_files f ON f.id = l.gds_file_id
            WHERE l.owner_user_id = 2 AND l.deleted_at IS NULL
            ORDER BY l.id DESC;"

say "a Batch filed under this person's OWN e-beam step, which is chip 2's"
own_step=$("$CF" sql "SELECT id FROM flow_steps WHERE chip_id = 2 AND step_type = 'ebeam_litho';")
"$CF" api POST /api/beta/ebeam-jobs "{\"type\":\"create_loading\",\"slotId\":null,\"flowStepId\":$own_step}" >/dev/null
own_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")

# THE OPERATOR MAKES THIS ONE AND NOT THE DESIGNER. `createLoading` on a run
# answers `not_found` to anybody who does not operate it, which is this
# surface's rule rather than a scene bug: measured, the designer's call here
# answered 404.
say "a Batch filed under a RUN, which is the commissioned path and must not move"
run_slot=$("$CF" sql "SELECT id FROM slots WHERE step_type = 'ebeam_litho' ORDER BY id LIMIT 1;")
"$CF" account-login admin_u10 'AdminPass_123' >/dev/null
"$CF" api POST /api/beta/ebeam-jobs "{\"type\":\"create_loading\",\"slotId\":$run_slot}" >/dev/null
run_batch=$("$CF" sql "SELECT MAX(id) FROM ebeam_batches;")

say "both Batches, with the origin each one reads its pattern source off"
"$CF" sql "SELECT id, name, slot_id, flow_step_id, pattern_list_curated, pattern_list
             FROM ebeam_batches ORDER BY id;"

"$CF" account-login designer_u10 "$DESIGN_PW" >/dev/null

printf '\nown-flow Batch %s on step %s; run Batch %s on slot %s\n' \
  "$own_batch" "$own_step" "$run_batch" "$run_slot"
printf 'own-flow way in:  %s/loadings?step=%s\n' "$BASE" "$own_step"
printf 'run way in:       %s/loadings?slot=%s\n' "$BASE" "$run_slot"

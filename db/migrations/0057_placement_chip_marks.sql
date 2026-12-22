-- Unit 288. A placement's own chip marks.
--
-- `패턴별 칩 마크 기능 추가. Job 설정 시 마크랑 동일한 기능. 다만 윈도우의 중심이
-- 아니라 패턴의 중심을 (0, 0)으로 하여 정하는 상대좌표임.` That shipped as one set
-- per pattern, in a `chipMarks` key on the pattern's entry in
-- `ebeam_batches.pattern_list`, and every placement of the pattern drew it. The
-- owner corrected the owner of the set:
--
-- `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야. 배치된 패턴
-- 더블클릭했을 때 나오는 파라미터 목록에 있어야 돼.`
--
-- So the set belongs to one row of `loading_placements`, beside the centre the
-- same popup edits, and two placements of one pattern can carry different marks.
-- The positions stay relative to the placement's centre, which is its pattern's
-- (0, 0).
--
-- TEN SCALARS ON THE ROW, IN 0052's SHAPE FOR A JOB'S MARKERS. The same arm, the
-- same shared width, P and Q always present within a set, R and S each a whole
-- position or absent. The names carry `chip_mark_` where the Job's carry
-- `marker_`, so a reader of either table knows which origin a figure is measured
-- from.
--
-- STILL NOT A ROW OF ITS OWN, which is 0052's rule about markers kept here. A
-- mark is drawn and never shot -- `마커는 노광하는 패턴이 아니고 그냥 윈도우에
-- 표시만 되면 되는거니까 조심해!` -- and what an exposure total counts is placement
-- rows and the pattern each one names. These columns add no row, so a placement
-- query counts exactly what it counted before, and nothing in a mark set names a
-- step, a layout or a layer the beam could be pointed at.
--
-- WHERE 0052's MARKERS ALWAYS EXIST, A PLACEMENT'S MAY NOT. A Job is born with
-- base.gds's set; a placement has no chip marks until somebody types them. So
-- every column is nullable and the CHECKs say the set is whole or absent, which is
-- `AlignmentMarkers | null` as a constraint. ADD COLUMN takes a CHECK naming the
-- columns added before it, as 0052's pairs and 0053's layout column do, so no
-- table rebuild is needed and every existing row arrives with all ten NULL, which
-- is "no chip marks".
--
-- NO BACKFILL FROM THE PATTERN LIST. A pattern-level set has no single placement
-- to land on, so copying it would be a guess about which placements the person
-- meant. lib/beta/loading-pattern-list.ts drops the key when it next writes the
-- list.

-- Positive like the Job's own pair. NULL passes a CHECK, so absent is allowed
-- here and the whole-or-nothing rule below says when.
ALTER TABLE loading_placements ADD COLUMN chip_mark_arm_um REAL
  CHECK (chip_mark_arm_um > 0);
ALTER TABLE loading_placements ADD COLUMN chip_mark_width_um REAL
  CHECK (chip_mark_width_um > 0);
ALTER TABLE loading_placements ADD COLUMN chip_mark_p_x_um REAL;
ALTER TABLE loading_placements ADD COLUMN chip_mark_p_y_um REAL;
ALTER TABLE loading_placements ADD COLUMN chip_mark_q_x_um REAL;

-- THE SIX A SET CANNOT BE WITHOUT, ALL OR NONE. On the last of them, for the
-- reason 0052 puts its pair rules on the second column: a column CHECK is tested
-- against the whole row, so one statement of the rule is enough.
ALTER TABLE loading_placements ADD COLUMN chip_mark_q_y_um REAL
  CHECK (
    (chip_mark_width_um IS NULL) = (chip_mark_arm_um IS NULL)
    AND (chip_mark_p_x_um IS NULL) = (chip_mark_arm_um IS NULL)
    AND (chip_mark_p_y_um IS NULL) = (chip_mark_arm_um IS NULL)
    AND (chip_mark_q_x_um IS NULL) = (chip_mark_arm_um IS NULL)
    AND (chip_mark_q_y_um IS NULL) = (chip_mark_arm_um IS NULL)
  );

-- R and S: both halves or neither, as on the Job, and only inside a set. An R
-- with no arm would be a mark with no size.
ALTER TABLE loading_placements ADD COLUMN chip_mark_r_x_um REAL;
ALTER TABLE loading_placements ADD COLUMN chip_mark_r_y_um REAL
  CHECK (
    (chip_mark_r_y_um IS NULL) = (chip_mark_r_x_um IS NULL)
    AND (chip_mark_r_x_um IS NULL OR chip_mark_arm_um IS NOT NULL)
  );
ALTER TABLE loading_placements ADD COLUMN chip_mark_s_x_um REAL;
ALTER TABLE loading_placements ADD COLUMN chip_mark_s_y_um REAL
  CHECK (
    (chip_mark_s_y_um IS NULL) = (chip_mark_s_x_um IS NULL)
    AND (chip_mark_s_x_um IS NULL OR chip_mark_arm_um IS NOT NULL)
  );

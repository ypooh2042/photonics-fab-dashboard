-- Unit 294. Where a layout's alignment marks are, as the analyzer read them.
--
-- 파일 정보 shows the centre of every mark on layer 99 so a designer booking an
-- aligned exposure can copy them into the step rather than open KLayout. The
-- analyzer reads them in the same pass that measures the layers, and this is
-- where the answer is kept: its own JSON, `[{"x_um":-9000,"y_um":6000}, ...]`,
-- parsed on the way out by lib/beta/layout-marks.ts as `layers_json` is.
--
-- NULL IS "NOT READ YET" AND `[]` IS "READ, NONE". Every row analysed before
-- this file is NULL, and scripts/read-align-marks.ts fills those from their
-- stored GDS. An empty list is a layout whose layer 99 holds no marks, which
-- the dialog says as 없음; NULL it says in the words of a fact still unmeasured.
--
-- Nothing reads this to fill or check a step's mark fields. The step is typed
-- by hand, on the owner's word.
ALTER TABLE layouts ADD COLUMN align_marks_json TEXT
  CHECK (align_marks_json IS NULL OR json_valid(align_marks_json));

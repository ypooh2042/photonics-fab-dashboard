-- Unit 338. One pattern on several lines of a Batch's list, each writing its own layers.
--
-- A line of `ebeam_batches.pattern_list` holds one set of layers, and the list held
-- a drawing at most once. So one drawing whose layers run at different doses, say
-- 1/0 at 220 and 2/0 at 240, could not be put in a Batch: its two Jobs would place
-- the same line, and a line writes one set. The owner, 2026-12-22, on building Jobs
-- from what a step asks for: 의뢰받은 공정들과 그 안의 레이어별 노광 정보를 기반으로.
--
-- A LINE CARRIES A NUMBER FROM THE SECOND ON, AND SO DOES A PLACEMENT OF IT. NULL is
-- the first line, which is what every list and every placement saved before this
-- means, so nothing is rewritten. The CHECK is what keeps the first line one value:
-- a stored 1 would be a second spelling of NULL.
ALTER TABLE loading_placements ADD COLUMN pattern_line INTEGER
  CHECK (pattern_line >= 2);

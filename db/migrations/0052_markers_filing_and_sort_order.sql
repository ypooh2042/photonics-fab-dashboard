-- Unit 234. Three changes to the e-beam Job builder's storage, and all three are
-- about what survives a person closing the screen.
--
-- `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록 하면 좋을 것
-- 같아. 여러 개의 Job을 만들어서 저장할 수 있도록 하는게 좋을듯.` The builder is a
-- rehearsal of the machine's own Job screen and nothing it produced was findable
-- afterwards: a loading had a slot or nothing, so a person who rehearsed an
-- exposure and came back a week later had no way to ask what they had set.
--
-- `또 추가하고 싶은 기능이 있는데, Job에서 정렬 마커를 추가하는 기능이야.` The
-- machine has alignment markers and this screen had none.
--
-- And 0051's `pattern_order` had grown to hold four different facts under one
-- name, which the module reading it recorded against itself: `0052 IS WHERE THIS
-- SHOULD GO`. This is 0052.

-- ===========================================================================
-- 1. THE ALIGNMENT MARKERS, AS TEN SCALARS ON THE JOB.
-- ===========================================================================
--
-- `아 근데 마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까
-- 조심해!` THE OWNER SAID THIS SEPARATELY FROM THE FEATURE AND IT DECIDES THE
-- SHAPE. A marker is drawn and never shot. So the question this section answers
-- first is not where a marker goes but where it must be impossible to put.
--
-- COLUMNS ON `ebeam_jobs`, AND DELIBERATELY NOT A ROW IN ANY TABLE. A pattern
-- that gets exposed is a row: `loading_placements` is one placed pattern, and
-- the pattern list is an ordered selection of flow steps. Both are addressable,
-- countable and joinable, which is exactly how a thing ends up in an exposure
-- total -- `SELECT ... FROM loading_placements WHERE job_id = ?` is the shape
-- every estimate on this surface starts from. Ten scalars hanging off the Job
-- row are reachable by none of those: there is no marker id, no marker table and
-- nothing a placement query can pick a marker up from. Making the storage
-- unjoinable is the one form of this rule a later change cannot quietly undo,
-- because adding a marker to an exposure would mean writing a new table first.
--
-- NULLABLE COLUMNS FOR THE PAIR CHECK. `마커는 기본적으로 P, Q 마커가 들어가고
-- ... 추가로 R, S 마커까지 설정 가능함. 체크박스 누르면 활성화되는 형식.` P and Q
-- always exist and R and S are each either a whole position or absent, so each of
-- those two is a nullable pair whose halves cannot disagree. SQLite cannot add a
-- table constraint with ALTER TABLE, but a column CHECK may name a sibling
-- column, which is what the two paired CHECKs below are. Measured on this
-- repository's own sqlite (3.49.2) before the file was written: the second half
-- of each pair carries the constraint, a half-null UPDATE is refused with
-- `CHECK constraint failed`, and a whole-pair UPDATE lands.
--
-- THE FOUR POSITIONS COME OUT OF `data/design-rules/base.gds`, WHICH IS THE FILE
-- EVERY DESIGNER HERE MERGES WITH. `base.gds 형식에 맞춰서 기본값을 정해주고
-- 유저가 수정할 수 있도록 하면 좋을 것 같아.` Layer 99 holds four large polygons,
-- one per quadrant, centred at (±9000.0, ±6000.0) µm.
-- apps/web/lib/beta/base-gds-fit.probe.test.ts records the same four centres from
-- the running analyzer, and apps/web/lib/beta/slot-requirements.ts carries them
-- with the note that the owner confirmed them.
--
-- ALL SIX DEFAULTS ARE MEASURED, AND A PARAGRAPH HERE SAID TWO OF THEM WERE NOT.
-- It read a per-cluster bounding box as a filled square and concluded the file
-- holds a vernier field rather than a cross. A cross's bounding box is exactly its
-- own 3000 by 3000 µm, so an extent cannot tell the two apart; the vertex list
-- can. Each of the four polygons carries thirteen vertices, a closed cross
-- outline, and the arms read straight off it: the vertical runs x 8997.5 to
-- 9002.5 over y 4500 to 7500, the horizontal runs y 5997.5 to 6002.5 over x 7500
-- to 10500. Hence a 5.0 µm stroke and a 1500 µm arm. The owner quoted the same two
-- figures, which confirms them rather than being where they come from. The 677
-- shapes per quadrant are this cross plus a 26 by 26 array of 20 µm squares, a
-- separate vernier field sharing the quadrant.
-- See apps/web/lib/beta/alignment-markers.ts for the vertex dump.
--
-- WHICH LETTER GOES WHERE IS THIS FILE'S JUDGMENT AND NOT A MEASUREMENT. The
-- four coordinates are the file's; base.gds does not name its markers P, Q, R or
-- S. P and Q are put at the two ends of one long edge because a two-marker
-- alignment is at its most accurate over the longest baseline available, and
-- 18 000 µm apart along x is the longest this set offers. A person who aligns
-- differently moves the boxes.

ALTER TABLE ebeam_jobs ADD COLUMN marker_arm_um REAL NOT NULL DEFAULT 1500
  CHECK (marker_arm_um > 0);

-- The stroke, shared by every marker of the Job: `마커의 길이와 폭(이건 모든 마커
-- 공통)`. One column and not one per marker, which is that parenthesis as a
-- schema.
ALTER TABLE ebeam_jobs ADD COLUMN marker_width_um REAL NOT NULL DEFAULT 5
  CHECK (marker_width_um > 0);

-- NOT NULL, because `마커는 기본적으로 P, Q 마커가 들어가고`: a Job with no P is
-- not a state this screen has.
ALTER TABLE ebeam_jobs ADD COLUMN marker_p_x_um REAL NOT NULL DEFAULT -9000;
ALTER TABLE ebeam_jobs ADD COLUMN marker_p_y_um REAL NOT NULL DEFAULT 6000;
ALTER TABLE ebeam_jobs ADD COLUMN marker_q_x_um REAL NOT NULL DEFAULT 9000;
ALTER TABLE ebeam_jobs ADD COLUMN marker_q_y_um REAL NOT NULL DEFAULT 6000;

-- Both halves or neither. The CHECK sits on the second column of each pair
-- because a column constraint is checked against the whole row, so one of the
-- two is enough and putting it on both would state the same rule twice.
ALTER TABLE ebeam_jobs ADD COLUMN marker_r_x_um REAL;
ALTER TABLE ebeam_jobs ADD COLUMN marker_r_y_um REAL
  CHECK ((marker_r_y_um IS NULL) = (marker_r_x_um IS NULL));
ALTER TABLE ebeam_jobs ADD COLUMN marker_s_x_um REAL;
ALTER TABLE ebeam_jobs ADD COLUMN marker_s_y_um REAL
  CHECK ((marker_s_y_um IS NULL) = (marker_s_x_um IS NULL));

-- ===========================================================================
-- 2. WHICH FLOW STEP A LOADING IS FILED UNDER.
-- ===========================================================================
--
-- `이렇게 저장한 Job 목록은 전자빔리소그래피 편집 페이지에서 볼 수 있고. 그래서
-- 공정 플로우 목록 페이지에서 "Job info" 버튼을 누르면 저장된 Job 목록이 뜨고
-- 클릭해서 볼 수 있도록. 한 플로우에 여러 전자빔리소그래피 스텝이 있을 수 있으니
-- 어느 step에 속한 Job 목록인지도 구분해서 뜨면 좋겠지.`
--
-- THE BATCH AND NOT THE JOB, WHICH IS THE WHOLE REASON THIS COLUMN IS HERE AND
-- NOT ON `ebeam_jobs`. A Job on its own cannot be reopened: the chips it is
-- shooting through are `loading_chips`, the patterns are the Batch's list and the
-- cassette is the Batch's column, so a saved Job with no loading around it is
-- four figures with nothing to look at. One loading is what a person rehearsed,
-- and `여러 개의 Job을 만들어서 저장` is several loadings under one step.
--
-- IT DOES NOT DUPLICATE `loading_placements.flow_step_id`, AND THE TWO ANSWER
-- DIFFERENT QUESTIONS. That column is which pattern a placement shoots -- one
-- rectangle in a window, pointing at the flow step that resolves its chip, its
-- layout and its dose. This one is which step the whole rehearsal was built for.
-- A loading routinely places patterns from three different chips, so the
-- placement column answers "what is in this cassette" many times over and can
-- never say what the loading is about.
--
-- The gap between them is also the half the owner is asking for. A Job carries
-- its current, its dose, its scan step, its window and now its markers without
-- any pattern placed at all, and `그때 어떻게 짰더라` is exactly those figures. A
-- read derived from placements loses every such loading, and markers in
-- particular live nowhere near a placement.
--
-- NOT BACKFILLED. The thirteen loadings that exist were made before this column
-- and filing them by guessing from their placements would pick one step out of
-- however many each one shoots. The read that answers the pane unions this
-- column with the placement one instead, so those loadings keep answering
-- through their patterns and nothing has to be guessed.
--
-- ON DELETE SET NULL, which is `loading_placements.flow_step_id`'s own action and
-- for the same reason stated there: a designer deleting their flow must not reach
-- into an operator's rehearsal and delete it. What is left is an unfiled loading,
-- which is every loading that exists today.
ALTER TABLE ebeam_batches ADD COLUMN flow_step_id INTEGER
  REFERENCES flow_steps(id) ON DELETE SET NULL;

-- The pane's read: every loading filed under these steps. Partial, because an
-- unfiled loading is the own-process path and nothing looks one up by step.
CREATE INDEX idx_ebeam_batches_step ON ebeam_batches(flow_step_id)
  WHERE flow_step_id IS NOT NULL;

-- ===========================================================================
-- 3. `pattern_order` UNPACKED, EACH FACT INTO ITS OWN PLACE.
-- ===========================================================================
--
-- The column had been carrying four things under a name that covers one, and
-- lib/beta/loading-list-state.ts says so about itself: `THE COLUMN IS
-- ebeam_batches.pattern_order AND ITS NAME IS NOW NARROWER THAN ITS CONTENTS`
-- and `0052 IS WHERE THIS SHOULD GO. A sort marker per row is the right home for
-- an order`. The four were the pattern picks with their layers, a curated flag,
-- the chip order and the Job order.
--
-- They did not land in one column because anybody chose that. 0051 wrote
-- `CHECK (json_type(pattern_order) = 'array')`, so the document could not be an
-- object, and a later unit encoded four meanings as tagged array members because
-- every object-shaped write answered 500. A tagged union is the right answer to
-- that CHECK and the wrong shape for the data, and it only has to exist while
-- the two orders are in there with the picks.
--
-- SO: AN ORDER BECOMES A SORT MARKER ON THE ROW IT ORDERS, the flag becomes a
-- column of its own, and what is left in the document is one homogeneous array
-- holding the pattern list, which is the one thing the column was made for. The
-- union goes with them.

-- A ROW'S OWN POSITION, WHICH IS WHAT AN ORDER OVER ROWS IS. 0051 gave neither
-- table a position column and recorded why it had not needed one; a reader can
-- now drag both lists, so both need one.
--
-- `ORDER BY sort_order, id` IS THE READ, and the id is not a tiebreaker nobody
-- needs. A row inserted after a reorder takes `MAX + 1` within its own batch, so
-- the only way two rows share a marker is the default below on a batch nobody has
-- ordered, where the id order is exactly what both tables already read by.
ALTER TABLE loading_chips ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ebeam_jobs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- `somebody has taken a pattern out of the list`, which is the one fact in the
-- old document that is neither a pick nor an order. It is what makes an EMPTY
-- list storable: without it, `I removed the last one` and `nobody has touched
-- it` are one value and the list refills itself from the live set in front of the
-- reader.
ALTER TABLE ebeam_batches ADD COLUMN pattern_list_curated INTEGER NOT NULL DEFAULT 0
  CHECK (pattern_list_curated IN (0, 1));

-- The flag, out of the document and into the column. `json_extract` of a path on
-- a bare number answers NULL rather than failing, so the legacy member shape
-- needs no guard here.
UPDATE ebeam_batches
   SET pattern_list_curated = 1
 WHERE EXISTS (
   SELECT 1 FROM json_each(ebeam_batches.pattern_order) e
    WHERE json_extract(e.value, '$.curated') = 1
 );

-- THE TWO ORDERS, OUT OF THE DOCUMENT AND ONTO THE ROWS, numbered exactly as the
-- old read numbered them. `orderedBy` put the rows the document named first, in
-- the order it named them, and everything else after by id, so
-- `(pos IS NULL), pos, id` is that function as a sort key and the window function
-- turns it into a dense marker. A stored id naming a row that is gone drops out
-- of the join, which is what that function did with one too.
--
-- `json_each(e.value, '$.chips')` over a member that is a bare number returns no
-- rows rather than failing, measured before this file was written, so the legacy
-- document needs no guard in the join either.
WITH named AS (
  SELECT b.id AS batch_id, CAST(c.value AS INTEGER) AS row_id, c.key AS pos
    FROM ebeam_batches b
    JOIN json_each(b.pattern_order) e
    JOIN json_each(e.value, '$.chips') c
), ranked AS (
  SELECT ch.id AS id,
         ROW_NUMBER() OVER (
           PARTITION BY ch.batch_id ORDER BY (n.pos IS NULL), n.pos, ch.id
         ) AS position
    FROM loading_chips ch
    LEFT JOIN named n ON n.batch_id = ch.batch_id AND n.row_id = ch.id
)
UPDATE loading_chips
   SET sort_order = (SELECT position FROM ranked WHERE ranked.id = loading_chips.id);

WITH named AS (
  SELECT b.id AS batch_id, CAST(j.value AS INTEGER) AS row_id, j.key AS pos
    FROM ebeam_batches b
    JOIN json_each(b.pattern_order) e
    JOIN json_each(e.value, '$.jobs') j
), ranked AS (
  SELECT job.id AS id,
         ROW_NUMBER() OVER (
           PARTITION BY job.batch_id ORDER BY (n.pos IS NULL), n.pos, job.id
         ) AS position
    FROM ebeam_jobs job
    LEFT JOIN named n ON n.batch_id = job.batch_id AND n.row_id = job.id
)
UPDATE ebeam_jobs
   SET sort_order = (SELECT position FROM ranked WHERE ranked.id = ebeam_jobs.id);

-- WHAT IS LEFT OF THE DOCUMENT: THE PATTERN LIST, AS ONE SHAPE.
--
-- Both old member shapes become `{"stepId": n, "layers": ...}`. The bare number
-- is the shape every batch written before the picker held, and it meant a step
-- with no layer narrowing, which is what `COALESCE(json_extract(..., '$.pattern'),
-- e.value)` reads it as. The three singleton members are dropped: each of them is
-- now a column above.
--
-- `json_extract` carries the JSON subtype out on an array, so a pick's layers go
-- back in as an array rather than as a string holding one. Measured on this
-- sqlite before the file was written.
--
-- The order of the array is the list's order and is preserved by `json_each`
-- walking the document in index order.
UPDATE ebeam_batches
   SET pattern_order = (
     SELECT json_group_array(json_object(
              'stepId', CAST(COALESCE(json_extract(e.value, '$.pattern'), e.value) AS INTEGER),
              'layers', json_extract(e.value, '$.layers')
            ))
       FROM json_each(ebeam_batches.pattern_order) e
      WHERE json_type(e.value) = 'integer'
         OR json_type(e.value, '$.pattern') = 'integer'
   );

-- The name, now that the contents are one thing again. It is not an order: the
-- document holds which patterns are in the list, in which order, and which layers
-- each of them writes, and `list` is the word for that. SQLite rewrites the
-- column's name inside the CHECK that 0051 put on it, measured on 3.49.2 before
-- this file was written, so the array constraint survives the rename and still
-- guards the one shape the document now has.
ALTER TABLE ebeam_batches RENAME COLUMN pattern_order TO pattern_list;

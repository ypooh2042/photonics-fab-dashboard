-- Unit 207: the e-beam Job builder's storage, moved off the old surface.
-- `docs/ebeam-job-builder-spec.md` is the brief this file answers and section 9
-- is the sketch it starts from.
--
-- WHAT THE TOOL IS, BECAUSE EVERY DECISION BELOW LEANS ON IT. `이빔 job 빌더는
-- 어디까지나 이빔 노광 시에 편의성을 위해서 만들어 둔거야. 이게 실제 KANC 이빔
-- 장비에서 Job 짤 때 UI랑 똑같거든.` It is a rehearsal of the machine's own Job
-- screen, so the machine's words are the column names wherever a column holds
-- one of them, and a box the machine has stays even where this schema could
-- derive it.
--
-- FOUR TABLES WHERE SECTION 9 SAYS TWO, AND THE SECTION'S OWN REASON IS WHY.
-- `테이블 여섯이 둘이 되는 것은 chip_layout_pattern_slots와
-- chip_layout_pattern_snapshots가 flow에서 파생되기 때문` names two removals
-- from six, which leaves four, and the four left are exactly the four here:
-- the Batch, the chips in it, the Jobs, and the placements. The sketch's two
-- names are both kept and both hold what their name says. What the sketch
-- collapsed is the Batch and the Job into one line, and section 10 item 4
-- refuses that collapse in the other direction too: `window_key는 Job에 있지
-- 배치에 있지 않습니다`, so a schema with no Job row would have to carry the
-- window on every placement and could then express a Job that shoots two
-- windows at once, which no machine can do.
--
-- THE TABLE NAMES SPELL THE MACHINE'S TWO WORDS SEPARATELY, which the old
-- schema did not. Section 2.1 calls chip_layout_jobs `화면 낱말과 테이블
-- 이름이 어긋난 유일한 자리` -- the table said Job and the screen said Batch,
-- and every reader of lib/chip-layout.ts has had to hold that swap in their
-- head. Here a Batch is `ebeam_batches` and a Job is `ebeam_jobs`, so
-- loading_placements.job_id means the Job the screen calls Job, and no comment
-- has to say otherwise.
--
-- THE `loading_` PREFIX IS NOT COSMETIC. A Batch is `카세트 한 번 로딩 전체`,
-- so the two tables that hold what is physically in the cassette for one
-- loading carry that word, and the two that hold the rehearsal's structure
-- carry `ebeam_`. A reader meeting `loading_chips` is being told the row is a
-- thing in a window, not a row of `chips`.

-- THE BATCH. One cassette loading, belonging to a person.
--
-- `이게 본인이 직접 공정하는 경우엔 의뢰 슬롯에 따로 넣지 않잖아?` The owner's
-- own process does not pass through a commission slot, so hanging the loading
-- off a slot would make that path the exception. The owner is the person and
-- the slot is nullable, which is section 9's recorded decision and is not
-- relitigated here; what this file decides is only that those two columns sit
-- at the loading's level rather than the Job's, because one loading happens in
-- one slot's run and its Jobs are all the same person's.
CREATE TABLE ebeam_batches (
  id INTEGER PRIMARY KEY,

  -- The person, not the account. A retired users row survives with its name,
  -- exactly as 0002 requires of every table that attributes work, so a
  -- rehearsal stays attributable to whoever built it and nothing here filters
  -- on status. Plain REFERENCES, like chips and slots: retirement keeps the
  -- row, so no action on it is reachable, and the one delete that removes a
  -- users row is of an account that was never approved and so can hold none of
  -- these.
  owner_user_id INTEGER NOT NULL REFERENCES users(id),

  -- Which run this loading is for, or nobody's: the own-process path has no
  -- slot at all. It is a label and not a gate -- whether a caller may place a
  -- given flow step is asked of that step, per step, in lib/beta/ebeam-jobs.ts,
  -- because a slot's seat count and a cassette's windows are deliberately not
  -- matched to each other (spec section 7, closed by the owner on 12-13).
  --
  -- No ON DELETE action, for 0006's reason: a slot is closed with closed_at and
  -- never deleted, `a tombstone makes that failure unreachable rather than
  -- guarded against`, so an action here would be a branch nothing can take.
  slot_id INTEGER REFERENCES slots(id),

  -- `Batch1`, `Batch2`, ... assigned by the system and then editable, which is
  -- what the old Batch 줄 does: the name input commits on blur. No UNIQUE, for
  -- the reason unique-names.ts records about chips.name and
  -- layouts.original_filename -- two rehearsals called the same thing is not an
  -- error, and the auto-name is computed from the highest suffix in this
  -- person's rows rather than enforced by an index.
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),

  -- `piece1` / `piece2`, the machine's words. The CHECK pins the pair of them
  -- deliberately, and the cost is written down: SQLite cannot widen a CHECK, so
  -- a third cassette is a table rebuild. It is pinned anyway because a cassette
  -- is machined hardware rather than a list somebody maintains, and because the
  -- paired CHECK on the two tables below cannot be written without this column
  -- holding exactly these two values.
  cassette_type TEXT NOT NULL CHECK (cassette_type IN ('piece1', 'piece2')),

  -- The a/b/c order of the pattern list, as a JSON array of flow_steps.id.
  --
  -- A COLUMN AND NOT A TABLE, WHICH IS THIS FILE'S ONE DEPARTURE FROM 0007's
  -- RULE ABOUT ORDERED LISTS. That file refuses a steps_json on chips because `a
  -- step is selected, edited and moved one at a time, a later unit records what
  -- an operator actually ran against one step, and a booking will point at one
  -- step`. None of the three holds here. Nothing points at a slot letter -- it
  -- is derived from position on every read, which section 10 item 3 requires --
  -- and the only write is the whole permutation, because the old reorder route
  -- takes `{patternKeys: [...]}` and refuses anything that is not a permutation
  -- of the live set.
  --
  -- IT IS WHAT DELETES THE READ-THAT-WRITES. The old
  -- `ensurePatternSlotsForBatch` reconciled a slot table against the live
  -- candidate set on every GET, which is one of the four rows-on-read paths
  -- section 8 item 9 refuses to carry over. Ordering a live set by its position
  -- in this array, and appending what the array does not name, is the same
  -- answer with nothing written.
  --
  -- A stale id is harmless and is not swept: the read intersects with the live
  -- candidates, and a reorder rewrites the whole array.
  pattern_order TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(pattern_order) AND json_type(pattern_order) = 'array'),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Not a constraint anybody writes against: it is the parent key the composite
  -- foreign keys below need, and SQLite requires the parent columns of a
  -- composite reference to carry a unique index. id is already the primary key,
  -- so this forbids nothing that was not already forbidden; what it buys is
  -- that a Job's copy of cassette_type cannot disagree with this row's.
  UNIQUE (id, cassette_type)
);

-- The owner's own listing. created_at is not in it: id already orders by
-- creation, which is the only order the builder's Batch select has ever shown.
CREATE INDEX idx_ebeam_batches_owner ON ebeam_batches(owner_user_id, id);

-- The runner's way in, from the slot's holdings list. Partial, because a
-- loading with no slot is the own-process path and nothing looks those up by
-- slot.
CREATE INDEX idx_ebeam_batches_slot ON ebeam_batches(slot_id) WHERE slot_id IS NOT NULL;

-- THE JOB. One shot: one window, one current, one dose, one scan step.
--
-- `(current, dose, scan step, window) 묶음 하나. 장비가 한 번에 쏘는 단위.`
CREATE TABLE ebeam_jobs (
  id INTEGER PRIMARY KEY,

  batch_id INTEGER NOT NULL,

  -- A SECOND COPY OF THE BATCH'S CASSETTE, AND THE MOST LOAD-BEARING COLUMN IN
  -- THIS FILE. `A는 카세트마다 다른 창입니다. piece1에서 8mm, piece2에서
  -- 28mm입니다. 글자가 창을 가리키지 않습니다. (카세트, 글자) 쌍이
  -- 가리킵니다.` The old chip_layout_exposure_jobs stored the letter alone
  -- under `CHECK (window_key IN ('A','B','D'))`, so a piece1 row claiming
  -- window D -- a 2" wafer seat, where no chip fits -- was a legal row and only
  -- application code stood between it and the database.
  --
  -- Storing the pair makes the row self-describing: a reader of this table
  -- knows which physical window each Job means without joining. The composite
  -- foreign key below is what stops the copy drifting, so this is a
  -- denormalisation that cannot be wrong rather than one that is kept in step
  -- by hand.
  cassette_type TEXT NOT NULL,

  -- `Job1`, `Job2`, ... and the user cannot change it. Section 2.1: `사용자가
  -- 못 고칩니다`. The schema does not enforce the shape, for the reason the
  -- Batch's name gives, and no route offers a rename.
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),

  -- The three the machine takes together. REAL for the two that are measured
  -- in physical units and INTEGER for the one the machine counts: `scan step은
  -- 자연수여야 합니다` is the old refusal, word for word, and >= 1 is that
  -- sentence as a constraint.
  --
  -- The CHECKs restate the first two refusals (`current는 0보다 커야 합니다`,
  -- `dose는 0보다 커야 합니다`) and deliberately do NOT restate the third,
  -- which is the device-spec floor. That floor is a function of current, dose
  -- and the admin's dwell settings, so it changes without any row changing and
  -- is not a property of this row at all; lib/beta/ebeam-jobs.ts computes it
  -- from packages/scheduling's computeMinPixelResolution and refuses below it.
  current_na REAL NOT NULL CHECK (current_na > 0),
  dose_uc_cm2 REAL NOT NULL CHECK (dose_uc_cm2 > 0),
  scan_step INTEGER NOT NULL CHECK (scan_step >= 1),

  -- HERE AND NOT ON THE PLACEMENT, which the old schema argues in the same
  -- words: `a job is compiled and run as a single write to one physical
  -- cassette window, so every pattern placed under it necessarily shares that
  -- job's window`. A window on the placement would make a physically
  -- impossible Job expressible.
  window_key TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- ON DELETE CASCADE because a Job has no meaning away from its loading, which
  -- is 0007's reasoning for flow_steps.chip_id.
  --
  -- ON UPDATE CASCADE because changing the cassette is a real operation on the
  -- Batch row and the copy above has to follow it. Where the new cassette lacks
  -- a window some Job is on, the paired CHECK below aborts the whole UPDATE,
  -- which is the database refusing exactly what `현재 카세트 타입에 없는
  -- window에 이미 배치된 칩/패턴이 있어 변경할 수 없습니다` refuses in words.
  -- The module checks first and raises that sentence; this is the backstop for
  -- the route that forgets.
  FOREIGN KEY (batch_id, cassette_type) REFERENCES ebeam_batches(id, cassette_type)
    ON DELETE CASCADE ON UPDATE CASCADE,

  -- THE (CASSETTE, LETTER) PAIR, AS THE DATABASE'S OWN RULE. piece1 has A and
  -- B; piece2 has A, B and D. There is no C in either arm and that is not a gap
  -- in the numbering: `장비에는 있고 2″ 웨이퍼 자리입니다`, and piece1's D is a
  -- wafer seat for the same reason. lib/beta/cassette.ts holds all four seats
  -- of both cassettes, wafer seats included, so the absence here is a fact
  -- stated there rather than a letter somebody forgot.
  --
  -- The dimensions are NOT here. Section 5.2 requires one home for the window
  -- table and that home is lib/beta/cassette.ts; what this CHECK states is
  -- which letters exist on which cassette, which is the one half a row can be
  -- wrong about.
  CHECK (
    (cassette_type = 'piece1' AND window_key IN ('A', 'B'))
    OR (cassette_type = 'piece2' AND window_key IN ('A', 'B', 'D'))
  )
);

-- The builder reads a loading's Jobs in creation order and nothing else reads
-- this table. No display_order column, which the three old tables all carried:
-- lib/chip-layout.ts writes each of them as MAX+1 on insert and no screen ever
-- updates one, so the column was a second copy of the row's own id order.
CREATE INDEX idx_ebeam_jobs_batch ON ebeam_jobs(batch_id, id);

-- THE CHIPS IN THE CASSETTE. A rectangle in one window, which the canvas draws
-- behind the placements so a person can see whether a pattern lands on silicon.
--
-- NOT A ROW OF `chips`, AND chip_id IS WHY IT CAN SAY WHICH ONE IT IS. The old
-- surface's chip is anonymous -- `chip1`, `chip2`, a width somebody typed --
-- because that surface has no chip registry. beta has one, so a rehearsal can
-- name the real chip and a later reader can ask whether the pattern placed from
-- a flow step is sitting on that step's own chip. Nullable because the old
-- box's chip is anonymous and must stay addable that way: a bare piece with no
-- flow yet, or somebody else's chip sharing the loading, is a rectangle a
-- person still has to draw.
CREATE TABLE loading_chips (
  id INTEGER PRIMARY KEY,

  batch_id INTEGER NOT NULL,

  -- The same paired copy, for the same reason, and it matters here as much as
  -- on the Job: a chip sitting in piece1's D would be a chip on a wafer seat.
  cassette_type TEXT NOT NULL,

  -- ON DELETE SET NULL, not CASCADE. Deleting a chip from beta must not reach
  -- into somebody's rehearsal and silently remove a rectangle they positioned;
  -- what is left is the anonymous rectangle the old surface would have had all
  -- along.
  chip_id INTEGER REFERENCES chips(id) ON DELETE SET NULL,

  -- `chip1`, `chip2`, ... with the lower-case prefix the old surface assigns,
  -- and editable: the chip list's 이름 column commits on blur.
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),

  window_key TEXT NOT NULL,

  -- Width and centre-x only. `높이는 늘 window 전체라서 center_y가 없고
  -- width_um과 center_x_um만 사용자 것입니다`: the rectangle fills the window's
  -- height, so a centre-y column would be a second way to say the one value the
  -- window already fixes.
  width_um REAL NOT NULL CHECK (width_um > 0),
  center_x_um REAL NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (batch_id, cassette_type) REFERENCES ebeam_batches(id, cassette_type)
    ON DELETE CASCADE ON UPDATE CASCADE,

  CHECK (
    (cassette_type = 'piece1' AND window_key IN ('A', 'B'))
    OR (cassette_type = 'piece2' AND window_key IN ('A', 'B', 'D'))
  )
);

CREATE INDEX idx_loading_chips_batch ON loading_chips(batch_id, id);

-- ONE PLACEMENT: one flow step's pattern, shot by one Job, at one coordinate.
--
-- `공정 flow 스텝 하나가 칩과 레이아웃과 노광 레이어와 도즈를 한꺼번에 풀어
-- 줍니다.` That is section 9's recorded decision for pointing at a flow step
-- rather than at a booking, and it is not relitigated here. A booking is `예약은
-- 전자가 담당자에게 도달한 경로일 뿐이다` -- the path the work arrived by, not
-- the work.
CREATE TABLE loading_placements (
  id INTEGER PRIMARY KEY,

  job_id INTEGER NOT NULL REFERENCES ebeam_jobs(id) ON DELETE CASCADE,

  -- NULLABLE, AND THE NULL IS A FEATURE THE OLD TOOL PAID FOR TWICE.
  --
  -- The old placement held `pattern_key`, a string recomputed from the week's
  -- queue on every read and never a foreign key, so a submission that went away
  -- left a placement pointing at nothing. The builder does not hide those: the
  -- summary counts them (`unresolvedPlacementCount`) and says `사라진 패턴
  -- {n}개가 배치에 남아 있어 이 시간에 포함되지 않았습니다`, and the row draws
  -- as `(사라진 패턴)`.
  --
  -- A real foreign key could have deleted that whole category with CASCADE. It
  -- does not, because the category is honest: a person who placed a pattern and
  -- then lost it should be told their arrangement has a hole in it, not handed
  -- a loading that quietly rearranged itself. CASCADE would also let one
  -- designer's edit of their own flow silently change an operator's rehearsal.
  --
  -- SET NULL therefore, and section 4's history is the reason the cleanup is
  -- nowhere near a read: `예전에 한 번 평범한 페이지 열람이 진짜 배치를 지운 적이
  -- 있어서`. Nothing sweeps these. The person deletes the row when they see it.
  flow_step_id INTEGER REFERENCES flow_steps(id) ON DELETE SET NULL,

  -- Both coordinates, unlike the chip: a pattern sits somewhere inside the
  -- window's height as well as along it.
  center_x_um REAL NOT NULL DEFAULT 0,
  center_y_um REAL NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))

  -- DELIBERATELY NO UNIQUE ON (job_id, flow_step_id). `같은 패턴을 한 Job
  -- 안에서도 여러 번 놓을 수 있습니다`, which the old schema states in its own
  -- words too. One chip carrying four copies of one pattern is a normal
  -- arrangement, and an index here would refuse it.
);

CREATE INDEX idx_loading_placements_job ON loading_placements(job_id);

-- The other direction, which two reads need: what a flow step is already placed
-- into, and the sweep that finds the placements a step's deletion has just
-- emptied.
CREATE INDEX idx_loading_placements_step ON loading_placements(flow_step_id)
  WHERE flow_step_id IS NOT NULL;

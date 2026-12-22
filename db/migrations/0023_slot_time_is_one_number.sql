-- Unit 23: a 공정 슬롯's time is one number.
--
-- `사용 시간과 슬롯으로 열어줄 시간을 구분 지을 이유가 없음. 그냥 슬롯 시간만
-- 설정하도록.`
--
-- 0006 asked for a window and a budget inside it, and 0013 carried that split
-- forward: duration_minutes is how long the operator is giving and
-- capacity_minutes is how much of it a designer may book. The owner has now
-- said the distinction was never real. What is left is the window's own
-- length, and every minute of it is bookable.
--
-- THE COLUMN GOES RATHER THAN BEING KEPT IN STEP WITH THE OTHER. A column that
-- must always equal another is a bug waiting for the one write that forgets,
-- and 0013 needed two constraints to hold the pair together. Both go with it.
-- (starts_at IS NOT NULL) = (duration_minutes IS NOT NULL) now carries the
-- whole window pairing on its own, and the ceiling has nothing left to compare.
--
-- One consequence worth stating rather than discovering: capacity_minutes had
-- no grid, so the budget was settable to any whole minute. duration_minutes is
-- a multiple of thirty, so from here the bookable figure moves in half hours.
-- That is `사용시간은 30분단위로 조정` applied to the one number that is left.
--
-- A REBUILD RATHER THAN ALTER TABLE ... DROP COLUMN, measured rather than
-- assumed. SQLite under better-sqlite3 here is 3.49.2 and does have DROP
-- COLUMN, but it refuses a column the table's own CHECKs still name and two of
-- them name this one. Against a copy of a database at version 22 it fails with
--
--   error in table slots after drop column: no such column: capacity_minutes
--
-- and dropping the two bookings triggers first does not change that answer,
-- which is how the CHECKs rather than the trigger bodies are known to be the
-- cause. So this is 0013's 12-step rebuild again, and for 0013's reasons:
-- bookings references slots, scripts/migrations.ts runs every migration with
-- PRAGMA foreign_keys off and runs foreign_key_check inside the same
-- transaction, and nothing references slots_new, so the rename rewrites no
-- other table's schema.

-- Dropped before the rebuild and recreated after it, so ALTER TABLE ... RENAME
-- never rewrites a trigger body. Each reads the column that is going, and
-- duration_minutes answers the same question about the same rows: the two
-- columns were NULL together, so "does this slot ration minutes" has the same
-- answer read off either one.
--
-- bookings itself is not rebuilt. Nothing about a booking changed.
DROP TRIGGER bookings_hold_matches_slot_insert;
DROP TRIGGER bookings_hold_matches_slot_update;

CREATE TABLE slots_new (
  id INTEGER PRIMARY KEY,

  opened_by INTEGER NOT NULL REFERENCES users(id),

  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- The window half. NULL here is not an unfilled field: it is the row saying
  -- it is a date rather than a window. Both column rules are 0013's, unchanged,
  -- and that file argues them.
  starts_at TEXT CHECK (starts_at IS NULL OR starts_at IS strftime('%Y-%m-%d %H:%M:%S', starts_at)),

  -- WHAT THE OPERATOR TYPES, AND THE WHOLE OF WHAT THEY ARE GIVING. The end
  -- instant is derived from it by lib/beta/lab-time.ts and stored nowhere, and
  -- lib/beta/bookings.ts measures a booking against it.
  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes % 30 = 0)
  ),

  -- The date half, and the whole of it. 0013 gives the argument for a
  -- lab-local calendar date and for the strftime round trip.
  on_date TEXT CHECK (on_date IS NULL OR on_date IS strftime('%Y-%m-%d', on_date)),

  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  operator_memo TEXT CHECK (operator_memo IS NULL OR length(trim(operator_memo)) BETWEEN 1 AND 2000),

  requirement_set TEXT,

  closed_at TEXT CHECK (closed_at IS NULL OR closed_at IS strftime('%Y-%m-%d %H:%M:%S', closed_at)),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),


  CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT NULL)),

  CHECK ((step_type IN ('ebeam_litho')) = (starts_at IS NOT NULL)),

  -- The window pairing, whole. 0013 needed two of these because two columns
  -- answered to the start; one column is one line.
  CHECK ((starts_at IS NOT NULL) = (duration_minutes IS NOT NULL)),

  CHECK ((starts_at IS NULL) = (on_date IS NOT NULL)),

  CHECK (starts_at IS NULL OR strftime('%M:%S', starts_at) IN ('00:00', '30:00')),

  CHECK (requirement_set IS NULL OR (requirement_set = 'kanc_ebeam_v1' AND step_type = 'ebeam_litho'))
);

-- No arithmetic, and deliberately none attempted. A window that was giving out
-- fewer minutes than it was open for now gives out all of them, which is what
-- the owner asked for, and widening what a slot offers cannot invalidate a
-- booking already measured against the narrower figure.
INSERT INTO slots_new (id, opened_by, step_type, starts_at, duration_minutes,
                       on_date, beam_current_na, operator_memo, requirement_set, closed_at, created_at)
  SELECT id, opened_by, step_type, starts_at, duration_minutes,
         on_date, beam_current_na, operator_memo, requirement_set, closed_at, created_at
    FROM slots;

DROP TABLE slots;

ALTER TABLE slots_new RENAME TO slots;

-- Both recreated because the indexes went with the dropped table, and both
-- unchanged. 0013 says what each is still for.
CREATE INDEX idx_slots_open ON slots(closed_at, starts_at);

CREATE INDEX idx_slots_opened_by ON slots(opened_by, starts_at);

-- A booking holds minutes exactly when the slot it names has minutes to give.
-- Word for word 0013's rule, against the column a reservation is measured
-- against. The subquery answers NULL for a slot_id that does not exist, which
-- makes the WHEN clause NULL and fires nothing; the foreign key is what
-- refuses that row.
CREATE TRIGGER bookings_hold_matches_slot_insert
BEFORE INSERT ON bookings
FOR EACH ROW
WHEN (NEW.reserved_minutes IS NULL)
     <> (SELECT s.duration_minutes IS NULL FROM slots s WHERE s.id = NEW.slot_id)
BEGIN
  SELECT RAISE(ABORT, 'a booking reserves minutes only in a slot that rations them');
END;

CREATE TRIGGER bookings_hold_matches_slot_update
BEFORE UPDATE OF reserved_minutes, slot_id ON bookings
FOR EACH ROW
WHEN (NEW.reserved_minutes IS NULL)
     <> (SELECT s.duration_minutes IS NULL FROM slots s WHERE s.id = NEW.slot_id)
BEGIN
  SELECT RAISE(ABORT, 'a booking reserves minutes only in a slot that rations them');
END;

-- Unit 148: a 공정 슬롯 is a day, and the e-beam's day also says how many minutes.
--
-- `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을 안하는데 뭐하러
-- 시간을 넣었어. 그냥 날짜만 하자.`
--
-- THE HOUR WAS A FACT NOBODY DECIDED. The lab agrees which DAY an e-beam run
-- happens on and never which hour, so every value starts_at has ever held was
-- typed to satisfy a form rather than to record a decision. 0013 introduced the
-- column, 0023 and 0025 carried it forward, and in all that time nothing read it
-- except the listing's own cut, the form that demanded it and the SELECT that
-- fetched it. No overlap check consults it: `overlap` and `conflict` appear
-- nowhere in lib/beta/slots.ts, lib/beta/slot-placement.ts or
-- lib/beta/booking-guards.ts. No screen prints it, because
-- `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지 말자` took it off the card.
--
-- AND BECAUSE THE LISTING CUT A WINDOW OFF AT ITS END INSTANT, THE INVENTED
-- NUMBER DELETED REAL SLOTS. `listOpenSlots` asked whether
-- `datetime(starts_at, '+<duration> minutes') > now`, so a 30-minute e-beam
-- window opened for a morning stopped being offered half an hour later and the
-- designer who came in that afternoon saw nothing on the day the lab was
-- actually running. With the hour hidden from the card there was no sign on the
-- screen of why. This file takes the hour out of the table rather than widening
-- that comparison, because a query that reads a number nobody chose is still
-- answering the wrong question.
--
-- WHAT STAYS IS duration_minutes, WHICH IS NOT THE HOUR AND IS NOT A WINDOW
-- EITHER. `가용시간 (분)` is what the lab gives that day, and it is the
-- denominator every e-beam reservation is measured against:
-- `remainingMinutes` is `durationMinutes - reservedMinutes`, and
-- `bookings_hold_matches_slot_insert` below keys a booking's right to hold
-- minutes on this column being non-null. Dropping it would make the e-beam
-- column unlimited, which is not what was asked for.
--
-- THREE CHECKS BECOME ONE, AND THE ONE IS THE RULE THE OTHER TWO WERE SPELLING
-- BETWEEN THEM. 0025 held:
--
--     (step_type IN ('ebeam_litho')) = (starts_at IS NOT NULL)   -- e-beam is a window
--     (starts_at IS NOT NULL) = (duration_minutes IS NOT NULL)   -- a window has a length
--     (starts_at IS NULL) = (on_date IS NOT NULL)                -- one shape or the other
--
-- Substituting the first into the second gives
-- `(step_type IN ('ebeam_litho')) = (duration_minutes IS NOT NULL)`, which is
-- the single CHECK below and is the invariant worth keeping: THE E-BEAM IS
-- RATIONED AND THE OTHER TWO ARE NOT. The third collapses into `on_date NOT
-- NULL`, because with no second shape to be the alternative every slot carries
-- a day. So the pairing that used to say "e-beam means a clock" now says
-- "e-beam means minutes", and nothing that was unwritable before is writable
-- now.
--
-- The half-hour CHECK on starts_at goes with its column. duration_minutes keeps
-- its own `% 30` rule, because 가용시간 is still agreed in half hours.
--
-- A REBUILD FOR BOTH TABLES, AND NOT BECAUSE OF THE NOT NULL. Measured on
-- SQLite 3.45.3: `ALTER TABLE slots DROP COLUMN starts_at` fails with
-- `error in table slots after drop column: no such column: starts_at`, and
-- `ALTER TABLE slot_timetable_schedules DROP COLUMN time_of_day` fails the same
-- way. DROP COLUMN refuses a column named in a table constraint, and both of
-- these are named in several. So this is 0025's twelve-step rebuild again, for
-- 0025's reasons: bookings references slots, scripts/migrations.ts runs every
-- migration with PRAGMA foreign_keys off and runs foreign_key_check inside the
-- same transaction, and nothing references slots_new.


-- Dropped before the rebuild and recreated after it, so ALTER TABLE ... RENAME
-- never rewrites a trigger body. 0023's reason, unchanged, and neither trigger's
-- rule changes here: a booking still holds minutes exactly when the slot it
-- names has minutes to give, and duration_minutes is still the column that says
-- so.
DROP TRIGGER bookings_hold_matches_slot_insert;
DROP TRIGGER bookings_hold_matches_slot_update;

CREATE TABLE slots_new (
  id INTEGER PRIMARY KEY,

  -- 0025's column and 0025's rule. NULL means the lab's timetable put this here.
  opened_by INTEGER REFERENCES users(id),

  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- HOW MANY MINUTES THIS DAY GIVES, or nothing for a day that rations none.
  --
  -- `가용시간 (분)`, which is the name lib/i18n.ts has given it since 23 and is
  -- the name that was already right: a length with no start is not a window, it
  -- is an allowance. `사용 시간과 슬롯으로 열어줄 시간을 구분 지을 이유가 없음.`
  --
  -- Half hours, which is the grain the lab agrees in and 0023's rule word for
  -- word. The `typeof` clause is not here because INTEGER affinity plus `> 0`
  -- is what 0013 and 0023 already settled for this column; 0040 argues the
  -- stricter form for its own copy, where the value arrives from a form rather
  -- than from a registry.
  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes % 30 = 0)
  ),

  -- THE DAY, AND NOW THE ONLY ANSWER TO WHEN A SLOT IS.
  --
  -- NOT NULL, WHICH IS THE WHOLE SHAPE CHANGE. 0013 made this the column the
  -- date-only shape used and left it NULL on every e-beam row, so a slot's day
  -- lived in one of two places and the e-beam's was inside a UTC instant. Every
  -- reader that wanted a date therefore had to convert, and that conversion is
  -- the one `slot-calendar.ts` warned about: an e-beam window at 00:30 on the
  -- 24th is stored as 15:30 on the 23rd, so a reader slicing the stored text put
  -- the slot on the wrong day on one lab evening in three. With the column non-
  -- null on every row that class of bug is not fixed, it is unwritable: there is
  -- no second route to a slot's date to get wrong.
  --
  -- THE LAB'S CALENDAR AND NOT UTC, unchanged from 0013. "The e-beam runs on the
  -- 24th" is a statement about the lab's calendar rather than about an instant,
  -- which is exactly why it survived the column that was an instant.
  on_date TEXT NOT NULL CHECK (on_date IS strftime('%Y-%m-%d', on_date)),

  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  -- 0025's column and 0025's rule, which that file argues: nullable even on an
  -- e-beam row, because the figure arrived after rows already existed and
  -- `nobody said` has to stay representable.
  ebeam_loading_count INTEGER,

  operator_memo TEXT CHECK (operator_memo IS NULL OR length(trim(operator_memo)) BETWEEN 1 AND 2000),

  requirement_set TEXT,

  closed_at TEXT CHECK (closed_at IS NULL OR closed_at IS strftime('%Y-%m-%d %H:%M:%S', closed_at)),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  in_charge_user_id INTEGER REFERENCES users(id),

  -- 0025's two placement columns and 0025's rules. Both unchanged.
  placed_by_timetable TEXT,

  -- Still not on_date and still not derivable from it, though one of 0025's two
  -- reasons for that has gone with starts_at. The reason that remains is the one
  -- that mattered: this is the occurrence's identity, so it does not move when an
  -- operator shifts the slot's own day, and that is what stops the next placement
  -- run reading a moved slot as a missing one.
  --
  -- The retired half of 0025's argument is worth naming so nobody restores it. It
  -- said a placed e-beam slot's date "lives inside a UTC instant" and that
  -- reading it back meant writing the lab's offset into SQL. That is no longer
  -- true of any row, and it is not what keeps this column.
  placed_for_date TEXT CHECK (placed_for_date IS NULL OR placed_for_date IS strftime('%Y-%m-%d', placed_for_date)),


  -- 0006's line, unchanged. That file argues it.
  CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT NULL)),

  -- THE E-BEAM IS RATIONED AND NOTHING ELSE IS. The header derives this from the
  -- three CHECKs it replaces.
  --
  -- Written against the set of step types rather than against the minutes, which
  -- is 0013's idiom for the beam current and the loading count and is right for
  -- the same reason: being rationed is a property of this process. A future step
  -- type that rations minutes joins the set here, and one that does not reads
  -- this line and is already correct.
  --
  -- It is a biconditional, so both halves hold. An e-beam slot with no 가용시간
  -- is unwritable, which is what keeps every e-beam reservation measurable. A CVD
  -- or dicing slot carrying 가용시간 is unwritable too, which is what keeps
  -- `슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식` true: those days cannot
  -- acquire a ceiling by an UPDATE, and the triggers below therefore cannot start
  -- demanding minutes of a booking into one.
  CHECK ((step_type IN ('ebeam_litho')) = (duration_minutes IS NOT NULL)),

  CHECK (requirement_set IS NULL OR (requirement_set = 'kanc_ebeam_v1' AND step_type = 'ebeam_litho')),

  CHECK (ebeam_loading_count IS NULL OR ebeam_loading_count > 0),

  CHECK (ebeam_loading_count IS NULL OR step_type IN ('ebeam_litho')),

  CHECK ((opened_by IS NULL) = (placed_by_timetable IS NOT NULL)),

  CHECK ((placed_by_timetable IS NULL) = (placed_for_date IS NULL)),

  CHECK (placed_by_timetable IS NULL OR (
       (placed_by_timetable IN ('cvd_oxide_lp', 'cvd_oxide_pe') AND step_type = 'cvd')
    OR (placed_by_timetable = 'chip_dicing' AND step_type = 'dicing')
    OR (placed_by_timetable = 'ebeam_window' AND step_type = 'ebeam_litho')
  ))
);

-- EVERY ROW KEEPS ITS DAY, AND AN E-BEAM ROW GETS THE DAY ITS INSTANT WAS ALWAYS
-- IN. This is the one piece of arithmetic in the file and the one thing in it
-- that can be wrong, so it is worth being exact about what it computes.
--
-- A date row already holds the lab's calendar date and is copied across
-- untouched. An e-beam row holds a UTC instant, and the day the lab means by it
-- is the day that instant falls on in Seoul, which is nine hours later. 15:30 on
-- the 23rd is half past midnight on the 24th, and the 24th is the day the
-- operator opened the slot for.
--
-- THE OFFSET IS WRITTEN DOWN HERE AND lib/beta/lab-time.ts REFUSES TO WRITE IT
-- DOWN, AND BOTH ARE RIGHT. That file reads the offset from the zone database
-- because running code has to stay correct in a zone whose rules change.
-- A migration cannot call it: a .sql file is handed to `db.exec`. What it can do
-- instead is be a statement about the rows that exist at one moment, and those
-- rows are all later than 1988, which is the last year Korea observed summer
-- time. +9 is therefore exact for every row this will ever convert. 0013 made the
-- same call in the same situation and wrote the same expression.
--
-- IT IS CHECKED PER ROW RATHER THAN ARGUED. scripts/check-slot-day-migration.ts
-- recomputes each converted day through lab-time.ts's own zone-database route and
-- compares the two answers row by row, and for a placed slot it also compares
-- against `placed_for_date`, which the timetable set from the lab's calendar
-- before any of this arithmetic existed. A reviewer re-runs that script rather
-- than re-reading this paragraph.
--
-- THE NOT NULL ON on_date IS THE BACKSTOP AND NOT A HOPE. `date()` answers NULL
-- for a string it cannot read, so a row whose starts_at was not a timestamp would
-- fail the column rather than land on no day, and the whole file would roll back.
-- The old column's round-trip CHECK makes that unreachable; the point is that it
-- does not have to be believed.
INSERT INTO slots_new (id, opened_by, step_type, duration_minutes, on_date,
                       beam_current_na, ebeam_loading_count, operator_memo,
                       requirement_set, closed_at, created_at, in_charge_user_id,
                       placed_by_timetable, placed_for_date)
  SELECT id, opened_by, step_type, duration_minutes,
         CASE WHEN starts_at IS NULL THEN on_date ELSE date(starts_at, '+9 hours') END,
         beam_current_na, ebeam_loading_count, operator_memo,
         requirement_set, closed_at, created_at, in_charge_user_id,
         placed_by_timetable, placed_for_date
    FROM slots;

DROP TABLE slots;

ALTER TABLE slots_new RENAME TO slots;

-- All four recreated because the indexes went with the dropped table. The first
-- two now lead to on_date where they led to starts_at, which is not a
-- transliteration: `listOpenSlots` is `WHERE closed_at IS NULL AND on_date >= ?`
-- after this unit, so the first index covers that read whole where before it
-- carried a column the WHERE did not mention.
CREATE INDEX idx_slots_open ON slots(closed_at, on_date);

CREATE INDEX idx_slots_opened_by ON slots(opened_by, on_date);

CREATE INDEX idx_slots_in_charge ON slots(in_charge_user_id) WHERE in_charge_user_id IS NOT NULL;

-- 0025's index, unchanged, and still what the placer's ON CONFLICT targets.
CREATE UNIQUE INDEX idx_slots_placed
  ON slots(placed_by_timetable, placed_for_date)
  WHERE placed_by_timetable IS NOT NULL;

-- Both recreated unchanged. 0013 states the rule and 0023 restates it against
-- duration_minutes, which is still the column a reservation is measured against
-- and is now the only one.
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


-- AND THE SAME COLUMN ONE STEP EARLIER, in the rule that decides what a placed
-- slot will hold.
--
-- 0040 gave a standing run a `time_of_day` so the placer could build a window's
-- start from it. There is no window to start, so the column has nothing left to
-- say, and a form that went on asking for it would be asking the lab to decide
-- the one thing it has said it does not decide.
--
-- TWO CHECKS BECOME ONE HERE TOO, by the same substitution the header makes
-- about slots. 0040 held `(time_of_day IS NULL) = (duration_minutes IS NULL)`
-- beside a per-key CHECK naming `time_of_day`. With the column gone, the per-key
-- CHECK names `duration_minutes` instead and the pairing has nothing left to
-- pair: a run either names an allowance or does not, and which runs may is what
-- the key already decides.
--
-- 그 시각을 누가 고쳐 놨더라도 사라진다, deliberately. The stored value may differ
-- from the one 0040 seeded, because the form has been able to change it since
-- unit 150. It is still the hour nobody decided, so dropping it is the point
-- rather than a loss, and no placed slot moves: every one of them already holds
-- its own day.
CREATE TABLE slot_timetable_schedules_new (
  timetable_key TEXT PRIMARY KEY
    CHECK (timetable_key IN ('cvd_oxide_lp', 'cvd_oxide_pe', 'chip_dicing', 'ebeam_window')),

  anchor_date TEXT NOT NULL CHECK (anchor_date IS strftime('%Y-%m-%d', anchor_date)),

  -- 0040's column and 0040's argument for the typeof clause, measured there.
  every_weeks INTEGER NOT NULL CHECK (typeof(every_weeks) = 'integer' AND every_weeks > 0),

  -- The 가용시간 a placed slot of this run carries. 0040's rule, unchanged.
  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (
      typeof(duration_minutes) = 'integer' AND duration_minutes > 0 AND duration_minutes % 30 = 0
    )
  ),

  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  ebeam_loading_count INTEGER CHECK (
    ebeam_loading_count IS NULL OR (
      typeof(ebeam_loading_count) = 'integer' AND ebeam_loading_count > 0
    )
  ),

  -- WHICH COLUMNS EACH RUN MAY FILL, which is 0040's CHECK with the allowance
  -- standing where the clock time stood. The key decides the process and the
  -- process decides all three: an oxide or dicing run is a bare day that rations
  -- nothing, and the e-beam run names an allowance and a current.
  --
  -- It is the same sentence the slots table's own rationing CHECK makes, one step
  -- earlier, which is what keeps a schedule from placing a slot the column would
  -- refuse.
  CHECK (
       (timetable_key IN ('cvd_oxide_lp', 'cvd_oxide_pe', 'chip_dicing')
          AND duration_minutes IS NULL
          AND beam_current_na IS NULL
          AND ebeam_loading_count IS NULL)
    OR (timetable_key = 'ebeam_window'
          AND duration_minutes IS NOT NULL
          AND beam_current_na IS NOT NULL)
  )
);

-- Every row carried across with its bytes but one column. No arithmetic: a
-- schedule's remaining five fields mean exactly what they meant, and the rule
-- this file relaxes is one a surviving row already satisfies.
INSERT INTO slot_timetable_schedules_new
    (timetable_key, anchor_date, every_weeks, duration_minutes, beam_current_na, ebeam_loading_count)
  SELECT timetable_key, anchor_date, every_weeks, duration_minutes, beam_current_na, ebeam_loading_count
    FROM slot_timetable_schedules;

DROP TABLE slot_timetable_schedules;

ALTER TABLE slot_timetable_schedules_new RENAME TO slot_timetable_schedules;

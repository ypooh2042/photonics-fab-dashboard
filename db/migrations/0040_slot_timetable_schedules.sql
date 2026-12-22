-- Unit 150: when each standing run goes out, as rows the lab can change.
--
-- `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` 0025 put the lab's four
-- standing runs in lib/beta/slot-timetables.ts, where every figure about them is
-- a literal in a TypeScript file. So moving the e-beam window off Tuesday, or
-- taking the oxide runs weekly, is a deploy, and the people who actually decide
-- those three things cannot do either.
--
-- ONLY THE SCHEDULE COMES DOWN HERE, WHICH IS THE WHOLE SCOPE OF THIS FILE.
-- `주기·시간·요일` names a cadence, a clock time and a weekday, and nothing
-- about which runs the lab has or which process each one is. Those stay in code
-- and in 0025's own CHECK, which enumerates the four keys against the step type
-- each one places for. A timetable that became a row would make that CHECK
-- unwritable, and adding a fifth standing run is still the deliberate act 0025
-- says it is.
--
-- THERE IS NO WEEKDAY COLUMN, for the reason slot-timetables.ts gives about the
-- field it does not have: the cadence counts whole weeks from the anchor, so
-- every occurrence falls on the anchor's own weekday by construction. Editing
-- `요일` is editing `anchor_date` to a date that falls on the new weekday, and a
-- second column could only ever disagree with the first.
--
-- FOUR ROWS, SEEDED WITH WHAT THE CODE SAYS TODAY, so the table is complete the
-- moment it exists and no reader has to handle a run that has no schedule. The
-- values below are a second copy of DEFAULT_SLOT_TIMETABLE_SCHEDULES in
-- lib/beta/slot-timetables.ts, which is 0025's own situation with its key-to-
-- step-type CHECK, and it gets 0025's own answer:
-- schema-slot-timetable-schedules.test.ts reads these rows back out of a
-- migrated database and checks them against that record, so the two statements
-- cannot drift.
--
-- NO updated_at, which is 0028's call about notice_lines and is right for the
-- same reason. audit_log is the only record of what a run's schedule used to be,
-- and a timestamp saying when it last changed is not one.
--
-- A NEW TABLE AND NOT COLUMNS ON slots. A slot is one occurrence the lab has
-- committed to; this is the rule that decides which occurrences there will be.
-- Putting the rule on the occurrence would be a copy of it per row, and editing
-- the rule would then have to decide what to do with every row that disagrees.
-- The unit deliberately does not move an already placed slot: changing a
-- schedule changes what the placer offers next, and a placed slot that the new
-- schedule no longer calls for stays where it is for an operator to close or
-- defer. A placed slot can carry a reservation, and a form that silently moved
-- the day somebody was promised would be the worse answer.
CREATE TABLE slot_timetable_schedules (
  -- The run this schedule belongs to. 0025's four keys, enumerated here for
  -- that file's reason: the set of standing runs is a decision and not data, so
  -- a fifth key is unwritable rather than merely unknown to the build.
  timetable_key TEXT PRIMARY KEY
    CHECK (timetable_key IN ('cvd_oxide_lp', 'cvd_oxide_pe', 'chip_dicing', 'ebeam_window')),

  -- The first date the run goes out on, and therefore its weekday.
  --
  -- The round trip is 0025's idiom for every date column and catches a day the
  -- calendar does not have: a GLOB of digit classes lets 2026-02-31 through, and
  -- a run anchored on a date that does not exist would place its slots on 03-03.
  anchor_date TEXT NOT NULL CHECK (anchor_date IS strftime('%Y-%m-%d', anchor_date)),

  -- 1 for weekly, 2 for 격주.
  --
  -- WHOLE WEEKS AND THEREFORE A WHOLE NUMBER, AND typeof IS WHAT SAYS SO.
  -- Measured on this SQLite, 3.49.2: `every_weeks > 0` on its own admits the
  -- text `abc` and the real `2.5`, because INTEGER affinity stores what it
  -- cannot convert and SQLite orders text above every number. 2.5 is the sharp
  -- one. The cadence is multiplied by seven and added to the anchor, so two and
  -- a half weeks is seventeen and a half days, and the run's dates would come
  -- out of fractional day arithmetic nobody wrote. The ordering also makes `abc`
  -- read as a legal cadence rather than as a refused one.
  every_weeks INTEGER NOT NULL CHECK (typeof(every_weeks) = 'integer' AND every_weeks > 0),

  -- The lab-local time of day a window run opens at, as `HH:MM`.
  --
  -- THREE CLAUSES AND EACH ONE REFUSES SOMETHING THE OTHERS ADMIT. The round
  -- trip is what makes `9:30`, `10:00:00` and the empty string unwritable, and
  -- it alone admits `10:15`. The minute clause is 0025's half-hour grid for
  -- starts_at, stated against this column's own shape, because a placed window's
  -- start is built from this value and that CHECK would refuse it. And the upper
  -- bound is here because SQLite reads `24:00` as a time and round-trips it,
  -- measured on 3.49.2, while labLocalToStoredUtc refuses it: a bound the
  -- database kept looser than the code would be a stored value no placement run
  -- could ever use.
  time_of_day TEXT CHECK (
    time_of_day IS NULL OR (
         time_of_day IS strftime('%H:%M', '2000-01-01 ' || time_of_day)
     AND strftime('%M', '2000-01-01 ' || time_of_day) IN ('00', '30')
     AND time_of_day <= '23:30'
    )
  ),

  -- 0025's rule for the column this becomes, plus the typeof clause every_weeks
  -- above argues for. `%` coerces, so `'abc' % 30 = 0` is true and the bare rule
  -- would admit a length that is not a number at all.
  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (
      typeof(duration_minutes) = 'integer' AND duration_minutes > 0 AND duration_minutes % 30 = 0
    )
  ),

  -- The six settings the column runs at, which is 0013's and 0025's list. A
  -- seventh is unwritable here as well as there, so a schedule cannot name a
  -- current that would roll the placement run back mid-transaction.
  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  -- The default `이빔 로딩 횟수` a placed window starts with, which a 공정
  -- 관리자 then changes on the individual slot.
  --
  -- Nullable even on the e-beam row, which is 0025's own call about the slots
  -- column this feeds: the count is `settable` and not `required`, so `nobody
  -- said` is a state that stays representable and a schedule may decline to
  -- name one.
  ebeam_loading_count INTEGER CHECK (
    ebeam_loading_count IS NULL OR (
      typeof(ebeam_loading_count) = 'integer' AND ebeam_loading_count > 0
    )
  ),

  -- A window run names a start and a length, or neither. The pairing 0025 makes
  -- about starts_at and duration_minutes, one step earlier: a schedule holding a
  -- time and no length would place a window the column refuses.
  CHECK ((time_of_day IS NULL) = (duration_minutes IS NULL)),

  -- WHICH COLUMNS EACH RUN MAY FILL, which is the step type's own rule reaching
  -- this table without the step type being in it.
  --
  -- The key decides the process, in 0025's CHECK and in slot-timetables.ts, and
  -- the process decides all three of these: a `cvd` or `dicing` slot is a bare
  -- lab date with no current and nothing to load, and an `ebeam_litho` slot is a
  -- window that must name a current. Copying step_type into this table would
  -- state the mapping a third time and let an UPDATE leave the two disagreeing;
  -- naming the keys states it once more in the shape 0025 already reads.
  CHECK (
       (timetable_key IN ('cvd_oxide_lp', 'cvd_oxide_pe', 'chip_dicing')
          AND time_of_day IS NULL
          AND beam_current_na IS NULL
          AND ebeam_loading_count IS NULL)
    OR (timetable_key = 'ebeam_window'
          AND time_of_day IS NOT NULL
          AND beam_current_na IS NOT NULL)
  )
);

-- The lab's four runs as they stand on the day this file was written. Every
-- figure is the one lib/beta/slot-timetables.ts already held, so applying this
-- migration changes what the placer does by nothing at all, and that is the
-- property schema-slot-timetable-schedules.test.ts checks rather than asserts.
--
-- The two oxide anchors are a week apart, which is the whole of `주마다 번갈아`:
-- two 격주 runs offset by a week produce one weekly alternation out of the same
-- arithmetic every other run uses.
INSERT INTO slot_timetable_schedules
    (timetable_key,   anchor_date,  every_weeks, time_of_day, duration_minutes, beam_current_na, ebeam_loading_count)
VALUES
    ('cvd_oxide_lp', '2026-11-20', 2,           NULL,        NULL,             NULL,            NULL),
    ('cvd_oxide_pe', '2026-11-27', 2,           NULL,        NULL,             NULL,            NULL),
    ('chip_dicing',  '2026-11-20', 2,           NULL,        NULL,             NULL,            NULL),
    ('ebeam_window', '2026-11-24', 2,           '10:00',     30,               20,              1);

-- Unit 25: the runs that go out on a timetable, already on the calendar.
--
-- `LP Oxide 500nm 증착과 PE Oxide 증착은 주마다 번갈아 run이 나감. 나가는 날은
-- 금요일. 따라서 LP Oxide run과 PE Oxide run은 별도 슬롯 열기 없이도 매주
-- 금요일마다 번갈아 배치해주면 됨.` `칩 다이싱도 격주로 run이 나감.` `이빔의
-- 경우 격주로 30분은 반드시 열어주기로 합의함. 일자는 화요일.`
--
-- A PLACED SLOT IS A REAL ROW AND NOT A DERIVED VIEW. The owner needs these
-- closable (`슬롯 닫기 기능은 일단 놔두기`), editable and 담당자-swappable
-- (`공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해`), and a view is
-- none of the three. So something materialises rows for a horizon ahead, and
-- the whole of what this file does is make running that thing twice harmless.
--
-- THE IDENTITY IS IN THE SCHEMA, WHICH IS THE ONE DECISION EVERYTHING ELSE
-- FOLLOWS FROM. A placed slot carries the timetable that placed it and the
-- lab-local date that timetable was speaking about, and the unique index below
-- is what refuses the second copy. The generator therefore has no WHERE clause
-- deciding what already exists: it offers every occurrence in its horizon and
-- the database keeps the ones that are new. lib/beta/slot-placement.ts is that
-- statement and holds no query of its own.
--
-- AND IT IS WHY A CLOSED SLOT CANNOT COME BACK. Closing is a soft close, as
-- 0006 established and every file since has kept, so a closed placed slot still
-- holds its (timetable, date) identity and the next run's insert is refused by
-- the index rather than by somebody remembering to filter on closed_at. `부득이한
-- 사유로 슬롯을 닫아야 하는 경우도 있으므로` is held by the index, not by care.
-- Measured on this SQLite, 3.49.2: the second insert reports 0 changes and the
-- row's closed_at is untouched.
--
-- A REBUILD, AND opened_by IS THE ONLY REASON FOR IT. Every other column this
-- file adds could have been an ALTER TABLE ADD COLUMN, including the pairing
-- CHECKs: measured on this SQLite, ADD COLUMN accepts a CHECK that names an
-- earlier column and enforces it in both directions. Relaxing a NOT NULL is the
-- one thing ALTER cannot do -- there is no ALTER COLUMN at all, measured as
-- `near "ALTER": syntax error` -- so this is 0023's twelve-step rebuild again,
-- and for 0023's reasons: bookings references slots, scripts/migrations.ts runs
-- every migration with PRAGMA foreign_keys off and runs foreign_key_check
-- inside the same transaction, and nothing references slots_new, so the rename
-- rewrites no other table's schema.


-- Dropped before the rebuild and recreated after it, so ALTER TABLE ... RENAME
-- never rewrites a trigger body. 0023's reason, unchanged, and neither trigger's
-- rule changes here: a booking still holds minutes exactly when the slot it
-- names has minutes to give.
DROP TRIGGER bookings_hold_matches_slot_insert;
DROP TRIGGER bookings_hold_matches_slot_update;

CREATE TABLE slots_new (
  id INTEGER PRIMARY KEY,

  -- NULLABLE NOW, AND NULL MEANS NOBODY OPENED THIS. The timetable did.
  --
  -- This is the one column in the table whose rule this file changes rather than
  -- carries forward, and the alternatives were worse in the same way. A synthetic
  -- `system` row in users would put a person-shaped thing that is not a person
  -- into the table every attribution on this surface joins against. Defaulting
  -- to whoever ran the generator would make a placed slot look like one operator's
  -- promise, which is exactly the thing 0024 refused to do to in_charge_user_id
  -- and for the same reason: it asserts something nobody decided.
  --
  -- What it costs is that every reader of this column has to mean it. slots.ts's
  -- SELECT_SLOTS joins users on it and that join had to become a LEFT JOIN in
  -- the same unit, because an inner join would have dropped every placed slot
  -- from every listing silently. The paired CHECK at the bottom is what makes
  -- the NULL legible rather than merely tolerated.
  opened_by INTEGER REFERENCES users(id),

  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- The window half and the date half, 0023's rules word for word. That file
  -- argues both, and nothing a timetable does changes either: a placed e-beam
  -- slot is a window on the half-hour grid like any other, and a placed oxide
  -- slot is a lab-local calendar date like any other.
  starts_at TEXT CHECK (starts_at IS NULL OR starts_at IS strftime('%Y-%m-%d %H:%M:%S', starts_at)),

  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes % 30 = 0)
  ),

  on_date TEXT CHECK (on_date IS NULL OR on_date IS strftime('%Y-%m-%d', on_date)),

  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  -- HOW MANY TIMES THE COLUMN IS LOADED INSIDE THIS WINDOW. `이빔의 경우 ...
  -- 로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.`
  --
  -- NULLABLE EVEN FOR AN E-BEAM SLOT, which is deliberately not the
  -- biconditional beam_current_na gets two lines up. The current has been
  -- required since 0006, so every e-beam row in the database has one. This
  -- column is new, so every e-beam row already stored has nobody's answer, and
  -- backfilling a number would invent a fact about windows the lab has already
  -- run. 0024 made the same call about in_charge_user_id in the same words:
  -- "nobody has decided yet" is a state that has to be representable. The unit
  -- that counts chips against this figure is the one that decides what to do
  -- with a NULL, and it is not this one.
  ebeam_loading_count INTEGER,

  operator_memo TEXT CHECK (operator_memo IS NULL OR length(trim(operator_memo)) BETWEEN 1 AND 2000),

  requirement_set TEXT,

  closed_at TEXT CHECK (closed_at IS NULL OR closed_at IS strftime('%Y-%m-%d %H:%M:%S', closed_at)),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  in_charge_user_id INTEGER REFERENCES users(id),

  -- WHICH TIMETABLE PLACED THIS ROW, and the whole of what distinguishes LP
  -- oxide from PE oxide anywhere in this system.
  --
  -- NO SECOND COLUMN NAMING THE PROCESS VARIANT, which was the other way to
  -- introduce that distinction and says the same thing twice. The step type
  -- stays `cvd` for both, because the owner names one 담당자 for oxide
  -- deposition (`자동으로 담당자는 Oxide 증착 담당자를 지정하면 됨`) and
  -- splitting the step type would split 0024's sole-owner index into two rosters
  -- for one person's machine. lib/beta/slot-timetables.ts carries each key's
  -- label, and the card reads it from there.
  --
  -- The legal names are listed here and paired to the step type each one places
  -- for, which is requirement_set's idiom at the bottom of this table applied to
  -- the same kind of fact. A dicing slot claiming the oxide timetable is
  -- unwritable rather than merely wrong.
  placed_by_timetable TEXT,

  -- THE LAB-LOCAL DATE THE TIMETABLE WAS SPEAKING ABOUT, which is not on_date
  -- and is not derivable from it. Two separate reasons, and either alone would
  -- justify the column.
  --
  -- A placed e-beam slot is a window, so its on_date is NULL and its date lives
  -- inside a UTC instant. Reading the occurrence date back off starts_at means
  -- writing the lab's offset into SQL, which lab-time.ts refuses to do and 0013
  -- refuses again. And NULL does not dedupe: SQLite holds NULLs distinct in a
  -- unique index, measured, so an index over (timetable, on_date) would have let
  -- every run place another copy of every e-beam window for ever.
  --
  -- IT IS THE IDENTITY, SO IT DOES NOT MOVE, and that is the second reason. An
  -- operator may move a placed slot's date -- `WHERE the window sits is
  -- deliberately not guarded`, as slots.ts puts it, because a session shifting
  -- is a true thing that happens. The identity staying behind is what stops the
  -- next run reading the moved slot as a missing one and placing Friday again.
  placed_for_date TEXT CHECK (placed_for_date IS NULL OR placed_for_date IS strftime('%Y-%m-%d', placed_for_date)),


  -- 0006's line and 0013's two, unchanged. Those files argue them.
  CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT NULL)),

  CHECK ((step_type IN ('ebeam_litho')) = (starts_at IS NOT NULL)),

  CHECK ((starts_at IS NOT NULL) = (duration_minutes IS NOT NULL)),

  CHECK ((starts_at IS NULL) = (on_date IS NOT NULL)),

  CHECK (starts_at IS NULL OR strftime('%M:%S', starts_at) IN ('00:00', '30:00')),

  CHECK (requirement_set IS NULL OR (requirement_set = 'kanc_ebeam_v1' AND step_type = 'ebeam_litho')),

  -- A loading count is a count. Separate from the pairing below it, because one
  -- says what the number may be and the other says who may carry it.
  CHECK (ebeam_loading_count IS NULL OR ebeam_loading_count > 0),

  -- And only the machine that gets loaded carries one. Written against the set
  -- of step types rather than against the window, for the reason 0013 gives
  -- about the beam current: loading is a property of this process, and a future
  -- window-shaped step type with nothing to load would read this and be right.
  CHECK (ebeam_loading_count IS NULL OR step_type IN ('ebeam_litho')),

  -- THE PAIRING THAT MAKES THE WHOLE UNIT HOLD, in the shape 0002 established:
  -- one fact, two columns, and no UPDATE can leave them disagreeing.
  --
  -- A placed slot has no opener and a hand-opened slot has one. Both halves are
  -- load-bearing and the second is the one worth saying out loud: `타 공정
  -- 관리자가 특별히 슬롯을 열어줄 수도 있으므로, CVD 슬롯은 다른 관리자들도 계속
  -- 열 수 있도록 함.` A hand-opened CVD slot carrying a timetable key is
  -- unwritable, so the generator cannot adopt one, cannot count one, and cannot
  -- be confused by one. That is a schema fact rather than a habit of the
  -- generator's.
  CHECK ((opened_by IS NULL) = (placed_by_timetable IS NOT NULL)),

  -- Both placement columns or neither. Without it a row could hold a timetable
  -- and no date, which the partial index below would index as (key, NULL) and
  -- never conflict with, handing every future run another copy. The pairing is
  -- what the index's uniqueness rests on.
  CHECK ((placed_by_timetable IS NULL) = (placed_for_date IS NULL)),

  -- The legal timetables, each paired to the step type it places for. One
  -- disjunct per timetable, which is requirement_set's idiom: adding a fifth is
  -- then the deliberate act of deciding the lab runs something on a cadence,
  -- here and in lib/beta/slot-timetables.ts, and slot-timetables.test.ts checks
  -- the two statements against each other.
  CHECK (placed_by_timetable IS NULL OR (
       (placed_by_timetable IN ('cvd_oxide_lp', 'cvd_oxide_pe') AND step_type = 'cvd')
    OR (placed_by_timetable = 'chip_dicing' AND step_type = 'dicing')
    OR (placed_by_timetable = 'ebeam_window' AND step_type = 'ebeam_litho')
  ))
);

-- Every row carried across with its bytes. The three new columns take their
-- implied NULL, which is the true statement about every slot in the database:
-- a person opened it, no timetable placed it, and nobody has said how many
-- times its column gets loaded.
--
-- No arithmetic and nothing conditional, for 0023's reason: the only rule that
-- changed is one this file relaxes, and a row that satisfied the stricter
-- opened_by satisfies the looser one.
INSERT INTO slots_new (id, opened_by, step_type, starts_at, duration_minutes, on_date,
                       beam_current_na, operator_memo, requirement_set, closed_at, created_at,
                       in_charge_user_id)
  SELECT id, opened_by, step_type, starts_at, duration_minutes, on_date,
         beam_current_na, operator_memo, requirement_set, closed_at, created_at,
         in_charge_user_id
    FROM slots;

DROP TABLE slots;

ALTER TABLE slots_new RENAME TO slots;

-- All four recreated because the indexes went with the dropped table. The first
-- two are 0013's and that file says what each is still for; the third is 0024's,
-- and a rebuild that forgot it would leave the 담당자 reassignment this unit
-- depends on doing a table scan.
CREATE INDEX idx_slots_open ON slots(closed_at, starts_at);

CREATE INDEX idx_slots_opened_by ON slots(opened_by, starts_at);

CREATE INDEX idx_slots_in_charge ON slots(in_charge_user_id) WHERE in_charge_user_id IS NOT NULL;

-- THE REFUSAL THE GENERATOR RESTS ON. One placed slot per timetable per date,
-- for ever, closed or open.
--
-- Partial, for 0024's reason and for one more. A hand-opened slot holds NULL in
-- both columns and SQLite holds NULLs distinct in a unique index, so a plain
-- index would also have been correct -- measured, three hand-opened rows at
-- (NULL, NULL) coexist. The predicate is here because it says out loud that
-- only a placed slot has an identity, where the plain form would leave that
-- resting on a reader knowing SQLite's NULL rule. It also keeps the index off
-- the rows that will always be the majority.
--
-- lib/beta/slot-placement.ts targets this index by name through
-- `ON CONFLICT (placed_by_timetable, placed_for_date) WHERE placed_by_timetable
-- IS NOT NULL DO NOTHING`, which SQLite accepts for a partial index and which
-- ignores exactly this conflict. INSERT OR IGNORE was the shorter form and is
-- wrong: measured, it swallows a CHECK failure too, so a timetable misconfigured
-- to a current the column refuses would have placed nothing and said nothing.
CREATE UNIQUE INDEX idx_slots_placed
  ON slots(placed_by_timetable, placed_for_date)
  WHERE placed_by_timetable IS NOT NULL;

-- Both recreated unchanged. 0013 states the rule and 0023 restates it against
-- duration_minutes, which is still the column a reservation is measured against.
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

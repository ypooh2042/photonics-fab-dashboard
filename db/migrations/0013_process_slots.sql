-- Unit 13: the 공정 슬롯, which is now one of two different things.
--
-- `CVD/dicing 슬롯은 시작시간/사용시간 받지 않고 날짜만. 예약 가능 시간도 따로
-- 없고, 슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식.`
--
-- 0006 built one shape, a timed window rationed in minutes, and every
-- constraint in it assumed that shape. An electron-beam window still is one.
-- A CVD or a dicing slot is a date the lab will run that process on, with no
-- start time, no length, and no bookable budget at all, and a chip gets into
-- one by asking rather than by fitting into a budget.
--
-- THE SCHEDULE IS A PROPERTY OF THE PROCESS AND NOT A SEPARATE CHOICE, so
-- there is no discriminator column. Which of the two shapes a slot takes
-- follows from step_type, exactly as fixing a beam current already did, and
-- 0006 wrote that rule as a pairing against the set of step types rather than
-- as a boolean somebody would have to keep in sync. The same idiom carries the
-- new rule: one CHECK says which step types are windows, and the rest say
-- which columns belong to a window. lib/beta/slot-step-types.ts holds the same
-- mapping for the form and the write path, and slots.test.ts checks it against
-- these CHECKs so the two statements cannot drift.
--
-- A REBUILD RATHER THAN ALTERs, because SQLite can neither relax a NOT NULL nor
-- change a CHECK on an existing table, and this file does both several times
-- over. bookings references slots, so this is the 12-step rebuild;
-- scripts/migrations.ts already runs every migration with PRAGMA foreign_keys
-- off and runs foreign_key_check inside the same transaction, so the drop and
-- the rename are safe and a rebuild that orphaned a booking would still fail
-- the file. Nothing references slots_new, so the rename rewrites no other
-- table's schema.
CREATE TABLE slots_new (
  id INTEGER PRIMARY KEY,

  opened_by INTEGER NOT NULL REFERENCES users(id),

  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- EQUIPMENT IS GONE, NOT NULLABLE. `장비 이름: 이거 입력란 필요없을듯. 걍
  -- 빼.` 0006's argument for the column was that free text beat inventing a
  -- second equipment list beside equipment_users, which is an argument about
  -- what the column should hold rather than about whether anybody should be
  -- asked. Kept nullable it would be a box nobody fills and a cell every
  -- reader has to render around. The card names the process instead, which is
  -- the fact a designer picking a slot is actually choosing on.

  -- The window half. All four are NULL together or set together, which is what
  -- the pairings below hold, and NULL here is not an unfilled field: it is the
  -- row saying it is a date rather than a window.
  --
  -- A HALF-HOUR GRID, ON THE MINUTE. `시작: 시간을 30분단위로 가자.` Matched by
  -- the CHECK below, which reads the stored UTC minute and so assumes the lab's
  -- offset is a whole number of half hours. Asia/Seoul is +09:00 and has
  -- observed no summer time since 1988, so that holds; a quarter-hour zone
  -- (+05:45, +08:45, +12:45) would break it, and lab-time.test.ts fails the day
  -- LAB_TIME_ZONE moves to one rather than leaving this comment to be believed.
  starts_at TEXT CHECK (starts_at IS NULL OR starts_at IS strftime('%Y-%m-%d %H:%M:%S', starts_at)),

  -- A LENGTH AND NOT AN END. `종료: 종료시간이 아니라 사용시간으로. 사용시간은
  -- 30분단위로 조정.` The operator types how long they are giving, so that is
  -- what is stored, and the end instant is derived by lib/beta/lab-time.ts on
  -- the way out. Storing the end instead would mean the half-hour rule had to
  -- be restated about a difference rather than about the number somebody typed,
  -- and the capacity ceiling below would be the seconds arithmetic 0006 had to
  -- write a paragraph about. Against a length it is one integer comparison.
  --
  -- The old ends_at > starts_at CHECK is gone with the column and nothing is
  -- lost: a window of no length is unrepresentable because the smallest legal
  -- length is 30.
  duration_minutes INTEGER CHECK (
    duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes % 30 = 0)
  ),

  -- The bookable budget inside the window, which is still not the window's
  -- length: the loading comes out of the same wall clock. `예약 가능 시간 란
  -- 아래 설명 변경: "의뢰 사용자에게 내줄 노광 시간입니다."`
  capacity_minutes INTEGER CHECK (capacity_minutes IS NULL OR capacity_minutes > 0),

  -- The date half, and the whole of it.
  --
  -- A LAB-LOCAL CALENDAR DATE, NOT A TIMESTAMP. "the CVD runs on the 24th" is a
  -- statement about the lab's calendar, and storing it as an instant would make
  -- it a different day for any reader who formatted it in another zone. It is
  -- therefore the one value in this database that is deliberately not UTC, so
  -- the listing compares it against the lab's today, which lib/beta/lab-time.ts
  -- computes from the zone database and binds as a parameter. In SQL it would
  -- have to be date('now', '+9 hours'), and lab-time.ts refuses to write that
  -- offset down for a reason that holds here too.
  --
  -- The strftime round trip for the first of the two reasons 0006 gives for the
  -- timestamps. It makes on_date >= ? an ordering rather than a text comparison
  -- between values of different widths, and it refuses 2026-02-31, which
  -- strftime rolls forward to 3 March and a reader would then read as a slot on
  -- a day nobody opened.
  --
  -- Not 0006's second reason, which was Intl throwing inside a server
  -- component. This value never reaches Intl: the card renders it as text, the
  -- booking panel is handed it verbatim, and lab-time.ts's formatter is
  -- reachable only through a stored timestamp.
  on_date TEXT CHECK (on_date IS NULL OR on_date IS strftime('%Y-%m-%d', on_date)),

  -- SIX VALUES AND NOTHING ELSE. `전자빔 전류: 콤보박스 선택으로, 500pA, 1nA,
  -- 2nA, 5nA, 10nA, 20nA.` 0006 refused an upper bound because the operator was
  -- the person who knew what the column would run at; the owner has now named
  -- the settings it runs at, so the set is closed and a seventh value is a
  -- deliberate act here and in lib/beta/slot-step-types.ts rather than
  -- something a form can send. 500 pA is 0.5 nA, which is why the smallest
  -- member of the set is a half.
  --
  -- Each literal is exactly representable as a double, so IN is an equality
  -- that holds rather than a float comparison that nearly does.
  --
  -- A ROW ALREADY HOLDING A CURRENT OUTSIDE THE SIX FAILS THIS FILE, and that
  -- is the intended behaviour rather than an oversight. 0006 set no upper bound
  -- and no set, and the old form was a plain number box stepping by 0.1, so a
  -- slot can already hold any tenth somebody typed. The old surface's
  -- ebeam_currents table takes any value an admin adds, too. Snapping such a
  -- row to the nearest member would change what the lab runs the work at, which
  -- is the one promise a slot exists to make, so this refuses instead and the
  -- whole file rolls back with nothing lost. If it does, this names the rows:
  --
  --   SELECT id, beam_current_na FROM slots
  --    WHERE beam_current_na IS NOT NULL AND beam_current_na NOT IN (0.5,1,2,5,10,20);
  --
  -- and somebody who knows what those windows will actually run at sets each to
  -- a listed current before migrating again.
  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na IN (0.5, 1, 2, 5, 10, 20)),

  -- WHAT WAS guaranteed_spec, RENAMED BECAUSE IT NOW MEANS SOMETHING ELSE.
  -- `운영자가 보장하는 내용 란은 여기서 빼자. 이 관련 내용은 나중에 개별 칩
  -- 공정(의뢰 공정)에 제한을 걸어주는게 나을 듯. 이 란은 대신에 공정 관리자가
  -- 의뢰자에게 전달하는 메모 란으로 쓰면 좋을 듯.`
  --
  -- 0006 said naming fields later would be a migration off the column rather
  -- than a rewrite of anything that reads it, and this is not that migration.
  -- The owner moved the guarantee off the slot entirely, to a limit on the
  -- individual commission, and gave the box a different job: a note the person
  -- who opened the slot passes to whoever commissions into it. The column keeps
  -- its text, its cap and its NULL-means-nothing rule, and loses the name. A
  -- column called guaranteed_spec under a heading that says 메모 is a trap for
  -- the next reader, and renaming it costs nothing in a file that is rebuilding
  -- the table anyway.
  --
  -- The owner's 공정 관리자 is this surface's operator, which is the person in
  -- opened_by, so the column is named for them.
  operator_memo TEXT CHECK (operator_memo IS NULL OR length(trim(operator_memo)) BETWEEN 1 AND 2000),

  -- Unchanged, and deliberately not folded into the guarantee's move. 레이아웃
  -- 조건 is a separate block on the page, the booking fit check reads it, and
  -- the owner did not ask for it to go.
  requirement_set TEXT,

  closed_at TEXT CHECK (closed_at IS NULL OR closed_at IS strftime('%Y-%m-%d %H:%M:%S', closed_at)),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),


  -- 0006's line, unchanged. The beam current is a property of the step type and
  -- not of the schedule: a future window-shaped step type with no beam would
  -- read this pairing and be right, where one written against the window would
  -- demand a current it has no column for.
  CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT NULL)),

  -- WHICH STEP TYPES ARE WINDOWS. The one place that set is written in SQL, and
  -- the mirror of slot-step-types.ts's `schedule` field.
  CHECK ((step_type IN ('ebeam_litho')) = (starts_at IS NOT NULL)),

  -- And what being a window implies, stated against the window rather than
  -- against the step type, so each column answers to the shape it belongs to
  -- rather than to a list that would have to be edited in four places.
  CHECK ((starts_at IS NOT NULL) = (duration_minutes IS NOT NULL)),
  CHECK ((starts_at IS NOT NULL) = (capacity_minutes IS NOT NULL)),
  CHECK ((starts_at IS NULL) = (on_date IS NOT NULL)),

  -- The half-hour grid, as one membership test rather than two arithmetic ones.
  -- The seconds are in it because the round trip above admits a canonical
  -- 14:30:30, which is on the minute grid and is not on the clock the operator
  -- typed.
  CHECK (starts_at IS NULL OR strftime('%M:%S', starts_at) IN ('00:00', '30:00')),

  -- A window cannot give out more minutes than it has. Bare, with no null
  -- guard, because the pairings above make the two columns null together and
  -- NULL <= NULL is NULL, which a CHECK treats as passing. For a date slot
  -- there is nothing to compare: it hands out no minutes at all.
  CHECK (capacity_minutes <= duration_minutes),

  CHECK (requirement_set IS NULL OR (requirement_set = 'kanc_ebeam_v1' AND step_type = 'ebeam_litho'))
);

-- The copy runs over whatever rows exist rather than assuming none.
--
-- An e-beam row keeps its window, with the start floored to the half hour and
-- the length taken from the floored start and rounded up to the next half hour.
-- Both roundings are in the direction that cannot shorten what was promised:
-- flooring the start only moves it earlier, rounding the length up only extends
-- the end, and capacity <= duration therefore still holds for any row the old
-- CHECK accepted. The beam current is the one column that can still refuse a
-- row here, and its own comment above says what to do about that.
--
-- A CVD or dicing row that was opened as a window becomes the lab-local date it
-- started on, and its window columns go. That is the owner's instruction
-- applied to rows that predate it, and it is the one place this file writes the
-- lab's offset down. It is a one-shot conversion at a known instant rather than
-- a rule the app keeps applying, and Asia/Seoul was +09:00 at every instant
-- such a row could carry.
INSERT INTO slots_new (id, opened_by, step_type, starts_at, duration_minutes, capacity_minutes,
                       on_date, beam_current_na, operator_memo, requirement_set, closed_at, created_at)
  WITH carried AS (
    SELECT s.*,
           strftime('%Y-%m-%d %H:', s.starts_at)
             || CASE WHEN CAST(strftime('%M', s.starts_at) AS INTEGER) < 30 THEN '00:00' ELSE '30:00' END
             AS grid_start
      FROM slots s
  )
  SELECT id, opened_by, step_type,
         CASE WHEN step_type = 'ebeam_litho' THEN grid_start END,
         CASE WHEN step_type = 'ebeam_litho'
              THEN 30 * (((strftime('%s', ends_at) - strftime('%s', grid_start)) / 60 + 29) / 30)
              END,
         CASE WHEN step_type = 'ebeam_litho' THEN capacity_minutes END,
         CASE WHEN step_type = 'ebeam_litho' THEN NULL ELSE date(starts_at, '+9 hours') END,
         beam_current_na, guaranteed_spec, requirement_set, closed_at, created_at
    FROM carried;

DROP TABLE slots;

ALTER TABLE slots_new RENAME TO slots;

-- Both recreated because the indexes went with the dropped table, and both
-- unchanged. starts_at is NULL for every date slot now, so the second column of
-- each is dead weight for half the rows; what each index is still for is its
-- leading column, the closed_at equality the designers' listing filters on and
-- the opened_by equality the operator's own listing and every ownership read
-- do. "Soonest first" moved out of SQL and into lib/beta/slots.ts, because a
-- single ORDER BY cannot order a UTC instant against a lab-local date without
-- writing the lab's offset into the query.
CREATE INDEX idx_slots_open ON slots(closed_at, starts_at);

CREATE INDEX idx_slots_opened_by ON slots(opened_by, starts_at);


-- bookings, rebuilt again, because what a booking takes has changed.
--
-- 0009 made reserved_minutes NOT NULL and positive and explained at length why
-- the figure is frozen on the row. All of that still holds for a window. For a
-- date slot there is no figure: the slot rations nothing, so a booking into one
-- consumes nothing, and the only honest value is the absence of one. Writing a
-- zero would put "0분 예약" on a designer's screen, and writing anything else
-- would be exactly the invented number lib/beta/bookings.ts exists to keep out.
--
-- THE PAIRING IS A TRIGGER AND NOT A CHECK, which is the first trigger in this
-- schema and wants saying why. Every other pairing here is between columns of
-- one row, so a CHECK can see both sides. This one is between a booking and the
-- slot it names, and a CHECK cannot subquery. The rule still belongs in the
-- database by this schema's own standard, because a route will forget, so it is
-- a trigger on both writes. lib/beta/bookings.ts refuses it first and is what
-- gives a designer a sentence rather than an abort.
CREATE TABLE bookings_new (
  id INTEGER PRIMARY KEY,

  flow_step_id INTEGER UNIQUE REFERENCES flow_steps(id) ON DELETE CASCADE,

  commission_id INTEGER UNIQUE REFERENCES commissions(id) ON DELETE CASCADE,

  slot_id INTEGER NOT NULL REFERENCES slots(id),

  booked_by INTEGER NOT NULL REFERENCES users(id),

  -- Nullable, and positive when it is there. The two triggers below are what
  -- tie which case this is to the slot the row names.
  reserved_minutes INTEGER CHECK (reserved_minutes IS NULL OR reserved_minutes > 0),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  CHECK ((flow_step_id IS NULL) <> (commission_id IS NULL))
);

INSERT INTO bookings_new (id, flow_step_id, commission_id, slot_id, booked_by, reserved_minutes, created_at)
  SELECT id, flow_step_id, commission_id, slot_id, booked_by, reserved_minutes, created_at FROM bookings;

DROP TABLE bookings;

ALTER TABLE bookings_new RENAME TO bookings;

CREATE INDEX idx_bookings_slot ON bookings(slot_id);

-- A booking holds minutes exactly when the slot it names has minutes to give.
--
-- capacity_minutes rather than starts_at as the side read on the slot, because
-- that is the column reserved_minutes is measured against. The subquery answers
-- NULL for a slot_id that does not exist, which makes the WHEN clause NULL and
-- fires nothing; the foreign key is what refuses that row.
CREATE TRIGGER bookings_hold_matches_slot_insert
BEFORE INSERT ON bookings
FOR EACH ROW
WHEN (NEW.reserved_minutes IS NULL)
     <> (SELECT s.capacity_minutes IS NULL FROM slots s WHERE s.id = NEW.slot_id)
BEGIN
  SELECT RAISE(ABORT, 'a booking reserves minutes only in a slot that rations them');
END;

-- Nothing in this app updates a bookings row, and that is the reason this
-- exists rather than the reason to leave it out. The insert above is the path;
-- this is the half 0009's own standard asks for, so moving a booking between
-- slots cannot leave the figure describing the window it came from.
CREATE TRIGGER bookings_hold_matches_slot_update
BEFORE UPDATE OF reserved_minutes, slot_id ON bookings
FOR EACH ROW
WHEN (NEW.reserved_minutes IS NULL)
     <> (SELECT s.capacity_minutes IS NULL FROM slots s WHERE s.id = NEW.slot_id)
BEGIN
  SELECT RAISE(ABORT, 'a booking reserves minutes only in a slot that rations them');
END;

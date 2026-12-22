-- Unit 6: the slot. An equipment window a process operator opens, with the
-- setup cost already paid, that designers book their own work into.
--
-- WHY THE OPENER FIXES THE BEAM CURRENT RATHER THAN THE BOOKER CHOOSING IT.
-- Changing beam current costs a full reload of the column, which this schema
-- has priced since the old surface shipped. equipment_users.loading_cost_minutes
-- defaults to 40 in db/schema.sql, against a typical exposure an order of
-- magnitude shorter, and in practice almost every job asks for the same
-- current. A window at one current amortises that 40 minutes across
-- everybody in it; a window where each booker picks pays it per booking. The
-- current is therefore a property of the slot, set once when it opens, and the
-- paired CHECK below is what stops an e-beam slot existing without one.
--
-- GENERIC OVER STEP TYPE FROM THE FIRST MIGRATION. CVD and dicing slots are
-- deferred, not cancelled. A step_type column costs nothing now and saves a
-- table rebuild later, because the beam-current pairing below is written
-- against the set of step types that fix a current rather than against a
-- boolean somebody would have to add.
--
-- step_type is deliberately not a foreign key. A process step registry is
-- being built separately, and binding to it now would make this table's
-- correctness depend on a shape that is still moving. Text plus a CHECK keeps
-- the two independent, and reconciling them is one later migration.
--
-- NO BOOKINGS TABLE YET, SO NOTHING HERE REFERENCES ONE. closed_at exists
-- because closing has to be a soft close from the first day: bookings arrive in
-- the next unit, and a deleted slot would orphan them. A tombstone makes that
-- failure unreachable rather than guarded against. lib/beta/slots.ts names the
-- decision the booking unit has to make, and a test there fails the moment a
-- bookings table appears so that unit cannot inherit this silently.
CREATE TABLE slots (
  id INTEGER PRIMARY KEY,

  -- The person, not the account. A retired users row survives with its name,
  -- exactly as 0002 requires of every table that attributes work, so a slot
  -- stays attributable to whoever opened it and nothing here filters on status.
  -- Whether that person may open a slot *now* is the slot_operator_grants row,
  -- read per request; this column records who did, which is permanent.
  opened_by INTEGER NOT NULL REFERENCES users(id),

  step_type TEXT NOT NULL CHECK (step_type IN ('ebeam_litho', 'cvd', 'dicing')),

  -- The machine, as the operator names it. Free text with a cap: the lab's
  -- equipment list lives in equipment_users on the old surface, bound by a
  -- weekly capacity invariant this table must not perturb, and inventing a
  -- second list here would be the one thing worse than no list.
  equipment TEXT NOT NULL CHECK (length(trim(equipment)) BETWEEN 1 AND 120),

  -- UTC, in the format datetime('now') writes, like every other timestamp in
  -- this database. The CHECK is load-bearing twice over.
  --
  -- It makes the ordering mean something: ends_at > starts_at below is a text
  -- comparison, so it is an ordering only while both sides are the same
  -- fixed-width format, and a window of ('tuesday', 'monday') would satisfy it
  -- otherwise.
  --
  -- And it makes the value a date rather than only the shape of one. A GLOB of
  -- digit classes was the first attempt and it let '2026-02-31 05:00:00'
  -- through, which the reader then renders as 3 March, and '9999-99-99
  -- 99:99:99', which makes Intl throw inside a server component and takes the
  -- whole page down for every reader rather than for one row's owner. Asking
  -- strftime to reproduce the value rejects both, and every value it accepts is
  -- exactly the canonical 19 characters, so this subsumes the GLOB.
  --
  -- IS rather than =, deliberately. strftime answers NULL for a date that does
  -- not exist, and '9999-99-99 99:99:99' = NULL is NULL, which a CHECK treats
  -- as passing. IS is the null-safe comparison and is what actually refuses it.
  starts_at TEXT NOT NULL CHECK (starts_at IS strftime('%Y-%m-%d %H:%M:%S', starts_at)),
  ends_at   TEXT NOT NULL CHECK (ends_at   IS strftime('%Y-%m-%d %H:%M:%S', ends_at)),

  -- Nullable because a CVD slot has no beam. No upper bound: the operator is
  -- the person who knows what the column will run at, and a ceiling invented
  -- here would refuse a correct value on the day somebody needs it.
  beam_current_na REAL CHECK (beam_current_na IS NULL OR beam_current_na > 0),

  -- The bookable budget inside the window, which is not the window's length:
  -- the loading above comes out of the same wall clock. Nothing checks the two
  -- against each other here, because the sum that matters is booked minutes
  -- against this number, and that sum belongs to the unit that owns bookings.
  capacity_minutes INTEGER NOT NULL CHECK (capacity_minutes > 0),

  -- What the operator promises, in their own words, shown to designers exactly
  -- as typed. No parsing and no structure, because the owner has named what a
  -- slot *requires* and has not yet named what it *guarantees*. Naming fields
  -- later (a linewidth range, a sidewall angle, an overlay tolerance) is a
  -- migration off this column rather than a rewrite of anything that reads it.
  -- NULL is the single representation of "promised nothing", which is why the
  -- CHECK refuses a blank string rather than letting '' mean it a second way.
  guaranteed_spec TEXT CHECK (guaranteed_spec IS NULL OR length(trim(guaranteed_spec)) BETWEEN 1 AND 2000),

  -- Names a constant in lib/beta/slot-requirements.ts, never a rule stored as
  -- data. One column and one legal name today. Adding a set is a new disjunct
  -- in the pairing CHECK below, which is the deliberate act of deciding that a
  -- step type has requirements at all.
  requirement_set TEXT,

  -- Soft close, always. Set this, never DELETE the row.
  closed_at TEXT CHECK (closed_at IS NULL OR closed_at IS strftime('%Y-%m-%d %H:%M:%S', closed_at)),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),


  -- The pairing, in the shape 0002 established for retirement: one fact, two
  -- columns, and no UPDATE can leave them disagreeing. The left side is the set
  -- of step types whose slots fix a beam current, which is exactly one today.
  -- An e-beam slot with no current cannot exist, and a CVD slot carrying one
  -- cannot either. Held here rather than in TypeScript because this holds when
  -- a future route forgets, and a route will.
  CHECK ((step_type IN ('ebeam_litho')) = (beam_current_na IS NOT NULL)),

  -- A window that ends before it starts is unrepresentable. A zero-length one
  -- is too, because it could hold no exposure and capacity_minutes above says
  -- it holds some.
  CHECK (ends_at > starts_at),

  -- A window cannot give out more exposure minutes than it has wall clock.
  -- lib/beta/slots.ts refuses this too, so the operator hears which number was
  -- wrong, but by this file's own standard a rule a future route could forget
  -- belongs here as well. Seconds rather than julianday: measured, the
  -- julianday form lands a 240 minute window at 239.999... and rejects a
  -- capacity of 240 that it should accept.
  CHECK (capacity_minutes <= (strftime('%s', ends_at) - strftime('%s', starts_at)) / 60),

  -- A requirement set belongs to the step type it was written for, so a CVD
  -- window cannot show designers a chip size and an align marker meant for
  -- e-beam. One disjunct per set.
  CHECK (requirement_set IS NULL OR (requirement_set = 'kanc_ebeam_v1' AND step_type = 'ebeam_litho'))
);

-- The designer's listing: the open slots, soonest first. closed_at leads
-- because that is the equality the query filters on.
CREATE INDEX idx_slots_open ON slots(closed_at, starts_at);

-- The operator's own listing, and the ownership read that edit and close do.
CREATE INDEX idx_slots_opened_by ON slots(opened_by, starts_at);

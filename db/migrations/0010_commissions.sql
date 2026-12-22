-- Unit 10: the commission. Whether a chip's electron-beam work is being asked
-- of the facility, said out loud at creation instead of guessed.
--
-- WHAT WAS WRONG. Before this file, the only thing separating "I am sending
-- this to the facility" from "I am running this myself" was whether a GDS
-- happened to be attached to the chip. Those are different questions. Having a
-- GDS means having a pattern, and a designer can own a pattern and run the
-- whole process with their own hands. 0007 made layout_id nullable on purpose
-- and said so; nothing ever made it mean this.
--
-- So the chip carries the answer, and nothing derives it.
--
-- THE ANSWER GOVERNS THE E-BEAM AND NOTHING ELSE. A CVD window and a dicing
-- window are ordinary machine bookings that any chip may make, commissioned or
-- not. This was got backwards once while the unit was being specified, so it is
-- written here rather than left to the code: the mode decides whether a
-- commission may exist, a commission is the e-beam triplet, and no other step
-- type reads this column at all.

-- The discriminator, as text and with no CHECK naming the values, which is the
-- choice 0007 made for step_type and 0006 made for requirement_set. SQLite can
-- neither drop nor widen a CHECK, so pinning the list here would price a third
-- answer at a rebuild of the table that holds every chip in the lab. The
-- EbeamMode union in lib/beta/commissions.ts is the authority: the write path
-- parses against it and is the only writer, and the read path parses again, so
-- a value no registry knows fails at the module boundary rather than reaching a
-- page as a typed value.
--
-- 'self_run' AS THE DEFAULT IS AN ANSWER ABOUT THE ROWS THAT ALREADY EXIST, not
-- a preference. SQLite needs a constant default to add a NOT NULL column, and
-- every chip written before this file was created through a form that never
-- asked the question. 'self_run' is what "nobody said" has to become, because
-- self-run work is bound by none of this: a chip marked commissioned would
-- acquire a slot it never agreed to and constraints its designer never saw.
-- Marking an existing chip commissioned would also be a second guess of exactly
-- the kind this file exists to delete, and this time from the shape of the flow
-- rather than from a GDS.
--
-- The form that creates a chip sends the answer explicitly and offers no
-- default, so this default is reachable only by a row that predates the column.
ALTER TABLE chips ADD COLUMN ebeam_mode TEXT NOT NULL DEFAULT 'self_run';

-- One commission: resist coating, electron-beam exposure and etch, as one body.
--
-- A TABLE RATHER THAN A GROUP ID ON flow_steps, because a booking has to be
-- able to name the body. Three rows going into one window is one commitment,
-- so one bookings row points here, and a self-grouping integer column would
-- give that foreign key nothing to reference. The row carries no parameters of
-- its own: every number still lives on the member step it belongs to, which is
-- what keeps the next unit's preset conditions a change to three steps rather
-- than to a fourth shape.
CREATE TABLE commissions (
  id INTEGER PRIMARY KEY,

  -- CASCADE for the reason 0007 gives for flow_steps. A commission has no
  -- meaning away from its chip, and without this, the one path that will ever
  -- delete a chip for real becomes an ordering problem rather than a statement.
  --
  -- Stated here AND on every member row, which is the one place this schema
  -- says a fact twice. It is here because "this chip's commissions" is a read
  -- the mode gate does on every chip creation and every flow edit, and going
  -- through flow_steps for it would mean a DISTINCT over the member rows to
  -- answer a question about the parent. The agreement is not enforced by a
  -- constraint and that is said rather than claimed away: a composite foreign
  -- key from flow_steps (chip_id, commission_id) would enforce it and costs a
  -- rebuild of flow_steps, which bookings references. What holds it instead is
  -- that lib/beta/flows.ts inserts the commission and its three members in one
  -- transaction with one chip id, and that nothing in this app moves a step
  -- between chips, so the disagreeing state has no write path to reach it
  -- through. flows.test.ts pins both halves.
  chip_id INTEGER NOT NULL REFERENCES chips(id) ON DELETE CASCADE,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_commissions_chip ON commissions(chip_id);

-- Which commission a step is a member of, or NULL for a step that stands alone.
--
-- NULL IS THE ORDINARY CASE AND NOT AN UNFILLED FIELD. A chip prep, a clean, a
-- CVD and a dice are never members of anything, and a resist coating or an etch
-- a designer runs in their own lab is a perfectly good standalone step that no
-- slot kind covers. 0007's premise holds unchanged: a flow is a storable
-- statement of intent, and nothing here requires a step to be committed to
-- anybody.
--
-- CASCADE, so deleting the commission row deletes its three members. That is
-- the backstop rather than the path: lib/beta/flows.ts deletes the members
-- explicitly inside the same transaction, because relying on the cascade would
-- make the delete correct only while PRAGMA foreign_keys is on, and a migration
-- runs with it off.
--
-- Nullable with no default, which is what SQLite requires of a column added
-- with a REFERENCES clause.
ALTER TABLE flow_steps ADD COLUMN commission_id INTEGER REFERENCES commissions(id) ON DELETE CASCADE;

-- At most one of each step type per commission, and the index the member read
-- uses.
--
-- It is the one part of "a commission is exactly resist_coating, ebeam_litho
-- and etch, adjacent and in that order" a constraint can carry. A commission
-- holding two etches is now unrepresentable. The other two parts are statements
-- about a set of rows rather than about a row, so they live where 0007 put
-- position contiguity: lib/beta/flow-blocks.ts decomposes a flow into blocks
-- and is the only thing that computes an order, flows.ts hands every reorder
-- through it, and flow-blocks.test.ts proves a commission stays adjacent and
-- in order across a move, an insert, a duplicate and a delete.
--
-- Free on standalone steps. SQLite counts rows with any NULL in a unique key as
-- distinct, so a flow with four etches that belong to no commission is still
-- four legal rows.
CREATE UNIQUE INDEX idx_flow_steps_commission_type ON flow_steps(commission_id, step_type);

-- bookings, rebuilt, because what a booking names has changed.
--
-- 0009 wrote UNIQUE (flow_step_id) and called it the double-booking rule, which
-- it was while a booking was one step in one window. A commission is three
-- steps in one window, so that column is now the wrong place for the rule: the
-- uniqueness that matters is one booking per commission, and the three members
-- are not separately bookable at all.
--
-- WHY THE ROW NAMES THE BODY AND NOT ITS EXPOSURE MEMBER. Hanging a
-- commission's booking off its ebeam_litho row needs no migration and was the
-- cheaper design, and it breaks the promise 0009 exists to keep.
-- lib/beta/booking-guards.ts refuses a write to a step a booking names, because
-- the reserved minutes were computed from those exact parameters. Naming only
-- the exposure would leave the resist coating and the etch of a booked
-- commission editable, so the facility could be promised one recipe and handed
-- another, with the reservation still describing the first. The booking is
-- about the body, so it names the body.
--
-- A rebuild rather than two ALTERs, because SQLite can neither relax a NOT NULL
-- nor add a CHECK to an existing table. Nothing references bookings, so the
-- rebuild is a copy, a drop and a rename with no dependent schema to rewrite.
-- The copy runs over whatever rows exist rather than assuming none: this file
-- is applied to a database somebody has been using.
CREATE TABLE bookings_new (
  id INTEGER PRIMARY KEY,

  -- Nullable now. A booking names a standalone step or a commission, never
  -- both and never neither, and the CHECK below is what says so.
  --
  -- UNIQUE survives untouched and still means what 0009 said: one step is one
  -- piece of work and it happens in one window. SQLite treats NULLs in a unique
  -- column as distinct, so every commission booking leaving this NULL costs
  -- nothing and needs no partial index.
  flow_step_id INTEGER UNIQUE REFERENCES flow_steps(id) ON DELETE CASCADE,

  -- The other half, with the same rule for the same reason. One commission is
  -- one commitment and it happens in one window.
  commission_id INTEGER UNIQUE REFERENCES commissions(id) ON DELETE CASCADE,

  -- No ON DELETE clause, exactly as 0009 wrote it. 0006 made closing a slot a
  -- tombstone so this reference could never dangle, and a plain REFERENCES is
  -- what keeps that enforced rather than merely intended.
  slot_id INTEGER NOT NULL REFERENCES slots(id),

  booked_by INTEGER NOT NULL REFERENCES users(id),

  reserved_minutes INTEGER NOT NULL CHECK (reserved_minutes > 0),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Exactly one subject, in the shape 0002 established for retirement and 0006
  -- for the beam current: one fact, and no INSERT or UPDATE can leave the
  -- columns disagreeing. A booking naming both would make the frozen minutes
  -- describe two different pieces of work, and a booking naming neither would
  -- consume an operator's window on behalf of nothing.
  CHECK ((flow_step_id IS NULL) <> (commission_id IS NULL))
);

INSERT INTO bookings_new (id, flow_step_id, commission_id, slot_id, booked_by, reserved_minutes, created_at)
  SELECT id, flow_step_id, NULL, slot_id, booked_by, reserved_minutes, created_at FROM bookings;

DROP TABLE bookings;

ALTER TABLE bookings_new RENAME TO bookings;

-- The sum that decides whether the next booking fits, recreated because the
-- index went with the dropped table. Every read of a slot's remaining minutes
-- is a SUM over this.
CREATE INDEX idx_bookings_slot ON bookings(slot_id);

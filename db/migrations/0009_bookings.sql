-- Unit 9: the booking. What binds a designer's step to an operator's slot, and
-- the first thing in this schema that makes the operator's guarantee mean
-- something to a particular piece of work.
--
-- 0009 AND NOT 0008. The plan written before 0008 landed called this file
-- 0008_bookings.sql; step materials took that number first. scripts/migrate.ts
-- refuses a migration numbered at or below the highest already applied, so the
-- plan's number would not have run at all.
--
-- A STEP IS OPERATOR-GUARANTEED WHEN A ROW HERE NAMES IT. There is no flag on
-- flow_steps and there must never be one. The band the editor draws around a
-- booked step is the existence of this row, read fresh on every load, which is
-- why a cancellation cannot leave a stale guarantee behind and why no code path
-- has to remember to clear anything.
--
-- WHY reserved_minutes IS STORED, WHICH IS NOT THE SAME QUESTION. The sentence
-- above is about whether a step is guaranteed, and that stays derived. This
-- column is about how much of a window one booking consumed, and that is a fact
-- of the moment the commitment was made rather than a property of the step as
-- it stands now. Re-deriving it per read would mean the slot's remaining
-- minutes moved whenever a designer edited a dose, with nobody having acted on
-- the slot, and an operator would watch their window fill up on its own. So the
-- reservation is frozen here, and lib/beta/flows.ts refuses to rewrite or
-- delete a step that one of these rows names: the only way to give the minutes
-- back is to cancel the booking, which is a thing somebody does on purpose.
--
-- The figure is whole minutes because capacity_minutes is, and it is the upper
-- end of the estimator's dose band rather than its midpoint. A shared column
-- absorbs the uncertainty either way; reserving the midpoint means half the
-- bookings overrun the window they were accepted into.
--
-- UNIQUE ON flow_step_id IS THE DOUBLE-BOOKING RULE. One step is one piece of
-- work and it happens in one window, so two rows naming it is not a state the
-- database may hold. Here rather than only in TypeScript because two designers
-- booking the same step at once is the one race this table has, and a check
-- that reads before it writes cannot settle it.
CREATE TABLE bookings (
  id INTEGER PRIMARY KEY,

  -- CASCADE, so deleting a chip takes its bookings with it. That is a backstop
  -- and not the ordinary path: lib/beta/flows.ts refuses to delete a booked
  -- step, and nothing in this app deletes a chip at all. Without it, retiring
  -- an account that had ever booked anything would fail on this reference.
  flow_step_id INTEGER NOT NULL UNIQUE REFERENCES flow_steps(id) ON DELETE CASCADE,

  -- No ON DELETE clause, deliberately. 0006 made closing a slot a tombstone
  -- precisely so that this reference could never dangle, and the restriction
  -- that a plain REFERENCES gives is what keeps that promise enforced rather
  -- than merely intended.
  --
  -- A closed slot keeps its bookings. Closing withdraws the offer of the
  -- window, which is why lib/beta/slots.ts lets the opener close one without
  -- holding the grant; it does not retract the work already promised inside it,
  -- and the usual reason a slot closes is that it ran. The write path refuses a
  -- booking into a closed slot, so the only rows here that point at one are
  -- rows that were made while it was open.
  slot_id INTEGER NOT NULL REFERENCES slots(id),

  -- The person, not the account, as 0002 requires of every table that
  -- attributes work. Nothing here filters on status, so a booking made by
  -- somebody who has since left the lab still says who made it.
  --
  -- Redundant with the chip's owner today, because only a chip's own designer
  -- can reach its flow. Recorded anyway: this is the column that answers who
  -- committed the minutes, and the day a chip is shared is the day deriving it
  -- through the chip becomes wrong rather than merely indirect.
  booked_by INTEGER NOT NULL REFERENCES users(id),

  reserved_minutes INTEGER NOT NULL CHECK (reserved_minutes > 0),

  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- The sum that decides whether the next booking fits. Every read of a slot's
-- remaining minutes is a SUM over this index.
CREATE INDEX idx_bookings_slot ON bookings(slot_id);

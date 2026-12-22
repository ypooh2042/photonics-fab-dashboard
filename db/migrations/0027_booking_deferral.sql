-- Unit 85: the run a booking was moved out of, when the lab moved it.
--
-- 장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는 경우가
-- 발생할 수 있음. LP oxide 또는 PE oxide의 경우는 다음번 런에 한꺼번에 진행하면
-- 되지만, 이빔의 경우는 시간제한이 있기 때문에 일괄로 미뤄질 수 있음. 의뢰받은
-- 시간순에 따라 한칸씩 미뤄지도록 하기.
--
-- WHY A COLUMN AT ALL, which is the question to answer first because moving a
-- booking needs no new column: slot_id is already where it is, and an UPDATE of
-- that one column is the whole of the move. A deferral moves other people's work
-- while they are not looking. The booking keeps its reserved minutes and its
-- commission, so the designer's panel already draws the new day, and it would
-- draw it as the day they chose. `장비에 문제가 생겼을 경우` is a fact about the
-- lab and not about the request, so a designer who hears nothing has effectively
-- lost the work: they would read a window they never picked and have no way to
-- know the facility put them there.
--
-- WHERE IT CAME FROM AND NOT WHERE IT IS. slot_id is where it is, and this pair
-- is the news. A column holding the current slot as well would be slot_id said
-- twice, with an UPDATE able to leave the two disagreeing about which window
-- somebody is standing at.
--
-- THE LAST MOVE AND NOT THE WHOLE CHAIN. A booking deferred twice overwrites
-- this pair, and that is the right answer rather than a limitation: the designer
-- needs the run that broke, which is the one they were in when the lab moved
-- them, not an audit trail of every Tuesday it has happened on. A trail is
-- audit_log's job if the lab ever wants one, and audit_log is already the table
-- that answers "what has been done to this row".
--
-- NO ON DELETE CLAUSE, matching slot_id two lines up in 0013's own table and for
-- 0006's reason: closing a slot is a tombstone precisely so a reference to it can
-- never dangle. A deferral makes that stronger rather than weaker, because the
-- slot this points at is usually the broken one somebody has just closed.
--
-- NOT A TABLE REBUILD, which every other change to this table has been. 0025
-- measured that ADD COLUMN accepts a CHECK naming an earlier column and enforces
-- it in both directions, and relaxing a NOT NULL is the one thing ALTER cannot
-- do; nothing here relaxes one, because both columns arrive nullable. The
-- positive reason is the triggers: bookings carries
-- bookings_hold_matches_slot_insert and bookings_hold_matches_slot_update, and
-- ADD COLUMN leaves them alone where a rebuild has to drop and recreate both.
-- 0025 dropped them for exactly that reason and this file does not have to.

ALTER TABLE bookings ADD COLUMN deferred_from_slot_id INTEGER REFERENCES slots(id);

-- The paired CHECK is 0002's and 0025's idiom: one fact, two columns, and no
-- UPDATE can leave them disagreeing. A booking that names a run it was moved out
-- of and no time, or a time and no run, is unwritable rather than merely wrong.
--
-- The strftime form is the one starts_at and closed_at already carry in the slots
-- table, read off those two columns rather than written from memory, so the
-- stored shape of a timestamp is one statement across this schema. Both halves
-- are enforced against every write from here on; the rows already in the table
-- hold NULL in both columns and satisfy it.
ALTER TABLE bookings ADD COLUMN deferred_at TEXT CHECK (
  (deferred_at IS NULL) = (deferred_from_slot_id IS NULL)
  AND (deferred_at IS NULL OR deferred_at IS strftime('%Y-%m-%d %H:%M:%S', deferred_at))
);

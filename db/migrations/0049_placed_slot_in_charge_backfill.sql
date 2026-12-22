-- Unit 203: the 담당자 the timetable should have written on every slot it placed.
--
-- NO SCHEMA CHANGES. Every statement below is an UPDATE over rows the placer
-- wrote, putting in the column the value the placer writes from this unit
-- onward. lib/beta/equipment-owners.ts carries the argument; the short form is
-- that `이빔 공정의 경우는 여러 명 지정이 가능` says how many 담당자 the admin
-- MAY name, and defaultInChargeFor had been reading it as how many are named.
-- With one person on the roster for a machine that allows several, the placer
-- wrote NULL, and this file is the rows that already went out that way.
--
-- WHY A BACKFILL AND NOT "THE NEXT RUN FIXES IT". The placer reads nothing to
-- decide what to write, deliberately, and `ON CONFLICT ... DO NOTHING` is the
-- whole of its idempotence. A slot it has already placed is therefore invisible
-- to every future run, by design and for a good reason: a placed slot can carry
-- a reservation and a generator must not move a day somebody was promised. So
-- no amount of re-running reaches these rows. Only this file does.
--
-- WHAT IT COSTS TO LEAVE THEM. SlotRunner in lib/beta/slots.ts is the per-row
-- read proof for a 공정 슬롯: the caller is the runner when they are the slot's
-- in_charge_user_id or its opened_by, and that is what lets the person at the
-- machine read the booked run's requested flow, its layout layers, its GDS and
-- its holdings. A timetable-placed slot has opened_by NULL, which 0025's CHECK
-- makes a schema fact, so in_charge_user_id is the ONLY route to that proof on
-- these rows. NULL there means a booked window nobody can read.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, on the live database. It holds 30
-- slots, 26 of them timetable-placed, and all 26 of those carry no 담당자. The
-- roster names exactly one person for one of the three machines and nobody for
-- the other two. So the WHERE below matches the 6 placed windows of that one
-- machine and the other 20 keep their NULL, which stays correct: nobody has
-- been named for those machines, so there is no name to write. One of the 6 is
-- already booked. The figures are here because they say what this file does on
-- the one database it matters on, which is the habit 0019 set.
--
-- IDEMPOTENT, AND NOT BY REMEMBERING THAT IT RAN. `in_charge_user_id IS NULL`
-- is both the thing it fixes and the thing it tests for, so a second run
-- matches nothing, and a row an operator has since named is not matched at all.
-- That second half is the one worth having: `공정 관리자들은 슬롯 수정에서 이
-- 담당자를 변경할 수 있게 해, 담당자가 부재한 경우엔 다른 담당자를 지정할 수
-- 있도록 함`, so a cover somebody typed in is a decision and this file must not
-- overwrite it with the roster's answer.
--
-- IT NAMES NOBODY THE CODE WOULD NOT HAVE NAMED, which is what keeps it a
-- backfill rather than a second opinion. The sub-select is defaultInChargeFor
-- written in SQL: the one row equipment_owners holds for this step type, taken
-- only when the count is exactly one. Two named people is two answers here as
-- well as there, and the row keeps its NULL.
--
-- HAND-OPENED SLOTS ARE LEFT ALONE, AND THAT IS NOT TIMIDITY. An operator who
-- opened a slot through the form was shown this box, filled by the same rule,
-- and leaving it empty was an answer. They are also already readable by their
-- opener through the other half of SlotRunner, so there is no proof to restore.
-- `placed_by_timetable IS NOT NULL` is what draws that line, and it is the same
-- column 0025 uses to tell the two kinds of slot apart everywhere else.
--
-- A RETIRED 담당자 CANNOT BE WRITTEN HERE. equipment_owners rows are cleared in
-- the same transaction that retires an account, so a deleted user holds none
-- and is in no sub-select below. The join to users is therefore not a filter
-- this file needs; it is not here, and adding one would state the rule twice.
UPDATE slots
   SET in_charge_user_id = (
         SELECT e.user_id FROM equipment_owners e WHERE e.step_type = slots.step_type
       )
 WHERE in_charge_user_id IS NULL
   AND placed_by_timetable IS NOT NULL
   AND (SELECT count(*) FROM equipment_owners e WHERE e.step_type = slots.step_type) = 1;


-- THE COMPANION QUERY, which 0043's check script is the precedent for. Run it
-- against the database this file was applied to; every row it returns is a
-- placed slot that still has no 담당자 while the roster holds exactly one name
-- for its machine, which is the condition this file exists to empty.
--
--   SELECT s.id, s.step_type, s.on_date
--     FROM slots s
--    WHERE s.in_charge_user_id IS NULL
--      AND s.placed_by_timetable IS NOT NULL
--      AND (SELECT count(*) FROM equipment_owners e WHERE e.step_type = s.step_type) = 1;
--
-- It is a comment and not a statement because a .sql file handed to `db.exec`
-- has nowhere to put an answer, and a RAISE would turn a reviewer's question
-- into a failed migration. The assertion a reviewer actually wants is that no
-- row changed that should not have, and that one is in the diff of
-- `SELECT id, in_charge_user_id FROM slots ORDER BY id` across the rehearsal.

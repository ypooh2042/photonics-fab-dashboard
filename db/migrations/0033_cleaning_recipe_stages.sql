-- A clean becomes a sequence, and what the rows that predate it say now.
--
-- WHAT WAS WRONG. A surface cleaning step held one time, one temperature and
-- one solution, so it could only ever say a single-soak clean. A real clean is a
-- piranha, then a rinse, then an SC-1, each with its own bottle, its own mixing
-- ratio, its own temperature and its own time. The owner's words: 세정 단계는
-- 세정 레시피 안에 있는 개별 단계로, 세정 레시피에는 여러 단계가 포함될 수 있음.
-- … 1개 세정 단계에는 1개 세정 용액만이 대응됨.
--
--   planned_params      {"durationMin": 10, "temperatureC": 90}
--   planned_materials   {"cleaning_chemistry": {"kind":"listed","optionId":3}}
--     ->
--   planned_params      {"stages": [{"cleaning_chemistry": {"kind":"listed","optionId":3},
--                                    "temperatureC": 90, "durationMin": 10}]}
--   planned_materials   {}
--
-- WHY THERE IS A MIGRATION AT ALL. STORED_STEP_PARAMS no longer names
-- `durationMin` or `temperatureC` on a cleaning step, and a non-strict object
-- schema drops a key it does not know rather than refusing it;
-- storedStepMaterialsSchema would likewise keep `cleaning_chemistry` in a map no
-- box on the pane draws any more. So without this file every recorded cleaning
-- time, temperature and solution would simply stop appearing, with nothing
-- raised anywhere. That is 0019's lesson in the one direction that loses what
-- somebody wrote down.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, against the live database at
-- schema_migrations version 32. It holds 11 cleaning steps. One of them carries
-- any parameters at all, and that one carries both a durationMin and a
-- temperatureC, both stored as integers; two of them name a cleaning_chemistry,
-- the one above and one other; none carries a `stages` key already. So the
-- statement below converts two rows on that database and the other nine match
-- nothing, because `{}` has no key to move. A working copy and the verification
-- database do carry other shapes, which is the reason to write the file
-- carefully rather than the reason to skip it.
--
-- WHAT IT CANNOT TELL APART, WHICH IS THE ONE THING IT DECLINES TO GUESS AT.
--
-- A cleaning step carrying a time or a temperature and NO solution is left
-- exactly as it is. A stage names a solution: cleaningStageSchema requires one
-- and storedCleaningStagesSchema drops a stage without one, for the reason
-- `metal_deposition.layers` drops a layer with no metal, which is that only the
-- write path makes one and carrying it would put a card on the form that no save
-- could ever accept. Inventing a solution would be this file deciding something
-- nobody recorded, and building a stage that every reader then discards would
-- lose the figures while also leaving a row nothing can use. So the figures stay
-- on the row, unread by the form and harmless to every reader, which is the
-- cheaper of the two mistakes and is the same answer 0019 gave the bare metal id
-- that 0018 had skipped. Recovering one is a hand edit, and on the live database
-- there are none: the only row with figures has a solution beside them.
--
-- It also cannot tell a 10-minute clean from a 10-minute clean. Nothing recorded
-- which of a sequence's stages the one stored figure belonged to, because a step
-- had room for exactly one, so every converted row becomes a one-stage clean.
-- That is what the data says and not a guess; a designer who ran three stages
-- and could only write one down has to add the other two by hand.
--
-- GUARDED SO IT CANNOT DOUBLE-APPLY, two ways, which is 0019's rule. It fires
-- only where `planned_materials.$.cleaning_chemistry` is still an object and
-- only where `planned_params.$.stages` is absent, and it removes both legacy
-- keys and the materials key as it writes. A second run therefore matches
-- nothing: the materials key is gone and a `stages` key is there. A row the new
-- code already wrote is matched by neither clause, for the same reason.
--
-- json(json_extract(...)) RATHER THAN json_extract ALONE, which is the thing
-- 0019 had to learn: the answer is an object after 0018 and json_extract hands
-- its text back, so embedded without the re-parse it would be stored as a quoted
-- string and read as no solution at all.
--
-- json_patch WITH A NULL MEMBER REMOVES THAT MEMBER, which is how a clean with
-- no temperature yields a stage with no temperatureC key rather than one holding
-- null. z.number().optional() refuses a null, so the second shape would fail the
-- stage's schema, and storedCleaningStagesSchema would then drop the whole
-- stage: the solution would go with the figure this file was converting.
UPDATE flow_steps
   SET planned_params = json_set(
         json_remove(planned_params, '$.durationMin', '$.temperatureC'),
         '$.stages',
         json_array(json_patch(
           json_patch(
             json_object('cleaning_chemistry',
                         json(json_extract(planned_materials, '$.cleaning_chemistry'))),
             json_object(
               'temperatureC',
               CASE
                 WHEN json_type(planned_params, '$.temperatureC') IN ('integer', 'real')
                   THEN json_extract(planned_params, '$.temperatureC')
               END)),
           json_object(
             'durationMin',
             CASE
               WHEN json_type(planned_params, '$.durationMin') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.durationMin')
             END)))),
       planned_materials = json_remove(planned_materials, '$.cleaning_chemistry')
 WHERE step_type = 'cleaning'
   AND json_type(planned_materials, '$.cleaning_chemistry') = 'object'
   AND json_type(planned_params, '$.stages') IS NULL;

-- The solution a row already had stages for, taken off the materials map.
--
-- A working copy where the new code ran before this file has both: a `stages`
-- array written by the form and a `cleaning_chemistry` the form no longer draws.
-- The stages are the truth there and the leftover key is a second spelling of
-- half of it, so it goes. The move above declines such a row deliberately,
-- because overwriting a designer's stages with a one-stage clean built from the
-- key they have already replaced would be the worse mistake.
--
-- NOT THE SAME CLAUSE AS THE MOVE. `json_type(...) = 'object'` there and
-- `IS NOT NULL` here, because a materials value 0018 left as a bare id is a
-- value the move cannot read and is still a key no box draws. It is dropped
-- rather than moved for the reason 0019 left the bare metal id alone: moving it
-- would be this file deciding what 0018 declined to, and here, unlike there, the
-- row already carries the stages that say what it was.
UPDATE flow_steps
   SET planned_materials = json_remove(planned_materials, '$.cleaning_chemistry')
 WHERE step_type = 'cleaning'
   AND json_type(planned_materials, '$.cleaning_chemistry') IS NOT NULL
   AND json_type(planned_params, '$.stages') IS NOT NULL;

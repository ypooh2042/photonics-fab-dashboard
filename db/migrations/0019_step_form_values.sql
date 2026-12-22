-- Unit 45: the eight step forms, and what the rows that predate them say now.
--
-- WHAT WAS WRONG. The forms asked a designer for numbers the equipment fixes
-- and refused to let them say things it does not. The owner's list, in his own
-- words: 가속 전압과 애퍼처는 조절이 안 되므로 뺀다, 온도 옵션과 증착 시간은
-- 지금 조정이 안 되므로 뺀다, 이송 속도는 조절이 안 되므로 뺀다, 칩 크기를
-- 가로 세로 따로 받는다, 세정 시간 단위를 초가 아니라 분으로, 리프트오프를
-- 체크박스가 아니라 선택으로, and 스핀코팅처럼 한 번에 여러 금속을 증착하는
-- 옵션 추가.
--
-- WHY THERE IS A MIGRATION AT ALL, WHEN STORED_STEP_PARAMS DROPS A KEY IT DOES
-- NOT KNOW. Three of these are not a key going away.
--
-- A unit change is the dangerous one. 세정 시간 read `durationS: 600` and now
-- reads minutes; leaving the key alone and renaming the label would have put
-- `600 분` on a screen for a ten minute clean. The key is renamed AND the value
-- divided, so the row keeps meaning what it meant.
--
-- A shape change is the other. A metal deposition held one metal in its
-- materials and one thickness in its parameters, and now holds a list of layers
-- that each name their own. Reading the old shape as the new one is not a
-- matter of dropping a key: the metal would simply vanish off the step, which
-- is the one outcome that loses what somebody wrote down.
--
-- The removals are here for a smaller reason. The reader already drops them, so
-- this changes no behaviour; it leaves one spelling on disk rather than rows
-- carrying keys no schema names and no page shows.
--
-- MEASURED BEFORE WRITING THIS. The live database holds 12 flow_steps rows and
-- 0 step_presets rows, and every one of those 12 has `{}` in both JSON columns,
-- so on that database every statement below matches nothing. That is the reason
-- to write the file carefully rather than the reason to skip it: the
-- verification database and anybody's working copy do carry such rows, and a
-- conversion that only runs where there is nothing to convert has never been
-- run at all. lib/beta/schema-step-form-values.test.ts runs it against rows
-- written the old way.
--
-- IT RUNS AFTER 0018, which rewrote every materials answer into
-- {"kind":"listed","optionId":N}. The layer below embeds that object whole, so
-- the two files are ordered and not independent.
--
-- EVERY CONVERSION IS GUARDED ON THE STORED JSON TYPE, AND THAT IS THE RULE
-- THIS FILE IS BUILT ON. A conversion reads a value the old schema promised was
-- a number, a boolean or an object, and a JSON column promises none of that: a
-- hand-edited row or an older writer can hold anything. Without the guards,
-- `durationS: "abc"` became `durationMin: 0.0`, `liftoff: null` became an
-- answer of 단순증착 that nobody gave, and a `chipSizeMm` or a `thicknessNm`
-- stored as a string was copied into a new key where z.number() refuses
-- it, which makes stepFrom throw for every reader of that chip. So each
-- statement converts only what it can read, and the pass after it takes the
-- legacy key off the row whatever type it held, so no row is left carrying
-- two spellings of one fact or a key no schema names.

-- 칩 준비. One box became two. A square chip is the honest reading of a single
-- size, so both boxes get it; a rectangular piece was unsayable before and
-- nothing on disk can be it.
UPDATE flow_steps
   SET planned_params = json_set(
         json_set(json_remove(planned_params, '$.chipSizeMm'),
                  '$.chipWidthMm', json_extract(planned_params, '$.chipSizeMm')),
         '$.chipHeightMm', json_extract(planned_params, '$.chipSizeMm'))
 WHERE step_type = 'chip_prep' AND json_type(planned_params, '$.chipSizeMm') IN ('integer', 'real');

-- 세정. Seconds to minutes, value and all. The division is by 60.0 rather than
-- by 60 so a 90 second clean becomes 1.5 and not 1.
UPDATE flow_steps
   SET planned_params = json_set(
         json_remove(planned_params, '$.durationS'),
         '$.durationMin', json_extract(planned_params, '$.durationS') / 60.0)
 WHERE step_type = 'cleaning' AND json_type(planned_params, '$.durationS') IN ('integer', 'real');

-- 전자빔리소그래피. The two the column fixes.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.accelKv', '$.apertureUm')
 WHERE step_type = 'ebeam_litho'
   AND (json_type(planned_params, '$.accelKv') IS NOT NULL
        OR json_type(planned_params, '$.apertureUm') IS NOT NULL);

-- 화학기상증착. The temperature and the deposition time, which the tool sets.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.temperatureC', '$.durationS')
 WHERE step_type = 'cvd'
   AND (json_type(planned_params, '$.temperatureC') IS NOT NULL
        OR json_type(planned_params, '$.durationS') IS NOT NULL);

-- 금속 증착, first half. The tick becomes one of two named answers. An unticked
-- box read as 단순증착 rather than as nothing, because a row that carried the
-- key had somebody's answer in it either way; a row with no key at all is the
-- one that means nobody said, and it is left alone.
UPDATE flow_steps
   SET planned_params = json_set(
         json_remove(planned_params, '$.liftoff'),
         '$.kind',
         CASE json_type(planned_params, '$.liftoff') WHEN 'true' THEN 'liftoff' ELSE 'plain' END)
 WHERE step_type = 'metal_deposition' AND json_type(planned_params, '$.liftoff') IN ('true', 'false');

-- 금속 증착, second half. The one metal and the one thickness become a single
-- layer, which is what that step always was.
--
-- json(json_extract(...)) rather than json_extract alone, because the answer is
-- an object after 0018 and json_extract hands back its text: embedded without
-- the re-parse it would be stored as a quoted string and read as no metal at
-- all. json_patch is how a row with no thickness yields a layer with no
-- thickness key rather than one holding null, which z.number() would refuse and
-- stepFrom would throw over.
UPDATE flow_steps
   SET planned_params = json_set(
         json_remove(planned_params, '$.thicknessNm'),
         '$.layers',
         json_array(json_patch(
           json_object('metal', json(json_extract(planned_materials, '$.metal'))),
           json_object(
             'thicknessNm',
             CASE
               WHEN json_type(planned_params, '$.thicknessNm') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.thicknessNm')
             END)))),
       planned_materials = json_remove(planned_materials, '$.metal')
 WHERE step_type = 'metal_deposition'
   AND json_type(planned_materials, '$.metal') = 'object'
   AND json_type(planned_params, '$.layers') IS NULL;

-- A thickness with no metal beside it cannot become a layer, because a layer
-- names a metal. It is dropped rather than kept as a layer the reader would
-- discard and no save could restore.
--
-- `metal IS NULL` IS PART OF "NO METAL BESIDE IT", which it did not say at
-- first. The move above declines a row whose `metal` 0018 left as a bare id,
-- deliberately, and without this clause that same row then lost its thickness
-- as an orphan: it kept the half this file calls unreadable and dropped the
-- half it could have kept. Both halves now stay, unread by the form, which is
-- the same answer the move gives.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.thicknessNm')
 WHERE step_type = 'metal_deposition'
   AND json_type(planned_params, '$.thicknessNm') IS NOT NULL
   AND json_type(planned_materials, '$.metal') IS NULL;

-- 칩 다이싱. The blade's feed, which the facility sets.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.feedMmPerS')
 WHERE step_type = 'dicing' AND json_type(planned_params, '$.feedMmPerS') IS NOT NULL;

-- A published condition is the same parameters under another column name, so
-- every statement above runs again against step_presets. 0011 keyed a condition
-- by step type for exactly this reason: the same rules apply, read off the same
-- column.
--
-- Only the three step types of a commission have conditions today, so the chip
-- prep and dicing statements match nothing and the metal one matches nothing;
-- they are here because the manager's page iterating one list is a one-line
-- change and a conversion that was never written would be found by somebody
-- reading a form that had lost its numbers.
UPDATE step_presets
   SET params = json_set(
         json_set(json_remove(params, '$.chipSizeMm'),
                  '$.chipWidthMm', json_extract(params, '$.chipSizeMm')),
         '$.chipHeightMm', json_extract(params, '$.chipSizeMm'))
 WHERE step_type = 'chip_prep' AND json_type(params, '$.chipSizeMm') IN ('integer', 'real');

UPDATE step_presets
   SET params = json_set(
         json_remove(params, '$.durationS'),
         '$.durationMin', json_extract(params, '$.durationS') / 60.0)
 WHERE step_type = 'cleaning' AND json_type(params, '$.durationS') IN ('integer', 'real');

UPDATE step_presets
   SET params = json_remove(params, '$.accelKv', '$.apertureUm')
 WHERE step_type = 'ebeam_litho'
   AND (json_type(params, '$.accelKv') IS NOT NULL OR json_type(params, '$.apertureUm') IS NOT NULL);

UPDATE step_presets
   SET params = json_remove(params, '$.temperatureC', '$.durationS')
 WHERE step_type = 'cvd'
   AND (json_type(params, '$.temperatureC') IS NOT NULL OR json_type(params, '$.durationS') IS NOT NULL);

UPDATE step_presets
   SET params = json_set(
         json_remove(params, '$.liftoff'),
         '$.kind',
         CASE json_type(params, '$.liftoff') WHEN 'true' THEN 'liftoff' ELSE 'plain' END)
 WHERE step_type = 'metal_deposition' AND json_type(params, '$.liftoff') IN ('true', 'false');

UPDATE step_presets
   SET params = json_set(
         json_remove(params, '$.thicknessNm'),
         '$.layers',
         json_array(json_patch(
           json_object('metal', json(json_extract(materials, '$.metal'))),
           json_object(
             'thicknessNm',
             CASE
               WHEN json_type(params, '$.thicknessNm') IN ('integer', 'real')
                 THEN json_extract(params, '$.thicknessNm')
             END)))),
       materials = json_remove(materials, '$.metal')
 WHERE step_type = 'metal_deposition'
   AND json_type(materials, '$.metal') = 'object'
   AND json_type(params, '$.layers') IS NULL;

UPDATE step_presets
   SET params = json_remove(params, '$.thicknessNm')
 WHERE step_type = 'metal_deposition'
   AND json_type(params, '$.thicknessNm') IS NOT NULL
   AND json_type(materials, '$.metal') IS NULL;

UPDATE step_presets
   SET params = json_remove(params, '$.feedMmPerS')
 WHERE step_type = 'dicing' AND json_type(params, '$.feedMmPerS') IS NOT NULL;

-- The legacy keys the conversions above could not read, taken off the row.
--
-- A conversion is guarded on the stored type, so a `chipSizeMm` holding a
-- string or a null was neither converted nor removed by it, and the row would
-- have been left carrying a key no schema names and no form shows. The other
-- removals in this file are already unconditional, because taking a key away
-- needs no opinion about its type; these three are the keys a conversion owned.
--
-- NOTHING IS DROPPED THAT STILL MEANS ANYTHING. A value these statements take
-- is one the new schema has no key for and the stored reader already discards,
-- so the row and the page read the same before and after.
--
-- `planned_materials.$.metal` GOES ONLY WHERE THE LAYERS ALREADY SAY IT. The
-- move above takes it when it becomes the one layer. A row that already had a
-- `layers` array is a working copy where the new code ran before this file, so
-- the layers are the truth and the leftover key is a second spelling: it goes.
--
-- What stays is the one row this file will not guess about: `metal` holding a
-- bare id with no layers beside it, which means 0018 skipped that materials
-- object because another member of it was a string or a boolean. Dropping the
-- metal there would lose what somebody wrote down in order to tidy a row that
-- nothing is wrong with, and moving it would be this file deciding what 0018
-- declined to. It stays, unread by the form and harmless to every reader, which
-- is the cheaper of the two mistakes.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.chipSizeMm')
 WHERE step_type = 'chip_prep' AND json_type(planned_params, '$.chipSizeMm') IS NOT NULL;

UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.durationS')
 WHERE step_type = 'cleaning' AND json_type(planned_params, '$.durationS') IS NOT NULL;

UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.liftoff')
 WHERE step_type = 'metal_deposition' AND json_type(planned_params, '$.liftoff') IS NOT NULL;

UPDATE step_presets
   SET params = json_remove(params, '$.chipSizeMm')
 WHERE step_type = 'chip_prep' AND json_type(params, '$.chipSizeMm') IS NOT NULL;

UPDATE step_presets
   SET params = json_remove(params, '$.durationS')
 WHERE step_type = 'cleaning' AND json_type(params, '$.durationS') IS NOT NULL;

UPDATE step_presets
   SET params = json_remove(params, '$.liftoff')
 WHERE step_type = 'metal_deposition' AND json_type(params, '$.liftoff') IS NOT NULL;

UPDATE flow_steps
   SET planned_materials = json_remove(planned_materials, '$.metal')
 WHERE step_type = 'metal_deposition'
   AND json_type(planned_materials, '$.metal') IS NOT NULL
   AND json_type(planned_params, '$.layers') IS NOT NULL;

UPDATE step_presets
   SET materials = json_remove(materials, '$.metal')
 WHERE step_type = 'metal_deposition'
   AND json_type(materials, '$.metal') IS NOT NULL
   AND json_type(params, '$.layers') IS NOT NULL;

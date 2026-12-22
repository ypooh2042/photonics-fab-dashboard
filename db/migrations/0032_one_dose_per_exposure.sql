-- Unit D: one dose per exposure step, and the per-layer dose off the rows.
--
-- 지금 레이어 1개마다 노광 dose를 지정하도록 되어있는데, 이렇게가 아니라 1개
-- dose에 여러 개 레이어를 지정하는 식으로 가야 함. 노광 레이어 선택 시의 dose와
-- 바깥에 있는 dose가 분리되어 있는 이유를 모르겠음.
--
-- This reverses a shape the owner himself asked for and that shipped as unit 87.
-- An `exposedLayers` entry carried a `doseUcCm2` of its own, falling back to the
-- step's; it carries only a layer and a datatype now, and the step's single
-- `doseUcCm2` writes every layer the step names.
--
-- WHY THERE IS A MIGRATION AT ALL, WHEN STORED_STEP_PARAMS DROPS A KEY IT DOES
-- NOT KNOW. The reader does drop it, so nothing below changes what any page
-- shows. It is here for the reason 0019 gives for its own removals. It leaves
-- one spelling on disk rather than rows carrying a key no schema names, no form
-- draws and no gate prices against. A row that keeps it is a row the next person
-- reading the JSON has to be told about.
--
-- MEASURED BEFORE WRITING THIS, READ-ONLY, AGAINST THE DATABASE THIS SHIPS TO.
-- Every `exposedLayers` entry that carries a dose of its own carries the same
-- number the step carries, so the strip loses nothing there. The price of those
-- exposures is identical before and after, because the dose that applied was
-- already the step's. The verification database and anybody's working copy do
-- hold entries written otherwise, which is the reason to write this file rather
-- than skip it.
--
-- WHAT IT CANNOT TELL APART, SAID PLAINLY. Two things.
--
-- A per-layer dose equal to the step's, from one inherited by stating none. The
-- strip erases the difference and it does not matter. Both ran at the step's
-- dose before and both run at it after, which is the whole content of the fact.
--
-- A per-layer dose DIFFERENT from the step's, which this file cannot keep. There
-- is nowhere left to put it. The schema has no key, the step has one dose box,
-- and the only honest reading of such an entry under the new shape is that the
-- layer runs at the step's dose. On a copy that holds one, the exposure gets
-- cheaper or dearer by exactly the ratio of the two doses, and a designer who
-- meant the other number has to make a second exposure step and say so there.
-- That is the owner's own instruction for the case: 1개 도즈만이 단일 스텝에
-- 적용되도록 함. This file does not write it into `note`, because `note` is the
-- label a designer reads on the rail and a migration appending to it would be
-- editing somebody's words to record a number they can no longer act on.
--
-- NOT RUN AGAINST actual_params. Nothing on this surface writes that column and
-- it is NULL on every row, so an `exposedLayers` in it could only be
-- hand-edited; the stored reader drops the key there too.
--
-- NOT RUN AGAINST step_presets. 0029 dropped that table.

-- The per-layer dose, taken off every entry that carries one, with the array
-- rebuilt because SQLite's json_remove has no wildcard path.
--
-- json(entry) AND NOT entry, and this was measured. json_remove answers text, and
-- json_group_array over that text quotes it, so the array would come out as a
-- list of JSON strings and read as no layers at all.
--
-- ORDER BY j.key IN AN INNER SELECT, because the stored order is the order the
-- form draws the rows in and an aggregate has no ordering of its own.
--
-- CASE ON json_type(j.value), because an entry that is not an object is a
-- hand-edited row json_remove would fail on. It is copied through untouched,
-- which is the same answer the stored reader gives it, dropped on read and left
-- on disk.
--
-- The EXISTS is what keeps this off every row that has nothing to strip, so a
-- re-run and a row written the new way both rewrite nothing.
UPDATE flow_steps
   SET planned_params = json_replace(
         planned_params,
         '$.exposedLayers',
         (SELECT json_group_array(json(entry))
            FROM (SELECT CASE WHEN json_type(j.value) = 'object'
                              THEN json_remove(j.value, '$.doseUcCm2')
                              ELSE j.value END AS entry
                    FROM json_each(flow_steps.planned_params, '$.exposedLayers') j
                   ORDER BY j.key)))
 WHERE json_type(planned_params, '$.exposedLayers') = 'array'
   AND EXISTS (SELECT 1 FROM json_each(flow_steps.planned_params, '$.exposedLayers') j
                WHERE json_type(j.value) = 'object'
                  AND json_type(j.value, '$.doseUcCm2') IS NOT NULL);

-- The layout rule that told designers the opposite, made true again.
--
-- 0028 put the lab's procedure in rows so a sentence could change without a
-- deploy, and this is one of those sentences changing. It said `같은 레이어는
-- 동일한 도즈로 노광됩니다. 패턴마다 다른 도즈를 주고 싶으면 레이어를 다르게
-- 하세요`, which was the advice a per-layer dose made sense of, because the layer
-- was the unit a dose applied to. The step is that unit now, so a designer following the
-- old sentence would draw their patterns on separate layers, tick both on one
-- step, and get one dose anyway.
--
-- GUARDED ON THE OLD TEXT, so this touches only the row 0028 wrote. The site
-- admin edits these rows through /beta/slots/notices, and a sentence they have
-- already rewritten is theirs rather than this file's to replace.
UPDATE notice_lines
   SET body_ko = '하나의 노광 스텝은 고른 레이어를 모두 같은 도즈로 노광합니다. 도즈를 다르게 주고 싶은 패턴은 노광 스텝을 따로 만드세요.',
       body_en = 'One exposure step writes every layer it selects at the same dose. A pattern that needs a different dose needs an exposure step of its own.'
 WHERE list_key = 'layout_rules'
   AND position = 5
   AND body_ko = '같은 레이어는 동일한 도즈로 노광됩니다. 패턴마다 다른 도즈를 주고 싶으면 레이어를 다르게 하세요.';

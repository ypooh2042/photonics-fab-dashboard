-- An exposure step holds one dose PER GROUP OF LAYERS, and the one dose it held
-- becomes its first group.
--
-- WHAT WAS WRONG, IN THE OWNER'S WORDS. 전자빔리소그래피 스텝 하나에 도즈 여러개
-- 지정할 수 있고 각 도즈마다 레이어 지정해주는 식으로 한다고 했는데 도즈 조건이
-- 하나인디? He had said it before, and the sentence is about the DIRECTION of the
-- relation: 1개 dose에 여러 개 레이어를 지정하는 식으로 가야 함, a dose owning
-- layers rather than a layer owning a dose. 0032 read it as a STEP owning one
-- dose, which is a different claim, and took the per-layer dose off the rows and
-- the second dose out of the shape. What shipped could not say what one e-beam
-- session ordinarily does, which is write a fine grating at one dose and coarse
-- pads at another, and forcing that into two steps makes the lab book two
-- windows and pay two reservations for one loading.
--
--   planned_params   {"doseUcCm2": 300, "beamCurrentNa": 5,
--                     "exposedLayers": [{"layer": 1, "datatype": 0}],
--                     "developS": 60}
--     ->
--   planned_params   {"beamCurrentNa": 5, "developS": 60,
--                     "exposures": [{"doseUcCm2": 300,
--                                    "layers": [{"layer": 1, "datatype": 0}]}]}
--
-- Those figures are invented for this comment. This repository is public and a
-- figure written down here is a published number, so the shapes are the lab's
-- and the values are not.
--
-- The current and the develop time stay on the step and are untouched here. The
-- column runs at one current for the whole session, which the slot fixes anyway,
-- and the develop is one bath the chip goes into once.
--
-- WHY THERE IS A MIGRATION AT ALL, WHEN STORED_STEP_PARAMS DROPS A KEY IT DOES
-- NOT KNOW. Because here the dropping would destroy something. The read schema
-- for this step type no longer names `doseUcCm2` or `exposedLayers`, so without
-- this file every stored dose and every stored layer choice stops reaching the
-- form, the step reads as one nobody has costed, and the next save writes the
-- row without them. 0033 through 0036 each carried a parameter into a stage for
-- exactly this reason.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, through `file:...?mode=ro`, against
-- the live database at schema_migrations version 36 and against every backup
-- beside it. Live holds three `ebeam_litho` rows. TWO of them carry a dose: one
-- carries a dose, a current, a two-entry layer choice and a develop time, and
-- one carries a dose and a current with no layer choice. The third is `{}`. Both
-- of the first two convert, and the second is the case this file would have
-- missed if it had only looked for a layer choice: it becomes one group whose
-- layers are unstated, which means every layer the slot allows and is exactly
-- what it meant before. `actual_params IS NOT NULL` is 0 everywhere, so no
-- parameter has a second stored copy, which is why nothing below touches that
-- column. No `photolitho` row carries a parameter at all, and nothing below
-- names that step type.
--
-- NOT RUN AGAINST step_presets. 0029 dropped that table.
--
-- WHAT IT CANNOT TELL APART, SAID PLAINLY. Two things.
--
-- A step whose one dose wrote every layer, from a step whose one dose wrote the
-- two layers somebody ticked. It does not need to: the first becomes a group
-- with no layer list and the second a group with that list, which is what each
-- already meant, and both price identically before and after. The arithmetic is
-- unchanged for every row this touches, because one group's area times its dose
-- is the same product the one-dose estimate computed.
--
-- A dose stored as a JSON STRING rather than a number, as `"240"`. The WHERE
-- below tests that the key is present and not what type it holds, so such a row
-- converts into a group whose dose is a string, and `storedExposuresSchema`
-- then drops that group and the layer choice with it. Narrowing the clause to
-- `json_type(...) IN ('integer','real')` would leave the row unconverted
-- instead, which loses the same two keys on the next save and is no better; the
-- difference is only whether a person reading the JSON afterwards sees the old
-- spelling. All three live rows store a number, and nothing on this surface can
-- write anything else, so the clause stays as it is and this paragraph is the
-- record of the case.
--
-- A row carrying `exposedLayers` with NO `doseUcCm2`. There is no such row on
-- live or in any backup, and the WHERE below leaves it alone, so the key stays
-- on disk unread. That is 0036's answer to an orphan it could not place and it
-- is the non-destructive direction: the new shape cannot express layers with no
-- dose, since a group demands one, so the only conversion available would be a
-- group every reader then discards. The next save of such a step drops the key,
-- which is the ordinary cost of a stored reader not naming it.
--
-- GUARDED SO IT CANNOT DOUBLE-APPLY, and the guard is a presence test rather
-- than a shape test, which is 0035's situation rather than 0034's: the old
-- spelling is `doseUcCm2` at the top level and the new one is `exposures`, so
-- presence distinguishes the two outright. A second run matches nothing, because
-- the rows it rewrote no longer carry a top-level dose, and a row the new code
-- wrote is matched by neither half of the clause.

-- The one dose and the layer choice beside it, made into the step's first
-- exposure group.
--
-- json(json_extract(...)) FOR THE LAYER LIST AND NOT json_extract ALONE, and
-- this was measured. json_extract answers text for an array, and json_object
-- quotes it, so the group would come out holding `"layers": "[{\"layer\":1...}]"`
-- and every reader would see a group with no layers, which prices the whole
-- layout. 0032 recorded the same trap one function along.
--
-- json_remove AFTER json_set AND NOT BEFORE, because the new group is built out
-- of the two keys the same statement then takes off. Written the other way round
-- the extract finds nothing and every group gets a null dose.
--
-- A CASE AND NOT A COALESCE, because the two arms build objects with a different
-- NUMBER of keys. A group with no layer list is not a group whose layer list is
-- null: the first means every layer the slot allows and the second is a shape no
-- schema here admits.
UPDATE flow_steps
   SET planned_params = json_remove(
         json_set(
           planned_params,
           '$.exposures',
           json_array(
             CASE WHEN json_type(planned_params, '$.exposedLayers') = 'array'
                  THEN json_object(
                         'doseUcCm2', json_extract(planned_params, '$.doseUcCm2'),
                         'layers', json(json_extract(planned_params, '$.exposedLayers')))
                  ELSE json_object(
                         'doseUcCm2', json_extract(planned_params, '$.doseUcCm2'))
             END)),
         '$.doseUcCm2', '$.exposedLayers')
 WHERE step_type = 'ebeam_litho'
   AND json_type(planned_params, '$.doseUcCm2') IS NOT NULL
   AND json_type(planned_params, '$.exposures') IS NULL;

-- The layout rule that told designers to make a second step, made true again.
--
-- 0028 put the lab's procedure in rows so a sentence could change without a
-- deploy, and this is the second time this sentence has changed. 0032 wrote
-- `도즈를 다르게 주고 싶은 패턴은 노광 스텝을 따로 만드세요`, which was advice
-- the one-dose step made necessary and which exists only because of that
-- reading. A designer following it now would split one loading into two
-- bookings for nothing.
--
-- WHAT SURVIVES IS THE OWNER'S OWN RULE. 같은 레이어는 동일한 도즈로 노광됩니다
-- was the sentence 0028 shipped, and it is still true and still worth saying:
-- the write schema refuses a layer claimed by two groups, so one layer runs at
-- one dose whatever else a step holds.
--
-- GUARDED ON 0032'S OWN TEXT, so this touches only the row 0032 wrote. The site
-- admin edits these rows through /beta/slots/notices, and a sentence they have
-- already rewritten is theirs rather than this file's to replace.
UPDATE notice_lines
   SET body_ko = '하나의 노광 스텝에 도즈를 여러 개 지정할 수 있고, 도즈마다 노광할 레이어를 고릅니다. 같은 레이어는 동일한 도즈로 노광됩니다.',
       body_en = 'One exposure step can name several doses, and each dose names the layers it writes. One layer is written at one dose.'
 WHERE list_key = 'layout_rules'
   AND position = 5
   AND body_ko = '하나의 노광 스텝은 고른 레이어를 모두 같은 도즈로 노광합니다. 도즈를 다르게 주고 싶은 패턴은 노광 스텝을 따로 만드세요.';

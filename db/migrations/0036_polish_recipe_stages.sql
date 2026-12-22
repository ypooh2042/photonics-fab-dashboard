-- A polish becomes a sequence of slurry-and-pad combinations that each carry
-- their own figures.
--
-- WHAT WAS WRONG, IN THE OWNER'S WORDS. 슬러리 뿐만이 아니라 패드 공정 항목을
-- 추가. 패드는 거칠기 기준으로 분류됨. … 이친구도 마찬가지로 연마 레시피/연마
-- 단계/슬러리&패드 항목을 분리. 1개 CMP 스텝에는 1개 연마 레시피 대응, 연마
-- 단계에는 앞서 말한 파라미터들 조정 … 1개 연마 단계에는 1가지 슬러리/패드 조합이
-- 대응되어야 함. A CMP step held three figures on the step and ONE slurry in its
-- materials map, with no pad anywhere. So a stock-removal pass through a coarse
-- pad followed by a buff through a fine one was unsayable: three numbers and one
-- slurry can only describe a single pass, and the mechanical half of a chemical
-- mechanical polish was not recorded at all.
--
--   planned_params      {"durationS": 180, "removedNm": 800,
--                        "roughnessRaNm": 0.3}
--   planned_materials   {"slurry": {"kind":"listed","optionId":11}}
--     ->
--   planned_params      {"stages": [{"slurry": {...}, "polish_pad": {...},
--                                    "durationS": 180, "removedNm": 800,
--                                    "roughnessRaNm": 0.3}]}
--   planned_materials   {}
--
-- THIS FILE DOES NOT WRITE THAT MOVE, AND IT IS THE FIRST OF THE FOUR THAT
-- CANNOT. 0033, 0034 and 0035 each built a stage out of what the row held,
-- because each of those stages needs ONE material and the row carried it. A
-- polish stage needs TWO, which is the owner's 조합, and the old shape has no pad
-- field: there was never a column, a key or a catalog for one, so there is
-- nothing on any row to put in that half. Writing a stage with the slurry and no
-- pad would write a stage every reader then discards, because
-- storedPolishStagesSchema drops a stage missing either half for the reason
-- polishStageSchema demands both; the figures would become unreachable while the
-- slurry stayed counted as a reference and kept its catalog entry undeletable.
-- 0035 declined exactly that trade in its own words for an orphan rate, and this
-- is the same trade with more to lose. Inventing a pad name instead would be this
-- file deciding something nobody recorded, which all three of the files above
-- refuse to do for a metal and for a solution.
--
-- SO THE FIGURES STAY ON THE ROW, UNREAD AND HARMLESS, which is 0035's answer to
-- the same shape of orphan. STORED_STEP_PARAMS.cmp names only `stages` now and a
-- non-strict object schema drops a key it does not know, so a stored durationS,
-- removedNm or roughnessRaNm stops reaching the form; it is still on disk, it
-- breaks no reader, and `json_extract` finds it for anybody who wants to retype
-- it into a stage. The next save of such a step writes the row without it, which
-- is the cost, and it is the cheaper of the two mistakes.
--
-- THE ONE THING THIS FILE DESTROYS IS THE MATERIALS KEY, AND IT HAS TO. `slurry`
-- is a STAGE material now, so cmp's `catalogs` names only `polish_recipe`, and
-- readStepMaterials refuses any key the step type does not draw on. A row that
-- kept `planned_materials.slurry` would therefore read back with a slurry the
-- picker draws no box for AND fail every single save of that step from then on,
-- with a generic refusal and nothing on screen naming the cause. That is the one
-- outcome every stored reader in step-registry.ts is written to rule out, so the
-- key goes. What the designer does instead is pick the slurry inside a stage,
-- beside the pad it was pressed through, which is the whole point of the change.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, against the live database at
-- schema_migrations version 35 and against all sixty-eight files beside it,
-- through `file:...?mode=ro`. Live holds ONE cmp step and its planned_params and
-- planned_materials are both `{}`: no durationS, no removedNm, no roughnessRaNm,
-- no slurry. No backup holds a cmp row with any parameter key or any material
-- key either; the older ones predate the beta schema and carry no flow_steps
-- table at all. `actual_params IS NOT NULL` is 0 everywhere, so no parameter has
-- a second stored copy, which is why nothing below touches that column.
--
-- And the slurry catalog has ZERO option rows, which is the stronger measurement:
-- no row anywhere can hold a LISTED slurry, because there has never been one to
-- pick. So the destructive statement below removes nothing on this lab's data,
-- and both statements are written anyway for the reason every file in this
-- directory is: a working copy or a verification database holds rows the live one
-- does not, and the guard is what makes each move idempotent rather than what
-- makes it safe.
--
-- GUARDED SO NEITHER CAN DOUBLE-APPLY, and the guards are presence tests rather
-- than shape tests. The old parameter keys are top level and the new one is
-- `stages`, so presence distinguishes the two shapes outright, which is 0035's
-- situation rather than 0034's: there the parameter was called `stages` before
-- and after, so the shape of the first entry had to say which it was. Each
-- statement removes exactly the keys its own WHERE clause found, so a second run
-- matches nothing and a row the new code wrote is matched by neither.

-- The three old figures on a row that already has stages, taken off.
--
-- A working copy where the new code ran before this file has both: a `stages`
-- array written by the form, and the three loose figures that no box draws any
-- more. The stages are the truth there and the figures are an older spelling of
-- the same polish, so they go.
--
-- ON THIS CLAUSE AND NOT ON EVERY ROW, which is the whole of the decision above.
-- A cmp row with no `stages` has nothing else recording its figures, so taking
-- them off there would delete the only copy of what somebody measured to make
-- room for a stage this file cannot build.
UPDATE flow_steps
   SET planned_params = json_remove(
         planned_params, '$.durationS', '$.removedNm', '$.roughnessRaNm')
 WHERE step_type = 'cmp'
   AND json_type(planned_params, '$.stages') IS NOT NULL
   AND (
         json_type(planned_params, '$.durationS') IS NOT NULL
         OR json_type(planned_params, '$.removedNm') IS NOT NULL
         OR json_type(planned_params, '$.roughnessRaNm') IS NOT NULL
       );

-- The step-level slurry, taken off every cmp row that has one.
--
-- WHATEVER THE ROW'S PARAMETERS LOOK LIKE, unlike the statement above, because
-- the reason is not about the stages. The key refuses every save of the step for
-- as long as it is there, so it has to go from a converted row and from an
-- unconverted one alike, and a row whose stages already name their own slurries
-- has it twice over.
--
-- `IS NOT NULL` AND NOT A SHAPE TEST. A `slurry` value that is not a usable
-- choice is still a key readStepMaterials refuses, so it is cleared whatever it
-- holds. 0034 removes a leftover materials key with exactly this statement and
-- for exactly this reason.
UPDATE flow_steps
   SET planned_materials = json_remove(planned_materials, '$.slurry')
 WHERE step_type = 'cmp'
   AND json_type(planned_materials, '$.slurry') IS NOT NULL;

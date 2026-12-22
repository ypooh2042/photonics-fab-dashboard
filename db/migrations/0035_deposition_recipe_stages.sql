-- A deposition becomes a sequence of metals that each carry their own figures.
--
-- WHAT WAS WRONG, IN THE OWNER'S WORDS. 현재의 여러 번 증착에 대응하는 증착
-- 단계는 폐기. 여러 번 증착하는데 증착 속도 1개만 대응되는 이상한 형태임. A metal
-- deposition step held a list of layers that each named a metal and a thickness,
-- with `rateAPerS` OUTSIDE that list. So a step putting down a thin Ti adhesion
-- layer and then the Au that carries the current had one rate for both, and an
-- adhesion layer is laid down slowly on purpose. A stage is one metal now, with
-- its own figures, and which figures it draws is the recipe's 증착 방식.
--
--   planned_params      {"kind": "liftoff", "rateAPerS": 2,
--                        "layers": [{"metal": {"kind":"listed","optionId":7},
--                                    "thicknessNm": 10},
--                                   {"metal": {"kind":"listed","optionId":9},
--                                    "thicknessNm": 100}]}
--     ->
--   planned_params      {"kind": "liftoff",
--                        "stages": [{"metal": {"kind":"listed","optionId":7},
--                                    "thicknessNm": 10, "rateAPerS": 2},
--                                   {"metal": {"kind":"listed","optionId":9},
--                                    "thicknessNm": 100, "rateAPerS": 2}]}
--
-- planned_materials is not touched at all, which is the one way this file is
-- lighter than 0033 and 0034. A clean and a coat each had their material in that
-- map and had to move it into a stage; a deposition already named its metal
-- inside the parameter, under the key `metal`, so the move is key-preserving and
-- the one material this step names once, the liftoff solvent under
-- `cleaning_chemistry`, is still a material this step names once.
--
-- WHY THERE IS A MIGRATION AT ALL. STORED_STEP_PARAMS no longer names `layers`
-- or a step-level `rateAPerS` on a metal deposition, and a non-strict object
-- schema drops a key it does not know rather than refusing it. So without this
-- file every recorded metal, thickness and rate on a deposition step would
-- simply stop appearing, with nothing raised anywhere, and the next save of the
-- step would write the row without them. That is 0019's lesson in the one
-- direction that loses what somebody wrote down.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, against the live database at
-- schema_migrations version 34 and against every `.bak` beside it. Live holds
-- ONE metal deposition step and its planned_params and planned_materials are
-- both `{}`: no `layers`, no `rateAPerS`, no `kind`, no solvent. The six older
-- backups predate the beta schema and carry no flow_steps table at all; the one
-- that has it is at version 8 and holds no deposition step. `actual_params IS
-- NOT NULL` is 0 everywhere, so no parameter has a second stored copy.
--
-- So on this lab's data both statements below match nothing, and they are
-- written anyway for the reason every file in this directory is: a working copy
-- or a verification database holds rows the live one does not, and the guard is
-- what makes the move idempotent rather than what makes it safe. The dry-run
-- output for this unit names a synthetic old-shape row because live had none to
-- name.
--
-- NOTHING IS RETIRED BY THIS FILE, which is worth saying because the owner's own
-- parameter list for a sputter does not mention a rate. 전자빔 증착의 경우는
-- 증착 속도만 설정하면 되고: `rateAPerS` is still in the stage schema, as the one
-- figure an evaporation records, so the key is moved rather than dropped. His
-- lists say what he wants changed and are not an audit of which fields exist,
-- which is the lesson 0034 learned about a spin duration; here there is no live
-- figure to weigh either way, and the key survives regardless.
--
-- THE RATE GOES ON EVERY STAGE AND THAT IS LOSSLESS RATHER THAN A GUESS. The old
-- figure sat outside the list, so it was a claim about the whole deposition, and
-- "every layer ran at R" written per stage is "stage 1 at R, stage 2 at R". This
-- is a different case from 0034's rpm, which it had to pick the LAST stage's of:
-- those rpms were several figures inside one list and only one of them produced
-- the film, while this is one figure outside the list that applied to all of it.
--
-- WHAT IT CANNOT TELL APART, AND WHAT IT DECLINES TO GUESS.
--
-- IT CANNOT TELL AN EVAPORATION FROM A SPUTTER, and it does not try. Nothing on
-- the row says which machine ran the step, because the old shape had no such
-- field: `rateAPerS` was the only figure there was, so a sputter recorded
-- through that form recorded a rate too. Writing `"method":"ebeam"` here would
-- therefore be this file deciding something nobody recorded, and the converted
-- stage would then present its rate as a measurement of an evaporation. So no
-- method is written. A converted deposition draws its metals and no figure box
-- until somebody answers 증착 방식, the card says exactly that in its own words,
-- and answering 전자빔 증착 brings the rate back into view. The alternative, a
-- guess, is unrecoverable once stored, and this one costs one select.
--
-- A `rateAPerS` WITH NO `layers` BESIDE IT IS LEFT EXACTLY AS IT IS. A stage
-- names a metal: depositionStageSchema requires one and
-- storedDepositionStagesSchema drops a stage without one, because only the write
-- path makes a stage and carrying one would put a card on the form that no save
-- could ever accept. Inventing a metal would be this file deciding something
-- nobody recorded, and building a stage every reader then discards would lose
-- the figure while also leaving a row nothing can use. So the figure stays on
-- the row, unread by the form and harmless to every reader, which is 0033's and
-- 0034's answer to the same shape of orphan and is the cheaper of the two
-- mistakes.
--
-- AN EMPTY `layers` ARRAY IS LEFT AS IT IS TOO, and that one is about what the
-- schema accepts. Converting it would write `"stages": []`, which
-- depositionStagesSchema refuses because a deposition with no metal is not a
-- deposition, so the designer would open a form whose every save answers a
-- generic refusal. The old schema refused an empty list as well, so such a row
-- is hand-edited history either way, and `json_array_length(...) > 0` below is
-- what declines it.
--
-- GUARDED SO IT CANNOT DOUBLE-APPLY, and here the guard needs LESS care than
-- 0034's did rather than more. There the parameter was called `stages` before
-- and after, so its presence said nothing and the shape of the first entry had
-- to say it instead. Here the old key is `layers` and the new one is `stages`,
-- so presence distinguishes them outright: the move fires only where `layers`
-- is a non-empty array AND `stages` is absent, and it removes `layers` and the
-- step-level `rateAPerS` as it writes. A second run matches nothing, because
-- `layers` is gone and `stages` is there. A row the new code wrote is matched by
-- neither clause for the same reason.
--
-- json(e.value) RATHER THAN e.value ALONE, which is this file's version of the
-- re-parse 0019, 0033 and 0034 each had to learn. json_each hands back an
-- object member as its text, and json_patch over that text without the re-parse
-- treats it as a string rather than as an object.
--
-- json_patch WITH A NULL MEMBER REMOVES THAT MEMBER, which is what makes one
-- statement cover both the row that had a rate and the row that did not: with
-- no `$.rateAPerS` on the row the CASE yields NULL, the patch removes a member
-- that was never there, and the layer comes across unchanged.
--
-- json_group_array OVER json_each PRESERVES THE ARRAY'S ORDER, which matters
-- because a metal stack is read bottom to top and a reordered one is a different
-- chip. json_each walks an array in index order and json_group_array appends in
-- the order it is fed, measured on the 3.45.3 this repo runs.
UPDATE flow_steps AS s
   SET planned_params = json_set(
         json_remove(s.planned_params, '$.layers', '$.rateAPerS'),
         '$.stages',
         (SELECT json_group_array(
                   json_patch(
                     json(e.value),
                     json_object(
                       'rateAPerS',
                       CASE
                         WHEN json_type(s.planned_params, '$.rateAPerS') IN ('integer', 'real')
                           THEN json_extract(s.planned_params, '$.rateAPerS')
                       END)))
            FROM json_each(s.planned_params, '$.layers') AS e))
 WHERE s.step_type = 'metal_deposition'
   AND json_type(s.planned_params, '$.layers') = 'array'
   AND json_array_length(s.planned_params, '$.layers') > 0
   AND json_type(s.planned_params, '$.stages') IS NULL;

-- The old keys on a row that already has stages, taken off.
--
-- A working copy where the new code ran before this file has both: a `stages`
-- array written by the form, and a `layers` list or a step-level `rateAPerS`
-- that no box draws any more. The stages are the truth there and the leftovers
-- are an older spelling of the same deposition, so they go. The move above
-- declines such a row deliberately, because overwriting a designer's stages with
-- a list built from the keys they have already replaced would be the worse
-- mistake.
--
-- NOT THE SAME CLAUSE AS THE MOVE. `= 'array'` and a length there, `IS NOT NULL`
-- here, because a `layers` value that is not a usable array is still a key no box
-- draws; and the rate is cleared here whatever its type, for the same reason.
-- 0034 removes a leftover materials key with exactly this shape of statement and
-- for exactly this reason.
UPDATE flow_steps
   SET planned_params = json_remove(planned_params, '$.layers', '$.rateAPerS')
 WHERE step_type = 'metal_deposition'
   AND json_type(planned_params, '$.stages') IS NOT NULL
   AND (
         json_type(planned_params, '$.layers') IS NOT NULL
         OR json_type(planned_params, '$.rateAPerS') IS NOT NULL
       );

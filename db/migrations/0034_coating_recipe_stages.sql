-- A coat becomes a sequence of coats, and what the rows that predate it say now.
--
-- WHAT WAS WRONG, IN THE OWNER'S WORDS. 현재의 여러 번 코팅에 대응하는 스핀
-- 단계는 폐기. 여러 번 도포하는데 소프트 베이크 온도가 1개만 대응되는 이상한
-- 형태임. A resist coating step held a list of spin stages that were rpm steps
-- inside ONE film, with the soft bake, the bake time and the target thickness
-- OUTSIDE that list and one resist in planned_materials. So a step that put
-- down an HMDS prime and then a resist over it had one temperature and one
-- target thickness for two films, which is not a thing that can be true. A
-- stage is one coat now: one material, its own spin, its own bake, its own
-- target.
--
--   planned_params      {"stages": [{"rpm": 500, "durationS": 5},
--                                   {"rpm": 3000, "durationS": 30}],
--                        "softBakeC": 180, "softBakeS": 90, "thicknessNm": 300}
--   planned_materials   {"resist": {"kind":"listed","optionId":4}}
--     ->
--   planned_params      {"stages": [{"resist": {"kind":"listed","optionId":4},
--                                    "rpm": 3000, "durationS": 30,
--                                    "softBakeC": 180, "softBakeS": 90,
--                                    "thicknessNm": 300}]}
--   planned_materials   {}
--
-- WHY THERE IS A MIGRATION AT ALL. STORED_STEP_PARAMS no longer names
-- `softBakeC`, `softBakeS` or `thicknessNm` on a resist coating step, and a
-- non-strict object schema drops a key it does not know rather than refusing
-- it; storedCoatingStagesSchema likewise drops a stage with no material, which
-- is every stage of the old shape. storedStepMaterialsSchema would keep
-- `resist` in a map no box on the pane draws any more. So without this file
-- every recorded bake, bake time, target thickness and resist on a coating step
-- would simply stop appearing, with nothing raised anywhere, and the next save
-- of the step would write the row without them. That is 0019's lesson in the one
-- direction that loses what somebody wrote down.
--
-- MEASURED READ-ONLY BEFORE WRITING THIS, against the live database at
-- schema_migrations version 33. It holds four resist coating steps. ONE of them
-- carries any parameters at all, and that one carries a `stages` array of a
-- single old-shape entry with an rpm and a durationS, plus a softBakeC, a
-- softBakeS and a thicknessNm, every figure stored as an integer. TWO of them
-- name a resist in planned_materials, the one above and one other whose
-- planned_params is `{}`. None carries a new-shape stage already. So the first
-- statement below converts two rows on that database and the other two match
-- nothing, because neither has a resist to build a stage around. A working copy
-- and the verification database carry other shapes, which is the reason to write
-- the file carefully rather than the reason to skip it.
--
-- ONE STAGE OUT OF HOWEVER MANY SPIN STAGES, which is the conversion and not a
-- simplification. The old list was one film: the schema this replaces said so in
-- its own comment, 'One coat is one film, and only its last stage sets the
-- thickness', and the bake and the target sitting outside the list is the same
-- claim from the other end. N coats would be a different process fact from the
-- one the row recorded, and it would attach the step's one bake to the last of N
-- films and leave the others saying nobody baked them. So each converted row
-- becomes a one-coat step.
--
-- WHAT IT CANNOT TELL APART, AND WHAT IT DROPS.
--
-- The rpm AND the duration it keeps are the LAST spin stage's, on that same
-- rule: the last stage is the one that set the film, so its speed and the
-- seconds it was held at that speed are the pair that produced the thickness
-- beside them. Every earlier spin stage's rpm and duration are dropped
-- together, for the one reason that covers both. There was no field to put them
-- in that would not be a claim about how many times the chip was coated, and
-- 폐기 is the owner's own word for them.
--
-- THE DURATION SURVIVES ALTHOUGH THE OWNER'S OWN LIST OF A STAGE'S PARAMETERS
-- DOES NOT NAME IT. 스핀 속도(rpm)와 가속도(rpm/s), 소프트 베이크 온도와 시간
-- lists four and a spin TIME is not among them, so an earlier draft of this
-- file dropped every one and said so here. His data is what reversed that: the
-- one filled coating row on the live database records a duration beside its
-- rpm, which is a real process condition somebody measured. That sentence of
-- his describes a change of STRUCTURE, which is that one bake served two coats,
-- rather than an audit of which fields exist, and the shape this replaces
-- REQUIRED the duration. So coatingStageSchema carries a `durationS` and the
-- fifth json_patch below moves it. This file now loses no figure that has a
-- field to land in.
--
-- A COATING STEP WITH FIGURES AND NO RESIST IS LEFT EXACTLY AS IT IS, which is
-- 0033's answer to a clean with no solution and is the same reasoning. A stage
-- names a material: coatingStageSchema requires one and storedCoatingStagesSchema
-- drops a stage without one, because only the write path makes a stage and
-- carrying one would put a card on the form that no save could ever accept.
-- Inventing a resist would be this file deciding something nobody recorded, and
-- building a stage every reader then discards would lose the figures while also
-- leaving a row nothing can use. So the figures stay on the row, unread by the
-- form and harmless to every reader, which is the cheaper of the two mistakes.
-- On the live database there are none: both rows with a resist are covered and
-- the only row with figures has a resist beside them.
--
-- IT CANNOT TELL A RESIST FROM A PROTECTANT, AND IT DOES NOT TRY. The entry the
-- stage names may be an HMDS prime rather than a resist, in which case its
-- stage should carry no thicknessNm at all. Nothing on the row says which, and
-- nothing in this file can read step_catalog_options for a class that no entry
-- carries yet, because the field is new: resistClassOf reads an unset class as a
-- resist, deliberately and for the reason it states, so a converted stage keeps
-- whatever thickness the step recorded. A manager who then classifies that entry
-- as a protectant leaves a stage holding a figure its card no longer draws a box
-- for. RecipeStagesField drops such a figure the moment the stage's material is
-- re-picked, which is the one gesture that can reach it, and until then it is a
-- number on a row that no reader acts on. Guessing the class here would be worse
-- in both directions.
--
-- GUARDED SO IT CANNOT DOUBLE-APPLY, two ways, which is 0019's rule and needs
-- more care here than it did in 0033: the parameter is called `stages` before
-- and after, so its presence says nothing. The shape is what says it. A new
-- stage names its material under `resist` and an old one has no such key, so the
-- move fires only where `planned_params.$.stages[0].resist` is absent, and only
-- where `planned_materials.$.resist` is still an object, and it removes the
-- three legacy keys and the materials key as it writes. A second run therefore
-- matches nothing: the materials key is gone and the first stage names a resist.
-- A row the new code already wrote is matched by neither clause, for the same
-- reason.
--
-- json(json_extract(...)) RATHER THAN json_extract ALONE, which is the thing
-- 0019 had to learn and 0033 repeats: the answer is an object after 0018 and
-- json_extract hands its text back, so embedded without the re-parse it would be
-- stored as a quoted string and read as no resist at all.
--
-- json_patch WITH A NULL MEMBER REMOVES THAT MEMBER, which is how a coat with no
-- bake yields a stage with no softBakeC key rather than one holding null.
-- z.number().optional() refuses a null, so the second shape would fail the
-- stage's schema and storedCoatingStagesSchema would then drop the whole stage:
-- the resist would go with the figure this file was converting.
--
-- `$.stages[#-1]` IS SQLITE'S OWN LAST-ELEMENT PATH, measured on the 3.45.3 this
-- repo runs: json_extract over a two-entry list answers the second entry's rpm,
-- and over a row with no stages at all it answers NULL, which the CASE below
-- turns into an absent member rather than a null one.
UPDATE flow_steps
   SET planned_params = json_set(
         json_remove(planned_params, '$.softBakeC', '$.softBakeS', '$.thicknessNm'),
         '$.stages',
         json_array(json_patch(json_patch(json_patch(json_patch(json_patch(
           json_object('resist', json(json_extract(planned_materials, '$.resist'))),
           json_object(
             'rpm',
             CASE
               WHEN json_type(planned_params, '$.stages[#-1].rpm') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.stages[#-1].rpm')
             END)),
           json_object(
             'durationS',
             CASE
               WHEN json_type(planned_params, '$.stages[#-1].durationS') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.stages[#-1].durationS')
             END)),
           json_object(
             'softBakeC',
             CASE
               WHEN json_type(planned_params, '$.softBakeC') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.softBakeC')
             END)),
           json_object(
             'softBakeS',
             CASE
               WHEN json_type(planned_params, '$.softBakeS') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.softBakeS')
             END)),
           json_object(
             'thicknessNm',
             CASE
               WHEN json_type(planned_params, '$.thicknessNm') IN ('integer', 'real')
                 THEN json_extract(planned_params, '$.thicknessNm')
             END)))),
       planned_materials = json_remove(planned_materials, '$.resist')
 WHERE step_type = 'resist_coating'
   AND json_type(planned_materials, '$.resist') = 'object'
   AND json_type(planned_params, '$.stages[0].resist') IS NULL;

-- The resist a row already had coating stages for, taken off the materials map.
--
-- A working copy where the new code ran before this file has both: a `stages`
-- array whose entries name their own resist, written by the form, and a
-- `planned_materials.resist` the form no longer draws. The stages are the truth
-- there and the leftover key is a second spelling of one of them, so it goes.
-- The move above declines such a row deliberately, because overwriting a
-- designer's stages with a one-coat step built from the key they have already
-- replaced would be the worse mistake.
--
-- NOT THE SAME CLAUSE AS THE MOVE. `json_type(...) = 'object'` there and
-- `IS NOT NULL` here, because a materials value 0018 left as a bare id is a
-- value the move cannot read and is still a key no box draws. It is dropped
-- rather than moved for the reason 0019 left the bare metal id alone: moving it
-- would be this file deciding what 0018 declined to, and here, unlike there, the
-- row already carries the stages that say what it was.
UPDATE flow_steps
   SET planned_materials = json_remove(planned_materials, '$.resist')
 WHERE step_type = 'resist_coating'
   AND json_type(planned_materials, '$.resist') IS NOT NULL
   AND json_type(planned_params, '$.stages[0].resist') IS NOT NULL;

-- Unit 11: the process condition. What a commission's three steps are run at,
-- published by the process manager and picked by the designer rather than typed.
--
-- WHAT WAS WRONG. Every number on a commission's members was free entry. A
-- designer laying out a chip the facility will run could type any dose, any
-- spin curve and any etch time the bounds in lib/beta/step-registry.ts allow,
-- and those bounds exist to catch a mistyped order of magnitude rather than to
-- encode this lab's recipes. 0005 says so in as many words. The owner's rule is
-- the opposite one: 공정 조건도 엄격히 정해진 사전 조건 대로만 이뤄져야 하고, 이
-- 사전 조건은 공정 관리자가 수정하는 식이고. Work the facility runs happens at
-- conditions it stated in advance, and the process manager is who states them.
--
-- A PRESET IS KEYED BY STEP TYPE, which the owner chose and which this file
-- records rather than argues: 그냥 공정 타입별로 가자고. There are resist
-- coating presets, electron-beam presets and etch presets, each a named set of
-- that one type's parameters, and a commission names one of each. The
-- alternative was one recipe spanning all three members. It would have cost a
-- designer one pick instead of three, and it would have made this table
-- unreadable by the per-type pages the next unit builds, because a row holding
-- three types' parameters answers no question a single type's page asks.

-- The conditions themselves. This is step_catalog_options with parameters in
-- place of a spin curve, and the resemblance is deliberate: an admin publishes,
-- a designer picks, and nothing is ever deleted.
--
-- NO CHECK NAMING THE STEP TYPES, the choice 0005 made for catalog_key and 0007
-- made for step_type. SQLite can neither drop nor widen a CHECK, so pinning the
-- eleven here would price a twelfth step type at a rebuild. The StepType union
-- in lib/beta/step-registry.ts is the authority, and lib/beta/step-presets.ts
-- parses this column on the way out, so a row carrying a type no registry knows
-- fails at the module boundary instead of reaching a page.
--
-- params IS THE COMPLETE RECIPE, not a draft. flow_steps.planned_params is a
-- partial by design, because a flow is laid out before it is costed and "an
-- etch goes here" has to be storable. A published condition is the other thing:
-- step-registry.ts already says StepParams "is what a later gate will demand
-- before work is booked into a slot", and this is that gate. The write path
-- validates against STEP_REGISTRY[stepType].params, the full strict schema, so
-- an electron-beam preset carries a dose by construction and a coating preset
-- carries at least one spin stage. The column itself guarantees only that it is
-- a JSON object, for the reason 0008 gives about planned_materials: SQLite
-- cannot check a shape that differs per row, and a CHECK that tried would be
-- the eleven-way CHECK the paragraph above refuses.
--
-- MATERIALS ARE PART OF THE CONDITION AND NOT A SEPARATE CHOICE, which is the
-- one thing in this unit that took two independent designs to settle. The
-- tempting line is that this unit is about numbers, since a material is already
-- picked from the admin's catalog and never typed. The registry itself says why
-- that line does not hold, where it names `resist` on ebeam_litho: "the dose
-- that works is a property of the resist being exposed, which is why this lab's
-- recipe names are <process>_<resist>". A published dose carried without its
-- resist lets a designer name a 240 µC/cm² ZEP condition and then run it on
-- something it was never published for, and they would have invented a process
-- condition without typing a single digit.
--
-- It also keeps one rule on one row. Without this column a commission member's
-- planned_params would have exactly one writer and its planned_materials would
-- have a different one under a different rule, which is a split nobody reading
-- the row could explain. Validated at the same boundary by the same
-- readStepMaterials every designer's pick already goes through, with an empty
-- kept map, so a manager cannot publish a condition naming an option the lab
-- has already stopped offering.
--
-- Two presets of a commission's body may name different resists, because the
-- coating names one and the exposure names one and nothing here compares them.
-- That is deliberate. Refusing the mismatch would mean validating one step
-- against another, which is the rules engine lib/beta/flows.ts declined to
-- build for an inherited resist and 0006 declined to build for a requirement
-- set. The panel shows all three conditions at once instead, so the
-- disagreement is visible at the moment of choosing, which is cheaper than a
-- refusal and catches the case a refusal would not: both sides correct
-- individually and wrong together.
--
-- A ROW IS WRITE-ONCE EXCEPT FOR ITS RETIREMENT, and this is the one place this
-- file departs from nothing and should still be read carefully, because it is
-- the rule that makes the whole design safe. There is no UPDATE path for label
-- or params, the same way there is none for a catalog option. Editing a
-- published condition means retiring it and offering a new one. The cost is
-- real: an admin who mistypes a dose cannot correct the row and has to publish
-- a second one, and the mistyped one stays on the books forever under 제공 중단.
-- What it buys is that a condition a designer has already planned against
-- cannot change under them, which is the difference between a precondition and
-- a suggestion. It also deletes an entire class of question that a mutable row
-- would have forced this unit to answer: whether a commission picked last week
-- shows what it was picked at or what the preset says now, and what a booked
-- commission does when the numbers it was priced from move. With an immutable
-- row those are not questions. They are the same numbers.
CREATE TABLE step_presets (
  id INTEGER PRIMARY KEY,

  step_type TEXT NOT NULL CHECK (length(trim(step_type)) > 0),

  -- The bilingual pair 0005 established, with the same fallback rule: label is
  -- what a Korean reader sees and is required, label_en is optional and a
  -- reader of English falls back to label when it is absent. Stored as NULL
  -- rather than '' when absent, which the write schema normalises, so there is
  -- one spelling of "this has no English name".
  label TEXT NOT NULL CHECK (length(trim(label)) > 0),
  label_en TEXT CHECK (label_en IS NULL OR length(trim(label_en)) > 0),

  params TEXT NOT NULL CHECK (json_valid(params) AND json_type(params) = 'object'),

  -- Keyed by catalog key, the shape 0008 chose for planned_materials and for
  -- the reasons it gives there. DEFAULT '{}' because two of the eleven types
  -- name no catalog at all, so a condition with no materials is ordinary rather
  -- than unfinished.
  materials TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(materials) AND json_type(materials) = 'object'),

  -- Who published it and who stopped offering it, as the person rather than the
  -- account, for the reason 0005 gives: a users row outlives the account it
  -- carried, so both still resolve to a name after that admin is retired.
  -- Nothing here filters on status.
  --
  -- This is also the whole provenance record for the unit. Publishing a
  -- condition writes no audit_log row, which matches the catalog exactly:
  -- audit.ts's event union is closed over account and office events and writes
  -- entity_type 'users', and extending it is a change to a shared table that
  -- this unit does not need. Four columns on the row answer who and when.
  created_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  retired_at TEXT,
  retired_by_user_id INTEGER REFERENCES users(id),
  CHECK ((retired_at IS NULL) = (retired_by_user_id IS NULL))
);

-- Two names cannot collide among what is offered right now, and may collide
-- freely among what has been retired. Partial on retired_at IS NULL for 0005's
-- reason: that is what makes retire-not-delete survivable, so the lab can stop
-- offering 표준 300 and publish a new 표준 300 next year with every retired
-- namesake coexisting underneath.
--
-- Scoped to step_type rather than to the whole table, because an etch called
-- 표준 and a coating called 표준 are two different conditions and neither is
-- ambiguous: a designer only ever sees one type's list at a time.
CREATE UNIQUE INDEX idx_step_presets_live_label
  ON step_presets(step_type, label COLLATE NOCASE) WHERE retired_at IS NULL;

-- The English half, keyed on COALESCE(label_en, label) because that is the
-- fallback rule written as a constraint. An index on label_en alone would let
-- a row with no English name collide, under fallback, with one that has it.
CREATE UNIQUE INDEX idx_step_presets_live_label_en
  ON step_presets(step_type, COALESCE(label_en, label) COLLATE NOCASE) WHERE retired_at IS NULL;

-- retired_at second because the designer's read filters on it; the trailing
-- label keeps the scan covering.
CREATE INDEX idx_step_presets_by_type
  ON step_presets(step_type, retired_at, label);

-- Which condition this step is being run at.
--
-- ON THE MEMBER STEP AND NOT ON commissions, which 0010 already committed to in
-- prose: "The row carries no parameters of its own: every number still lives on
-- the member step it belongs to, which is what keeps the next unit's preset
-- conditions a change to three steps rather than to a fourth shape." Three
-- columns on commissions would have named the three step types a fourth time,
-- after COMMISSION_BODY, flow_steps.step_type and idx_flow_steps_commission_type,
-- and a body that ever gained a member would need a migration rather than an
-- array element.
--
-- NULL IS AN ORDINARY STATE AND MEANS TWO DIFFERENT THINGS, which is worth
-- saying because only one of them is a gap. On a standalone step and on every
-- step of a self-run chip it means this unit does not apply: free parameter
-- entry is unchanged everywhere outside a commission, deliberately, because the
-- owner constrained 의뢰 공정 and not the lab. On a commission member it means
-- nobody has picked a condition yet, and the page says so and the booking gate
-- refuses.
--
-- Nullable with no default because SQLite requires that of a column added with
-- a REFERENCES clause. There is no ON DELETE because nothing deletes a preset;
-- retirement is the only state change a row has, and a retired preset is still
-- resolvable by every step that names it, which is the point.
--
-- No foreign key runs backwards from here either: a preset does not know which
-- steps chose it. "Which commissions ran at this condition" is one indexed
-- query over this column and does not need a second table to say it.
ALTER TABLE flow_steps ADD COLUMN preset_id INTEGER REFERENCES step_presets(id);

CREATE INDEX idx_flow_steps_preset ON flow_steps(preset_id) WHERE preset_id IS NOT NULL;

-- WHAT THIS FILE DOES TO THE COMMISSIONS THAT ALREADY EXIST: nothing, on
-- purpose, and the nothing is the decision rather than the absence of one.
--
-- At the time of writing the live database holds one commission, created
-- through the site before this unit existed, whose coating and exposure carry
-- hand-typed numbers and whose etch carries none. Every one of those members
-- gets preset_id NULL from the ALTER above and keeps its planned_params
-- byte for byte.
--
-- Nothing is rewritten, because those numbers are somebody's real plan and this
-- unit's whole claim is that a plan's numbers are not the system's to invent.
-- Deleting them would be the system inventing an empty plan.
--
-- Nothing is matched to a preset either, and that is the part worth defending,
-- because an UPDATE joining planned_params to a preset with equal parameters
-- would look tidy and would be the same mistake 0010 was written to undo. There
-- were no presets when those numbers were typed, so no preset is what the
-- designer meant; a join that found one would be guessing, and guessing from
-- the shape of the data is exactly what this surface stopped doing when it
-- stopped reading a GDS as an answer about who runs the beam.
--
-- So the pre-existing commission reads as a commission with no condition
-- picked. The panel says so in the warning colour, its typed numbers stay
-- visible and read-only underneath under their own heading so nobody loses
-- what they wrote, and the booking gate refuses it until somebody picks. The
-- remedy is one action on one screen and it is the same action every new
-- commission takes.

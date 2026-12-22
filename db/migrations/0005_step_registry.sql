-- Unit 5: the step registry. What a fabrication step can be made of, and who
-- gets to add to that list.
--
-- The split this file exists to make: code owns the structure, rows own the
-- vocabulary. The eleven step types and their parameter schemas live in
-- lib/beta/step-registry.ts, because a step type is only meaningful to code
-- that can validate and render its parameters, and that code is TypeScript.
-- The options inside a catalog are rows, because adding a cleaning chemistry
-- or a resist is a deploy today and the owner asked three times for it to be
-- something an admin does from inside the site.
--
-- So there is one table here and deliberately no step_types table. A row in a
-- step_types table could name a twelfth type that no parameter schema knows how
-- to validate and no page knows how to draw, which is a row that cannot work.
-- Record<StepType, StepTypeSpec> in the registry is the other half of the same
-- decision: a twelfth union member fails tsc rather than failing at render.
--
-- catalog_key carries no CHECK listing the legal keys and no foreign key to a
-- catalogs table, deliberately. The CatalogKey union in the registry is the
-- authority, and pinning the list here as well would mean a migration every
-- time a later unit adds a catalog, which is exactly the deploy-per-vocabulary
-- change this unit exists to end. The write path parses the key against that
-- union and is the only writer, and every read filters by a key the registry
-- named, so a key no registry knows is inert rather than dangerous.
--
-- CONSTRAINT FOR EVERY LATER UNIT: an option is retired, never deleted. A
-- recorded step names the chemistry it was run with, and that name has to still
-- read correctly years after the admin stopped offering it. This is the rule
-- 0002 set for accounts and it is the same reason: the lab's process history is
-- its legacy, and deleting the vocabulary would strip the meaning out of every
-- step that used it. A later unit that stores a step references
-- step_catalog_options(id) and must resolve a retired row for display while
-- leaving it out of what a designer may pick.
CREATE TABLE step_catalog_options (
  id INTEGER PRIMARY KEY,

  -- Which vocabulary this option belongs to, such as 'cleaning_chemistry' or
  -- 'resist'. The catalog is the unit of vocabulary rather than the step type,
  -- because several types draw on one list: liftoff is part of metal deposition
  -- and reaches for the same solvents cleaning does, and a resist is named by
  -- the coating step and again by the exposure step whose dose depends on it.
  catalog_key TEXT NOT NULL CHECK (length(trim(catalog_key)) > 0),

  -- The name in the primary language, required, exactly as display_name is on
  -- users.
  label TEXT NOT NULL CHECK (length(trim(label)) > 0),

  -- The same option's name in English, nullable for the reason display_name_en
  -- is nullable: most options will never be given one, NULL is the single
  -- representation of "no English name", and the CHECK refuses a blank string
  -- so '' cannot come to mean the same thing a second way. displayNameFor in
  -- lib/beta/person-name.ts owns the fallback for people and labelFor in the
  -- registry defers to it, so this site has one answer to the question "what is
  -- this thing called right now" rather than two.
  label_en TEXT CHECK (label_en IS NULL OR length(trim(label_en)) > 0),

  -- The measured rpm-to-thickness points a designer spins against. One JSON
  -- column, which is how layouts stores the analyzer's per-layer array, rather
  -- than a spin_curve_points table: it is only ever read whole with its option
  -- and no query filters or sorts by rpm, so a row per point would buy a join
  -- and record no new fact. One optional fact also does not earn its own table.
  --
  -- NULL is the single representation of "nobody measured a curve for this",
  -- which is why an empty array is refused as well. Two spellings of absent is
  -- how one of them ends up drawing an axis with nothing between it, and the
  -- honest thing to show for an unmeasured resist is a sentence saying so. Two
  -- points is the minimum that is a curve rather than a dot.
  --
  -- Today only a resist carries one, and that rule is deliberately NOT a CHECK
  -- here. The header above refuses to pin the catalog key list in SQL because
  -- that would mean a migration per vocabulary change; naming one member of
  -- that same list in a CHECK is the same mistake one step removed. SQLite
  -- cannot drop or widen a CHECK, so it would cost the twelve-step table
  -- rebuild 0002 had to do for users, on a table that by then carries the
  -- lab's whole vocabulary. Spin-on glass and spin-on dopant are spun from a
  -- bottle, have an rpm-to-thickness curve and belong in 'film', so the lab
  -- plausibly needs that widening. newCatalogOptionSchema holds the rule
  -- instead, where widening it is one line.
  spin_curve_json TEXT
    CHECK (spin_curve_json IS NULL OR (
      json_valid(spin_curve_json)
      AND json_type(spin_curve_json) = 'array'
      AND json_array_length(spin_curve_json) >= 2
    )),

  -- Who added it and who stopped offering it. The person, not the account: a
  -- users row outlives the account it carried, so both still resolve to a name
  -- after that admin is retired, and nothing here filters on status.
  created_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Retirement, which is the whole point of this table. The row itself never
  -- goes, however long ago the lab stopped offering the option.
  retired_at TEXT,
  retired_by_user_id INTEGER REFERENCES users(id),

  -- Retirement is one fact, so these two move together or not at all. No UPDATE
  -- can leave a row that reads as retired with nobody who retired it, or name a
  -- retirer on an option that is still being offered.
  CHECK ((retired_at IS NULL) = (retired_by_user_id IS NULL))
);

-- Two options a designer can pick right now must not read the same, in either
-- language, because the choice would be ambiguous in the one place it is made.
--
-- Both indexes are partial on retired_at IS NULL, and that is what makes
-- retire-not-delete survivable: the lab can retire 'Piranha' and offer it again
-- next year, and every retired namesake can coexist forever underneath.
--
-- The second index keys on COALESCE(label_en, label), which is the English
-- fallback rule written as a constraint. An option with no English name reads as
-- its primary name in English, so it genuinely collides with a live option whose
-- English name is that same string, and an index on label_en alone would miss
-- exactly that case.
--
-- NOCASE folds ASCII case, so 'Acetone' and 'acetone' count as one name and the
-- admin cannot offer both at once. It folds nothing outside ASCII, so Korean
-- labels are compared exactly, which is the right answer for both: Korean has no
-- case to fold.
CREATE UNIQUE INDEX idx_step_catalog_live_label
  ON step_catalog_options(catalog_key, label COLLATE NOCASE) WHERE retired_at IS NULL;

CREATE UNIQUE INDEX idx_step_catalog_live_label_en
  ON step_catalog_options(catalog_key, COALESCE(label_en, label) COLLATE NOCASE) WHERE retired_at IS NULL;

-- Every read is "the options in these catalogs", either the offered ones or all
-- of them. retired_at sits second because the offered read filters on it.
--
-- The trailing label does not serve the ORDER BY and is not meant to: both reads
-- pass catalog_key IN (...), which is a multi-range scan that no single index
-- order can satisfy, so SQLite sorts with a temp B-tree either way. It is here
-- to keep the scan inside the index for the common filter.
CREATE INDEX idx_step_catalog_by_catalog
  ON step_catalog_options(catalog_key, retired_at, label);

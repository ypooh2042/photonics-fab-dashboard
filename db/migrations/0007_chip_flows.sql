-- Unit 7: the chip and its process flow. What the four units before this one
-- exist for. A designer names a chip and states, in order, what has to happen
-- to it and with which parameters.
--
-- TWO TABLES BECAUSE A FLOW IS AN ORDERED LIST AND NOT A DOCUMENT. The
-- alternative was one steps_json column on chips, the way layouts stores the
-- analyzer's per-layer array. It loses on every access this unit actually has:
-- a step is selected, edited and moved one at a time, a later unit records what
-- an operator actually ran against one step, and a booking will point at one
-- step. A JSON array can be none of those targets, and rewriting the whole
-- document to change one rpm makes two people editing one flow lose each
-- other's work silently.
--
-- LAYOUT_ID IS NULLABLE, AND THAT IS THE POINT RATHER THAN AN OVERSIGHT.
-- An uploaded layout matters when somebody asks the process operator to run
-- their work, because a slot's requirement set is what a layout has to satisfy.
-- A designer running their own process is bound by none of that and may have no
-- GDS at all: a cleaning and anneal flow on a bare piece of SiN is a real flow
-- with nothing to upload. Nothing in this unit may require a layout or check
-- one. Requirements belong to a slot, which 0006 already owns.
--
-- ON DELETE SET NULL on that reference rather than RESTRICT, for the same
-- reason. Account retirement deletes a person's layouts rows, and their chips
-- survive them, because a chip is a record of work done and a layout is the
-- file that work started from. A chip whose layout is gone is a chip with no
-- layout, which this schema already says is legal.

CREATE TABLE chips (
  id INTEGER PRIMARY KEY,

  -- The person, not the account. A retired users row survives with its name,
  -- exactly as 0002 requires of every table that attributes work, so a chip
  -- stays attributable to whoever designed it and nothing here filters on
  -- status.
  owner_user_id INTEGER NOT NULL REFERENCES users(id),

  -- What the designer calls this chip, in their own words. 'SiN300 rib, run A3'
  -- rather than an identifier: this is the handle a person uses to find their
  -- own work among a year of it.
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),

  layout_id INTEGER REFERENCES layouts(id) ON DELETE SET NULL,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Soft archive, always. A finished or abandoned chip leaves the designer's
  -- working list and stays readable, because flow_steps rows under it are the
  -- record of what was done. The format CHECK is 0006's: it makes the value a
  -- date rather than only the shape of one, so a reader cannot be handed
  -- '9999-99-99 99:99:99' and take a server component down with Intl.
  archived_at TEXT CHECK (archived_at IS NULL OR archived_at IS strftime('%Y-%m-%d %H:%M:%S', archived_at))
);

-- The designer's own listing, working chips first. archived_at sits in the
-- middle because both reads filter on it being NULL or NOT NULL.
CREATE INDEX idx_chips_owner ON chips(owner_user_id, archived_at, created_at);

CREATE TABLE flow_steps (
  id INTEGER PRIMARY KEY,

  -- CASCADE, unlike every other reference in this database, which restricts.
  -- A step has no meaning away from its chip: it is not attribution and not a
  -- record of a person, it is one line of one chip's recipe. Deleting a chip
  -- row is not something this unit offers, and archive is the operation a
  -- designer gets, so the cascade exists for the one path that will delete a
  -- chip for real, which is a future admin cleanup, and it keeps that path from
  -- being the kind of twelve-statement ordering problem account retirement is.
  chip_id INTEGER NOT NULL REFERENCES chips(id) ON DELETE CASCADE,

  -- 1-based and contiguous: a flow of N steps occupies exactly 1..N.
  --
  -- Two of the three halves of that are here. The CHECK makes 0 and a negative
  -- unrepresentable, and the UNIQUE below makes a duplicate unrepresentable.
  -- The third half, that there is no gap, is a statement about the set of rows
  -- rather than about a row, so no CHECK can carry it. lib/beta/flows.ts holds
  -- it instead: every operation that changes the order ends by writing the
  -- whole list's positions, and flows.test.ts proves 1..19 contiguous after a
  -- reorder, an insert, a duplicate and a delete.
  --
  -- A trigger could close that gap, by refusing a position above the chip's row
  -- count. It is deliberately not here, because it would forbid the only
  -- mechanism that can reorder these rows at all. SQLite's UNIQUE is immediate
  -- rather than deferrable, so a sweep like
  --   UPDATE flow_steps SET position = position + 1 WHERE position >= ?
  -- collides with a row it has not reached yet and fails. flows.ts therefore
  -- parks the whole chip's rows above the occupied range first and writes their
  -- final values second, and every parked value is above the row count by
  -- construction.
  position INTEGER NOT NULL CHECK (position >= 1),

  -- Which of the registry's step types this is. No CHECK naming them,
  -- deliberately, and 0005 is why: SQLite cannot drop or widen a CHECK, so
  -- pinning the list here would price a twelfth step type at a rebuild of the
  -- table that by then holds every recorded step of every chip. The StepType
  -- union in lib/beta/step-registry.ts is the authority. The write path parses
  -- against it and is the only writer, and the read path parses again, so a
  -- step type no registry knows fails at the module boundary rather than
  -- reaching a page as a typed value.
  step_type TEXT NOT NULL,

  -- What the designer intends, as one JSON object validated against that step
  -- type's own schema on the way in. Not a column per parameter: the eleven
  -- types share almost no parameters, so that is eleven sparse column families
  -- on one table, and adding a twelfth type would be a migration rather than a
  -- schema in code.
  --
  -- An empty object is legal and is how a step starts. A designer lays out the
  -- order of a flow before knowing the numbers, so 'an etch goes here' has to
  -- be a storable fact. Completeness against the registry's full schema is a
  -- derived question, which is what a later submit-to-a-slot gate will ask.
  planned_params TEXT NOT NULL CHECK (json_valid(planned_params) AND json_type(planned_params) = 'object'),

  -- What actually ran. NULL until something does, which is the whole content of
  -- the column: planned is not actual. Nothing in this unit writes it, and
  -- flows.ts issues no statement that names it, so a planned flow reads back
  -- NULL here on every step.
  actual_params TEXT CHECK (
    actual_params IS NULL OR (json_valid(actual_params) AND json_type(actual_params) = 'object')
  ),

  -- The designer's own words about this one step, shown beside the step type
  -- wherever the step is listed. It is what separates two etches in a flow that
  -- has three of them, so it is a label as much as a note. NULL is the single
  -- representation of having written nothing, which is why a blank string is
  -- refused rather than left to mean it a second way.
  note TEXT CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 500),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- The constraint that makes a lost or duplicated position impossible, and the
  -- index the ordered read uses. It holds when a future route forgets, which is
  -- the same reasoning 0006 used for its paired CHECK, and it is what makes the
  -- two-phase write above necessary rather than optional.
  UNIQUE (chip_id, position)
);

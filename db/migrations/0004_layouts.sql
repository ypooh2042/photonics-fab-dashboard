-- Unit 4: a layout a designer uploaded. The first thing a person puts into
-- this system that is theirs.
--
-- A layout is a domain object and its files are storage, so this is two tables
-- and not one. layout_files, which 0001 shipped, is the generic ledger of owned
-- bytes: it answers "who owns this file and how big is it" for the quota and
-- for every download's ownership check, and it will hold whatever later units
-- store. layouts is one GDS, what the analyzer measured about it, and pointers
-- at the rows that hold its bytes.
--
-- Folding the two together was the alternative and it loses twice. The quota
-- would then have to know what a layout is, and a second kind of owned file
-- would need a second quota writer.
--
-- CONSTRAINT: this table carries owner_user_id and no byte_size, deliberately.
-- Usage is SUM(byte_size) over the owned-byte tables, and a layout's bytes are
-- already counted on its layout_files rows; counting them here as well would
-- double them. schema-drift.test.ts keys on both columns together for exactly
-- this reason.
--
-- No layout constraint is recorded or enforced here. The 22 mm chip, the 15 mm
-- extent, the field grid and the align markers are properties of an operator's
-- slot, checked when work is booked into one. Most work never goes through a
-- slot, and a designer running their own process is bound by none of them, so
-- upload validates only that the file parses and that the person has room.
CREATE TABLE layouts (
  id INTEGER PRIMARY KEY,

  -- The person, not the account. A retired users row survives, so a layout
  -- stays attributable; nothing here filters on status.
  owner_user_id INTEGER NOT NULL REFERENCES users(id),

  -- What the designer called the file. Display only: it is never a path
  -- component, because relative_path on the layout_files row is the only thing
  -- that reaches the filesystem.
  original_filename TEXT NOT NULL CHECK (length(trim(original_filename)) > 0),

  -- The analyzer's per-layer array exactly as it answered: layer, datatype,
  -- area_um2 and bbox per entry. Real polygon area from KLayout's
  -- region.area(), never a bounding-box approximation and never re-derived
  -- here, so one analyzer answer is the only source of truth for a layout's
  -- geometry. A row per layer was the alternative and buys nothing: the array
  -- is only ever read whole, with its layout, and no query filters by layer.
  layers_json TEXT NOT NULL CHECK (json_valid(layers_json)),

  -- The layout's real extent, in micrometres. Four columns rather than JSON
  -- because this is the one geometric fact a later query compares against a
  -- number, when a booking asks whether a layout fits a slot's requirements.
  -- The old surface computes derived grid bounds in the browser and throws the
  -- bbox away, so nothing server side knows how big a layout actually is;
  -- re-running the analyzer at booking time would make a second source of
  -- truth out of a measurement already taken.
  bbox_xmin_um REAL NOT NULL,
  bbox_ymin_um REAL NOT NULL,
  bbox_xmax_um REAL NOT NULL,
  bbox_ymax_um REAL NOT NULL,

  -- RESTRICT by default, which is the point. Retiring an account deletes the
  -- layout_files rows, and that delete must fail rather than quietly leave a
  -- layout pointing at bytes nobody owns, so account retirement deletes the
  -- layouts first inside the same transaction.
  gds_file_id INTEGER NOT NULL REFERENCES layout_files(id),

  -- Nullable: the analyzer answers with an SVG for every file it can parse, but
  -- a layout with no drawn geometry has nothing to draw, and NULL is the single
  -- representation of "no preview" rather than a stored empty document.
  svg_file_id INTEGER REFERENCES layout_files(id),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Soft delete, matching layout_files, so the tombstone keeps the record that
  -- this name was used while the bytes themselves go.
  deleted_at TEXT,

  -- Table constraints, which SQLite requires after the last column.
  CHECK (bbox_xmax_um >= bbox_xmin_um),
  CHECK (bbox_ymax_um >= bbox_ymin_um)
);

-- The designer's own listing reads straight off this.
CREATE INDEX idx_layouts_owner ON layouts(owner_user_id, deleted_at, created_at);

-- One layout per stored GDS. Two layouts sharing a file row would make the
-- quota reading correct and the delete wrong, since removing one would unlink
-- bytes the other still points at.
CREATE UNIQUE INDEX idx_layouts_gds_file ON layouts(gds_file_id);

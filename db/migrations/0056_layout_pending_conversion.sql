-- Unit 275: the tone conversion runs in the analysis queue, not on the request.
--
-- Until this file the convert route called the analyzer's /convert-positive and
-- waited, under a 45 s deadline set below nginx's 60 s. The analyzer runs its
-- klayout work one request at a time, so a conversion pressed while a large
-- upload was being analyzed waited behind it and answered 504, and a conversion
-- that ran past the deadline was abandoned by the web side while the analyzer
-- kept computing it for minutes, holding every queued upload behind it.
--
-- The route now writes a row and answers. The queue, which already runs one
-- piece of analyzer work at a time and survives a restart, converts the row's
-- bytes, swaps them in, and analyzes the result in the same claim.
--
-- WHAT A ROW WAITING ON ITS CONVERSION HOLDS. gds_file_id is NOT NULL and
-- UNIQUE, so the row cannot point at nothing and cannot share its source's file.
-- It points at its own link to the source's bytes, charged like an upload, so
-- deleting the source leaves the conversion its input. `pending_conversion_json`
-- is the conversion still to run, `{"layers":[{"layer":1,"datatype":0}],
-- "isolationGapUm":5}`. The queue clears it in the same statement that swaps in
-- the converted file, so a row either still holds the copy and the marker or
-- holds the converted file and no marker, and a requeued claim converges from
-- either.
--
-- A NEW FAILURE, `conversion_refused`: the analyzer found a layer whose moat
-- comes out empty, which is the gap and not the file. It is a reason the card
-- prints, so it joins the list 0054's CHECK holds.
--
-- A REBUILD RATHER THAN AN ALTER, because SQLite cannot change a CHECK in
-- place. The same 12 steps as 0054; scripts/migrations.ts runs them with
-- foreign keys off, checks them inside the same transaction, and records this
-- version in that transaction too, so a second run is skipped by the runner.
CREATE TABLE layouts_new (
  id INTEGER PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  original_filename TEXT NOT NULL CHECK (length(trim(original_filename)) > 0),
  layers_json TEXT CHECK (json_valid(layers_json)),
  bbox_xmin_um REAL,
  bbox_ymin_um REAL,
  bbox_xmax_um REAL,
  bbox_ymax_um REAL,
  gds_file_id INTEGER NOT NULL REFERENCES layout_files(id),
  svg_file_id INTEGER REFERENCES layout_files(id),
  pattern_svg_file_id INTEGER REFERENCES layout_files(id),
  tone TEXT CHECK (tone IN ('negative', 'positive')),
  analysis_state TEXT NOT NULL DEFAULT 'ready'
    CHECK (analysis_state IN ('waiting', 'analyzing', 'ready', 'failed')),
  analysis_failure TEXT
    CHECK (analysis_failure IN ('layout_unreadable', 'analyzer_unreachable', 'internal', 'conversion_refused')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  pending_conversion_json TEXT CHECK (json_valid(pending_conversion_json)),

  CHECK (bbox_xmax_um >= bbox_xmin_um),
  CHECK (bbox_ymax_um >= bbox_ymin_um),
  CHECK ((analysis_state = 'ready') = (layers_json IS NOT NULL
                                       AND bbox_xmin_um IS NOT NULL AND bbox_ymin_um IS NOT NULL
                                       AND bbox_xmax_um IS NOT NULL AND bbox_ymax_um IS NOT NULL)),
  CHECK (analysis_state = 'ready' OR (svg_file_id IS NULL AND pattern_svg_file_id IS NULL)),
  CHECK ((analysis_state = 'failed') = (analysis_failure IS NOT NULL)),
  -- A ready row was analyzed from its converted bytes, so it has no conversion left to run.
  CHECK (analysis_state != 'ready' OR pending_conversion_json IS NULL)
);

INSERT INTO layouts_new (id, owner_user_id, original_filename, layers_json,
                         bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                         gds_file_id, svg_file_id, pattern_svg_file_id, tone,
                         analysis_state, analysis_failure, created_at, deleted_at, sort_order)
  SELECT id, owner_user_id, original_filename, layers_json,
         bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
         gds_file_id, svg_file_id, pattern_svg_file_id, tone,
         analysis_state, analysis_failure, created_at, deleted_at, sort_order
    FROM layouts;

DROP TABLE layouts;
ALTER TABLE layouts_new RENAME TO layouts;

CREATE INDEX idx_layouts_owner ON layouts(owner_user_id, deleted_at, created_at);
CREATE UNIQUE INDEX idx_layouts_gds_file ON layouts(gds_file_id);

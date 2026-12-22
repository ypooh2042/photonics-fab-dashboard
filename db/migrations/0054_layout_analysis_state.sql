-- Unit 257: a layout exists as soon as its bytes are stored, and its analysis
-- is a state of the row rather than a precondition for having one.
--
-- Until this file an upload ran the analyzer inside the request and inserted
-- the row only with the answer in hand, which is why 0004 made layers_json and
-- the bbox NOT NULL. The owner's own layout takes 106 s and a 6.19 GB peak to
-- analyze, so the upload request waited the whole of it and two uploads at once
-- were two analyses at once. 파일 업로드와 svg 분석 단계를
-- 가르는거지: the upload now ends when the GDS is on disk, and a queue in the
-- server process analyzes one layout at a time, oldest first.
--
-- THE STATE MACHINE, which lib/beta/layout-analysis-state.ts holds as a table:
--
--   waiting --claim--> analyzing --finish--> ready
--                          |  \--fail-----> failed --retry--> waiting
--                          \--requeue (server start)--> waiting
--
-- `ready` is terminal. Nothing moves a row out of it, which is what lets a chip
-- or a placement that names a ready layout trust its geometry for good.
--
-- THE CHECKS BELOW ARE THE SAME SHAPE AS THE TYPES. Only a ready row carries
-- the analyzer's measurement and the drawings made from it, and only a failed
-- row carries a failure. A row cannot be ready without its layers, and cannot
-- hold a preview while it is still waiting for the analysis that makes one.
--
-- A REBUILD RATHER THAN AN ALTER, because SQLite cannot drop a NOT NULL.
-- chips.layout_id and ebeam placements reference this table, so this is the
-- 12-step rebuild 0014 did to layout_files: scripts/migrations.ts runs it with
-- foreign keys off and checks them inside the same transaction.
--
-- EVERY EXISTING ROW COMES OUT READY, tombstones included, because each of them
-- was inserted with the analyzer's answer in hand. That is the only state any
-- of them can be in.
--
-- DEFAULT 'ready', WHICH ADDS NO STATE THE CHECKS DO NOT ALREADY ALLOW. An
-- insert that leaves the column out is one written the way every writer before
-- this file wrote it, with the measurement in hand, and the CHECK below refuses
-- a ready row without one. So a writer that forgets the state and has no
-- measurement still fails here. The default is also what keeps the running
-- service uploading between this file and the restart that deploys its code,
-- since that code's INSERT names no state.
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
  -- Which of the three ways an analysis ends badly. The first two are the
  -- analyzer's own answers, kept apart because the designer does something
  -- different about each; `internal` is anything else, such as a GDS missing
  -- from the disk.
  analysis_failure TEXT
    CHECK (analysis_failure IN ('layout_unreadable', 'analyzer_unreachable', 'internal')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT,

  CHECK (bbox_xmax_um >= bbox_xmin_um),
  CHECK (bbox_ymax_um >= bbox_ymin_um),
  CHECK ((analysis_state = 'ready') = (layers_json IS NOT NULL
                                       AND bbox_xmin_um IS NOT NULL AND bbox_ymin_um IS NOT NULL
                                       AND bbox_xmax_um IS NOT NULL AND bbox_ymax_um IS NOT NULL)),
  CHECK (analysis_state = 'ready' OR (svg_file_id IS NULL AND pattern_svg_file_id IS NULL)),
  CHECK ((analysis_state = 'failed') = (analysis_failure IS NOT NULL))
);

INSERT INTO layouts_new (id, owner_user_id, original_filename, layers_json,
                         bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                         gds_file_id, svg_file_id, pattern_svg_file_id, tone,
                         analysis_state, analysis_failure, created_at, deleted_at)
  SELECT id, owner_user_id, original_filename, layers_json,
         bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
         gds_file_id, svg_file_id, pattern_svg_file_id, tone,
         'ready', NULL, created_at, deleted_at
    FROM layouts;

DROP TABLE layouts;
ALTER TABLE layouts_new RENAME TO layouts;

-- 0004's two, unchanged.
CREATE INDEX idx_layouts_owner ON layouts(owner_user_id, deleted_at, created_at);
CREATE UNIQUE INDEX idx_layouts_gds_file ON layouts(gds_file_id);

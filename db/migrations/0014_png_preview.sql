-- Unit 14: a layout preview can be a PNG.
--
-- The preview exists so a designer can see the layout they just uploaded. The
-- SVG the analyzer has always answered with carries every polygon vertex, so
-- its size tracks the vertex count rather than the file size: one real 500 MB
-- layout came back as a 235 MB document that no browser will render, and
-- building it took most of half an hour. The same layout as a PNG is four
-- orders of magnitude smaller and comes back in seconds, and the owner looked
-- at both and chose the PNG.
--
-- So layout_files has a fourth kind. The column has carried the file's type
-- since 0001 and the download route maps it to a content type, which is the
-- whole mechanism this needs: nothing else in the schema cares what a preview
-- is drawn with.
--
-- A REBUILD RATHER THAN AN ALTER, because SQLite cannot change a CHECK on an
-- existing table and 'png' has to go inside the one on kind. Admitting it by
-- dropping the CHECK instead was the alternative and it gives up the thing the
-- column is for: with no set, a writer that stored 'jpeg' or '' would be
-- recorded and the download route would answer `CONTENT_TYPE[undefined]`.
--
-- layouts.gds_file_id and layouts.svg_file_id both reference this table, so
-- this is the 12-step rebuild and the drop below happens while those
-- references are live. scripts/migrations.ts runs every migration with
-- PRAGMA foreign_keys off and runs foreign_key_check inside the same
-- transaction, so the drop and the rename are safe and a rebuild that orphaned
-- a layout would still fail the file. 0013 did the same thing to slots while
-- bookings referenced it. Nothing references layout_files_new, so the rename
-- rewrites no other table's schema.
--
-- WHAT THE PREVIEW IS STORED UNDER DOES NOT CHANGE. layouts.svg_file_id keeps
-- its name and now points at whichever drawing the analyzer produced. The
-- column was never read for its type: the page renders it through an <img
-- src>, which asks the download route, which reads the kind off the row this
-- table holds. Renaming it would be a second table rebuild for a column name,
-- and lib/beta/layouts.ts says in a comment what it holds.
CREATE TABLE layout_files_new (
  id INTEGER PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256 TEXT NOT NULL,

  -- 'png' added. The other three are 0001's, unchanged: 'gds' is the layout a
  -- designer uploaded, 'svg' every preview stored before this file, and
  -- 'derived' the kind 0001 left for whatever a later unit computes.
  kind TEXT NOT NULL CHECK (kind IN ('gds', 'svg', 'png', 'derived')),

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- Every column by name and every row, tombstones included. A soft-deleted row
-- is what keeps a path from being reused and what records that an owner once
-- held those bytes, so dropping them here would change two behaviours that
-- have nothing to do with previews.
INSERT INTO layout_files_new (id, owner_user_id, relative_path, byte_size, sha256, kind,
                              created_at, deleted_at)
  SELECT id, owner_user_id, relative_path, byte_size, sha256, kind, created_at, deleted_at
    FROM layout_files;

DROP TABLE layout_files;

ALTER TABLE layout_files_new RENAME TO layout_files;

-- Both recreated because the indexes went with the dropped table, and both
-- unchanged. The first is what the usage SUM reads straight off; the second is
-- the rule that one owner has one live file per path and that a soft-deleted
-- path is free again.
CREATE INDEX idx_layout_files_owner ON layout_files(owner_user_id, deleted_at);

CREATE UNIQUE INDEX idx_layout_files_live_path
  ON layout_files(owner_user_id, relative_path)
  WHERE deleted_at IS NULL;

-- Unit 45: the document a dicing request goes out with.
--
-- 다이싱 의뢰 설명 PDF 업로드 기능 추가. NNFC 의뢰에 필요하다. A dicing request
-- to the facility goes out with a sheet saying where the blade goes, and until
-- now there was nowhere on the step to put it.
--
-- WHICH OF THE TWO EXISTING ANSWERS THIS IS, because this schema already has
-- both. 0014 rebuilt layout_files.kind to admit a fourth kind of file belonging
-- to a layout; 0017 gave a catalog entry's picture a table of its own. The
-- owner's open question is which one a step's document is, and it is neither of
-- them exactly: it is 0017's shape, keyed on a flow step.
--
-- NOT A FIFTH layout_files KIND, and the reason is the link rather than the
-- bytes. That table is pointed AT by layouts.gds_file_id and layouts.svg_file_id,
-- so a row in it cannot reference the thing it belongs to, and a step's
-- document has to go when the step does. The link would have had to be a file
-- id inside the step's own JSON parameters, which carries no foreign key and no
-- cascade: deleting the step would leave a row pointing at nothing and bytes
-- nothing references, which is precisely the weakness 0017 refused for the
-- developer pairing. Admitting the kind would also have been another 12-step
-- table rebuild of a table two foreign keys point at, because the CHECK on
-- `kind` cannot be altered, so it was the larger migration as well as the
-- weaker model.
--
-- NOT catalog_files EITHER, although this is its shape. That table is keyed on
-- step_catalog_options and its rows are the lab's vocabulary, uploaded by the
-- process manager and served to every designer. This document is one
-- designer's, about one step of one of their chips, and nobody else has any
-- business reading it. So it is a third table with the same shape and a
-- different key and a different door.
--
-- NO owner_user_id, AND THAT IS A TRADE RATHER THAN AN OVERSIGHT. Carrying one
-- would put these bytes inside the 3 GiB allowance, which is where they
-- arguably belong, and it would also put this table in OWNED_BYTE_TABLES, give
-- it a deleted_at nothing writes, and make account retirement responsible for a
-- second storage root. The owner is reachable through the step's chip whenever
-- anybody needs it, and the exposure is bounded: one file per step, 4 MiB each.
-- docs/beta-design-debt.md carries the row, with the bound measured.
--
-- ONE FILE PER STEP, which the UNIQUE says. A second sheet for one dicing is
-- two descriptions of one request and the question of which is current, and
-- nobody has asked for it. Replacing the file replaces the row.
--
-- CASCADE, because a document about a step that no longer exists is about
-- nothing. flow_steps already cascades from chips, so deleting a chip takes its
-- steps and now their rows in here with them. THE BYTES STAY: nothing unlinks a
-- file except a replacement, which is the shape layout_files already has after
-- a soft delete, and docs/beta-design-debt.md carries the row.
--
-- content_type IS A CHECK HERE AS WELL AS A SNIFF IN THE WRITE PATH, because
-- this column is what the download route puts in the header. The set has one
-- member and the route serves it as an attachment rather than inline, which
-- 0017 did not have to decide: a picture is meant to render in an <img>, and a
-- PDF rendered in place runs inside a viewer that executes the script some PDFs
-- carry. lib/beta/step-files.ts says the rest.
CREATE TABLE step_files (
  id INTEGER PRIMARY KEY,
  flow_step_id INTEGER NOT NULL UNIQUE REFERENCES flow_steps(id) ON DELETE CASCADE,

  -- Relative to the step-request root, which lib/beta/storage.ts derives from
  -- DB_PATH the same way it derives the layout and catalog roots. A stored path
  -- is never joined to anything a caller sent.
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),

  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/pdf')),

  original_filename TEXT NOT NULL CHECK (length(trim(original_filename)) BETWEEN 1 AND 255),

  uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

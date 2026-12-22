-- Unit 169: a dicing request sheet is one person's bytes, so the allowance
-- counts them.
--
-- F4. /beta/account prints a 3.00 GiB allowance and this table sat outside it,
-- so the figure bounded nothing a designer could not walk around: one sheet per
-- dicing step at 4 MiB each, and nothing bounds the steps.
--
-- THIS REVERSES THE TRADE 0020 WROTE DOWN. That file chose no owner_user_id
-- because carrying one costs this table a place in OWNED_BYTE_TABLES, a
-- deleted_at, and a second storage root for account retirement to be
-- responsible for, and because the exposure read as bounded. It is not bounded:
-- the 4 MiB cap is per step, and a designer may create chips without limit. So
-- this file pays all three costs, and lib/beta/storage.ts,
-- lib/beta/step-files.ts and lib/beta/account-removal.ts carry the other halves.
--
-- 0020's OWN PARAGRAPH IS NOT EDITED, AND CANNOT BE. scripts/migrations.ts
-- records the sha256 of every applied file and refuses a file that changed
-- afterwards, so editing a comment in 0020 would stop the migrate on every
-- database that already has it. This file is therefore where the reversal is
-- written down and 0020 stands as the history of the decision, which is how
-- 0014 and 0038 treated the files they overrode. The docblocks that repeated
-- 0020's conclusion in TypeScript are not frozen and are corrected in the same
-- commit as this file.
--
-- A REBUILD RATHER THAN TWO ALTERs, AND THE REASON IS NOT NULL. SQLite cannot
-- add a NOT NULL column without a default, and no default here can say whose
-- bytes a row is. A nullable owner would be the same defect in a new shape:
-- readStorageUsage asks `WHERE owner_user_id = ?` and no NULL matches that, so a
-- row with no owner is bytes the allowance does not count, which is precisely
-- what this file exists to close. The shape is 0013's, 0014's, 0026's and
-- 0038's, and it is safe here for 0038's own reason: nothing references
-- step_files, so the DROP cannot cascade into anything and cannot leave an
-- orphan behind. scripts/migrations.ts runs every file with PRAGMA foreign_keys
-- off and runs foreign_key_check inside the same transaction, so a rebuild that
-- did orphan a row would still fail the file.
--
-- THE OWNER IS BACKFILLED, WHICH IS WHERE THIS DIFFERS FROM 0046. That file
-- refused a backfill because the predicate it needed, "the chip's prep step",
-- has no referent in this schema. This one has a referent and every link in it
-- is NOT NULL: a step_files row names exactly one flow_steps row (NOT NULL
-- UNIQUE), which names exactly one chips row (NOT NULL), which names exactly
-- one owner (NOT NULL). Whose bytes a row is was already decided by the schema;
-- this file only writes the answer into a column the SUM can read.
--
-- Measured read-only against the live database before this file was written:
-- step_files holds no rows, so the copy below moves nothing there today. It is
-- written to carry rows regardless, because the apply happens later and a
-- designer may attach a sheet in between.
--
-- A SUBQUERY AND NOT A JOIN, so a flow_step_id pointing at nothing fails loudly.
-- An INNER JOIN drops such a row and loses its bytes with no sentence anywhere,
-- which is the one outcome worse than the defect being fixed. The subquery
-- answers NULL instead, the NOT NULL refuses it, and the whole file rolls back.
--
-- uploaded_by_user_id IS NOT THIS COLUMN AND STAYS. It records who pressed the
-- button; owner_user_id records whose allowance the bytes occupy. Every row this
-- surface can write has them equal, because storeStepRequestDocument refuses an
-- upload to somebody else's chip, and they remain two different questions: a
-- future route that let an operator attach a sheet for a designer would move one
-- and not the other.
--
-- deleted_at IS THE CONTRACT COLUMN AND NOTHING ON THIS TABLE WRITES IT, which
-- is the cost 0020 named most precisely. readStorageUsage filters every
-- accounted table on it and schema-drift.test.ts holds that contract, so the
-- column has to exist; it stays NULL because every removal here takes the row
-- and the bytes in one breath. layout_files needs a tombstone for two reasons,
-- neither of which exists here: layouts.gds_file_id references it, so its row
-- cannot be deleted while the layout stands, and its live-path unique index is
-- what frees a name for re-upload. Nothing references this table, and
-- flow_step_id is UNIQUE outright, so a tombstone would block the next upload on
-- that step rather than permit it.
CREATE TABLE step_files_new (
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

  -- Whose 3 GiB these bytes come out of: the owner of the chip the step is on,
  -- which is the same person the download's authorization check reaches through
  -- the step. A copy of that join's answer rather than a second opinion about
  -- it, and storeStepRequestDocument binds it from the row it authorizes
  -- against so the two cannot be written apart.
  owner_user_id INTEGER NOT NULL REFERENCES users(id),

  uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

INSERT INTO step_files_new (id, flow_step_id, relative_path, byte_size, sha256, content_type,
                            original_filename, owner_user_id, uploaded_by_user_id, created_at)
  SELECT f.id, f.flow_step_id, f.relative_path, f.byte_size, f.sha256, f.content_type,
         f.original_filename,
         (SELECT c.owner_user_id
            FROM flow_steps s JOIN chips c ON c.id = s.chip_id
           WHERE s.id = f.flow_step_id),
         f.uploaded_by_user_id, f.created_at
    FROM step_files f;

DROP TABLE step_files;

ALTER TABLE step_files_new RENAME TO step_files;

-- 0001's index on layout_files, said about this table: the usage SUM reads
-- straight off it, and both the account page and the admin roster run that sum
-- on every load.
CREATE INDEX idx_step_files_owner ON step_files(owner_user_id, deleted_at);

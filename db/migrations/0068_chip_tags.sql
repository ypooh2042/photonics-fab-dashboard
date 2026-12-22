-- Unit 320: a flow carries several tags, which replaces 0066's one column.
--
-- `태그 이것저것 복수로 추가할 수 있는` is the owner's. A tag is still free text,
-- trimmed and at most 40 characters, and lib/beta/chip-tags.ts still reuses the
-- owner's existing spelling. One tag appears once per flow ignoring case, which
-- the write path settles first and the UNIQUE holds second (NOCASE folds ASCII
-- only; the write path folds the rest).
--
-- The rowid is the order the designer entered them in: the write replaces the
-- whole list, so inserting in order is what keeps it.
CREATE TABLE chip_tags (
  id      INTEGER PRIMARY KEY,
  chip_id INTEGER NOT NULL REFERENCES chips(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL CHECK (length(tag) BETWEEN 1 AND 40 AND tag = trim(tag)),
  UNIQUE (chip_id, tag COLLATE NOCASE)
);

-- The search and the box's offered tags both read by tag.
CREATE INDEX chip_tags_tag ON chip_tags (tag);

-- Every flow's 0066 tag becomes its first tag.
INSERT INTO chip_tags (chip_id, tag) SELECT id, tag FROM chips WHERE tag IS NOT NULL ORDER BY id;

-- One source of truth. The index has to go first: SQLite refuses to drop an indexed column.
DROP INDEX chips_owner_tag;
ALTER TABLE chips DROP COLUMN tag;

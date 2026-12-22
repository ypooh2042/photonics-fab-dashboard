-- Unit 309: one tag per flow, which is what a research project becomes. The old
-- history's runs were grouped by project, and the owner chose a tag over a table
-- because a table keeps an empty project forever.
--
-- One and not many: a run belonged to one project, and sorting by a many-valued
-- field has no single answer. NULL is untagged. The CHECK holds the shape the
-- write path stores, trimmed and at most 40 characters; reusing the owner's
-- existing spelling is lib/beta/chip-tags.ts's job, because it compares against
-- other rows.
ALTER TABLE chips ADD COLUMN tag TEXT
  CHECK (tag IS NULL OR (length(tag) BETWEEN 1 AND 40 AND tag = trim(tag)));

-- The listing reads one owner's flows by tag, and the tag box offers that owner's tags.
CREATE INDEX chips_owner_tag ON chips (owner_user_id, tag);

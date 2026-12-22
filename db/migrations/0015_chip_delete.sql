-- The archive goes away, because the person this surface is for does not keep
-- records.
--
-- 0007 chose a soft archive and said "always", on the reading that a chip's
-- flow_steps rows are the record of what was done and that a designer who
-- finishes with a chip wants it out of the way rather than gone. The lab has
-- since handed process design to the layout designer rather than to the fab
-- operator, and a designer commissions work: 어차피 의뢰자는 의뢰만 할 뿐 따로
-- 기록하지 않음. There is nobody on this side of the surface for whom a kept
-- row is worth the state it adds, so the column is deleted rather than left
-- unread behind a live delete.
--
-- DROP COLUMN AND NOT A 12-STEP REBUILD, which is worth saying because 0010 and
-- 0013 both rebuilt a table and this file does not. SQLite refuses DROP COLUMN
-- on an indexed column, so the index goes first and comes back without it; the
-- column's own CHECK is no obstacle, measured on the 3.49.2 that better-sqlite3
-- carries here. Nothing else named the column: no view, no trigger, and no
-- other table's CHECK.
--
-- The index comes back as the two columns the one remaining read uses. Both
-- reads filtered on archived_at being NULL or NOT NULL, which is why 0007 put
-- it in the middle; there is one read now, the designer's own chips newest
-- first, and it filters on the owner alone.
DROP INDEX idx_chips_owner;

ALTER TABLE chips DROP COLUMN archived_at;

CREATE INDEX idx_chips_owner ON chips(owner_user_id, created_at);

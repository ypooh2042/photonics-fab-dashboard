-- 대응 가능 사이즈 is a set. 0069 read 어디까지 대응 되는지 as one largest size
-- standing for every smaller one. The owner, 2026-12-22: 체크박스 선택으로
-- 해야하는디? 한가지로 고정되는게 아니야. So a machine names each size it takes,
-- in SAMPLE_SIZES' tokens (lib/beta/equipment-facts.ts), the way it names its
-- substrates. None is not stated.
CREATE TABLE equipment_sample_sizes (
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  size TEXT NOT NULL CHECK (size IN ('piece', '4in', '6in', '8in', '12in')),
  PRIMARY KEY (equipment_id, size)
);

-- A stored largest size said it and everything under it, so that is what it becomes.
WITH sizes(size, rank) AS (VALUES ('piece', 1), ('4in', 2), ('6in', 3), ('8in', 4), ('12in', 5))
INSERT INTO equipment_sample_sizes (equipment_id, size)
SELECT e.id, taken.size
  FROM equipment e
  JOIN sizes largest ON largest.size = e.max_sample_size
  JOIN sizes taken ON taken.rank <= largest.rank;

ALTER TABLE equipment DROP COLUMN max_sample_size;

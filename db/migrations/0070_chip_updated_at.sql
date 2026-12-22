-- Unit 326: when a flow was last modified, for 수정 날짜순 on the flow list and
-- for the workbench's 가장 최근에 작업한 공정.
--
-- Until now the answer was a proxy, the latest of the chip's created_at, its
-- newest step's created_at and its newest tick, and the proxy could not see an
-- edit in place: changing a step's parameters wrote no timestamp at all. From
-- here runFlowCommand (lib/beta/flows.ts) stamps this column after every
-- command but a delete.
--
-- The 0016/0039 timestamp CHECK, word for word. Nullable only because ALTER
-- TABLE cannot give a column a non-constant default; the backfill below fills
-- every existing row and the trigger fills every new one.
ALTER TABLE chips ADD COLUMN updated_at TEXT CHECK (
  updated_at IS NULL OR updated_at IS strftime('%Y-%m-%d %H:%M:%S', updated_at)
);

-- The old proxy, so nothing moves on the list the day this lands.
UPDATE chips SET updated_at = max(
  created_at,
  COALESCE((SELECT max(s.created_at) FROM flow_steps s WHERE s.chip_id = chips.id), ''),
  COALESCE((SELECT max(s.completed_at) FROM flow_steps s WHERE s.chip_id = chips.id), '')
);

-- A chip inserted without a stamp starts at its own creation, whoever inserts it.
CREATE TRIGGER chips_updated_at_on_insert
AFTER INSERT ON chips
FOR EACH ROW
WHEN NEW.updated_at IS NULL
BEGIN
  UPDATE chips SET updated_at = NEW.created_at WHERE id = NEW.id;
END;

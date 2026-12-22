-- Unit 310: which old chip_runs row a flow was converted from.
--
-- `대시보드에 있는 공정들은 flow로 만들 수 있으니까 만들어 줘.` The old history
-- becomes flows through scripts/convert-legacy-history.ts, and this column is the
-- one thing that conversion writes for itself. A second run skips every run a
-- flow already names, and the revert is
--   DELETE FROM chips WHERE legacy_run_id IS NOT NULL;
-- with each converted flow's steps following by 0007's cascade.
--
-- NULL is every flow somebody made. The index is partial so those never collide,
-- and unique so one run cannot become two flows.
--
-- No ON DELETE, so the old admin's run delete, run merge and project delete are
-- refused for a converted run while its flow still names it.
ALTER TABLE chips ADD COLUMN legacy_run_id INTEGER REFERENCES chip_runs(id);
CREATE UNIQUE INDEX chips_legacy_run ON chips (legacy_run_id) WHERE legacy_run_id IS NOT NULL;

-- Whether the placer lays a standing run's slots at all, one switch per run.
--
-- The owner, 2026-12-28: 그 정기 run 배치를 공정마다 할지 말지 정할 수 있도록 해줘.
-- 예를 들어서 전자빔 공정의 정기 run 배치를 중단하면 규칙대로 배치하는게 아니라
-- 담당자가 알아서 열도록 해야하는거지.
--
-- A COLUMN BESIDE THE SCHEDULE AND NOT THE ROW TAKEN AWAY. A stopped run keeps its
-- schedule, because starting it again has to place on the days it was on, and a
-- missing row already means the run on its original schedule.
--
-- ADDED IN PLACE, WITH A DEFAULT, so a rollback is a swap of builds and nothing
-- else. The build before this one names its columns in every statement against
-- this table: its reads never see this one, and its upsert leaves it as it was.
-- What that build does not do is honour a stop.
--
-- 1 places and 0 is stopped. The four rows already here all become 1, so applying
-- this changes what the placer does by nothing.
ALTER TABLE slot_timetable_schedules
  ADD COLUMN placement_enabled INTEGER NOT NULL DEFAULT 1 CHECK (placement_enabled IN (0, 1));

-- Unit 306, slice 2a of the machine registry: a flow step names the machine it
-- runs on. `공정 플로우 설계 시에 장비를 선택(모든 공정이 선택하는건 아냐…)`.
--
-- NULL means nobody picked one, which is the ordinary state: picking is optional,
-- and 표면 세정, 레지스트 도포 and 칩 준비 never pick at all. Which step types may
-- hold a machine, and of which group, is code (EQUIPMENT_GROUPS in
-- lib/beta/equipment-groups.ts) and is enforced where the step is written, for
-- the reason 0062 gives for carrying no CHECK on group_key.
--
-- No ON DELETE: deleteEquipment refuses a machine a step names, so a step never
-- loses its machine behind the designer's back.
ALTER TABLE flow_steps ADD COLUMN equipment_id INTEGER REFERENCES equipment(id);

-- Slice 3 reads a machine's history by this column.
CREATE INDEX flow_steps_equipment ON flow_steps (equipment_id);

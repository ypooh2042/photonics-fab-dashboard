-- Unit 308, slice 3 of the machine registry: the machine a step's 실측값 were
-- read off. `측정 장비로 넣으면 될듯. 실측값 입력에도 장비가 반영되면 편하겠네.`
--
-- One per step and not one per value: a step's measurements are usually read
-- off one instrument. NULL is "not said", which is every step until somebody
-- picks one. Only a machine of the `measurement` group may be named, and that
-- is enforced where the step is written, for the reason 0062 gives for carrying
-- no CHECK on group_key.
--
-- No ON DELETE, for 0063's reason: deleteEquipment counts this column as a use.
ALTER TABLE flow_steps ADD COLUMN measured_equipment_id INTEGER REFERENCES equipment(id);

-- A machine's 사용 이력 is read by this column as well as by equipment_id.
CREATE INDEX flow_steps_measured_equipment ON flow_steps (measured_equipment_id);

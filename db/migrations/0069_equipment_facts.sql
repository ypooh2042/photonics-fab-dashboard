-- Unit 322: what a machine takes and who may run it.
--
-- 사용 가능 옆에 "직접사용 가능" 추가. 없으면 직접사용 안되는 장비. A machine is
-- direct use unless somebody says otherwise, and the owner named the ones that
-- are not: NNFC 장비들은 다 안됨, and L2K plus 장비도 직접사용 안된다. They are
-- matched on the institution exactly as the registry stores it, because the
-- owner named institutions and a looser match would sweep up a spelling nobody
-- meant. Every later machine is set in its own dialog.
ALTER TABLE equipment ADD COLUMN direct_use INTEGER NOT NULL DEFAULT 1 CHECK (direct_use IN (0, 1));

UPDATE equipment SET direct_use = 0 WHERE institution IN ('NNFC', 'L2K plus');

-- 조각시편, 4인치, 6인치, 8인치, 12인치 여기 중에서 어디까지 대응 되는지: the
-- largest sample the machine takes, in SAMPLE_SIZES' tokens
-- (lib/beta/equipment-facts.ts). NULL is not stated.
ALTER TABLE equipment ADD COLUMN max_sample_size TEXT CHECK (
  max_sample_size IS NULL OR max_sample_size IN ('piece', '4in', '6in', '8in', '12in')
);

-- 장비 대응 가능 기판: Glass, Sapphire, Silicon. None is not stated.
CREATE TABLE equipment_substrates (
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  substrate TEXT NOT NULL CHECK (substrate IN ('glass', 'sapphire', 'silicon')),
  PRIMARY KEY (equipment_id, substrate)
);

-- 식각 가능 물질: an etch machine's materials, by name, chosen from the names the
-- substrate catalog's entries carry. A name rather than an option id, because a
-- substrate entry names its materials in text and no catalog lists a material
-- on its own. NOCASE so one machine cannot hold Si3N4 twice. None is 제한 없음.
CREATE TABLE equipment_etch_materials (
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  material TEXT NOT NULL COLLATE NOCASE CHECK (length(trim(material)) BETWEEN 1 AND 60),
  PRIMARY KEY (equipment_id, material)
);

-- 사용 가능한 박막이 아니라 기판을 받아야함: the list above replaces an etch
-- machine's film links, so those links go rather than linger unread.
DELETE FROM equipment_capabilities
 WHERE equipment_id IN (SELECT id FROM equipment WHERE group_key = 'etch')
   AND option_id IN (SELECT id FROM step_catalog_options WHERE catalog_key = 'film');

-- Unit 307, slice 2b of the machine registry: what a machine can run.
-- `공정 특성에 따라서 공정 장비에 귀속된 특성을 다르게… 지원하는 식각 기판…
-- 금속 증착 장비라면 어떤 금속을…`
--
-- ONE TABLE, TWO READINGS, keyed by the option's catalog role (CATALOG_ROLES in
-- lib/beta/step-registry.ts). A link to a recipe pins that recipe to the machine,
-- and a recipe nobody links is generic and fits every machine of its process:
-- 장비를 골라야 레시피를 고를 수 있는 형태는 좀 피하고 싶은데, so recipes are
-- not owned by machines. A link to a material says the machine supports it, and
-- a machine with no link in a catalog has no restriction in that catalog. Which
-- catalogs a group's machines may list is code (EQUIPMENT_GROUPS in
-- lib/beta/equipment-groups.ts) and is enforced where the machine is written,
-- for the reason 0062 gives for carrying no CHECK on group_key.
--
-- option_id has no ON DELETE. A linked option is counted by
-- OPTION_REFERENCE_SOURCES, so retiring it archives the row and the link stays.
CREATE TABLE equipment_capabilities (
  equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  option_id INTEGER NOT NULL REFERENCES step_catalog_options(id),
  PRIMARY KEY (equipment_id, option_id)
);

CREATE INDEX equipment_capabilities_option ON equipment_capabilities (option_id);

-- How a metal deposition machine puts metal down, in DEPOSITION_METHODS' tokens.
-- NULL is "not stated" and fits every recipe, which is where the lab's thermal
-- evaporator stays until the owner decides whether thermal is its own method.
-- The CHECK names the group because the method means nothing on any other
-- machine; SQLite takes a CHECK on ADD COLUMN and every existing row is NULL.
ALTER TABLE equipment ADD COLUMN deposition_method TEXT CHECK (
  deposition_method IS NULL OR (deposition_method IN ('ebeam', 'sputter') AND group_key = 'metal_deposition')
);

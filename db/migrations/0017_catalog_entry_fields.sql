-- Unit 17: what a catalog entry carries besides its name.
--
-- WHAT WAS WRONG. Every entry in all eight catalogs was a name and nothing
-- else, which is fine for a solvent and wrong for everything a designer has to
-- choose between. A substrate is a stack, and picking one without seeing the
-- handle material, its thickness and the oxide under the device layer is
-- picking a word. An etch entry named the gas, which is the one thing a
-- designer cannot choose: the owner's words are 가스 종류와 유량은 사용자가
-- 어찌할 수 있는 영역이 아니므로 선택지에서 뺀다, and what replaces it is a
-- recipe the process manager writes down, with what it etches, its selectivity
-- and its rate on the face of it. A film has to be able to say that its
-- thickness is not the designer's to type.
--
-- ONE JSON COLUMN KEYED BY CATALOG KEY, NOT A COLUMN PER FIELD. The fields
-- differ per catalog and there are thirteen of them across three catalogs
-- today, with the lab's vocabulary still growing. A column each would be
-- thirteen columns that are NULL on seven catalogs out of eight, and the next
-- catalog to want a field would be another migration on a table that by then
-- carries the lab's whole vocabulary. This is the choice 0008 made for
-- planned_materials and 0011 made for a condition's params, and it is the same
-- trade: SQLite guarantees the value is an object and nothing more, and
-- lib/beta/catalog-details.ts holds the per-catalog schema that the write path
-- parses against and the read path parses back out.
--
-- The write guard and the read guard are deliberately different schemas there,
-- which is the line step-registry.ts draws for a step's parameters and
-- step-catalog.ts draws for a spin curve. A bound exists to catch a mistyped
-- order of magnitude at the moment somebody types it. A row already on disk is
-- history, and narrowing a bound later must not turn stored rows into a page
-- that throws for every reader with no migration having run.
--
-- An empty object is the whole of what a new entry starts with, for the reason
-- 0008 gives: the manager puts the name on the list first and fills the numbers
-- in as the lab measures them, and demanding the complete recipe before the
-- name can exist would turn the page into a form.
ALTER TABLE step_catalog_options ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}'
  CHECK (json_valid(details_json) AND json_type(details_json) = 'object');

-- Which resists a developer develops.
--
-- A TABLE BECAUSE IT IS A RELATION. The owner's instruction is that 현상액은
-- 레지스트와 짝으로 간다, and that one developer pairs with several resists:
-- 일대다 연결이라 테이블이 하나 더 필요하고. It could have gone in the
-- developer's details_json as an array of ids, and that would have been the
-- shorter diff and the wrong shape. The question this pairing exists to answer
-- is asked from the resist's side, at the moment a designer picks a developer
-- on an exposure step, and an array inside a JSON column cannot be indexed from
-- that side. It also carries no referential integrity, so erasing a resist
-- would leave ids in other rows' JSON pointing at nothing, which is exactly the
-- weakness 0008 accepted for materials because a recorded material must outlive
-- the catalog and a pairing must not.
--
-- BOTH SIDES CASCADE, and that is the difference between configuration and
-- history. A step that named a resist is a record of what was run and is why
-- that row survives a delete. A pairing is the manager's statement about an entry
-- that exists now; when the entry's row goes the statement is about nothing, and
-- lib/beta/step-catalog.ts deliberately leaves this table out of what counts as
-- a use, so a pairing can never be the reason an entry's row survives.
--
-- NO CHECK THAT THE TWO IDS COME FROM THE RIGHT CATALOGS. SQLite cannot state
-- that one foreign key's row has catalog_key 'developer' and the other's has
-- 'resist', and the alternative, a trigger, would be the rule in a second place
-- with no way to keep the two in step. The write path in
-- setDeveloperResists in lib/beta/step-catalog.ts reads both rows and refuses
-- the mismatch, which is
-- the same division 0008 made for the three rules a materials map has to obey.
CREATE TABLE developer_resists (
  developer_option_id INTEGER NOT NULL REFERENCES step_catalog_options(id) ON DELETE CASCADE,
  resist_option_id INTEGER NOT NULL REFERENCES step_catalog_options(id) ON DELETE CASCADE,
  PRIMARY KEY (developer_option_id, resist_option_id)
) WITHOUT ROWID;

-- The read that narrows an exposure step's developer box asks "which developers
-- pair with this resist", which is the opposite order to the primary key.
CREATE INDEX idx_developer_resists_by_resist ON developer_resists(resist_option_id);

-- A picture that belongs to a catalog entry. Today that is one resist's
-- measured spin curve, photographed or exported out of whatever plotted it.
--
-- NOT layout_files, and the difference is who owns the bytes. Every row in that
-- table belongs to one designer, counts against their allowance and is served
-- only to them, which is what /api/beta/files/[id] enforces in its lookup. A
-- spin curve is the lab's: the manager uploads it, every designer picking that
-- resist has to see it, and it must not come out of anybody's 3 GiB. So it is
-- its own table with no owner_user_id, which also keeps it off
-- OWNED_BYTE_TABLES without needing an exception there; schema-drift.test.ts
-- reads the live schema for that column and would have found one.
--
-- ONE FILE PER ENTRY, which the UNIQUE says. A second curve for one resist is
-- two measurements of one thing and the question of which is current, and
-- nobody has asked for it. Replacing the file replaces the row.
--
-- content_type IS A CHECK HERE AS WELL AS A SNIFF IN THE WRITE PATH, because
-- this column is what the download route puts in the header. SVG is absent on
-- purpose and the omission is the security control: an SVG served inline runs
-- script in the site's own origin, and the route serves these inline because an
-- <img> is the point.
CREATE TABLE catalog_files (
  id INTEGER PRIMARY KEY,
  option_id INTEGER NOT NULL UNIQUE REFERENCES step_catalog_options(id) ON DELETE CASCADE,

  -- Relative to the catalog file root, which lib/beta/storage.ts derives from
  -- DB_PATH the same way it derives the layout root. A stored path is never
  -- joined to anything a caller sent.
  relative_path TEXT NOT NULL CHECK (length(trim(relative_path)) > 0),

  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),

  uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

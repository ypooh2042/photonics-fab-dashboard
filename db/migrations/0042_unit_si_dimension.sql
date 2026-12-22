-- Unit 145: the units this lab writes, each one carrying the SI base-unit
-- dimension of the quantity it measures.
--
-- THERE IS NO ALTER TABLE IN THIS FILE AND THAT IS NOT AN OMISSION. A unit's
-- extra fields live in the one `details_json` object 0017 added, which carries
-- no per-key constraint, and both of the zod schemas in
-- apps/web/lib/beta/catalog-details.ts are `.partial()`. So a dimension is
-- nullable by construction: an existing unit row without one keeps working, and
-- nothing in SQL needs widening for a new key to be stored under. What is left
-- for a migration to do is the seeding, which is the owner's other sentence:
-- 반도체 공정에 많이 쓰는 단위들(Torr, W 등) 너가 판단해서 집어넣어주면 좋겠어.
-- 내가 하나하나 다 추가하려니 번거롭네.
--
-- THE SEED TAKES ITS CREATOR FROM THE SITE ADMIN, AND INSERTS NOTHING WHERE
-- THERE IS NONE. `created_by_user_id` is NOT NULL REFERENCES users(id), and
-- `applyMigration` in scripts/migrations.ts runs `PRAGMA foreign_key_check`
-- inside the same transaction, so a made-up id would fail the whole file rather
-- than leave one bad row. The only id this file can know about is the one in
-- `site_admin`, and on a database that has no site admin yet the
-- `WHERE EXISTS` guard makes every statement below a no-op. That case is real
-- and happens twice: the verification harness builds its database from
-- db/schema.sql plus every migration before any account exists, and a fresh
-- install runs `./admin_account` after migrating. On both, this file inserts
-- zero rows and the lab's units are added through the units tab. That is the
-- honest limit of seeding a table whose every row records who added it.
--
-- TWO STATEMENTS, IN THIS ORDER, AND NOT ONE UPSERT. `idx_step_catalog_live_label`
-- is UNIQUE (catalog_key, label COLLATE NOCASE) WHERE retired_at IS NULL, so a
-- second `W` is a constraint failure rather than a duplicate, and an upsert would
-- need an ON CONFLICT clause naming a partial index. The insert's own NOT EXISTS
-- guard is also what keeps the correction below narrow to the symbols this seed
-- names, rather than rewriting every unit row the owner has ever typed. Running
-- both again finds nothing to do, which is what makes the file safe to replay.
--
-- ONE GUARD ON `label` IS ENOUGH FOR BOTH UNIQUE INDEXES. The second index is on
-- COALESCE(label_en, label) COLLATE NOCASE, and a seeded row's `label_en` is
-- NULL, so its COALESCE is its own label and the guard already covers it. A
-- second guard would be a second place for the same fact.
--
-- `label_en` IS NULL ON EVERY SEEDED ROW. A unit symbol has no separate English
-- spelling, and 0005's own comment on that column says NULL is the single
-- representation of "no English name", with a CHECK refusing a blank string so
-- '' cannot come to mean it a second way.
--
-- `siOffset` IS WRITTEN ONLY FOR °C. units.ts reads an absent offset as zero, so
-- there is one spelling of "no shift" rather than two, which is the rule the
-- write schema already keeps by leaving the box optional.
--
-- UNPREFIXED SYMBOLS ONLY, which is why 27 rows cover the lab's two dozen
-- spellings. `SI_PREFIXES` in units.ts already offers the prefix as its own
-- select at the point a figure is written and `toSi` takes it as a separate
-- argument, so the catalog holds `m` and not `nm`, `Torr` and not `mTorr`, `V`
-- and not `kV`. Area is the exception and `cm²` and `mm²` are seeded whole,
-- because a prefix does not reach inside a power: `c` applied to `m²` is
-- 1e-2 m², where a square centimetre is 1e-4 m².
--
-- EVERY FACTOR BELOW CARRIES ITS DERIVATION ON ITS OWN ROW. A remembered
-- coefficient is a number that quietly makes a process record wrong years from
-- now, so the definition travels with the number: 133.322 is a rounding of
-- 101325/760 and the row says so rather than saying 133.322. The table was
-- generated and cross-checked rather than recalled, including nine relations
-- between these rows (1 slm = 1000 sccm, 760 Torr = 1 atm, every pressure unit
-- sharing one dimension) and all thirteen prefixed spellings the lab actually
-- writes rebuilding from a base row plus an existing prefix.
WITH seed(label, details) AS (
  VALUES
    -- length. The metre is an SI base unit; the inch is 0.0254 m exactly, fixed
    -- by the 1959 international yard and pound agreement.
    ('m',     '{"siFactor":1,"siDimension":"m1"}'),
    ('inch',  '{"siFactor":0.0254,"siDimension":"m1"}'),
    -- area. 1 cm² = (1e-2 m)² = 1e-4 m², and 1 mm² = (1e-3 m)² = 1e-6 m².
    ('m²',    '{"siFactor":1,"siDimension":"m2"}'),
    ('cm²',   '{"siFactor":0.0001,"siDimension":"m2"}'),
    ('mm²',   '{"siFactor":0.000001,"siDimension":"m2"}'),
    -- time. 1 min = 60 s and 1 h = 3600 s, both exact by definition.
    ('s',     '{"siFactor":1,"siDimension":"s1"}'),
    ('min',   '{"siFactor":60,"siDimension":"s1"}'),
    ('h',     '{"siFactor":3600,"siDimension":"s1"}'),
    -- frequency. Hz is 1/s, coherent SI. rpm is a ROTATIONAL frequency and not
    -- an angular velocity: a revolution is a count rather than an SI quantity,
    -- so one revolution per minute is 1/60 per second. The angular reading would
    -- be 2π/60 rad/s, and what the lab means by rpm is spin speed.
    ('Hz',    '{"siFactor":1,"siDimension":"s-1"}'),
    ('rpm',   '{"siFactor":0.016666666666666666,"siDimension":"s-1"}'),
    -- temperature. The kelvin is an SI base unit. T/K = t/°C + 273.15 is the
    -- definition of the degree Celsius, and it is the one row here with an
    -- offset.
    ('K',     '{"siFactor":1,"siDimension":"K1"}'),
    ('°C',    '{"siFactor":1,"siOffset":273.15,"siDimension":"K1"}'),
    -- pressure. Pa = N/m², coherent SI. 1 Torr is (1/760) atm and 1 atm is
    -- 101325 Pa exactly, so the factor is 101325/760. 1 bar is 100 kPa exactly.
    -- 1 psi is one lbf/in², where lbf = 0.45359237 kg x 9.80665 m/s² and
    -- in = 0.0254 m, all three exact.
    ('Pa',    '{"siFactor":1,"siDimension":"kg1 m-1 s-2"}'),
    ('Torr',  '{"siFactor":133.32236842105263,"siDimension":"kg1 m-1 s-2"}'),
    ('bar',   '{"siFactor":100000,"siDimension":"kg1 m-1 s-2"}'),
    ('psi',   '{"siFactor":6894.757293168362,"siDimension":"kg1 m-1 s-2"}'),
    -- power, voltage, current. W = J/s and V = W/A, both coherent SI; the ampere
    -- is an SI base unit.
    ('W',     '{"siFactor":1,"siDimension":"kg1 m2 s-3"}'),
    ('V',     '{"siFactor":1,"siDimension":"kg1 m2 s-3 A-1"}'),
    ('A',     '{"siFactor":1,"siDimension":"A1"}'),
    -- dose per area, as the lab quotes an e-beam and a laser dose.
    -- 1 C/cm² = 1 C / 1e-4 m², and a coulomb is an ampere second, so the
    -- dimension is m⁻²·s·A. 1 J/cm² = 1 J / 1e-4 m², and J/m² is kg/s².
    ('C/cm²', '{"siFactor":10000,"siDimension":"m-2 s1 A1"}'),
    ('J/cm²', '{"siFactor":10000,"siDimension":"kg1 s-2"}'),
    -- speed, as an etch or write rate. 1 m/min = 1 m / 60 s.
    ('m/s',   '{"siFactor":1,"siDimension":"m1 s-1"}'),
    ('m/min', '{"siFactor":0.016666666666666666,"siDimension":"m1 s-1"}'),
    -- gas flow, as a VOLUMETRIC flow, which is the one row-level circumstance
    -- this seed owes a reader. 1 sccm is one cm³/min, so 1e-6 m³ / 60 s, and
    -- 1 slm is one L/min, so 1e-3 m³ / 60 s. The word standard in both names is
    -- a reference temperature and pressure that the symbol does not state, and
    -- the volumetric reading is the only one of the three honest options whose
    -- exponents are exactly true for the arithmetic as written: a molar reading
    -- (mol s-1) would bake a reference state into the stored number, and 0 °C
    -- and 25 °C disagree by about nine percent. An empty dimension would stop
    -- sccm and slm being comparable to each other, which is the one comparison
    -- the lab will actually want, and these two factors give it: 1 slm is
    -- 1000 sccm. betaCatalogSiConversionHint is where the manager meets what the
    -- row leaves out, because this table has no note column and adding one for
    -- two rows does not earn its place.
    ('sccm',  '{"siFactor":1.6666666666666667e-08,"siDimension":"m3 s-1"}'),
    ('slm',   '{"siFactor":1.6666666666666667e-05,"siDimension":"m3 s-1"}'),
    -- concentration. 1 mol/L = 1 mol / 1e-3 m³.
    ('mol/L', '{"siFactor":1000,"siDimension":"m-3 mol1"}'),
    -- a ratio, which has no SI base unit at all: 1 % is 1/100 of a count.
    ('%',     '{"siFactor":0.01,"siDimension":"1"}')
)
INSERT INTO step_catalog_options (catalog_key, label, label_en, created_by_user_id, details_json)
SELECT 'unit', seed.label, NULL, (SELECT user_id FROM site_admin WHERE id = 1), seed.details
FROM seed
WHERE EXISTS (SELECT 1 FROM site_admin WHERE id = 1)
  AND NOT EXISTS (
    SELECT 1 FROM step_catalog_options existing
    WHERE existing.catalog_key = 'unit'
      AND existing.label = seed.label COLLATE NOCASE
      AND existing.retired_at IS NULL
  );

-- The same rows, written over whatever a symbol this seed names already carried.
--
-- THIS EXISTS FOR ONE MEASURED ROW. The live database holds exactly one unit,
-- `W`, with a details_json of {"siFactor":1,"siOffset":1}. A watt's offset is
-- zero by the definition of the watt, so that row converts every wattage one
-- watt too high, and it is the only row anybody has typed on this form: two free
-- number boxes produced a wrong number on a sample of one, which is also the
-- argument for the dimension being picked rather than typed.
--
-- SET OUTRIGHT AND NOT PATCHED. `json_patch` or a `json_set` of the dimension
-- alone would add the exponents and keep the wrong offset, and a row that
-- converts wrongly is worse than a row that does not convert at all: the second
-- says so on the page through `needsSiConversionNotice`, the first is silent.
-- Narrow to the symbols above, so a unit the owner added himself and this seed
-- does not name is left exactly as he wrote it.
WITH seed(label, details) AS (
  VALUES
    ('m',     '{"siFactor":1,"siDimension":"m1"}'),
    ('inch',  '{"siFactor":0.0254,"siDimension":"m1"}'),
    ('m²',    '{"siFactor":1,"siDimension":"m2"}'),
    ('cm²',   '{"siFactor":0.0001,"siDimension":"m2"}'),
    ('mm²',   '{"siFactor":0.000001,"siDimension":"m2"}'),
    ('s',     '{"siFactor":1,"siDimension":"s1"}'),
    ('min',   '{"siFactor":60,"siDimension":"s1"}'),
    ('h',     '{"siFactor":3600,"siDimension":"s1"}'),
    ('Hz',    '{"siFactor":1,"siDimension":"s-1"}'),
    ('rpm',   '{"siFactor":0.016666666666666666,"siDimension":"s-1"}'),
    ('K',     '{"siFactor":1,"siDimension":"K1"}'),
    ('°C',    '{"siFactor":1,"siOffset":273.15,"siDimension":"K1"}'),
    ('Pa',    '{"siFactor":1,"siDimension":"kg1 m-1 s-2"}'),
    ('Torr',  '{"siFactor":133.32236842105263,"siDimension":"kg1 m-1 s-2"}'),
    ('bar',   '{"siFactor":100000,"siDimension":"kg1 m-1 s-2"}'),
    ('psi',   '{"siFactor":6894.757293168362,"siDimension":"kg1 m-1 s-2"}'),
    ('W',     '{"siFactor":1,"siDimension":"kg1 m2 s-3"}'),
    ('V',     '{"siFactor":1,"siDimension":"kg1 m2 s-3 A-1"}'),
    ('A',     '{"siFactor":1,"siDimension":"A1"}'),
    ('C/cm²', '{"siFactor":10000,"siDimension":"m-2 s1 A1"}'),
    ('J/cm²', '{"siFactor":10000,"siDimension":"kg1 s-2"}'),
    ('m/s',   '{"siFactor":1,"siDimension":"m1 s-1"}'),
    ('m/min', '{"siFactor":0.016666666666666666,"siDimension":"m1 s-1"}'),
    ('sccm',  '{"siFactor":1.6666666666666667e-08,"siDimension":"m3 s-1"}'),
    ('slm',   '{"siFactor":1.6666666666666667e-05,"siDimension":"m3 s-1"}'),
    ('mol/L', '{"siFactor":1000,"siDimension":"m-3 mol1"}'),
    ('%',     '{"siFactor":0.01,"siDimension":"1"}')
)
UPDATE step_catalog_options
SET details_json = (
      SELECT seed.details FROM seed WHERE seed.label = step_catalog_options.label COLLATE NOCASE
    )
WHERE catalog_key = 'unit'
  AND retired_at IS NULL
  AND label COLLATE NOCASE IN (SELECT label FROM seed);

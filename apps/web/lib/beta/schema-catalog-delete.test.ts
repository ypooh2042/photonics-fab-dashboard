import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OPTION_REFERENCE_SOURCES } from "./step-catalog";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Whether a catalog entry's row may be taken is decided by counting the records
 * that name it, and the record of what names an entry is spread across columns
 * rather than enforced by a foreign key: a JSON object cannot carry one, which
 * 0008 explains at length.
 *
 * So the only thing standing between a delete and a step whose chemistry turns
 * into a blank is OPTION_REFERENCE_SOURCES being complete. Nothing in the type
 * system can see a column that was added and not listed, and 0008 has already
 * pre-committed to actual_materials arriving beside planned_materials. This is
 * the check that fires on the day it does.
 *
 * IT ASKS THE SCHEMA FIRST AND THE COLUMN NAMES SECOND, which is the lesson
 * D319 cost. The name half reads a JSON object called `materials` or
 * `<something>_materials`, where a box's answer goes, and one called `params`
 * or `<something>_params`, which from unit 45 can nest an option id inside a
 * metal deposition's layers. That half found `details_json` by a hand-written
 * list and could not have found `chips.substrate` at all: 0046 named it after
 * what it holds rather than after its shape, so a substrate a chip named was
 * erased rather than archived for as long as that column existed.
 *
 * The schema half is what closes that. Every column whose own CHECK says
 * `json_type(<column>) = 'object'` is a column this database guarantees holds a
 * JSON object, and measured against the migrated schema those are exactly the
 * five that can name an option: the three on `flow_steps`, `details_json`, and
 * `chips.substrate`. It needs no hand-written list and no naming convention, so
 * `DETAILS_COLUMNS` is gone with it.
 *
 * BOTH HALVES STAY, because each sees what the other cannot. A later
 * `actual_materials` added with no CHECK is caught by its name, which is the
 * column 0008 pre-committed to and the case below drives. A column named after
 * its contents and declared as an object is caught by its CHECK. A fifth shape
 * that is neither still needs adding by hand, and that is the standing
 * limitation of reading a schema rather than a type.
 */

let fixture: MigratedDb;

function columnsOf(table: string): string[] {
  return (fixture.db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as { name: string }[]).map(
    (row) => row.name,
  );
}

function allTables(): string[] {
  return (
    fixture.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

/**
 * Every column that can name a catalog option the way this surface names them.
 *
 * Two shapes. A JSON object keyed by catalog key, called `materials` or
 * `<something>_materials`, is the one 0008 chose and 0011 copied. A JSON object
 * of parameters, called `params` or `<something>_params`, is the one unit 45
 * added, because a metal deposition's layers each name a metal and a layer
 * lives in the step's own parameters beside its thickness.
 */
function isMaterialsColumn(column: string): boolean {
  return column === "materials" || column.endsWith("_materials");
}

/**
 * The tables that record a step or a published condition, found by the
 * materials column every one of them carries.
 *
 * The narrowing is what keeps the parameters half of the detector honest. A
 * `params` column on its own says nothing about materials. A table that
 * carries a materials column is one of this surface's records by construction,
 * and its parameters are where a layer's metal can sit.
 */
function recordTables(): string[] {
  return allTables().filter((table) => columnsOf(table).some(isMaterialsColumn));
}

/**
 * Every column the schema itself declares to be a JSON object.
 *
 * Read off each table's own `CREATE TABLE` text rather than off a list here,
 * because a CHECK is the one statement in this database about a column's shape
 * that a later migration cannot quietly drift from: the column either carries
 * it or the schema says something else. `layouts.layers_json` and
 * `spin_curve_json` are `json_valid` without it, so an array column stays out
 * on its own declaration rather than on a name this file would have to know.
 */
function objectJsonColumns(): string[] {
  const tables = fixture.db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL")
    .all() as { name: string; sql: string }[];
  return tables.flatMap(({ name, sql }) =>
    [...sql.matchAll(/json_type\(\s*([A-Za-z_]+)\s*\)\s*=\s*'object'/g)].map(
      (match) => `${name}.${match[1]}`,
    ),
  );
}

/**
 * Every plain column that names an option by foreign key, which is the third
 * shape: 0064's `equipment_capabilities.option_id` is the id itself. The
 * picture and the developer pairing are left out on purpose, because they are
 * the entry's own configuration and go with it, which `OPTION_REFERENCE_SOURCES`
 * says of `developer_resists`.
 */
const CONFIGURATION_KEYS = [
  "catalog_files.option_id",
  "developer_resists.developer_option_id",
  "developer_resists.resist_option_id",
];

function keyedColumns(): string[] {
  return allTables().flatMap((table) =>
    (
      fixture.db.prepare('SELECT "from" AS col, "table" AS target FROM pragma_foreign_key_list(?)').all(table) as {
        col: string;
        target: string;
      }[]
    )
      .filter((key) => key.target === "step_catalog_options" && !CONFIGURATION_KEYS.includes(`${table}.${key.col}`))
      .map((key) => `${table}.${key.col}`),
  );
}

function referenceColumns(): string[] {
  return [
    ...new Set([
      ...keyedColumns(),
      ...recordTables().flatMap((table) =>
        columnsOf(table)
          .filter((column) => isMaterialsColumn(column) || column === "params" || column.endsWith("_params"))
          .map((column) => `${table}.${column}`),
      ),
      ...objectJsonColumns(),
    ]),
  ].sort();
}

function listed(): string[] {
  return OPTION_REFERENCE_SOURCES.map(({ table, column }) => `${table}.${column}`).sort();
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("what a catalog delete counts", () => {
  it("counts every column the database carries that can name an option", () => {
    expect(referenceColumns()).toEqual(listed());
  });

  it("names columns that exist, so a renamed column fails here rather than at run time", () => {
    for (const { table, column } of OPTION_REFERENCE_SOURCES) {
      expect(columnsOf(table)).toContain(column);
    }
  });

  it("sees a later unit's materials column as uncounted", () => {
    fixture.db.exec("ALTER TABLE flow_steps ADD COLUMN actual_materials TEXT NOT NULL DEFAULT '{}'");

    expect(referenceColumns()).toContain("flow_steps.actual_materials");
    expect(listed()).not.toContain("flow_steps.actual_materials");
  });

  /**
   * The half the name pattern cannot see, driven on a column named after what it
   * holds rather than after its shape. `chips.substrate` was exactly this and
   * went uncounted from 0046 until D319.
   */
  it("sees a later unit's json-object column as uncounted, whatever it is called", () => {
    fixture.db.exec(
      `ALTER TABLE chips ADD COLUMN mount TEXT CHECK (
         mount IS NULL OR (json_valid(mount) AND json_type(mount) = 'object'))`,
    );

    expect(referenceColumns()).toContain("chips.mount");
    expect(listed()).not.toContain("chips.mount");
  });

  it("gives every counted column a nesting, because the three shapes are read differently", () => {
    for (const { column, nesting } of OPTION_REFERENCE_SOURCES) {
      expect(nesting, column).toBe(
        column === "option_id" ? "id" : column.endsWith("_materials") ? "materials" : "params",
      );
    }
  });
});

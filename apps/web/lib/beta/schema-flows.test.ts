import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The chip-flow migration against a database built the way a fresh install is
 * built. Every case here goes through SQL rather than through lib/beta/flows.ts,
 * for the reason schema-slots.test.ts gives: the point of a constraint is that
 * it holds when a route forgets, so routing every insert through the module
 * that remembers would prove the wrong thing.
 */

let fixture: MigratedDb;

function insertPerson(username = "designer_one"): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertLayoutFile(owner: number): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, 'abc_layout.gds', 1024, 'not-a-real-digest', 'gds')`,
      )
      .run(owner).lastInsertRowid,
  );
}

function insertLayout(owner: number): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
         VALUES (?, 'rib.gds', '[]', 0, 0, 100, 100, ?)`,
      )
      .run(owner, insertLayoutFile(owner)).lastInsertRowid,
  );
}

function insertChip(owner: number, overrides: Record<string, unknown> = {}): number {
  const row = { owner_user_id: owner, name: "SiN300 rib, run A3", layout_id: null, ...overrides };
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO chips (owner_user_id, name, layout_id)
         VALUES (@owner_user_id, @name, @layout_id)`,
      )
      .run(row).lastInsertRowid,
  );
}

/**
 * planned_materials is named in the statement only when a case states it, so
 * every other case inserts the way 0007's own INSERT does and exercises the
 * column default rather than writing '{}' by hand.
 */
function insertStep(chipId: number, overrides: Record<string, unknown> = {}) {
  const row = {
    chip_id: chipId,
    position: 1,
    step_type: "cleaning",
    planned_params: '{"durationS":600}',
    actual_params: null,
    note: null,
    ...overrides,
  };
  const materials = "planned_materials" in overrides ? ", planned_materials" : "";
  const materialsValue = "planned_materials" in overrides ? ", @planned_materials" : "";
  return fixture.db
    .prepare(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, actual_params, note${materials})
       VALUES (@chip_id, @position, @step_type, @planned_params, @actual_params, @note${materialsValue})`,
    )
    .run(row);
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("a chip", () => {
  it("records the designer, the name and the layout it was drawn from", () => {
    const owner = insertPerson();
    const layout = insertLayout(owner);
    const chip = insertChip(owner, { layout_id: layout });

    expect(
      fixture.db.prepare("SELECT owner_user_id, name, layout_id FROM chips WHERE id = ?").get(chip),
    ).toEqual({ owner_user_id: owner, name: "SiN300 rib, run A3", layout_id: layout });
  });

  /**
   * The owner's own correction, and the easiest thing in this unit to break by
   * assuming a layout is always there. A designer running their own process is
   * bound by no slot's requirements and may have no GDS at all.
   */
  it("exists with no layout at all, which is a designer running their own process", () => {
    const owner = insertPerson();
    const chip = insertChip(owner, { layout_id: null });

    expect(countOf("SELECT COUNT(*) AS n FROM chips WHERE id = ? AND layout_id IS NULL", chip)).toBe(1);
  });

  it("refuses a name that is blank or only spaces", () => {
    const owner = insertPerson();
    expect(() => insertChip(owner, { name: "" })).toThrow();
    expect(() => insertChip(owner, { name: "   " })).toThrow();
  });

  it("keeps the chip and drops its layout when the layout row goes, which retirement does", () => {
    const owner = insertPerson();
    const layout = insertLayout(owner);
    const chip = insertChip(owner, { layout_id: layout });

    fixture.db.prepare("DELETE FROM layouts WHERE id = ?").run(layout);

    expect(fixture.db.prepare("SELECT layout_id FROM chips WHERE id = ?").get(chip)).toEqual({ layout_id: null });
  });
});

describe("a flow step's position", () => {
  it("cannot be zero or negative", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { position: 0 })).toThrow();
    expect(() => insertStep(chip, { position: -1 })).toThrow();
  });

  it("cannot repeat inside one chip", () => {
    const chip = insertChip(insertPerson());
    insertStep(chip, { position: 1 });
    expect(() => insertStep(chip, { position: 1 })).toThrow();
  });

  /**
   * The constraint is per chip and not global, so two designers' flows both
   * start at 1. A global unique index would make position an allocation
   * problem shared by everyone.
   */
  it("repeats freely across chips", () => {
    const owner = insertPerson();
    const first = insertChip(owner, { name: "chip one" });
    const second = insertChip(owner, { name: "chip two" });
    insertStep(first, { position: 1 });

    expect(() => insertStep(second, { position: 1 })).not.toThrow();
  });

  /**
   * The immediacy that forces the two-phase write in lib/beta/flows.ts. Pinned
   * here because the naive sweep looks correct and fails, and a later author
   * who reaches for it should find this case rather than the bug.
   */
  it("fails the naive shift, because SQLite checks the unique index row by row", () => {
    const chip = insertChip(insertPerson());
    for (let position = 1; position <= 5; position += 1) insertStep(chip, { position });

    expect(() =>
      fixture.db
        .prepare("UPDATE flow_steps SET position = position + 1 WHERE chip_id = ? AND position >= 2")
        .run(chip),
    ).toThrow(/UNIQUE constraint failed/);
  });
});

describe("a flow step's parameters", () => {
  it("start as an empty object, which is a step whose numbers nobody has filled in", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { planned_params: "{}" })).not.toThrow();
  });

  it("refuse anything that is not a JSON object", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { planned_params: "not json" })).toThrow();
    expect(() => insertStep(chip, { planned_params: "[1,2]" })).toThrow();
    expect(() => insertStep(chip, { planned_params: "600" })).toThrow();
  });

  it("hold the actual run separately, and it is null until something runs", () => {
    const chip = insertChip(insertPerson());
    insertStep(chip, { position: 1, planned_params: '{"durationS":600}' });

    expect(
      fixture.db.prepare("SELECT planned_params, actual_params FROM flow_steps WHERE chip_id = ?").get(chip),
    ).toEqual({ planned_params: '{"durationS":600}', actual_params: null });
  });

  it("refuse an actual that is not a JSON object either", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { actual_params: "[]" })).toThrow();
    expect(() => insertStep(chip, { actual_params: '{"durationS":590}' })).not.toThrow();
  });
});

describe("a flow step's materials", () => {
  it("start as an empty object on a row that names no material at all", () => {
    const chip = insertChip(insertPerson());
    insertStep(chip, { position: 1 });

    expect(fixture.db.prepare("SELECT planned_materials FROM flow_steps WHERE chip_id = ?").get(chip)).toEqual({
      planned_materials: "{}",
    });
  });

  it("hold a map keyed by catalog key", () => {
    const chip = insertChip(insertPerson());
    const stored = '{"resist":7,"developer":11}';

    insertStep(chip, { position: 1, planned_materials: stored });

    expect(fixture.db.prepare("SELECT planned_materials FROM flow_steps WHERE chip_id = ?").get(chip)).toEqual({
      planned_materials: stored,
    });
  });

  it("refuse anything that is not a JSON object", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { position: 1, planned_materials: "not json" })).toThrow();
    expect(() => insertStep(chip, { position: 2, planned_materials: "[42]" })).toThrow();
    expect(() => insertStep(chip, { position: 3, planned_materials: "42" })).toThrow();
    expect(() => insertStep(chip, { position: 4, planned_materials: null })).toThrow();
  });

  /**
   * The absence this column cannot avoid, pinned so nobody reads the CHECK as a
   * guarantee it is not. A JSON value carries no foreign key, so an id naming
   * no option row, and an id whose row is in another catalog, both insert
   * cleanly. readStepMaterials in lib/beta/step-catalog.ts is the only thing
   * that refuses them, and flows.test.ts drives it through the real command.
   */
  it("are not checked against the catalog by SQLite, which is why the module checks them", () => {
    const chip = insertChip(insertPerson());

    expect(() =>
      insertStep(chip, { position: 1, planned_materials: '{"resist":987654}' }),
    ).not.toThrow();
    expect(() =>
      insertStep(chip, { position: 2, planned_materials: '{"a_catalog_no_registry_knows":1}' }),
    ).not.toThrow();
    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });

  it("have no actual side yet, because nothing makes an actual real", () => {
    expect(
      (fixture.db.prepare("SELECT name FROM pragma_table_info('flow_steps')").all() as { name: string }[]).map(
        (row) => row.name,
      ),
    ).not.toContain("actual_materials");
  });
});

describe("a flow step's note", () => {
  it("is null or words, never a blank string pretending to be null", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { position: 1, note: null })).not.toThrow();
    expect(() => insertStep(chip, { position: 2, note: "rib etch, 110 nm" })).not.toThrow();
    expect(() => insertStep(chip, { position: 3, note: "" })).toThrow();
    expect(() => insertStep(chip, { position: 4, note: "  " })).toThrow();
  });
});

describe("the chip to step reference", () => {
  it("takes the steps with the chip, because a step means nothing away from one", () => {
    const chip = insertChip(insertPerson());
    for (let position = 1; position <= 3; position += 1) insertStep(chip, { position });

    fixture.db.prepare("DELETE FROM chips WHERE id = ?").run(chip);

    expect(countOf("SELECT COUNT(*) AS n FROM flow_steps WHERE chip_id = ?", chip)).toBe(0);
  });

  it("refuses a step under a chip that does not exist", () => {
    expect(() => insertStep(9_999)).toThrow();
  });
});

/**
 * The deliberate absence of a constraint, pinned so that adding one is a
 * decision somebody makes on purpose. 0005 paid for the lesson: SQLite cannot
 * drop or widen a CHECK, so a list of step types in SQL prices a twelfth type
 * at a rebuild of the table holding every recorded step. Enforcement is the
 * StepType union, parsed on the way in and on the way back out.
 */
describe("the step type column", () => {
  it("names no step types in SQL, leaving the registry as the authority", () => {
    const chip = insertChip(insertPerson());
    expect(() => insertStep(chip, { step_type: "a_type_no_registry_knows" })).not.toThrow();

    const sql = (
      fixture.db.prepare("SELECT sql FROM sqlite_master WHERE name = 'flow_steps'").get() as { sql: string }
    ).sql;
    expect(sql).not.toContain("'cleaning'");
  });
});

describe("the migrated database itself", () => {
  it("passes integrity_check and has no dangling foreign key", () => {
    const chip = insertChip(insertPerson(), { layout_id: null });
    insertStep(chip, { position: 1 });

    expect(fixture.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listedChoice, typedChoice } from "./choice";
import { countOptionReferences } from "./step-catalog";
import { storedStepMaterialsSchema, type CatalogOptionId } from "./step-registry";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0018 against rows written the old way, which is the only question that
 * matters about it.
 *
 * createMigratedDb runs every file against an empty database, so a file that
 * mangled or dropped a row would pass it. This fixture stops at 17, writes the
 * rows a database somebody has been using holds, and then runs the file.
 *
 * The ids are written through json_object with a bound parameter, which is how
 * both the application and these tests have always written one, so the REAL
 * binding better-sqlite3 performs is part of the fixture rather than something
 * this test arranges.
 *
 * THE STEP IS A METAL DEPOSITION AND NOT A CLEAN, which it was until 0031 made
 * a clean a sequence. 0018 is about the materials column and is blind to the
 * step type, so the type is only a carrier here; the carrier has to be one
 * whose `cleaning_chemistry` stays in that column, and on a clean it is now the
 * solution of a stage. A liftoff names the same bottle in its own materials
 * map, which is why that type draws on this catalog at all, so it is the honest
 * carrier for the same assertions.
 */

let fixture: PartialDb;

async function seed(materials: string): Promise<void> {
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'designer', '설계자', 'designer@lab.invalid', 'x', 'active');
    INSERT INTO step_catalog_options (id, catalog_key, label, created_by_user_id)
      VALUES (7, 'cleaning_chemistry', '피라냐', 1), (9, 'resist', 'ZEP520A', 1);
    INSERT INTO chips (id, owner_user_id, name, ebeam_mode)
      VALUES (1, 1, '칩', 'self_run');
  `);
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (id, chip_id, position, step_type, planned_params, planned_materials, note)
       VALUES (1, 1, 1, 'metal_deposition', '{"temperatureC":60}', ?, '적어 둔 말')`,
    )
    .run(materials);
}

function materialsOf(): unknown {
  return (fixture.db.prepare("SELECT planned_materials AS m FROM flow_steps WHERE id = 1").get() as {
    m: string;
  }).m;
}

beforeEach(async () => {
  fixture = await createDbAtVersion(17);
});

afterEach(() => {
  fixture.close();
});

describe("0018 against a step written before it", () => {
  it("rewrites a bare id into the union and keeps the rest of the row", async () => {
    await seed(JSON.stringify({ cleaning_chemistry: 7 }));

    await fixture.applyRest();

    expect(materialsOf()).toBe(JSON.stringify({ cleaning_chemistry: { kind: "listed", optionId: 7 } }));
    const row = fixture.db
      .prepare("SELECT planned_params AS p, note AS n FROM flow_steps WHERE id = 1")
      .get() as { p: string; n: string };
    // A parameter 0019 does not touch, deliberately: this file is about the
    // materials column, and asserting on a value the next migration converts
    // would be asserting on 0019 from here.
    expect(row.p).toBe('{"temperatureC":60}');
    expect(row.n).toBe("적어 둔 말");
  });

  it("writes the id as a whole number even when it was bound as a REAL", async () => {
    fixture.db.exec(`
      INSERT INTO users (id, username, display_name, email, password_hash, status)
        VALUES (1, 'designer', '설계자', 'designer@lab.invalid', 'x', 'active');
      INSERT INTO chips (id, owner_user_id, name, ebeam_mode) VALUES (1, 1, '칩', 'self_run');
    `);
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (id, chip_id, position, step_type, planned_params, planned_materials)
         VALUES (1, 1, 1, 'metal_deposition', '{}', json_object('cleaning_chemistry', ?))`,
      )
      .run(7);
    expect(materialsOf()).toBe('{"cleaning_chemistry":7.0}');

    await fixture.applyRest();

    expect(materialsOf()).toBe(JSON.stringify({ cleaning_chemistry: { kind: "listed", optionId: 7 } }));
  });

  it("leaves an empty object alone, because a step is laid down before it is filled in", async () => {
    await seed("{}");

    await fixture.applyRest();

    expect(materialsOf()).toBe("{}");
  });

  it("carries a value that is already the union through untouched, so the file is safe to reapply", async () => {
    const already = JSON.stringify({
      cleaning_chemistry: { kind: "listed", optionId: 7 },
      resist: { kind: "typed", text: "AZ5214E" },
    });
    await seed(already);

    await fixture.applyRest();

    expect(materialsOf()).toBe(already);
  });

  it("leaves the rewritten rows readable as choices, both halves", async () => {
    await seed(JSON.stringify({ cleaning_chemistry: 7, resist: { kind: "typed", text: "AZ5214E" } }));

    await fixture.applyRest();

    expect(storedStepMaterialsSchema.parse(JSON.parse(materialsOf() as string))).toEqual({
      cleaning_chemistry: listedChoice(7),
      resist: typedChoice("AZ5214E"),
    });
  });

  /**
   * The half a reviewer found. json_each hands back a JSON string as bare SQL
   * text, so `json_type(member.value)` re-parsed `SU-8` and raised
   * `malformed JSON`, which aborted the whole file for a row carrying one. The
   * same misuse read `"12"` as the id 12 and `true` as the id 1, because both
   * of those are valid JSON. json_each's own `type` column parses nothing.
   */
  it("leaves a materials object carrying a value it cannot read exactly as it was", async () => {
    await seed(JSON.stringify({ resist: "SU-8" }));

    await fixture.applyRest();

    expect(materialsOf()).toBe(JSON.stringify({ resist: "SU-8" }));
  });

  it("skips a whole row rather than guessing at one member of it", async () => {
    // The id is readable and the row still goes untouched, because rebuilding
    // the object would have to decide what the string member becomes.
    await seed(JSON.stringify({ cleaning_chemistry: 7, nonsense: "x" }));

    await fixture.applyRest();

    expect(materialsOf()).toBe(JSON.stringify({ cleaning_chemistry: 7, nonsense: "x" }));
  });

  it("still counts a bare id a skipped row kept, which is the arm the guard keeps for it", async () => {
    await seed(JSON.stringify({ cleaning_chemistry: 7, nonsense: "x" }));

    await fixture.applyRest();

    expect(countOptionReferences(fixture.db, 7 as CatalogOptionId)).toBe(1);
  });

  it("keeps a catalog entry countable as used, which is what stands between a delete and a blank", async () => {
    await seed(JSON.stringify({ cleaning_chemistry: 7 }));

    await fixture.applyRest();

    expect(countOptionReferences(fixture.db, 7 as CatalogOptionId)).toBe(1);
    expect(countOptionReferences(fixture.db, 9 as CatalogOptionId)).toBe(0);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORED_STEP_PARAMS } from "./step-registry";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0033 against rows written while a clean was one time, one temperature and one
 * solution.
 *
 * This is the shape change 0019's own header warns about, in the direction that
 * loses what somebody wrote down. STORED_STEP_PARAMS no longer names
 * `durationMin` or `temperatureC` on a cleaning step, and a non-strict object
 * schema drops a key it does not know rather than refusing it, so without the
 * file every recorded cleaning time, temperature and solution would simply stop
 * appearing with nothing raised anywhere.
 *
 * The fixture stops at 32, writes the rows the old way, and then runs the file,
 * so what is asserted is a conversion and not a fresh install.
 */

let fixture: PartialDb;

function seedPeople(): void {
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'designer', '설계자', 'designer@lab.invalid', 'x', 'active');
    INSERT INTO step_catalog_options (id, catalog_key, label, created_by_user_id)
      VALUES (8, 'cleaning_chemistry', 'piranha', 1);
    INSERT INTO chips (id, owner_user_id, name, ebeam_mode) VALUES (1, 1, '칩', 'self_run');
  `);
}

function step(id: number, position: number, stepType: string, params: unknown, materials: unknown): void {
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (id, chip_id, position, step_type, planned_params, planned_materials)
       VALUES (?, 1, ?, ?, ?, ?)`,
    )
    .run(id, position, stepType, JSON.stringify(params), JSON.stringify(materials));
}

function paramsOf(id: number): Record<string, unknown> {
  const row = fixture.db.prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?").get(id) as {
    p: string;
  };
  return JSON.parse(row.p) as Record<string, unknown>;
}

function materialsOf(id: number): Record<string, unknown> {
  const row = fixture.db.prepare("SELECT planned_materials AS m FROM flow_steps WHERE id = ?").get(id) as {
    m: string;
  };
  return JSON.parse(row.m) as Record<string, unknown>;
}

const PIRANHA = { kind: "listed", optionId: 8 };

beforeEach(async () => {
  fixture = await createDbAtVersion(32);
  seedPeople();
});

afterEach(() => {
  fixture.close();
});

describe("0033 against the one-soak clean it replaced", () => {
  it("turns a time, a temperature and a solution into the single stage that clean always was", async () => {
    step(1, 1, "cleaning", { durationMin: 10, temperatureC: 90 }, { cleaning_chemistry: PIRANHA });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({
      stages: [{ cleaning_chemistry: PIRANHA, temperatureC: 90, durationMin: 10 }],
    });
    // The solution moved into the stage, so the materials map holds the recipe
    // box alone, which nobody has answered on a row written before it existed.
    expect(materialsOf(1)).toEqual({});
  });

  /**
   * A clean with no temperature has to yield a stage with no temperatureC key
   * rather than one holding null: z.number().optional() refuses a null, so the
   * stored reader would drop the whole stage and the solution would go with the
   * figure the file was converting.
   */
  it("gives a stage no key at all for a figure the row did not carry", async () => {
    step(1, 1, "cleaning", { durationMin: 3 }, { cleaning_chemistry: PIRANHA });
    step(2, 2, "cleaning", {}, { cleaning_chemistry: PIRANHA });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ stages: [{ cleaning_chemistry: PIRANHA, durationMin: 3 }] });
    expect(paramsOf(2)).toEqual({ stages: [{ cleaning_chemistry: PIRANHA }] });
    for (const id of [1, 2]) {
      expect(STORED_STEP_PARAMS.cleaning.parse(paramsOf(id)), `step ${id}`).toEqual(paramsOf(id));
    }
  });

  /**
   * THE ONE THING IT DECLINES TO GUESS AT, which the file's own comment states.
   * A stage names a solution, so figures with no solution beside them cannot
   * become one; inventing a solution would be the migration deciding something
   * nobody recorded, and building a stage the stored reader then discards would
   * lose the figures AND leave a row nothing can use. They stay on the row,
   * unread by the form, which is recoverable by hand.
   */
  it("leaves a clean with figures and no solution exactly as it is", async () => {
    step(1, 1, "cleaning", { durationMin: 10, temperatureC: 90 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ durationMin: 10, temperatureC: 90 });
    // Readable rather than fatal, which is the rule every stored reader keeps.
    expect(STORED_STEP_PARAMS.cleaning.parse(paramsOf(1))).toEqual({});
  });

  /**
   * A conversion reads a value the old schema promised was a number and a JSON
   * column promises nothing of the kind. Every figure is guarded on its stored
   * type, so an unreadable one yields a stage with no such key rather than one
   * the reader throws over. 0019's header is where that rule comes from.
   */
  it("converts no figure it cannot read, and still makes the stage", async () => {
    step(1, 1, "cleaning", { durationMin: "abc", temperatureC: null }, { cleaning_chemistry: PIRANHA });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ stages: [{ cleaning_chemistry: PIRANHA }] });
    expect(STORED_STEP_PARAMS.cleaning.parse(paramsOf(1))).toEqual(paramsOf(1));
  });

  /**
   * A materials value 0018 left as a bare id is one this file cannot read, so
   * the row keeps its figures and its id rather than being half converted.
   * Moving it would be this file deciding what 0018 declined to.
   */
  it("leaves a bare solution id alone rather than guessing at it", async () => {
    step(1, 1, "cleaning", { durationMin: 10 }, { cleaning_chemistry: 8 });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ durationMin: 10 });
    expect(materialsOf(1)).toEqual({ cleaning_chemistry: 8 });
  });

  /**
   * A working copy where the new code ran before this file has both halves: a
   * `stages` array the form wrote and a `cleaning_chemistry` no box draws any
   * more. The stages are the truth there, so the leftover key goes and the
   * stages are not overwritten by a one-stage clean built from it.
   */
  it("keeps a stage list the new code already wrote, and drops the key it replaced", async () => {
    step(
      1,
      1,
      "cleaning",
      { stages: [{ cleaning_chemistry: { kind: "typed", text: "아세톤" }, durationMin: 2 }] },
      { cleaning_chemistry: PIRANHA },
    );

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({
      stages: [{ cleaning_chemistry: { kind: "typed", text: "아세톤" }, durationMin: 2 }],
    });
    expect(materialsOf(1)).toEqual({});
  });

  /** Only a clean, so a liftoff keeps the solvent its own materials map holds. */
  it("leaves every other step type alone, the liftoff solvent included", async () => {
    step(1, 1, "metal_deposition", { rateAPerS: 2 }, { cleaning_chemistry: PIRANHA });
    step(2, 2, "etch", { durationS: 170 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ rateAPerS: 2 });
    expect(materialsOf(1)).toEqual({ cleaning_chemistry: PIRANHA });
    expect(paramsOf(2)).toEqual({ durationS: 170 });
  });
});

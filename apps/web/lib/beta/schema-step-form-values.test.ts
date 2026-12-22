import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORED_STEP_PARAMS } from "./step-registry";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0019 against rows written against the old forms.
 *
 * Three of its statements are the reason it exists and the reason this file
 * does. A key going away needs no migration, because the stored reader drops
 * one it does not know. A unit change does: `durationS: 600` read as minutes
 * would put ten hours on a screen for a ten minute clean. A shape change does
 * too: a deposition's one metal and one thickness have to become a layer, or
 * the metal simply vanishes off the step.
 *
 * The fixture stops at 18, writes the rows, and then runs the file, so what is
 * asserted is a conversion and not a fresh install.
 *
 * IT RUNS EVERY LATER FILE TOO, which is why a deposition row comes out of here
 * holding `stages` rather than the `layers` 0019 builds: 0035 moves them, and
 * what these assertions state is where a row written against the old forms ends
 * up rather than what any one file does to it.
 */

let fixture: PartialDb;

function seedPeople(): void {
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'designer', '설계자', 'designer@lab.invalid', 'x', 'active');
    INSERT INTO step_catalog_options (id, catalog_key, label, created_by_user_id)
      VALUES (7, 'metal', 'Au', 1), (8, 'cleaning_chemistry', 'NMP', 1);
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

beforeEach(async () => {
  fixture = await createDbAtVersion(18);
  seedPeople();
});

afterEach(() => {
  fixture.close();
});

describe("0019 against the forms it replaced", () => {
  it("splits one chip size into a width and a height, because a square is what one number meant", async () => {
    step(1, 1, "chip_prep", { chipSizeMm: 22, note: "KANC" }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ chipWidthMm: 22, chipHeightMm: 22, note: "KANC" });
  });

  it("converts a cleaning time from seconds to minutes rather than renaming the key over it", async () => {
    step(1, 1, "cleaning", { durationS: 600, temperatureC: 60 }, {});
    step(2, 2, "cleaning", { durationS: 90 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ temperatureC: 60, durationMin: 10 });
    // 1.5 and not 1, which is why the division is by 60.0.
    expect(paramsOf(2)).toEqual({ durationMin: 1.5 });
  });

  /**
   * Two conversions in one row's history. 0019 takes the accelerating voltage
   * and the aperture off, because 가속 전압과 애퍼처는 조절이 안 되므로 뺀다, and
   * 0037 turns what is left of the dose into the step's first exposure group,
   * because 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다
   * 레이어 지정해주는 식으로.
   */
  it("takes the accelerating voltage and the aperture off an exposure and groups its dose", async () => {
    step(1, 1, "ebeam_litho", { doseUcCm2: 240, beamCurrentNa: 2, accelKv: 100, apertureUm: 60 }, {});
    // The two shapes a live row has: a dose with a layer choice beside it, and a
    // dose with none. The second is the one a migration looking only for a
    // layer choice would have missed.
    step(
      2,
      2,
      "ebeam_litho",
      {
        doseUcCm2: 300,
        beamCurrentNa: 5,
        exposedLayers: [
          { layer: 1, datatype: 0 },
          { layer: 2, datatype: 0 },
        ],
        developS: 60,
      },
      {},
    );

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ beamCurrentNa: 2, exposures: [{ doseUcCm2: 240 }] });
    expect(paramsOf(2)).toEqual({
      beamCurrentNa: 5,
      developS: 60,
      exposures: [
        {
          doseUcCm2: 300,
          layers: [
            { layer: 1, datatype: 0 },
            { layer: 2, datatype: 0 },
          ],
        },
      ],
    });
  });

  it("takes the temperature and the deposition time off a CVD and leaves its thickness", async () => {
    step(1, 1, "cvd", { thicknessNm: 300, temperatureC: 780, durationS: 1800 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ thicknessNm: 300 });
  });

  it("takes the feed rate off a dicing step and leaves what the designer wrote", async () => {
    step(1, 1, "dicing", { feedMmPerS: 2, note: "스트리트 100 um" }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ note: "스트리트 100 um" });
  });

  it("turns one metal and one thickness into the single stage that step always was", async () => {
    step(
      1,
      1,
      "metal_deposition",
      { thicknessNm: 120, liftoff: true, rateAPerS: 2 },
      { metal: { kind: "listed", optionId: 7 }, cleaning_chemistry: { kind: "listed", optionId: 8 } },
    );

    await fixture.applyRest();

    // 0019 makes the layer and 0035 makes it a stage, with the step-level rate
    // copied onto it: the rate sat outside the list, so it applied to the whole
    // deposition, and per stage that is every stage holding it.
    expect(paramsOf(1)).toEqual({
      kind: "liftoff",
      stages: [{ metal: { kind: "listed", optionId: 7 }, thicknessNm: 120, rateAPerS: 2 }],
    });
    // No method is written, because nothing on the row said which machine ran
    // it: the old form had only a rate, so a sputter recorded one too.
    expect(paramsOf(1)).not.toHaveProperty("method");
    // The solvent stays in the materials map; only the metal moved.
    expect(materialsOf(1)).toEqual({ cleaning_chemistry: { kind: "listed", optionId: 8 } });
  });

  it("reads an unticked liftoff as a plain deposition, because a stored tick is an answer either way", async () => {
    step(1, 1, "metal_deposition", { liftoff: false }, {});
    step(2, 2, "metal_deposition", { rateAPerS: 2 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ kind: "plain" });
    // No key at all is the one that means nobody said, and it stays that way.
    // The rate stays where it is too, because 0035 has no stage to move it into
    // and a stage names a metal.
    expect(paramsOf(2)).toEqual({ rateAPerS: 2 });
  });

  it("gives a stage no thickness key rather than a null, which the reader would throw over", async () => {
    step(1, 1, "metal_deposition", {}, { metal: { kind: "listed", optionId: 7 } });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ stages: [{ metal: { kind: "listed", optionId: 7 } }] });
    expect(STORED_STEP_PARAMS.metal_deposition.parse(paramsOf(1))).toEqual({
      stages: [{ metal: { kind: "listed", optionId: 7 } }],
    });
  });

  it("drops a thickness with no metal beside it, because a stage names a metal", async () => {
    step(1, 1, "metal_deposition", { thicknessNm: 50 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({});
  });

  it("leaves every converted row readable by the schema the forms now draw from", async () => {
    step(1, 1, "chip_prep", { chipSizeMm: 22 }, {});
    step(2, 2, "cleaning", { durationS: 600 }, {});
    step(3, 3, "ebeam_litho", { doseUcCm2: 240, accelKv: 100 }, {});
    step(4, 4, "cvd", { thicknessNm: 300, durationS: 1800 }, {});
    step(5, 5, "metal_deposition", { thicknessNm: 120 }, { metal: { kind: "listed", optionId: 7 } });
    step(6, 6, "dicing", { feedMmPerS: 2 }, {});

    await fixture.applyRest();

    const types = ["chip_prep", "cleaning", "ebeam_litho", "cvd", "metal_deposition", "dicing"] as const;
    types.forEach((stepType, index) => {
      const read = STORED_STEP_PARAMS[stepType].safeParse(paramsOf(index + 1));
      expect(read.success, `${stepType}: ${JSON.stringify(paramsOf(index + 1))}`).toBe(true);
    });
  });

  /**
   * The half a reviewer found. A conversion reads a value the old schema
   * promised was a number, a boolean or an object, and a JSON column promises
   * none of that. Every one of these was wrong before 0019 guarded on the
   * stored type: the string became a zero, the null became an answer nobody
   * gave, and the two that were copied into a new key made `stepFrom` throw for
   * every reader of that chip, because the stored schema states `z.number()`.
   */
  it("converts nothing it cannot read, and leaves no legacy key behind either", async () => {
    step(1, 1, "chip_prep", { chipSizeMm: "10" }, {});
    step(2, 2, "chip_prep", { chipSizeMm: null }, {});
    step(3, 3, "cleaning", { durationS: "abc" }, {});
    step(4, 4, "metal_deposition", { liftoff: null }, {});
    step(5, 5, "metal_deposition", { liftoff: "yes" }, {});
    step(6, 6, "metal_deposition", { thicknessNm: "50" }, { metal: { kind: "listed", optionId: 7 } });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({});
    expect(paramsOf(2)).toEqual({});
    expect(paramsOf(3)).toEqual({});
    expect(paramsOf(4)).toEqual({});
    expect(paramsOf(5)).toEqual({});
    // A stage with no thickness key rather than one holding a string, which is
    // the shape the stored schema can read.
    expect(paramsOf(6)).toEqual({ stages: [{ metal: { kind: "listed", optionId: 7 } }] });
    for (const id of [1, 2, 3, 4, 5, 6]) {
      const stepType = id <= 2 ? "chip_prep" : id === 3 ? "cleaning" : "metal_deposition";
      expect(STORED_STEP_PARAMS[stepType].safeParse(paramsOf(id)).success, `step ${id}`).toBe(true);
    }
  });

  it("keeps a layer list the newer code already wrote, as the stages it becomes", async () => {
    step(
      1,
      1,
      "metal_deposition",
      { layers: [{ metal: { kind: "typed", text: "Ti" } }] },
      { metal: { kind: "listed", optionId: 7 } },
    );

    await fixture.applyRest();

    // 0019 declines the move because the row already has layers, and 0035 then
    // renames them. The typed metal survives both untouched, which is the
    // property that makes the reshape key-preserving.
    expect(paramsOf(1)).toEqual({ stages: [{ metal: { kind: "typed", text: "Ti" } }] });
    expect(materialsOf(1)).toEqual({});
  });

  /**
   * The row 0035's second statement exists for, which is a working copy where
   * the new form wrote stages before the file ran. The stages are the truth
   * there and the two old keys are an older spelling of the same deposition.
   */
  it("takes the old deposition keys off a row that already has stages", async () => {
    step(
      1,
      1,
      "metal_deposition",
      {
        stages: [{ metal: { kind: "typed", text: "Au" }, rateAPerS: 5 }],
        layers: [{ metal: { kind: "typed", text: "Ti" } }],
        rateAPerS: 2,
      },
      {},
    );

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ stages: [{ metal: { kind: "typed", text: "Au" }, rateAPerS: 5 }] });
  });

  /**
   * An empty layer list is hand-edited history either way, because both the old
   * schema and the new one refuse a deposition with no metal in it. Converting
   * it would write `"stages": []`, which the step refuses, so the designer would
   * open a form whose every save answers a generic refusal.
   */
  it("declines an empty layer list rather than writing a stage list no save accepts", async () => {
    step(1, 1, "metal_deposition", { layers: [] }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ layers: [] });
  });

  /**
   * A stack of two comes across as two stages in the same order, because a metal
   * stack is read bottom to top and a reordered one is a different chip. Both
   * carry the one rate the row recorded, which is lossless rather than a guess:
   * the figure sat outside the list, so it was a claim about the whole
   * deposition.
   */
  it("keeps a two-metal stack in order and gives each stage the rate the row recorded", async () => {
    step(
      1,
      1,
      "metal_deposition",
      {
        rateAPerS: 2,
        layers: [
          { metal: { kind: "typed", text: "Ti" }, thicknessNm: 10 },
          { metal: { kind: "typed", text: "Au" }, thicknessNm: 100 },
        ],
      },
      {},
    );

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({
      stages: [
        { metal: { kind: "typed", text: "Ti" }, thicknessNm: 10, rateAPerS: 2 },
        { metal: { kind: "typed", text: "Au" }, thicknessNm: 100, rateAPerS: 2 },
      ],
    });
    expect(STORED_STEP_PARAMS.metal_deposition.safeParse(paramsOf(1)).success).toBe(true);
  });

  it("leaves a bare metal id 0018 skipped rather than guessing at it", async () => {
    // 0018 skips a materials object carrying a string member, so this row keeps
    // its bare id. Dropping it would lose what somebody wrote down.
    step(1, 1, "metal_deposition", {}, { metal: 7, nonsense: "x" });

    await fixture.applyRest();

    expect(materialsOf(1)).toEqual({ metal: 7, nonsense: "x" });
  });

  it("keeps a thickness beside a metal it declined to convert, rather than orphaning it", async () => {
    // 0018 skips this materials object because one member is a string, so the
    // metal stays a bare id and the move declines it. The thickness must stay
    // too: dropping it would keep the half the file calls unreadable and lose
    // the half it could have kept.
    step(1, 1, "metal_deposition", { thicknessNm: 120 }, { metal: 7, nonsense: "손으로 적음" });
    step(2, 2, "metal_deposition", { thicknessNm: 50 }, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ thicknessNm: 120 });
    expect(materialsOf(1)).toEqual({ metal: 7, nonsense: "손으로 적음" });
    // With no metal at all the thickness is an orphan and goes.
    expect(paramsOf(2)).toEqual({});
  });

  it("leaves a step of a type it does not touch exactly as it was", async () => {
    const etch = { durationS: 170, rfPowerW: 50, depthNm: 200 };
    step(1, 1, "etch", etch, {});

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual(etch);
  });
});

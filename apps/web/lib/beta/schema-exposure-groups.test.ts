import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORED_STEP_PARAMS } from "./step-registry";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0037 against rows written while an exposure step held one dose.
 *
 * This is the shape change in the direction that loses what somebody wrote
 * down. STORED_STEP_PARAMS no longer names `doseUcCm2` or `exposedLayers` on an
 * e-beam step, and a non-strict object schema drops a key it does not know
 * rather than refusing it, so without the file every recorded dose and layer
 * choice would stop appearing with nothing raised anywhere, and the next save
 * would write the row without them.
 *
 * The fixture stops at 36, writes the rows the old way, and then runs the file,
 * so what is asserted is a conversion and not a fresh install.
 */

let fixture: PartialDb;

function seedPeople(): void {
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'designer', '설계자', 'designer@lab.invalid', 'x', 'active');
    INSERT INTO chips (id, owner_user_id, name, ebeam_mode) VALUES (1, 1, '칩', 'commissioned');
  `);
}

function step(id: number, position: number, stepType: string, params: unknown): void {
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (id, chip_id, position, step_type, planned_params, planned_materials)
       VALUES (?, 1, ?, ?, ?, '{}')`,
    )
    .run(id, position, stepType, JSON.stringify(params));
}

function paramsOf(id: number): Record<string, unknown> {
  const row = fixture.db.prepare("SELECT planned_params AS p FROM flow_steps WHERE id = ?").get(id) as {
    p: string;
  };
  return JSON.parse(row.p) as Record<string, unknown>;
}

function ruleFive(): { ko: string; en: string } {
  return fixture.db
    .prepare("SELECT body_ko AS ko, body_en AS en FROM notice_lines WHERE list_key = 'layout_rules' AND position = 5")
    .get() as { ko: string; en: string };
}

/** Two layers, invented here. This repository is public, so no fixture carries a figure off the lab's own rows. */
const TWO_LAYERS = [
  { layer: 1, datatype: 0 },
  { layer: 2, datatype: 0 },
];

beforeEach(async () => {
  fixture = await createDbAtVersion(36);
  seedPeople();
});

afterEach(() => {
  fixture.close();
});

describe("0037 against the one-dose exposure it replaced", () => {
  /**
   * The two shapes a live row has, converted together. A dose with a layer
   * choice beside it becomes one group holding both, and a dose with no choice
   * becomes one group with no layer list, which is every layer the slot allows
   * and is exactly what it meant before.
   */
  it("turns the step's one dose into its first exposure group", async () => {
    step(1, 1, "ebeam_litho", {
      doseUcCm2: 300,
      beamCurrentNa: 5,
      exposedLayers: TWO_LAYERS,
      developS: 60,
    });
    step(2, 2, "ebeam_litho", { doseUcCm2: 300, beamCurrentNa: 5 });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({
      beamCurrentNa: 5,
      developS: 60,
      exposures: [{ doseUcCm2: 300, layers: TWO_LAYERS }],
    });
    expect(paramsOf(2)).toEqual({ beamCurrentNa: 5, exposures: [{ doseUcCm2: 300 }] });
    // Read back as it stands, plus 일반 노광, which is what a row naming no
    // alignment says.
    for (const id of [1, 2]) {
      expect(STORED_STEP_PARAMS.ebeam_litho.parse(paramsOf(id)), `step ${id}`).toEqual({
        ...paramsOf(id),
        alignment: "plain",
      });
    }
  });

  it("keeps the layer list as a list rather than as a string holding one", async () => {
    step(1, 1, "ebeam_litho", { doseUcCm2: 450, exposedLayers: TWO_LAYERS });

    await fixture.applyRest();

    const [group] = paramsOf(1).exposures as { layers: unknown }[];
    expect(Array.isArray(group.layers)).toBe(true);
    expect(group.layers).toEqual(TWO_LAYERS);
  });

  it("leaves a step that never named a dose exactly as it is", async () => {
    step(1, 1, "ebeam_litho", {});
    step(2, 2, "ebeam_litho", { beamCurrentNa: 5 });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({});
    expect(paramsOf(2)).toEqual({ beamCurrentNa: 5 });
  });

  /**
   * THE ONE THING IT DECLINES TO CONVERT, which the file's own comment states. A
   * group demands a dose, so layers with no dose beside them cannot become one:
   * the only conversion available would be a group every reader then discards.
   * The key stays on the row, unread by the form, which is recoverable by hand.
   */
  it("leaves a layer choice with no dose alone rather than building a group nothing reads", async () => {
    step(1, 1, "ebeam_litho", { beamCurrentNa: 5, exposedLayers: TWO_LAYERS });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ beamCurrentNa: 5, exposedLayers: TWO_LAYERS });
    // Readable rather than fatal, which is the rule every stored reader keeps.
    expect(STORED_STEP_PARAMS.ebeam_litho.parse(paramsOf(1))).toEqual({
      beamCurrentNa: 5,
      alignment: "plain",
    });
  });

  it("touches no other step type, so a photolitho keeps its one dose and its layers", async () => {
    step(1, 1, "photolitho", { exposureMjCm2: 90, exposedLayers: TWO_LAYERS, developS: 45 });

    await fixture.applyRest();

    expect(paramsOf(1)).toEqual({ exposureMjCm2: 90, exposedLayers: TWO_LAYERS, developS: 45 });
  });

  /**
   * A row the new code wrote, which a second run of this file must not touch.
   * The guard is a presence test on the two spellings, so a converted row is
   * matched by neither half of the clause.
   *
   * THE FILE'S OWN SQL IS RUN AGAIN AND NOT `applyRest`. The runner records a
   * version and skips what it has applied, so a second `applyRest` proves the
   * runner works and says nothing at all about the statements: a migration that
   * converted its own output a second time would pass that test. This reads the
   * file and executes it.
   */
  it("converts nothing twice, whether the row was converted or written new", async () => {
    step(1, 1, "ebeam_litho", { doseUcCm2: 300, exposedLayers: TWO_LAYERS });
    step(2, 2, "ebeam_litho", {
      beamCurrentNa: 5,
      exposures: [
        { doseUcCm2: 6_000, layers: [{ layer: 1, datatype: 0 }] },
        { doseUcCm2: 300 },
      ],
    });

    await fixture.applyRest();
    const once = { first: paramsOf(1), second: paramsOf(2), rule: ruleFive() };
    fixture.db.exec(
      readFileSync(
        path.resolve(import.meta.dirname, "../../../../db/migrations/0037_exposure_dose_groups.sql"),
        "utf8",
      ),
    );

    expect({ first: paramsOf(1), second: paramsOf(2), rule: ruleFive() }).toEqual(once);
    expect(once.second.exposures).toHaveLength(2);
  });

  /**
   * The sentence 0032 wrote exists only because a step was read as holding one
   * dose, and it told designers to split one loading into two bookings. 0074
   * then took 같은 레이어는 동일한 도즈로 노광됩니다 off the same line, once a step
   * could write one layer at several doses.
   */
  it("stops telling designers that a second dose needs a second step", async () => {
    await fixture.applyRest();

    expect(ruleFive().ko).not.toContain("노광 스텝을 따로 만드세요");
    expect(ruleFive().ko).not.toContain("동일한 도즈");
    expect(ruleFive().ko).toContain("같은 레이어를 여러 도즈에 넣으면 도즈마다 한 번씩 노광합니다");
    expect(ruleFive().en).toContain("once at each of them");
  });

  it("leaves a rule the site admin has already rewritten to them", async () => {
    fixture.db
      .prepare("UPDATE notice_lines SET body_ko = ? WHERE list_key = 'layout_rules' AND position = 5")
      .run("운영자가 직접 쓴 문장");

    await fixture.applyRest();

    expect(ruleFive().ko).toBe("운영자가 직접 쓴 문장");
  });
});

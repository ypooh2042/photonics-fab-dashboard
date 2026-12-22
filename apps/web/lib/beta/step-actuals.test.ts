import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { owedBoxesOf } from "./step-debt";
import type { StepType } from "./step-registry";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * What a step measured, written beside the plan.
 *
 * Through flowCommandSchema and runFlowCommand, which is the route's own path
 * and the one a script fills a finished flow through, and read back through
 * readChipFlow, which is the reader the chip page uses.
 */

type Flows = typeof import("./flows");

let fixture: MigratedDb;
let flows: Flows;

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `이름 ${username}`,
    displayNameEn: `Person ${username}`,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

function addResist(label: string, by: ActiveCaller): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES ('resist', ?, ?)")
      .run(label, by.userId).lastInsertRowid,
  );
}

function run(caller: ActiveCaller, wire: unknown) {
  return flows.runFlowCommand(caller, flows.flowCommandSchema.parse(wire));
}

function stepOn(designer: ActiveCaller, stepType: StepType, plannedParams: Record<string, unknown>) {
  const chip = run(designer, {
    type: "create_chip",
    name: "SiN300 rib, run A3",
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip;
  const atPosition = flows.readChipFlow(designer, chip.id).steps.length + 1;
  const step = run(designer, { type: "add_step", chipId: chip.id, stepType, atPosition }).step;
  if (step === null) throw new Error("add_step answered no step");
  run(designer, { type: "set_step", stepId: step.id, plannedParams, plannedMaterials: {}, note: null });
  return { chipId: chip.id, stepId: step.id };
}

function storedActual(stepId: number): unknown {
  const row = fixture.db.prepare("SELECT actual_params FROM flow_steps WHERE id = ?").get(stepId) as {
    actual_params: string | null;
  };
  return row.actual_params === null ? null : JSON.parse(row.actual_params);
}

function readStep(caller: ActiveCaller, chipId: number, stepId: number) {
  const step = flows.readChipFlow(caller, chipId as never).steps.find((held) => held.id === stepId);
  if (step === undefined) throw new Error(`no step ${stepId}`);
  return step;
}

function measureOn(caller: ActiveCaller, stepId: number, plannedParams: Record<string, unknown>) {
  return (actualParams: unknown) =>
    run(caller, { type: "set_step", stepId, plannedParams, plannedMaterials: {}, note: null, actualParams });
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  flows = await import("./flows");
});

afterEach(() => {
  fixture.close();
});

describe("an etch's measured step heights", () => {
  it("are written beside the plan and read back through the chip's own reader", () => {
    const designer = insertPerson("designer_one");
    const { chipId, stepId } = stepOn(designer, "etch", { durationS: 180 });

    measureOn(designer, stepId, { durationS: 180 })({ stepHeightBeforeStripNm: 420, stepHeightAfterStripNm: 180 });

    const step = readStep(designer, chipId, stepId);
    expect(step.actualParams).toEqual({ stepHeightBeforeStripNm: 420, stepHeightAfterStripNm: 180 });
    expect(step.plannedParams).toMatchObject({ durationS: 180 });
    expect(storedActual(stepId)).toEqual({ stepHeightBeforeStripNm: 420, stepHeightAfterStripNm: 180 });
  });

  it("refuse a measured time, a measured mask and a negative height, and a refusal leaves the row", () => {
    const designer = insertPerson("designer_one");
    const { stepId } = stepOn(designer, "etch", { durationS: 180 });
    const write = measureOn(designer, stepId, { durationS: 180 });
    write({ stepHeightAfterStripNm: 180 });

    for (const refused of [
      { durationS: 195 },
      { resistThicknessNm: 310 },
      { hardBakeC: 110 },
      { stepHeightAfterStripNm: -5 },
      { stepHeightAfterStripNm: "180" },
    ]) {
      expect(() => write(refused)).toThrow(expect.objectContaining({ code: "invalid_input" }));
    }
    expect(storedActual(stepId)).toEqual({ stepHeightAfterStripNm: 180 });
  });
});

describe("a coat's measured thicknesses", () => {
  it("store each resist with the speed its stage was spun at, and read back as they went in", () => {
    const designer = insertPerson("designer_one");
    const zep = addResist("zep-like", designer);
    const plan = {
      stages: [
        { resist: { kind: "listed", optionId: zep }, rpm: 4000, thicknessNm: 300 },
        { resist: { kind: "typed", text: "home-made" } },
      ],
    };
    const { chipId, stepId } = stepOn(designer, "resist_coating", plan);
    const points = [
      { resist: { kind: "listed", optionId: zep }, rpm: 4000, thicknessNm: 310 },
      { resist: { kind: "typed", text: "home-made" }, thicknessNm: 95 },
    ];

    measureOn(designer, stepId, plan)({ resistThicknesses: points });

    expect(readStep(designer, chipId, stepId).actualParams).toEqual({ resistThicknesses: points });
    expect(storedActual(stepId)).toEqual({ resistThicknesses: points });
  });

  it("refuse a thickness at a speed no stage of the plan spins that resist at", () => {
    const designer = insertPerson("designer_one");
    const zep = addResist("zep-like", designer);
    const plan = { stages: [{ resist: { kind: "listed", optionId: zep }, rpm: 4000 }] };
    const { stepId } = stepOn(designer, "resist_coating", plan);
    const write = measureOn(designer, stepId, plan);
    const at = (rpm: number | undefined, thicknessNm: number) => ({
      resist: { kind: "listed", optionId: zep },
      ...(rpm === undefined ? {} : { rpm }),
      thicknessNm,
    });
    write({ resistThicknesses: [at(4000, 310)] });

    expect(() => write({ resistThicknesses: [at(3000, 380)] })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(() => write({ resistThicknesses: [at(undefined, 380)] })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(() => write({ resistThicknesses: [at(4000, 310), at(4000, 320)] })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(() => write({ dehydrationBakeC: 150 })).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(() => write({ resistThicknesses: [] })).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(storedActual(stepId)).toEqual({ resistThicknesses: [at(4000, 310)] });
  });
});

describe("the other processes' measured values", () => {
  it("take a CVD's and a deposition's 두께 and a polish's 표면조도", () => {
    const designer = insertPerson("designer_one");
    for (const [stepType, plan, measured] of [
      ["cvd", { thicknessNm: 300 }, { thicknessNm: 288 }],
      ["metal_deposition", {}, { thicknessNm: 105 }],
      ["cmp", {}, { roughnessNm: 0.4 }],
    ] as const) {
      const { chipId, stepId } = stepOn(designer, stepType, plan);
      measureOn(designer, stepId, plan)(measured);
      expect(readStep(designer, chipId, stepId).actualParams).toEqual(measured);
    }
  });

  it("refuse a measured chip size and a measured beam current", () => {
    const designer = insertPerson("designer_one");
    const prep = stepOn(designer, "chip_prep", {});
    expect(() => measureOn(designer, prep.stepId, {})({ chipWidthMm: 10 })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    const ebeam = stepOn(designer, "ebeam_litho", {});
    expect(() => measureOn(designer, ebeam.stepId, {})({ beamCurrentNa: 2 })).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    expect(storedActual(prep.stepId)).toBeNull();
    expect(storedActual(ebeam.stepId)).toBeNull();
  });
});

describe("a step's measured values, whatever the process", () => {
  it("refuse a designer writing onto somebody else's flow", () => {
    const designer = insertPerson("designer_one");
    const stranger = insertPerson("designer_two");
    const { stepId } = stepOn(designer, "etch", { durationS: 180 });

    expect(() => measureOn(stranger, stepId, { durationS: 180 })({ stepHeightAfterStripNm: 1 })).toThrow(
      expect.objectContaining({ code: "not_found" }),
    );
    expect(storedActual(stepId)).toBeNull();
  });

  it("go back to nothing measured when every box is emptied", () => {
    const designer = insertPerson("designer_one");
    const { chipId, stepId } = stepOn(designer, "etch", { durationS: 180 });
    const write = measureOn(designer, stepId, { durationS: 180 });
    write({ stepHeightAfterStripNm: 180 });
    write({});

    expect(storedActual(stepId)).toBeNull();
    expect(readStep(designer, chipId, stepId).actualParams).toBeNull();
  });

  it("stay as they are under a plan edit that does not mention them", () => {
    const designer = insertPerson("designer_one");
    const { chipId, stepId } = stepOn(designer, "etch", { durationS: 180 });
    measureOn(designer, stepId, { durationS: 180 })({ stepHeightAfterStripNm: 180 });

    run(designer, { type: "set_step", stepId, plannedParams: { durationS: 200 }, plannedMaterials: {}, note: null });

    const step = readStep(designer, chipId, stepId);
    expect(step.plannedParams).toMatchObject({ durationS: 200 });
    expect(step.actualParams).toEqual({ stepHeightAfterStripNm: 180 });
  });

  it("leave the step's unanswered count where the plan put it", () => {
    const designer = insertPerson("designer_one");
    const { chipId, stepId } = stepOn(designer, "etch", { durationS: 180 });
    const owed = () => {
      const step = readStep(designer, chipId, stepId);
      return owedBoxesOf({
        stepType: step.stepType,
        params: step.plannedParams,
        materials: {},
        locks: {},
        detailsByOption: new Map(),
      }).map((box) => box.key);
    };
    const before = owed();

    measureOn(designer, stepId, { durationS: 180 })({ stepHeightBeforeStripNm: 420, stepHeightAfterStripNm: 180 });

    expect(before).toContain("resistThicknessNm");
    expect(owed()).toEqual(before);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Two writes: the 측정 장비 a step's 실측값 were read off, and what the closing
 * popup fills in on the press that closes a flow. Through the route's own
 * path, flowCommandSchema then runFlowCommand, for the reason flows.test.ts gives.
 */

type Modules = typeof import("./flows") & typeof import("./equipment");

let fixture: MigratedDb;
let mod: Modules;
let designer: ActiveCaller;
let operator: EquipmentEditorCaller;

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `Person ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: true,
  } as unknown as ActiveCaller;
}

function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

function expectRefusal(act: () => unknown, code: AccountErrorCode): void {
  try {
    act();
  } catch (error) {
    expect((error as { code: AccountErrorCode }).code).toBe(code);
    return;
  }
  expect.unreachable(`expected a ${code} refusal`);
}

function machine(group: string, name: string): number {
  return mod.createEquipment(operator, { group, name, institution: "", info: "", spec: [], capabilities: [], method: null, directUse: true, sampleSizes: [], substrates: [], etchMaterials: [] });
}

function newChip(): number {
  return run(designer, {
    type: "create_chip",
    name: "run A3",
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip.id;
}

function addStep(chipId: number, stepType: string, atPosition: number): number {
  const step = run(designer, { type: "add_step", chipId, stepType, atPosition }).step;
  if (step === null) throw new Error("add_step answered no step");
  return step.id;
}

function setStep(stepId: number, extra: Record<string, unknown>) {
  return run(designer, { type: "set_step", stepId, plannedParams: {}, plannedMaterials: {}, note: null, ...extra }).step;
}

function columnsOf(stepId: number) {
  return fixture.db.prepare("SELECT equipment_id, measured_equipment_id FROM flow_steps WHERE id = ?").get(stepId) as {
    equipment_id: number | null;
    measured_equipment_id: number | null;
  };
}

function stampOf(chipId: number): string | null {
  return (fixture.db.prepare("SELECT completed_at FROM chips WHERE id = ?").get(chipId) as { completed_at: string | null })
    .completed_at;
}

function fillSpine(chipId: number, steps: number): void {
  run(designer, { type: "set_flow_progress", chipId, doneThrough: steps });
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = { ...(await import("./flows")), ...(await import("./equipment")) };
  designer = insertPerson("designer_one");
  operator = insertPerson("operator_one") as EquipmentEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a step's 측정 장비", () => {
  it("names a measurement machine, read back on the typed step and left alone by a save that does not say", () => {
    const sem = machine("measurement", "SEM 1");
    const step = addStep(newChip(), "etch", 1);

    expect(setStep(step, { measuredEquipmentId: sem })?.measuredEquipmentId).toBe(sem);
    expect(setStep(step, {})?.measuredEquipmentId).toBe(sem);
    expect(setStep(step, { measuredEquipmentId: null })?.measuredEquipmentId).toBeNull();
    expect(columnsOf(step).measured_equipment_id).toBeNull();
  });

  it("refuses a machine of any other group, and writes nothing", () => {
    const rie = machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    const step = addStep(newChip(), "etch", 1);

    expectRefusal(() => setStep(step, { measuredEquipmentId: rie, note: "바뀜" }), "invalid_input");
    expect(columnsOf(step).measured_equipment_id).toBeNull();
    expect((fixture.db.prepare("SELECT note FROM flow_steps WHERE id = ?").get(step) as { note: string | null }).note).toBeNull();
  });

  it("holds the machine in use: deleting it and moving it to a process are refused", () => {
    const sem = machine("measurement", "SEM 1");
    setStep(addStep(newChip(), "etch", 1), { measuredEquipmentId: sem });

    expectRefusal(() => mod.deleteEquipment(operator, sem as never), "equipment_in_use");
    expectRefusal(
      () =>
        mod.updateEquipment(operator, sem as never, {
          group: "etch",
          name: "SEM 1",
          institution: "",
          info: "",
          spec: [],
          capabilities: [],
          method: null,
          directUse: true,
          sampleSizes: [],
          substrates: [],
          etchMaterials: [],
        }),
      "equipment_group_in_use",
    );
    expect(mod.readEquipment(sem as never)?.group.key).toBe("measurement");
  });
});

describe("closing a flow with steps filled in", () => {
  function flowOfThree() {
    const ebeam = machine("ebeam_litho", "EBL 1");
    machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    const saw = machine("dicing", "Saw 1");
    const saw2 = machine("dicing", "Saw 2");
    const chip = newChip();
    const litho = addStep(chip, "ebeam_litho", 1);
    const etch = addStep(chip, "etch", 2);
    const dice = addStep(chip, "dicing", 3);
    fillSpine(chip, 3);
    return { chip, ebeam, saw, saw2, litho, etch, dice };
  }

  it("writes each fill with the stamp, in one press", () => {
    const flow = flowOfThree();

    run(designer, {
      type: "set_chip_completion",
      chipId: flow.chip,
      completed: true,
      fills: [{ stepId: flow.dice, equipmentId: flow.saw }],
    });

    expect(stampOf(flow.chip)).not.toBeNull();
    expect(columnsOf(flow.dice).equipment_id).toBe(flow.saw);
    expect(columnsOf(flow.etch).equipment_id).toBeNull();
  });

  it("never overwrites a machine already picked, and the refusal takes the stamp with it", () => {
    const flow = flowOfThree();
    setStep(flow.dice, { equipmentId: flow.saw });

    expectRefusal(
      () =>
        run(designer, {
          type: "set_chip_completion",
          chipId: flow.chip,
          completed: true,
          fills: [{ stepId: flow.dice, equipmentId: flow.saw2 }],
        }),
      "invalid_input",
    );
    expect(columnsOf(flow.dice).equipment_id).toBe(flow.saw);
    expect(stampOf(flow.chip)).toBeNull();
  });

  it("refuses a machine of the wrong group and writes nothing, the stamp included", () => {
    const flow = flowOfThree();

    expectRefusal(
      () =>
        run(designer, {
          type: "set_chip_completion",
          chipId: flow.chip,
          completed: true,
          fills: [
            { stepId: flow.dice, equipmentId: flow.saw },
            { stepId: flow.etch, equipmentId: flow.ebeam },
          ],
        }),
      "invalid_input",
    );
    expect(columnsOf(flow.dice).equipment_id).toBeNull();
    expect(columnsOf(flow.etch).equipment_id).toBeNull();
    expect(stampOf(flow.chip)).toBeNull();
  });

  it("refuses a step of another chip", () => {
    const flow = flowOfThree();
    const other = newChip();
    const stranger = addStep(other, "dicing", 1);

    expectRefusal(
      () =>
        run(designer, {
          type: "set_chip_completion",
          chipId: flow.chip,
          completed: true,
          fills: [{ stepId: stranger, equipmentId: flow.saw }],
        }),
      "invalid_input",
    );
    expect(columnsOf(stranger).equipment_id).toBeNull();
    expect(stampOf(flow.chip)).toBeNull();
  });

  it("with no machines, or an empty list, closes exactly as it did before", () => {
    const flow = flowOfThree();

    run(designer, { type: "set_chip_completion", chipId: flow.chip, completed: true, fills: [] });
    expect(stampOf(flow.chip)).not.toBeNull();
    run(designer, { type: "set_chip_completion", chipId: flow.chip, completed: false });
    run(designer, { type: "set_chip_completion", chipId: flow.chip, completed: true });
    expect(stampOf(flow.chip)).not.toBeNull();
    expect(columnsOf(flow.dice).equipment_id).toBeNull();
  });

  it("refuses fills on a reopen", () => {
    const flow = flowOfThree();
    run(designer, { type: "set_chip_completion", chipId: flow.chip, completed: true });

    expectRefusal(
      () =>
        run(designer, {
          type: "set_chip_completion",
          chipId: flow.chip,
          completed: false,
          fills: [{ stepId: flow.dice, equipmentId: flow.saw }],
        }),
      "invalid_input",
    );
    expect(stampOf(flow.chip)).not.toBeNull();
  });
});

describe("closing a flow with 실측값 filled in", () => {
  function etchedFlow() {
    const sem = machine("measurement", "SEM 1");
    const chip = newChip();
    const etch = addStep(chip, "etch", 1);
    fillSpine(chip, 1);
    const close = (fill: Record<string, unknown>) =>
      run(designer, { type: "set_chip_completion", chipId: chip, completed: true, fills: [{ stepId: etch, ...fill }] });
    return { sem, chip, etch, close };
  }

  function measuredOf(stepId: number): unknown {
    const row = fixture.db.prepare("SELECT actual_params FROM flow_steps WHERE id = ?").get(stepId) as {
      actual_params: string | null;
    };
    return row.actual_params === null ? null : JSON.parse(row.actual_params);
  }

  it("writes the figures and the machine they were read off with the stamp", () => {
    const flow = etchedFlow();
    flow.close({ actualParams: { stepHeightAfterStripNm: 410 }, measuredEquipmentId: flow.sem });

    expect(measuredOf(flow.etch)).toEqual({ stepHeightAfterStripNm: 410 });
    expect(columnsOf(flow.etch).measured_equipment_id).toBe(flow.sem);
    expect(stampOf(flow.chip)).not.toBeNull();
  });

  it("adds to what the step already held", () => {
    const flow = etchedFlow();
    setStep(flow.etch, { actualParams: { stepHeightBeforeStripNm: 640 } });
    flow.close({ actualParams: { stepHeightBeforeStripNm: 640, stepHeightAfterStripNm: 410 } });

    expect(measuredOf(flow.etch)).toEqual({ stepHeightBeforeStripNm: 640, stepHeightAfterStripNm: 410 });
  });

  it("refuses to write over a figure or a machine recorded since the popup was drawn, the stamp included", () => {
    const flow = etchedFlow();
    setStep(flow.etch, { actualParams: { stepHeightBeforeStripNm: 640 }, measuredEquipmentId: flow.sem });

    expectRefusal(() => flow.close({ actualParams: { stepHeightAfterStripNm: 410 } }), "invalid_input");
    expectRefusal(
      () => flow.close({ actualParams: { stepHeightBeforeStripNm: 600, stepHeightAfterStripNm: 410 } }),
      "invalid_input",
    );
    expectRefusal(() => flow.close({ measuredEquipmentId: flow.sem }), "invalid_input");
    expect(measuredOf(flow.etch)).toEqual({ stepHeightBeforeStripNm: 640 });
    expect(stampOf(flow.chip)).toBeNull();
  });

  it("refuses a figure no measurement could be, and one this process does not measure", () => {
    const flow = etchedFlow();

    expectRefusal(() => flow.close({ actualParams: { stepHeightAfterStripNm: -3 } }), "invalid_input");
    expectRefusal(() => flow.close({ actualParams: { thicknessNm: 300 } }), "invalid_input");
    expect(measuredOf(flow.etch)).toBeNull();
    expect(stampOf(flow.chip)).toBeNull();
  });

  it("leaves a step's measurement alone when the fill only picks its machine", () => {
    const flow = etchedFlow();
    setStep(flow.etch, { actualParams: { stepHeightBeforeStripNm: 640 } });
    flow.close({ measuredEquipmentId: flow.sem });

    expect(measuredOf(flow.etch)).toEqual({ stepHeightBeforeStripNm: 640 });
  });

  it("refuses the shape an older page sends rather than closing without what it filled in", () => {
    const flow = etchedFlow();
    expect(
      mod.flowCommandSchema.safeParse({
        type: "set_chip_completion",
        chipId: flow.chip,
        completed: true,
        machines: [{ stepId: flow.etch, equipmentId: 1 }],
      }).success,
    ).toBe(false);
  });
});

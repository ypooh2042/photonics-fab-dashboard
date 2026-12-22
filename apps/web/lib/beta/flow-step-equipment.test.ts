import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Slice 2a: a flow step names the machine it runs on. Through the route's own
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

function newChip(ebeamMode: "self_run" | "commissioned" = "self_run") {
  return run(designer, {
    type: "create_chip",
    name: "run A3",
    layoutId: null,
    ebeamMode,
    substrate: { kind: "typed", text: "SiN300" },
  }).chip;
}

function addStep(chipId: number, stepType: string) {
  const step = run(designer, { type: "add_step", chipId, stepType, atPosition: 1 }).step;
  if (step === null) throw new Error("add_step answered no step");
  return step;
}

function machineOn(stepId: number): number | null {
  return (
    fixture.db.prepare("SELECT equipment_id FROM flow_steps WHERE id = ?").get(stepId) as {
      equipment_id: number | null;
    }
  ).equipment_id;
}

function machinesOf(chipId: number): Record<string, number | null> {
  const rows = fixture.db
    .prepare("SELECT step_type, equipment_id FROM flow_steps WHERE chip_id = ? ORDER BY position")
    .all(chipId) as { step_type: string; equipment_id: number | null }[];
  return Object.fromEntries(rows.map((row) => [row.step_type, row.equipment_id]));
}

function pick(stepId: number, equipmentId: number | null) {
  return run(designer, {
    type: "set_step",
    stepId,
    plannedParams: {},
    plannedMaterials: {},
    note: null,
    equipmentId,
  }).step;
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

describe("a step born where its process has one machine", () => {
  it("carries that machine, read back on the typed step", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    const step = addStep(newChip().id, "ebeam_litho");

    expect(machineOn(step.id)).toBe(ebeam);
    expect(step.equipmentId).toBe(ebeam);
  });

  it("carries it even while the machine is 사용 불가", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    mod.setEquipmentStatus(operator, ebeam as never, { kind: "unavailable", reason: "column vent" });

    expect(machineOn(addStep(newChip().id, "ebeam_litho").id)).toBe(ebeam);
  });

  it("carries none where the process has two", () => {
    machine("etch", "RIE 1");
    machine("etch", "RIE 2");

    expect(machineOn(addStep(newChip().id, "etch").id)).toBeNull();
  });

  it("never prefills a 기타 step, whatever the lab holds", () => {
    machine("custom", "fs laser");

    expect(machineOn(addStep(newChip().id, "custom").id)).toBeNull();
  });

  it("prefills the members of a commission and the steps of a generated flow", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    const dicing = machine("dicing", "Saw 1");
    const commissioned = newChip("commissioned");
    run(designer, { type: "add_commission", chipId: commissioned.id, atPosition: 1 });
    expect(machinesOf(commissioned.id)).toEqual({ resist_coating: null, ebeam_litho: ebeam, etch: null });

    const generated = newChip();
    run(designer, { type: "generate_flow", chipId: generated.id, answers: { patternings: 1, metal: false } });
    expect(machinesOf(generated.id)).toMatchObject({ chip_prep: null, ebeam_litho: ebeam, dicing });
  });
});

describe("picking a machine on a step", () => {
  it("stores the pick, changes it and clears it", () => {
    const first = machine("etch", "RIE 1");
    const second = machine("etch", "RIE 2");
    const step = addStep(newChip().id, "etch");

    expect(pick(step.id, first)?.equipmentId).toBe(first);
    expect(machineOn(step.id)).toBe(first);
    pick(step.id, second);
    expect(machineOn(step.id)).toBe(second);
    pick(step.id, null);
    expect(machineOn(step.id)).toBeNull();
  });

  it("accepts a machine marked 사용 불가", () => {
    const down = machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    mod.setEquipmentStatus(operator, down as never, { kind: "unavailable", reason: "RF matching" });
    const step = addStep(newChip().id, "etch");

    pick(step.id, down);
    expect(machineOn(step.id)).toBe(down);
  });

  it("leaves the stored machine alone when the save names none", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    const step = addStep(newChip().id, "ebeam_litho");

    run(designer, { type: "set_step", stepId: step.id, plannedParams: {}, plannedMaterials: {}, note: "memo" });
    expect(machineOn(step.id)).toBe(ebeam);
  });

  it("refuses any machine on a cleaning step", () => {
    const etch = machine("etch", "RIE 1");
    const step = addStep(newChip().id, "cleaning");

    expectRefusal(() => pick(step.id, etch), "invalid_input");
    expect(machineOn(step.id)).toBeNull();
  });

  it("refuses an etch machine on a CVD step", () => {
    const etch = machine("etch", "RIE 1");
    machine("cvd", "PECVD 1");
    machine("cvd", "PECVD 2");
    const step = addStep(newChip().id, "cvd");

    expectRefusal(() => pick(step.id, etch), "invalid_input");
    expect(machineOn(step.id)).toBeNull();
  });

  it("refuses a machine that does not exist", () => {
    const step = addStep(newChip().id, "etch");

    expectRefusal(() => pick(step.id, 9999), "invalid_input");
  });
});

describe("copies", () => {
  it("duplicate_step carries the machine to the copy", () => {
    const first = machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    const chip = newChip();
    const step = addStep(chip.id, "etch");
    pick(step.id, first);

    const copy = run(designer, { type: "duplicate_step", stepId: step.id }).step;
    expect(copy?.equipmentId).toBe(first);
    expect(machineOn(copy?.id ?? 0)).toBe(first);
  });

  it("duplicate_chip carries every step's machine, a cleared one included", () => {
    const first = machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    const ebeam = machine("ebeam_litho", "EBL 1");
    const chip = newChip();
    const etch = addStep(chip.id, "etch");
    pick(etch.id, first);
    const exposure = addStep(chip.id, "ebeam_litho");
    pick(exposure.id, null);
    expect(machineOn(exposure.id)).toBeNull();
    void ebeam;

    const copy = run(designer, { type: "duplicate_chip", chipId: chip.id, name: "copy", layoutId: null }).chip;
    expect(machinesOf(copy.id)).toEqual({ ebeam_litho: null, etch: first });
  });
});

describe("deleting a machine", () => {
  it("is refused while a flow step names it, and the row stays", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    addStep(newChip().id, "ebeam_litho");

    expectRefusal(() => mod.deleteEquipment(operator, ebeam as never), "equipment_in_use");
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment WHERE id = ?").get(ebeam)).toEqual({ n: 1 });
  });

  it("still deletes a machine nothing names", () => {
    const etch = machine("etch", "RIE 1");
    machine("etch", "RIE 2");
    addStep(newChip().id, "etch");

    mod.deleteEquipment(operator, etch as never);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment WHERE id = ?").get(etch)).toEqual({ n: 0 });
  });
});

describe("editing a machine a step names", () => {
  const draft = (group: string, name: string) => ({ group, name, institution: "", info: "", spec: [], capabilities: [], method: null, directUse: true, sampleSizes: [], substrates: [], etchMaterials: [] });

  it("refuses moving it to another process, and its group stays", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    addStep(newChip().id, "ebeam_litho");

    expectRefusal(() => mod.updateEquipment(operator, ebeam as never, draft("etch", "EBL 1")), "equipment_group_in_use");
    expect(fixture.db.prepare("SELECT group_key FROM equipment WHERE id = ?").get(ebeam)).toEqual({
      group_key: "ebeam_litho",
    });
  });

  it("still renames it within its process", () => {
    const ebeam = machine("ebeam_litho", "EBL 1");
    addStep(newChip().id, "ebeam_litho");

    mod.updateEquipment(operator, ebeam as never, draft("ebeam_litho", "EBL 100 kV"));
    expect(fixture.db.prepare("SELECT name FROM equipment WHERE id = ?").get(ebeam)).toEqual({ name: "EBL 100 kV" });
  });
});

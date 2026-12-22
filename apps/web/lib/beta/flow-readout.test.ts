import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n";
import { FACT_SEPARATOR } from "./fact-run";
import { labelled } from "./flow-fields";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** Every flow of one designer as the running text the listing's eye opens, read through the route's own commands. */

const ko = (key: Parameters<typeof translate>[0]) => translate(key, "ko");

type Modules = typeof import("./flows") & typeof import("./equipment") & typeof import("./flow-readout");

let fixture: MigratedDb;
let mod: Modules;
let designer: ActiveCaller;
let stranger: ActiveCaller;
let operator: EquipmentEditorCaller;
let rie: number;
let sem: number;
let recipe: number;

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

function machine(groupKey: string, name: string): number {
  return mod.createEquipment(operator, {
    group: groupKey,
    name,
    institution: "",
    info: "",
    spec: [],
    capabilities: [],
    method: null,
    directUse: true,
    sampleSizes: [],
    substrates: [],
    etchMaterials: [],
  });
}

function chipOf(caller: ActiveCaller, name: string): number {
  return run(caller, {
    type: "create_chip",
    name,
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip.id;
}

function addStep(caller: ActiveCaller, chipId: number, stepType: string, atPosition: number): number {
  const step = run(caller, { type: "add_step", chipId, stepType, atPosition }).step;
  if (step === null) throw new Error("add_step answered no step");
  return step.id;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = { ...(await import("./flows")), ...(await import("./equipment")), ...(await import("./flow-readout")) };
  designer = insertPerson("designer_one");
  stranger = insertPerson("designer_two");
  operator = insertPerson("operator_one") as EquipmentEditorCaller;
  rie = machine("etch", "RIE 1");
  machine("etch", "RIE 2");
  sem = machine("measurement", "SEM 1");
  recipe = Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES (?, ?, ?)")
      .run("etch_chemistry", "CF4 etch", operator.userId).lastInsertRowid,
  );
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a designer's flows as running text", () => {
  it("says every step in order: its machine, what it chose, what it set, what it measured and its 메모", () => {
    const chipId = chipOf(designer, "run A3");
    const etch = addStep(designer, chipId, "etch", 1);
    const dicing = addStep(designer, chipId, "dicing", 2);
    run(designer, { type: "set_flow_progress", chipId, doneThrough: 1 });
    run(designer, {
      type: "set_step",
      stepId: etch,
      plannedParams: { durationS: 120 },
      plannedMaterials: { etch_chemistry: { kind: "listed", optionId: recipe } },
      note: "첫 장은 조심해서",
      actualParams: { stepHeightAfterStripNm: 182 },
      equipmentId: rie,
      measuredEquipmentId: sem,
    });

    const steps = mod.flowReadouts(designer, "ko").get(chipId as never) ?? [];
    expect(steps.map((step) => [step.stepId, step.position, step.process, step.done])).toEqual([
      [etch, 1, "식각", true],
      [dicing, 2, "칩 다이싱", false],
    ]);
    const [first] = steps;
    expect(first.planned).toHaveLength(1);
    expect(first.planned[0].startsWith(`RIE 1${FACT_SEPARATOR}CF4 etch${FACT_SEPARATOR}`)).toBe(true);
    expect(first.planned[0]).toContain(labelled(ko("betaFlowFieldEtchDurationS"), "120"));
    expect(first.measured).toEqual(["SEM 1", labelled(ko("betaFlowMeasuredAfterStripNm"), "182")]);
    // 182 nm in 120 s.
    expect(first.etchLine?.replaceAll("\u00a0", " ")).toBe("식각률 91 nm/min");
    expect(first.note).toBe("첫 장은 조심해서");
  });

  it("numbers a coat's stages on lines of their own", () => {
    const chipId = chipOf(designer, "run A3");
    const coat = addStep(designer, chipId, "resist_coating", 1);
    run(designer, {
      type: "set_step",
      stepId: coat,
      plannedParams: {
        stages: [
          { resist: { kind: "typed", text: "HMDS" }, rpm: 3000 },
          { resist: { kind: "typed", text: "ZEP520A" }, rpm: 5000 },
        ],
      },
      plannedMaterials: {},
      note: null,
      actualParams: {},
    });

    const [step] = mod.flowReadouts(designer, "ko").get(chipId as never) ?? [];
    expect(step.planned.filter((line) => line.startsWith("단계 1:") || line.startsWith("단계 2:"))).toHaveLength(2);
    expect(step.planned.find((line) => line.startsWith("단계 2:"))).toContain("ZEP520A");
  });

  it("holds nothing of another designer's flow, and no entry for a flow with no steps", () => {
    const mine = chipOf(designer, "run A3");
    const theirs = chipOf(stranger, "run B1");
    addStep(stranger, theirs, "etch", 1);

    const readouts = mod.flowReadouts(designer, "ko");
    expect(readouts.get(theirs as never)).toBeUndefined();
    expect(readouts.get(mine as never)).toBeUndefined();
  });

  it("speaks English to an English reader", () => {
    const chipId = chipOf(designer, "run A3");
    addStep(designer, chipId, "etch", 1);
    expect(mod.flowReadouts(designer, "en").get(chipId as never)?.[0].process).toBe(translate("betaStepEtch", "en"));
  });
});

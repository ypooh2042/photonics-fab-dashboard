import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n";
import { equipmentGroupOf, type EquipmentGroup } from "./equipment-groups";
import { usageRecordOf, type UsageRow } from "./equipment-usage";
import { withUnit } from "./fact-run";
import { labelled } from "./flow-fields";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * A machine's 사용 이력, derived from finished flows and never stored.
 *
 * The formatter as a table first, because which facts a record carries is the
 * whole of `장비와 관련된 파라미터만`; then the read through the route's own
 * commands, because which rows it finds is a fact about the flows.
 */

const ko = (key: Parameters<typeof translate>[0]) => translate(key, "ko");

function group(key: string): EquipmentGroup {
  const found = equipmentGroupOf(key);
  if (found === null) throw new Error(key);
  return found;
}

const NAMES = new Map<number, string>([
  [5, "Lift-off Ti/Au"],
  [11, "SiN"],
  [21, "CF4 etch"],
  [31, "Ti"],
  [32, "Au"],
  [41, "ZEP520A"],
]);

function row(overrides: Partial<UsageRow>): UsageRow {
  return {
    stepId: 1,
    stepType: "etch",
    role: "process",
    at: "2026-03-04 03:00:00",
    chipName: "run A3",
    owner: { displayName: "설계자", displayNameEn: "Designer" },
    plannedMaterials: {},
    plannedParams: {},
    actualParams: null,
    note: null,
    etch: null,
    ...overrides,
  };
}

describe("one use, as a record", () => {
  it("says the day in lab time, the chip, its owner and the step", () => {
    const record = usageRecordOf(group("etch"), row({}), (id) => NAMES.get(id), "ko");
    expect(record).toMatchObject({ day: "2026-03-04", chipName: "run A3", owner: "설계자", step: ko("betaStepEtch") });
    expect(usageRecordOf(group("etch"), row({}), (id) => NAMES.get(id), "en").owner).toBe("Designer");
  });

  it("keeps an etch machine's recipe and drops the hard mask, the resist and every planned figure", () => {
    const record = usageRecordOf(
      group("etch"),
      row({
        plannedMaterials: {
          etch_chemistry: { kind: "listed", optionId: 21 },
          film: { kind: "listed", optionId: 11 },
          resist: { kind: "listed", optionId: 41 },
        },
        plannedParams: { durationS: 170, maskType: "hardmask" },
      }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(record.facts).toEqual(["CF4 etch"]);
    expect(record.measured).toEqual([]);
  });

  it("names an etch step's target film after its recipe, and never its hard mask", () => {
    const record = usageRecordOf(
      group("etch"),
      row({
        plannedMaterials: {
          etch_chemistry: { kind: "listed", optionId: 21 },
          film: { kind: "listed", optionId: 12 },
        },
        plannedParams: { durationS: 170, maskType: "hardmask", targetFilm: { kind: "listed", optionId: 11 } },
      }),
      (id) => (id === 12 ? "SiO2" : NAMES.get(id)),
      "ko",
    );
    expect(record.facts).toEqual(["CF4 etch", "SiN"]);
  });

  it("names a deposition machine's recipe, each metal once, and the method", () => {
    const record = usageRecordOf(
      group("metal_deposition"),
      row({
        stepType: "metal_deposition",
        plannedMaterials: { deposition_recipe: { kind: "listed", optionId: 5 } },
        plannedParams: {
          method: "ebeam",
          stages: [
            { metal: { kind: "listed", optionId: 31 }, thicknessNm: 5 },
            { metal: { kind: "listed", optionId: 32 }, thicknessNm: 100 },
            { metal: { kind: "listed", optionId: 31 }, thicknessNm: 5 },
          ],
        },
      }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(record.facts).toEqual(["Lift-off Ti/Au", "Ti", "Au", ko("betaFlowDepositionEvaporation")]);
  });

  it("carries the 실측값 that were recorded, labelled with their units, and none that were not", () => {
    const measured = usageRecordOf(
      group("etch"),
      row({ plannedParams: { durationS: 170 }, actualParams: { stepHeightAfterStripNm: 182 } }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(measured.measured).toEqual([labelled(ko("betaFlowMeasuredAfterStripNm"), "182")]);
    expect(measured.measured[0]).toContain("182");
  });

  it("names each coat thickness by the resist and the speed it was spun at", () => {
    const record = usageRecordOf(
      group("measurement"),
      row({
        stepType: "resist_coating",
        role: "measuring",
        plannedParams: {
          stages: [{ resist: { kind: "listed", optionId: 41 }, rpm: 4000 }, { resist: { kind: "typed", text: "home-made" } }],
        },
        actualParams: {
          resistThicknesses: [
            { resist: { kind: "listed", optionId: 41 }, rpm: 4000, thicknessNm: 310 },
            { resist: { kind: "typed", text: "home-made" }, thicknessNm: 95 },
          ],
        },
      }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(record.measured).toEqual([
      `ZEP520A ${withUnit("4000", "rpm")} ${labelled(ko("betaFlowFieldThicknessNm"), "310")}`,
      `home-made ${labelled(ko("betaFlowFieldThicknessNm"), "95")}`,
    ]);
  });

  it("leaves out a coat thickness whose stage the plan has since changed", () => {
    const record = usageRecordOf(
      group("measurement"),
      row({
        stepType: "resist_coating",
        role: "measuring",
        plannedParams: { stages: [{ resist: { kind: "listed", optionId: 41 }, rpm: 3000 }] },
        actualParams: {
          resistThicknesses: [{ resist: { kind: "listed", optionId: 41 }, rpm: 4000, thicknessNm: 310 }],
        },
      }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(record.measured).toEqual([]);
  });

  it("gives a measuring use no process facts and keeps its 실측값", () => {
    const record = usageRecordOf(
      group("measurement"),
      row({
        role: "measuring",
        plannedMaterials: { etch_chemistry: { kind: "listed", optionId: 21 } },
        actualParams: { stepHeightAfterStripNm: 182 },
      }),
      (id) => NAMES.get(id),
      "ko",
    );
    expect(record.facts).toEqual([]);
    expect(record.measured).toEqual([labelled(ko("betaFlowMeasuredAfterStripNm"), "182")]);
  });
});

type Modules = typeof import("./flows") & typeof import("./equipment") & typeof import("./equipment-usage");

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

function option(catalog: string, label: string): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES (?, ?, ?)")
      .run(catalog, label, operator.userId).lastInsertRowid,
  );
}

/** A flow of one etch on RIE 1 measured on SEM 1, closed unless asked not to be. */
function etchFlow(name: string, close: boolean, measured: Record<string, unknown>) {
  const chip = run(designer, {
    type: "create_chip",
    name,
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip.id;
  const step = run(designer, { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 }).step;
  if (step === null) throw new Error("add_step answered no step");
  run(designer, { type: "set_flow_progress", chipId: chip, doneThrough: 1 });
  run(designer, {
    type: "set_step",
    stepId: step.id,
    plannedParams: { durationS: 170 },
    plannedMaterials: { etch_chemistry: { kind: "listed", optionId: recipe } },
    note: null,
    actualParams: measured,
    equipmentId: rie,
    measuredEquipmentId: sem,
  });
  if (close) run(designer, { type: "set_chip_completion", chipId: chip, completed: true });
  return { chip, step: step.id };
}

let rie: number;
let sem: number;
let recipe: number;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = { ...(await import("./flows")), ...(await import("./equipment")), ...(await import("./equipment-usage")) };
  designer = insertPerson("designer_one");
  operator = insertPerson("operator_one") as EquipmentEditorCaller;
  rie = machine("etch", "RIE 1");
  machine("etch", "RIE 2");
  sem = machine("measurement", "SEM 1");
  recipe = option("etch_chemistry", "CF4 etch");
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a machine's 사용 이력", () => {
  it("lists a step of a closed flow and not the same step of an open one", () => {
    etchFlow("run open", false, {});
    const closed = etchFlow("run closed", true, {});

    const uses = mod.usageOf(rie as never, "ko");
    expect(uses.map((use) => [use.stepId, use.chipName, use.owner])).toEqual([
      [closed.step, "run closed", "Person designer_one"],
    ]);
    expect(uses[0].facts).toEqual(["CF4 etch"]);
  });

  it("leaves a flow the moment it is reopened", () => {
    const closed = etchFlow("run closed", true, {});
    expect(mod.usageOf(rie as never, "ko")).toHaveLength(1);

    run(designer, { type: "set_chip_completion", chipId: closed.chip, completed: false });
    expect(mod.usageOf(rie as never, "ko")).toEqual([]);
  });

  it("dates a use by the step's own mark, and by the flow's closing where the step has none", () => {
    const first = etchFlow("run one", true, {});
    const second = etchFlow("run two", true, {});
    fixture.db.prepare("UPDATE flow_steps SET completed_at = '2026-03-04 03:00:00' WHERE id = ?").run(first.step);
    fixture.db.prepare("UPDATE flow_steps SET completed_at = NULL WHERE id = ?").run(second.step);
    fixture.db.prepare("UPDATE chips SET completed_at = '2026-05-06 03:00:00' WHERE id = ?").run(second.chip);

    expect(mod.usageOf(rie as never, "ko").map((use) => [use.chipName, use.day])).toEqual([
      ["run two", "2026-05-06"],
      ["run one", "2026-03-04"],
    ]);
  });

  it("lists the same step on its measuring machine, with the 실측값 and no process facts", () => {
    const closed = etchFlow("run closed", true, { stepHeightAfterStripNm: 182 });

    const onSem = mod.usageOf(sem as never, "ko");
    expect(onSem.map((use) => use.stepId)).toEqual([closed.step]);
    expect(onSem[0].facts).toEqual([]);
    expect(onSem[0].measured).toEqual([labelled(ko("betaFlowMeasuredAfterStripNm"), "182")]);
    expect(mod.usageOf(rie as never, "ko")[0].measured).toEqual(onSem[0].measured);
  });

  it("carries no 실측값 where none were recorded", () => {
    etchFlow("run closed", true, {});
    expect(mod.usageOf(sem as never, "ko")[0].measured).toEqual([]);
  });

  it("is empty for a machine no closed flow names", () => {
    expect(mod.usageOf(machine("dicing", "Saw 1") as never, "ko")).toEqual([]);
  });
});

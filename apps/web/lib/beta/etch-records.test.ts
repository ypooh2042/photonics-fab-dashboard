import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NBSP } from "./fact-run";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The lab's measured etches, read off every flow that measured one, and the 사용
 * 이력 rows that now carry the step's 메모 and the etch's derived line. Through
 * the route's own commands; every figure is invented.
 */

type Modules = typeof import("./flows") &
  typeof import("./equipment") &
  typeof import("./equipment-usage") &
  typeof import("./etch-records") &
  typeof import("./etch-fit-choice");

let fixture: MigratedDb;
let mod: Modules;
let designer: ActiveCaller;
let operator: EquipmentEditorCaller;
let rie: number;
let otherRie: number;
let profiler: number;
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

function option(catalog: string, label: string, details?: Record<string, unknown>): number {
  return Number(
    fixture.db
      .prepare(
        "INSERT INTO step_catalog_options (catalog_key, label, details_json, created_by_user_id) VALUES (?, ?, ?, ?)",
      )
      .run(catalog, label, JSON.stringify(details ?? {}), operator.userId).lastInsertRowid,
  );
}

interface EtchSpec {
  readonly name: string;
  readonly substrate: unknown;
  readonly durationS: number;
  readonly measured: Record<string, unknown>;
  readonly note?: string | null;
  readonly on?: number;
  readonly close?: boolean;
}

/** A chip with no 칩 준비 step and one etch, measured on the profiler. */
function etchFlow(spec: EtchSpec) {
  const chip = run(designer, {
    type: "create_chip",
    name: spec.name,
    layoutId: null,
    ebeamMode: "self_run",
    substrate: spec.substrate,
  }).chip.id;
  const step = run(designer, { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 }).step;
  if (step === null) throw new Error("add_step answered no step");
  run(designer, { type: "set_flow_progress", chipId: chip, doneThrough: 1 });
  run(designer, {
    type: "set_step",
    stepId: step.id,
    plannedParams: { durationS: spec.durationS },
    plannedMaterials: { etch_chemistry: { kind: "listed", optionId: recipe } },
    note: spec.note ?? null,
    actualParams: spec.measured,
    equipmentId: spec.on ?? rie,
    measuredEquipmentId: profiler,
  });
  if (spec.close === true) run(designer, { type: "set_chip_completion", chipId: chip, completed: true });
  return { chip, step: step.id };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = {
    ...(await import("./flows")),
    ...(await import("./equipment")),
    ...(await import("./equipment-usage")),
    ...(await import("./etch-records")),
    ...(await import("./etch-fit-choice")),
  };
  designer = insertPerson("designer_one");
  operator = insertPerson("operator_one") as EquipmentEditorCaller;
  rie = machine("etch", "RIE 1");
  otherRie = machine("etch", "RIE 2");
  profiler = machine("measurement", "Profiler 1");
  recipe = option("etch_chemistry", "Fluorine etch", { etchRateNmPerMin: 60 });
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the measured etches done on a machine", () => {
  it("lists every measured etch on the machine, open flows included, and no unmeasured or other machine's etch", () => {
    const open = etchFlow({
      name: "run open",
      substrate: { kind: "typed", text: "nitride on glass" },
      durationS: 120,
      measured: { stepHeightAfterStripNm: 100 },
      note: "first try",
    });
    etchFlow({ name: "run unmeasured", substrate: { kind: "typed", text: "x" }, durationS: 120, measured: {} });
    etchFlow({
      name: "run elsewhere",
      substrate: { kind: "typed", text: "x" },
      durationS: 120,
      measured: { stepHeightAfterStripNm: 100 },
      on: otherRie,
    });

    const read = mod.measuredEtches({ equipmentId: rie as never });
    expect(read.records.map((record) => [record.stepId, record.chipName, record.note])).toEqual([
      [open.step, "run open", "first try"],
    ]);
    const [only] = read.records;
    // No 칩 준비 step: the chip's own substrate is the film, of a thickness nothing gives.
    expect(only.measurement.context.etchedFilm).toEqual({
      kind: "substrateTop",
      substrate: { kind: "typed", text: "nitride on glass" },
      material: null,
    });
    expect(only.measurement.derivation).toMatchObject({ kind: "partial", filmRateNmPerMin: 50 });
    expect(read.options.get(recipe as never)?.label).toBe("Fluorine etch");
  });

  it("reads a listed substrate's top layer and so tells a full etch apart", () => {
    const stack = option("substrate", "Nitride 300", { topMaterial: "Si3N4", topThicknessNm: 300 });
    etchFlow({
      name: "run through",
      substrate: { kind: "listed", optionId: stack },
      durationS: 300,
      measured: { stepHeightAfterStripNm: 330 },
    });
    const [only] = mod.measuredEtches({ equipmentId: rie as never }).records;
    expect(only.measurement.readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
    expect(only.measurement.derivation.kind).toBe("throughEtch");
  });
});

describe("the lab's fits, for the flow editor", () => {
  it("fits each film of one recipe apart, from every machine", () => {
    const filmA = { kind: "typed", text: "nitride A" } as const;
    const filmB = { kind: "typed", text: "nitride B" } as const;
    etchFlow({ name: "a1", substrate: filmA, durationS: 120, measured: { stepHeightAfterStripNm: 200 } });
    etchFlow({ name: "a2", substrate: filmA, durationS: 120, measured: { stepHeightAfterStripNm: 220 }, on: otherRie });
    etchFlow({ name: "b1", substrate: filmB, durationS: 120, measured: { stepHeightAfterStripNm: 100 } });

    const fits = mod.labEtchFits();
    expect(
      fits.map((fit) => [fit.film?.kind === "substrateTop" ? fit.film.substrate : null, fit.rate?.rateNmPerMin, fit.rate?.n]),
    ).toEqual(
      expect.arrayContaining([
        [filmA, 105, 2],
        [filmB, 50, 1],
      ]),
    );
    expect(fits).toHaveLength(2);
  });

  it("follows a person's choice, whichever machine the etch ran on", () => {
    const film = { kind: "typed", text: "nitride A" } as const;
    etchFlow({ name: "a1", substrate: film, durationS: 120, measured: { stepHeightAfterStripNm: 200 } });
    const misread = etchFlow({
      name: "a2",
      substrate: film,
      durationS: 120,
      measured: { stepHeightAfterStripNm: 100 },
      on: otherRie,
    });
    expect(mod.labEtchFits()[0].rate).toMatchObject({ rateNmPerMin: 75, n: 2 });

    mod.chooseEtchFit(operator, misread.step, { included: false });
    expect(mod.labEtchFits()[0].rate).toMatchObject({ rateNmPerMin: 100, n: 1 });
    expect(mod.measuredEtches({ equipmentId: otherRie as never }).records.map((record) => record.fitChoice)).toEqual([false]);

    mod.chooseEtchFit(operator, misread.step, { included: true });
    expect(mod.labEtchFits()[0].rate).toMatchObject({ rateNmPerMin: 75, n: 2 });
  });
});

describe("a 사용 이력 row", () => {

  it("carries the step's 메모 and the etch's derived line on the etcher, and the 메모 on the measuring machine", () => {
    const closed = etchFlow({
      name: "run closed",
      substrate: { kind: "typed", text: "nitride" },
      durationS: 120,
      measured: { stepHeightAfterStripNm: 150 },
      note: "edge looked rough",
      close: true,
    });
    const [onRie] = mod.usageOf(rie as never, "ko");
    expect(onRie.stepId).toBe(closed.step);
    expect(onRie.note).toBe("edge looked rough");
    expect(onRie.etchLine?.replaceAll(NBSP, " ")).toBe("식각률 75 nm/min");

    const [onProfiler] = mod.usageOf(profiler as never, "ko");
    expect(onProfiler.note).toBe("edge looked rough");
    expect(onProfiler.etchLine).toBeNull();
  });

  it("carries no 메모 and no line where there is none", () => {
    etchFlow({ name: "run closed", substrate: { kind: "typed", text: "x" }, durationS: 120, measured: {}, close: true });
    const [onRie] = mod.usageOf(rie as never, "ko");
    expect(onRie.note).toBeNull();
    expect(onRie.etchLine).toBeNull();
  });
});

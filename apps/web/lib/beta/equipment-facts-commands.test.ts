import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** Direct use, the sample sizes, the substrates and an etch machine's materials, through the machine's own commands. */

type Modules = typeof import("./equipment");

let fixture: MigratedDb;
let mod: Modules;
let operator: EquipmentEditorCaller;

function expectRefusal(act: () => unknown, code: AccountErrorCode, field: string): void {
  try {
    act();
  } catch (error) {
    expect((error as { code: AccountErrorCode }).code).toBe(code);
    expect((error as { detail: { field?: string } }).detail.field).toBe(field);
    return;
  }
  expect.unreachable(`expected a ${code} refusal`);
}

function draft(overrides: Partial<Parameters<Modules["createEquipment"]>[1]> = {}): Parameters<Modules["createEquipment"]>[1] {
  return {
    group: "etch",
    name: "RIE 1",
    institution: "",
    info: "",
    spec: [],
    capabilities: [],
    method: null,
    directUse: true,
    sampleSizes: [],
    substrates: [],
    etchMaterials: [],
    ...overrides,
  };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = await import("./equipment");
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('operator_one', 'operator_one', 'operator_one@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  operator = { userId, username: "operator_one", office: "none", isSlotOperator: true } as unknown as EquipmentEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a machine's facts", () => {
  it("are written with the machine and read back with it", () => {
    const id = mod.createEquipment(
      operator,
      draft({ directUse: false, sampleSizes: ["8in", "piece", "8in"], substrates: ["silicon", "glass", "glass"], etchMaterials: [" Si3N4", "si3n4", "SiO2"] }),
    );
    const machine = mod.readEquipment(id);

    expect(machine?.directUse).toBe(false);
    expect(machine?.sampleSizes).toEqual(["piece", "8in"]);
    expect(machine?.substrates).toEqual(["glass", "silicon"]);
    expect(machine?.capabilities.etchable).toEqual(["Si3N4", "SiO2"]);
    const listed = mod.listEquipmentByGroup().find((entry) => entry.group.key === "etch")?.machines[0];
    expect(listed?.directUse).toBe(false);
  });

  it("are replaced whole by an edit", () => {
    const id = mod.createEquipment(operator, draft({ sampleSizes: ["4in", "6in"], substrates: ["glass"], etchMaterials: ["Si"] }));
    mod.updateEquipment(operator, id, draft({ directUse: false, sampleSizes: ["6in"], substrates: ["sapphire"], etchMaterials: [] }));
    const machine = mod.readEquipment(id);

    expect(machine?.directUse).toBe(false);
    expect(machine?.sampleSizes).toEqual(["6in"]);
    expect(machine?.substrates).toEqual(["sapphire"]);
    expect(machine?.capabilities.etchable).toEqual([]);
  });

  it("start a machine nobody marked as direct use with nothing else stated", () => {
    const id = mod.createEquipment(operator, draft());
    const machine = mod.readEquipment(id);

    expect(machine?.directUse).toBe(true);
    expect(machine?.sampleSizes).toEqual([]);
    expect(machine?.substrates).toEqual([]);
    expect(machine?.capabilities.etchable).toEqual([]);
  });

  it("refuse etch materials on a machine of any other process, and a name too long to store", () => {
    expectRefusal(
      () => mod.createEquipment(operator, draft({ group: "cvd", etchMaterials: ["Si"] })),
      "invalid_input",
      "etchMaterials",
    );
    expectRefusal(
      () => mod.createEquipment(operator, draft({ etchMaterials: ["x".repeat(61)] })),
      "invalid_input",
      "etchMaterials",
    );
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment").get()).toEqual({ n: 0 });
  });

  it("refuse a size or a substrate outside the lists", () => {
    expect(mod.equipmentDraftSchema.safeParse({ ...draft(), sampleSizes: ["2in"] }).success).toBe(false);
    expect(mod.equipmentDraftSchema.safeParse({ ...draft(), substrates: ["quartz"] }).success).toBe(false);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { CatalogEditorCaller, EquipmentEditorCaller } from "./session";
import { seenNow, type WithSeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** What a machine can run (0064), written and read through the machine's own commands. */

type Modules = typeof import("./equipment") & WithSeenNow<typeof import("./step-catalog")>;

let fixture: MigratedDb;
let mod: Modules;
let operator: EquipmentEditorCaller;
let admin: CatalogEditorCaller;
let creator: number;

function insertUser(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, username, `${username}@lab.example`).lastInsertRowid,
  );
}

function caller(username: string, office: "admin" | "none", isSlotOperator: boolean) {
  return { userId: insertUser(username), username, displayName: username, displayNameEn: null, status: "active", office, isSlotOperator };
}

function option(catalog: string, label: string): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES (?, ?, ?)")
      .run(catalog, label, creator).lastInsertRowid,
  );
}

function retire(id: number): void {
  fixture.db.prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?").run(creator, id);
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

function draft(overrides: Partial<Parameters<Modules["createEquipment"]>[1]> = {}) {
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

function linksOf(id: number): number[] {
  return (
    fixture.db
      .prepare("SELECT option_id FROM equipment_capabilities WHERE equipment_id = ? ORDER BY option_id")
      .all(id) as { option_id: number }[]
  ).map((row) => row.option_id);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const catalog = await import("./step-catalog");
  mod = { ...(await import("./equipment")), ...catalog, ...seenNow(fixture.db, catalog) };
  operator = caller("operator_one", "none", true) as unknown as EquipmentEditorCaller;
  admin = caller("admin_one", "admin", false) as unknown as CatalogEditorCaller;
  creator = operator.userId;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a machine's capabilities", () => {
  it("are written with the machine and read back with it, grouped by catalog", () => {
    const au = option("metal", "Au");
    const evaporation = option("deposition_recipe", "Ti/Au evaporation");
    const id = mod.createEquipment(
      operator,
      draft({ group: "metal_deposition", capabilities: [au, evaporation, au] }),
    );

    expect(linksOf(id)).toEqual([au, evaporation].sort((a, b) => a - b));
    expect(mod.readEquipment(id)?.capabilities).toEqual({
      links: { deposition_recipe: [evaporation], metal: [au] },
      method: null,
      etchable: [],
    });
    const metalGroup = mod.listEquipmentByGroup().find((listing) => listing.group.key === "metal_deposition");
    expect(metalGroup?.machines[0].capabilities.links.metal).toEqual([au]);
  });

  it("are replaced whole by an edit", () => {
    const sin = option("film", "SiN");
    const sio2 = option("film", "SiO2");
    const id = mod.createEquipment(operator, draft({ group: "cvd", capabilities: [sin] }));
    mod.updateEquipment(operator, id, draft({ group: "cvd", capabilities: [sio2] }));

    expect(linksOf(id)).toEqual([sio2]);
  });

  it("refuse an option of a catalog the machine's process does not list", () => {
    const metal = option("metal", "Au");
    const resist = option("resist", "PMMA");
    expectRefusal(() => mod.createEquipment(operator, draft({ capabilities: [metal] })), "invalid_input");
    expectRefusal(() => mod.createEquipment(operator, draft({ capabilities: [resist] })), "invalid_input");
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment").get()).toEqual({ n: 0 });
  });

  it("refuse a film on an etch machine, whose 식각 가능 물질 are names rather than films", () => {
    const sin = option("film", "SiN");
    const cf4 = option("etch_chemistry", "CF4 etch");
    expectRefusal(() => mod.createEquipment(operator, draft({ capabilities: [sin, cf4] })), "invalid_input");
    const id = mod.createEquipment(operator, draft({ capabilities: [cf4], etchMaterials: ["SiN"] }));

    expect(mod.readEquipment(id)?.capabilities).toEqual({ links: { etch_chemistry: [cf4] }, method: null, etchable: ["SiN"] });
  });

  it("refuse an option that does not exist", () => {
    expectRefusal(() => mod.createEquipment(operator, draft({ capabilities: [999] })), "invalid_input");
  });

  it("keep a retired option already linked, and refuse a retired option newly linked", () => {
    const sin = option("film", "SiN");
    const sio2 = option("film", "SiO2");
    const id = mod.createEquipment(operator, draft({ group: "cvd", capabilities: [sin] }));
    retire(sin);
    retire(sio2);

    mod.updateEquipment(operator, id, draft({ group: "cvd", name: "RIE 1b", capabilities: [sin] }));
    expect(linksOf(id)).toEqual([sin]);
    expectRefusal(
      () => mod.updateEquipment(operator, id, draft({ group: "cvd", capabilities: [sin, sio2] })),
      "invalid_input",
    );
    expect(linksOf(id)).toEqual([sin]);
  });

  it("refuse, on a move to another process, a link the new process does not list", () => {
    const cf4 = option("etch_chemistry", "CF4 etch");
    const sin = option("film", "SiN");
    const id = mod.createEquipment(operator, draft({ capabilities: [cf4] }));

    expectRefusal(() => mod.updateEquipment(operator, id, draft({ group: "cvd", capabilities: [cf4, sin] })), "invalid_input");
    mod.updateEquipment(operator, id, draft({ group: "cvd", capabilities: [sin] }));
    expect(linksOf(id)).toEqual([sin]);
  });

  it("go with the machine when it is deleted", () => {
    const id = mod.createEquipment(operator, draft({ capabilities: [option("etch_chemistry", "CF4 etch")] }));
    mod.deleteEquipment(operator, id);

    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_capabilities").get()).toEqual({ n: 0 });
  });

  it("archive rather than erase an option a machine links when it is retired", () => {
    const cf4 = option("etch_chemistry", "CF4 etch");
    const id = mod.createEquipment(operator, draft({ capabilities: [cf4] }));

    const result = mod.deleteCatalogOption(admin, cf4 as never, "CF4 etch");
    expect(result.outcome.kind).toBe("archived");
    expect(linksOf(id)).toEqual([cf4]);
    expect(mod.readEquipment(id)?.capabilities.links.etch_chemistry).toEqual([cf4]);
  });
});

describe("a machine's 증착 방식", () => {
  it("is written and read back on a metal deposition machine, and NULL is 지정 안 함", () => {
    const id = mod.createEquipment(operator, draft({ group: "metal_deposition", name: "Evaporator", method: "ebeam" }));
    expect(mod.readEquipment(id)?.capabilities.method).toBe("ebeam");

    mod.updateEquipment(operator, id, draft({ group: "metal_deposition", name: "Evaporator", method: null }));
    expect(mod.readEquipment(id)?.capabilities.method).toBeNull();
  });

  it("is refused on an etch machine", () => {
    expectRefusal(() => mod.createEquipment(operator, draft({ method: "sputter" })), "invalid_input");
  });
});

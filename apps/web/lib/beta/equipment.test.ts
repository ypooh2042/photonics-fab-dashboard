import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STEP_TYPES } from "./step-registry";
import { EQUIPMENT_GROUPS } from "./equipment-groups";
import type { AccountErrorCode } from "./errors";
import type { EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

type Modules = typeof import("./equipment") & typeof import("./equipment-photos");

let fixture: MigratedDb;
let mod: Modules;
let operator: EquipmentEditorCaller;
let admin: EquipmentEditorCaller;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

function insertUser(username: string, displayName: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, displayName, `${username}@lab.example`).lastInsertRowid,
  );
}

function editor(username: string, displayName: string, office: "admin" | "none", isSlotOperator: boolean) {
  return {
    userId: insertUser(username, displayName),
    username,
    displayName,
    displayNameEn: null,
    status: "active",
    office,
    isSlotOperator,
  } as unknown as EquipmentEditorCaller;
}

/** The code, not the class: vi.resetModules gives the module its own AccountError. */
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
  return { group: "etch", name: "RIE 1", institution: "", info: "", spec: [], capabilities: [], method: null, directUse: true, sampleSizes: [], substrates: [], etchMaterials: [], ...overrides };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = { ...(await import("./equipment")), ...(await import("./equipment-photos")) };
  operator = editor("operator_one", "Operator One", "none", true);
  admin = editor("admin_one", "Admin One", "admin", false);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the group registry", () => {
  it("leaves out chip prep, cleaning and resist coating, and puts measurement last", () => {
    const keys = EQUIPMENT_GROUPS.map((group) => group.key);
    expect(keys).toEqual([
      "ebeam_litho",
      "etch",
      "cvd",
      "photolitho",
      "metal_deposition",
      "cmp",
      "dicing",
      "custom",
      "measurement",
    ]);
    for (const left of ["chip_prep", "cleaning", "resist_coating"]) expect(keys).not.toContain(left);
  });

  it("labels a process group with that process's own label", () => {
    const etch = EQUIPMENT_GROUPS.find((group) => group.key === "etch");
    expect(etch?.labelKey).toBe("betaStepEtch");
    expect(EQUIPMENT_GROUPS.at(-1)?.labelKey).toBe("betaEquipmentGroupMeasurement");
    expect(STEP_TYPES.length).toBe(11);
  });
});

describe("adding and listing machines", () => {
  it("reads back grouped in registry order, dropping empty groups", () => {
    mod.createEquipment(operator, draft({ group: "measurement", name: "Alpha-Step", institution: "Fab A" }));
    mod.createEquipment(operator, draft({ group: "etch", name: "RIE 2" }));
    mod.createEquipment(admin, draft({ group: "ebeam_litho", name: "EBL" }));
    mod.createEquipment(operator, draft({ group: "etch", name: "ICP" }));

    const listing = mod.listEquipmentByGroup();
    expect(listing.map((entry) => entry.group.key)).toEqual(["ebeam_litho", "etch", "measurement"]);
    expect(listing[1].machines.map((machine) => machine.name)).toEqual(["ICP", "RIE 2"]);
    expect(listing[2].machines[0]).toMatchObject({
      name: "Alpha-Step",
      institution: "Fab A",
      status: { kind: "available" },
    });
  });

  it("leaves the photo and the spec out of what the flow pages list", () => {
    const id = mod.createEquipment(operator, draft({ spec: [{ item: "a", value: "1", main: true }] }));
    mod.storeEquipmentPhoto(operator, id, "tool.png", PNG);
    const [machine] = mod.listEquipmentByGroup()[0].machines;
    expect(machine).not.toHaveProperty("photo");
    expect(machine).not.toHaveProperty("spec");
  });

  it("stores a blank institution and info as absent and trims what was typed", () => {
    const id = mod.createEquipment(operator, draft({ name: "  RIE 1 ", institution: "   ", info: " " }));
    expect(mod.readEquipment(id)).toMatchObject({ name: "RIE 1", institution: null, info: null });
  });

  it("refuses the same machine twice, case aside, and keeps two institutions apart", () => {
    mod.createEquipment(operator, draft({ name: "Alpha-Step", institution: "Fab A" }));
    expectRefusal(
      () => mod.createEquipment(operator, draft({ name: "alpha-step", institution: "fab a" })),
      "equipment_exists",
    );
    mod.createEquipment(operator, draft({ name: "Alpha-Step", institution: "Fab B" }));
  });

  it("refuses a group the registry does not name", () => {
    expectRefusal(() => mod.createEquipment(operator, draft({ group: "cleaning" })), "invalid_input");
    expectRefusal(() => mod.createEquipment(operator, draft({ name: "  " })), "invalid_input");
  });

  it("answers null for a machine that does not exist", () => {
    expect(mod.readEquipment(999 as never)).toBeNull();
  });
});

describe("the spec rows", () => {
  it("round-trip in order, with fully empty rows dropped", () => {
    const id = mod.createEquipment(
      operator,
      draft({
        spec: [
          { item: "Max power", value: "300 W", main: true },
          { item: "", value: "  ", main: false },
          { item: " Gases ", value: "CF4, O2", main: false },
        ],
      }),
    );
    expect(mod.readEquipment(id)?.spec).toEqual([
      { item: "Max power", value: "300 W", main: true },
      { item: "Gases", value: "CF4, O2", main: false },
    ]);
  });

  it("read as unmarked when they were stored before a row could be marked for the card", () => {
    const id = mod.createEquipment(operator, draft());
    fixture.db.prepare("UPDATE equipment SET spec_json = ? WHERE id = ?").run('[{"item":"a","value":"1"}]', id);
    expect(mod.readEquipment(id)?.spec).toEqual([{ item: "a", value: "1", main: false }]);
  });

  it("take four marked for the card and refuse a fifth, blank rows aside", () => {
    const marked = (count: number) =>
      Array.from({ length: count }, (_, at) => ({ item: `item ${at}`, value: "1", main: true }));
    const blank = { item: "", value: "", main: true };
    const id = mod.createEquipment(operator, draft({ spec: [...marked(4), blank] }));
    expect(mod.readEquipment(id)?.spec.filter((row) => row.main)).toHaveLength(4);

    expectRefusal(() => mod.createEquipment(operator, draft({ name: "RIE 2", spec: marked(5) })), "invalid_input");
    expectRefusal(() => mod.updateEquipment(operator, id, draft({ spec: marked(5) })), "invalid_input");
    expect(mod.readEquipment(id)?.spec).toHaveLength(4);
  });

  it("refuses a row with only one half filled", () => {
    expectRefusal(
      () => mod.createEquipment(operator, draft({ spec: [{ item: "Max power", value: "", main: false }] })),
      "equipment_spec_half_row",
    );
    expectRefusal(
      () => mod.createEquipment(operator, draft({ spec: [{ item: " ", value: "300 W", main: false }] })),
      "equipment_spec_half_row",
    );
  });

  it("replaces the whole machine on an update", () => {
    const id = mod.createEquipment(operator, draft({ spec: [{ item: "a", value: "1", main: false }] }));
    mod.updateEquipment(admin, id, draft({ group: "cvd", name: "PECVD", institution: "Fab A", info: "line 1\nline 2", spec: [{ item: "b", value: "2", main: true }] }));
    expect(mod.readEquipment(id)).toMatchObject({
      group: { key: "cvd" },
      name: "PECVD",
      institution: "Fab A",
      info: "line 1\nline 2",
      spec: [{ item: "b", value: "2", main: true }],
    });
  });

  it("refuses an update to a machine that does not exist", () => {
    expectRefusal(() => mod.updateEquipment(operator, 999 as never, draft()), "not_found");
  });
});

describe("the status", () => {
  it("refuses 사용 불가 without a reason", () => {
    const id = mod.createEquipment(operator, draft());
    expectRefusal(() => mod.setEquipmentStatus(operator, id, { kind: "unavailable", reason: "  " }), "invalid_input");
    expect(mod.readEquipment(id)?.status).toEqual({ kind: "available", changed: null });
  });

  it("stores 사용 불가 with its reason, who changed it and when", () => {
    const id = mod.createEquipment(operator, draft());
    mod.setEquipmentStatus(operator, id, { kind: "unavailable", reason: " pump down " });

    const status = mod.readEquipment(id)?.status;
    expect(status).toMatchObject({
      kind: "unavailable",
      reason: "pump down",
      changed: { by: { displayName: "Operator One" } },
    });
    expect(status?.changed?.at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it("clears the reason going back to 사용 가능 and records who did it", () => {
    const id = mod.createEquipment(operator, draft());
    mod.setEquipmentStatus(operator, id, { kind: "unavailable", reason: "pump down" });
    mod.setEquipmentStatus(admin, id, { kind: "available" });

    expect(mod.readEquipment(id)?.status).toMatchObject({
      kind: "available",
      changed: { by: { displayName: "Admin One" } },
    });
    expect(
      fixture.db.prepare("SELECT status_reason FROM equipment WHERE id = ?").get(id),
    ).toEqual({ status_reason: null });
  });

  it("carries the status into the listing", () => {
    const id = mod.createEquipment(operator, draft());
    mod.setEquipmentStatus(operator, id, { kind: "unavailable", reason: "pump down" });
    expect(mod.listEquipmentByGroup()[0].machines[0].status.kind).toBe("unavailable");
  });
});

describe("the photo and deleting a machine", () => {
  function storedFile(relativePath: string): string {
    return path.join(fixture.dataRoot, "equipment", relativePath);
  }

  it("stores a photo, and replacing it removes the old file", () => {
    const id = mod.createEquipment(operator, draft());
    const first = mod.storeEquipmentPhoto(operator, id, "tool.png", PNG);
    expect(existsSync(storedFile(first.relativePath))).toBe(true);
    const firstVersion = mod.readEquipment(id)?.photo?.version;

    const second = mod.storeEquipmentPhoto(admin, id, "tool.png", Buffer.concat([PNG, Buffer.from([1])]));
    expect(existsSync(storedFile(second.relativePath))).toBe(true);
    expect(existsSync(storedFile(first.relativePath))).toBe(false);
    expect(mod.readEquipment(id)?.photo?.id).toBe(second.id);
    expect(mod.readEquipment(id)?.photo?.version).not.toBe(firstVersion);
  });

  it("refuses bytes that are not an image the surface serves", () => {
    const id = mod.createEquipment(operator, draft());
    expectRefusal(
      () => mod.storeEquipmentPhoto(operator, id, "tool.svg", Buffer.from("<svg/>")),
      "catalog_image_unreadable",
    );
    expectRefusal(() => mod.storeEquipmentPhoto(operator, 999 as never, "tool.png", PNG), "not_found");
  });

  it("removes a photo's row and file", () => {
    const id = mod.createEquipment(operator, draft());
    const photo = mod.storeEquipmentPhoto(operator, id, "tool.png", PNG);
    mod.removeEquipmentPhoto(operator, id);
    expect(mod.readEquipment(id)?.photo).toBeNull();
    expect(existsSync(storedFile(photo.relativePath))).toBe(false);
  });

  it("cascades the photo row on delete and removes the file", () => {
    const id = mod.createEquipment(operator, draft());
    const photo = mod.storeEquipmentPhoto(operator, id, "tool.png", PNG);

    mod.deleteEquipment(admin, id);

    expect(mod.readEquipment(id)).toBeNull();
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_photos").get()).toEqual({ n: 0 });
    expect(existsSync(storedFile(photo.relativePath))).toBe(false);
    expectRefusal(() => mod.deleteEquipment(admin, id), "not_found");
  });
});

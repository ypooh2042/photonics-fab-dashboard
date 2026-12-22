import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import type { EquipmentId } from "./equipment";
import type { EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

type Modules = typeof import("./equipment") & typeof import("./equipment-manuals");

const PDF = Buffer.from("%PDF-1.7 a few bytes");
const MIB = 1024 * 1024;

let fixture: MigratedDb;
let mod: Modules;
let operator: EquipmentEditorCaller;

function pdfOf(byteLength: number): Buffer {
  const bytes = Buffer.alloc(byteLength);
  bytes.write("%PDF-1.7");
  return bytes;
}

function addMachine(name = "RIE 1"): EquipmentId {
  return mod.createEquipment(operator, {
    group: "etch",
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

function storedFiles(): readonly string[] {
  const root = path.join(fixture.dataRoot, "equipment");
  return existsSync(root) ? readdirSync(root) : [];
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

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = { ...(await import("./equipment")), ...(await import("./equipment-manuals")) };
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('operator_one', 'Operator One', 'operator_one@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  operator = { userId } as unknown as EquipmentEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("storing a machine's manual", () => {
  it("keeps the bytes and the uploaded name, and the machine reads back with its size", () => {
    const id = addMachine();
    const stored = mod.storeEquipmentManual(operator, id, "  식각 장비 사용법.pdf ", PDF);

    expect(readFileSync(mod.equipmentManualAbsolutePath(stored))).toEqual(PDF);
    expect(mod.findEquipmentManual(id)?.originalFilename).toBe("식각 장비 사용법.pdf");
    expect(mod.readEquipment(id)?.manual).toEqual({
      byteSize: PDF.byteLength,
      filename: "식각 장비 사용법.pdf",
    });
  });

  it("never lets the uploaded name reach the path", () => {
    mod.storeEquipmentManual(operator, addMachine(), "../../escape.pdf", PDF);
    expect(storedFiles()).toEqual([expect.stringMatching(/^m\d+-[0-9a-f]{16}\.pdf$/)]);
  });

  it("bounds a very long name and leaves it a .pdf", () => {
    const id = addMachine();
    mod.storeEquipmentManual(operator, id, `${"가".repeat(400)}.pdf`, PDF);
    const name = mod.findEquipmentManual(id)!.originalFilename;
    expect(name).toHaveLength(255);
    expect(name.endsWith("가.pdf")).toBe(true);
  });

  it.each([
    ["a name that is not .pdf", "manual.docx", PDF],
    ["a .pdf name over other bytes", "manual.pdf", Buffer.from("PK not a pdf")],
    ["an empty file", "manual.pdf", Buffer.alloc(0)],
  ])("refuses %s and writes nothing", (_what, filename, bytes) => {
    const id = addMachine();
    expectRefusal(() => mod.storeEquipmentManual(operator, id, filename, bytes), "equipment_manual_unreadable");
    expect(mod.readEquipment(id)?.manual).toBeNull();
    expect(storedFiles()).toEqual([]);
  });

  it("takes 64 MiB and refuses one byte more", () => {
    const id = addMachine();
    mod.storeEquipmentManual(operator, id, "manual.pdf", pdfOf(64 * MIB));
    expectRefusal(
      () => mod.storeEquipmentManual(operator, id, "manual.pdf", pdfOf(64 * MIB + 1)),
      "equipment_manual_too_large",
    );
    expect(mod.readEquipment(id)?.manual?.byteSize).toBe(64 * MIB);
  });

  it("refuses a machine that does not exist before writing a byte", () => {
    expectRefusal(() => mod.storeEquipmentManual(operator, 999 as EquipmentId, "manual.pdf", PDF), "not_found");
    expect(storedFiles()).toEqual([]);
  });
});

describe("replacing and removing it", () => {
  it("replaces the manual and leaves only the new file", () => {
    const id = addMachine();
    mod.storeEquipmentManual(operator, id, "old.pdf", PDF);
    const next = Buffer.from("%PDF-1.7 the next edition");
    const stored = mod.storeEquipmentManual(operator, id, "new.pdf", next);

    expect(mod.readEquipment(id)?.manual).toEqual({ byteSize: next.byteLength, filename: "new.pdf" });
    expect(readFileSync(mod.equipmentManualAbsolutePath(stored))).toEqual(next);
    expect(storedFiles()).toHaveLength(1);
  });

  it("keeps the file when the same bytes arrive under another name", () => {
    const id = addMachine();
    mod.storeEquipmentManual(operator, id, "old.pdf", PDF);
    const stored = mod.storeEquipmentManual(operator, id, "new.pdf", PDF);
    expect(stored.originalFilename).toBe("new.pdf");
    expect(readFileSync(mod.equipmentManualAbsolutePath(stored))).toEqual(PDF);
  });

  it("removes the row and the file, and a second removal has nothing to do", () => {
    const id = addMachine();
    mod.storeEquipmentManual(operator, id, "manual.pdf", PDF);
    mod.removeEquipmentManual(operator, id);
    mod.removeEquipmentManual(operator, id);
    expect(mod.readEquipment(id)?.manual).toBeNull();
    expect(storedFiles()).toEqual([]);
  });

  it("goes with a deleted machine, file included, and leaves another machine's alone", () => {
    const gone = addMachine("RIE 1");
    const kept = addMachine("RIE 2");
    mod.storeEquipmentManual(operator, gone, "manual.pdf", PDF);
    const other = mod.storeEquipmentManual(operator, kept, "manual.pdf", PDF);

    mod.deleteEquipment(operator, gone);

    expect(mod.findEquipmentManual(gone)).toBeNull();
    expect(storedFiles()).toEqual([path.basename(mod.equipmentManualAbsolutePath(other))]);
  });
});

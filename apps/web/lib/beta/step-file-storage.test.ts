import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * What a dicing request sheet costs its owner, against a real migrated database
 * and a real temporary data directory.
 *
 * F4: /account printed a 3.00 GiB allowance and these bytes were outside
 * it, so the measurement that found the defect was that the figure did not move
 * across an upload. Every case here reads the figure on both sides of a write
 * and reads the directory beside it, because the allowance and the disk are the
 * two things an upload can disagree about.
 */

type Modules = {
  storeStepRequestDocument: typeof import("./step-files").storeStepRequestDocument;
  removeStepRequestDocument: typeof import("./step-files").removeStepRequestDocument;
  getStorageUsage: typeof import("./storage").getStorageUsage;
};

let fixture: MigratedDb;
let mod: Modules;

function pdf(bytes: number): Buffer {
  const header = Buffer.from("%PDF-1.7\n", "latin1");
  return Buffer.concat([header, Buffer.alloc(bytes - header.byteLength, 0x20)]);
}

function insertOwner(username: string, quotaBytes: number): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', ?)`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`, quotaBytes).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `Designer ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

function insertDicingStep(caller: ActiveCaller, name: string): number {
  const chip = Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)")
      .run(caller.userId, name).lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
         VALUES (?, 1, 'dicing', '{}')`,
      )
      .run(chip).lastInsertRowid,
  );
}

function storedSheets(): string[] {
  const dir = path.join(fixture.dataRoot, "step-requests");
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}

function rowsOf(caller: ActiveCaller): { byte_size: number; owner_user_id: number }[] {
  return fixture.db
    .prepare("SELECT byte_size, owner_user_id FROM step_files WHERE owner_user_id = ? ORDER BY id")
    .all(caller.userId) as { byte_size: number; owner_user_id: number }[];
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const stepFiles = await import("./step-files");
  const storage = await import("./storage");
  mod = {
    storeStepRequestDocument: stepFiles.storeStepRequestDocument,
    removeStepRequestDocument: stepFiles.removeStepRequestDocument,
    getStorageUsage: storage.getStorageUsage,
  };
});

afterEach(() => {
  delete process.env.DB_PATH;
  fixture.close();
});

describe("a dicing request sheet against the allowance", () => {
  it("moves the figure on /account by its own byte count", () => {
    const designer = insertOwner("designer_one", 1_000_000);
    const step = insertDicingStep(designer, "chip one");
    expect(mod.getStorageUsage(designer)).toMatchObject({ usedBytes: 0, layoutCount: 0 });

    mod.storeStepRequestDocument(designer, step as never, "request.pdf", pdf(4096));

    expect(mod.getStorageUsage(designer)).toMatchObject({ usedBytes: 4096, quotaBytes: 1_000_000 });
    expect(rowsOf(designer)).toEqual([{ byte_size: 4096, owner_user_id: designer.userId }]);
    expect(storedSheets()).toHaveLength(1);
    expect(storedSheets()[0]).toMatch(new RegExp(`^s${step}-[0-9a-f]{16}\\.pdf$`));
  });

  it("leaves the layout count alone, because a sheet is not a layout", () => {
    const designer = insertOwner("designer_one", 1_000_000);
    const step = insertDicingStep(designer, "chip one");

    mod.storeStepRequestDocument(designer, step as never, "request.pdf", pdf(4096));

    expect(mod.getStorageUsage(designer).layoutCount).toBe(0);
  });

  it("charges only the difference when one sheet replaces another", () => {
    const designer = insertOwner("designer_one", 1_000_000);
    const step = insertDicingStep(designer, "chip one");
    mod.storeStepRequestDocument(designer, step as never, "first.pdf", pdf(8192));

    mod.storeStepRequestDocument(designer, step as never, "second.pdf", pdf(2048));

    expect(mod.getStorageUsage(designer).usedBytes).toBe(2048);
    expect(storedSheets()).toHaveLength(1);
  });

  it("takes a replacement that fills the allowance exactly, because it does not grow it", () => {
    const designer = insertOwner("designer_one", 4096);
    const step = insertDicingStep(designer, "chip one");
    mod.storeStepRequestDocument(designer, step as never, "first.pdf", pdf(4096));
    expect(mod.getStorageUsage(designer).usedBytes).toBe(4096);

    mod.storeStepRequestDocument(designer, step as never, "second.pdf", pdf(4096));

    expect(mod.getStorageUsage(designer).usedBytes).toBe(4096);
  });

  it("refuses an upload past the allowance and leaves no row and no file", () => {
    const designer = insertOwner("designer_one", 5000);
    const first = insertDicingStep(designer, "chip one");
    const second = insertDicingStep(designer, "chip two");
    mod.storeStepRequestDocument(designer, first as never, "first.pdf", pdf(4096));

    expect(() =>
      mod.storeStepRequestDocument(designer, second as never, "second.pdf", pdf(4096)),
    ).toThrow(/quota_exceeded/);

    expect(mod.getStorageUsage(designer).usedBytes).toBe(4096);
    expect(rowsOf(designer)).toHaveLength(1);
    expect(storedSheets()).toHaveLength(1);
  });

  it("gives the allowance back when the sheet is taken off the step", () => {
    const designer = insertOwner("designer_one", 1_000_000);
    const step = insertDicingStep(designer, "chip one");
    mod.storeStepRequestDocument(designer, step as never, "request.pdf", pdf(4096));

    mod.removeStepRequestDocument(designer, step as never);

    expect(mod.getStorageUsage(designer).usedBytes).toBe(0);
    expect(rowsOf(designer)).toEqual([]);
    expect(storedSheets()).toEqual([]);
  });

  it("charges the sheet to the chip's owner and nobody else", () => {
    const designer = insertOwner("designer_one", 1_000_000);
    const bystander = insertOwner("designer_two", 1_000_000);
    const step = insertDicingStep(designer, "chip one");

    mod.storeStepRequestDocument(designer, step as never, "request.pdf", pdf(4096));

    expect(mod.getStorageUsage(bystander).usedBytes).toBe(0);
  });
});

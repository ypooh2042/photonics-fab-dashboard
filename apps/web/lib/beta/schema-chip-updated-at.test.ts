import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0070: when a flow was last modified, as a column every flow command stamps.
 *
 * `datetime('now')` has one-second resolution, so each case first pushes the
 * stamp into the past by hand and then reads whether the command moved it.
 */

const LONG_AGO = "2020-01-01 00:00:00";

function insertPerson(db: MigratedDb["db"], username: string): ActiveCaller {
  const id = Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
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
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

describe("0070 over a database at 0069", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("gives every existing chip the latest of its creation, its newest step and its newest tick", async () => {
    partial = await createDbAtVersion(69);
    const owner = insertPerson(partial.db, "designer_one").userId;
    const chip = partial.db.prepare("INSERT INTO chips (owner_user_id, name, created_at) VALUES (?, ?, ?)");
    const step = partial.db.prepare(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, created_at, completed_at)
       VALUES (?, ?, 'etch', '{}', ?, ?)`,
    );
    const bare = Number(chip.run(owner, "no steps", "2026-03-01 09:00:00").lastInsertRowid);
    const laidOut = Number(chip.run(owner, "laid out", "2026-03-01 09:00:00").lastInsertRowid);
    step.run(laidOut, 1, "2026-03-04 11:00:00", null);
    step.run(laidOut, 2, "2026-03-02 11:00:00", null);
    const ticked = Number(chip.run(owner, "ticked", "2026-03-01 09:00:00").lastInsertRowid);
    step.run(ticked, 1, "2026-03-02 09:00:00", "2026-03-09 18:30:00");
    step.run(ticked, 2, "2026-03-02 09:00:00", null);

    await partial.applyRest();

    expect(partial.db.prepare("SELECT id, updated_at FROM chips ORDER BY id").all()).toEqual([
      { id: bare, updated_at: "2026-03-01 09:00:00" },
      { id: laidOut, updated_at: "2026-03-04 11:00:00" },
      { id: ticked, updated_at: "2026-03-09 18:30:00" },
    ]);
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});

describe("chips.updated_at", () => {
  let fixture: MigratedDb;

  beforeEach(async () => {
    fixture = await createMigratedDb();
  });

  afterEach(() => {
    fixture.close();
  });

  it("starts at the chip's own creation when an insert names none", () => {
    const owner = insertPerson(fixture.db, "designer_one").userId;
    const id = Number(
      fixture.db
        .prepare("INSERT INTO chips (owner_user_id, name, created_at) VALUES (?, 'run A3', '2026-03-01 09:00:00')")
        .run(owner).lastInsertRowid,
    );
    expect(fixture.db.prepare("SELECT updated_at FROM chips WHERE id = ?").get(id)).toEqual({
      updated_at: "2026-03-01 09:00:00",
    });
  });

  it("refuses a stamp that is not a lab timestamp", () => {
    const owner = insertPerson(fixture.db, "designer_one").userId;
    expect(() =>
      fixture.db
        .prepare("INSERT INTO chips (owner_user_id, name, updated_at) VALUES (?, 'run A3', '2026-03-01T09:00')")
        .run(owner),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("a flow command moves the flow's updated_at", () => {
  let fixture: MigratedDb;
  let mod: {
    flowCommandSchema: typeof import("./flows").flowCommandSchema;
    runFlowCommand: typeof import("./flows").runFlowCommand;
    listChips: typeof import("./flows").listChips;
  };
  let designer: ActiveCaller;

  beforeEach(async () => {
    fixture = await createMigratedDb();
    process.env.DB_PATH = fixture.dbPath;
    vi.resetModules();
    const flows = await import("./flows");
    mod = { flowCommandSchema: flows.flowCommandSchema, runFlowCommand: flows.runFlowCommand, listChips: flows.listChips };
    designer = insertPerson(fixture.db, "designer_one");
  });

  afterEach(() => {
    fixture.close();
    delete process.env.DB_PATH;
  });

  function run(wire: unknown) {
    return mod.runFlowCommand(designer, mod.flowCommandSchema.parse(wire));
  }

  function newChip(name: string): number {
    return run({
      type: "create_chip",
      name,
      layoutId: null,
      ebeamMode: "self_run",
      substrate: { kind: "typed", text: "SiN300" },
    }).chip.id;
  }

  function updatedAt(chipId: number): string {
    return (fixture.db.prepare("SELECT updated_at FROM chips WHERE id = ?").get(chipId) as { updated_at: string })
      .updated_at;
  }

  function age(chipId: number): void {
    fixture.db.prepare("UPDATE chips SET updated_at = ? WHERE id = ?").run(LONG_AGO, chipId);
  }

  function firstStep(chipId: number): number {
    return (fixture.db.prepare("SELECT id FROM flow_steps WHERE chip_id = ? ORDER BY position").get(chipId) as {
      id: number;
    }).id;
  }

  it("is set on a new chip and on a copy", () => {
    const chip = newChip("run A3");
    expect(updatedAt(chip)).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    age(chip);
    const copy = run({ type: "duplicate_chip", chipId: chip, name: "run A3 복제", layoutId: null }).chip.id;
    expect(updatedAt(copy) > LONG_AGO).toBe(true);
    expect(updatedAt(chip)).toBe(LONG_AGO);
  });

  it.each([
    ["a rename", (chip: number) => ({ type: "rename_chip", chipId: chip, name: "run A4" })],
    ["a tag change", (chip: number) => ({ type: "set_chip_tags", chipId: chip, tags: ["taper"] })],
    ["a tick", (chip: number) => ({ type: "set_flow_progress", chipId: chip, doneThrough: 1 })],
    ["a new step", (chip: number) => ({ type: "add_step", chipId: chip, stepType: "etch", atPosition: 2 })],
  ])("moves on %s", (_label, wire) => {
    const chip = newChip("run A3");
    run({ type: "add_step", chipId: chip, stepType: "cleaning", atPosition: 1 });
    age(chip);
    run(wire(chip));
    expect(updatedAt(chip) > LONG_AGO).toBe(true);
  });

  it("moves on a parameter edited in place, which writes no other timestamp", () => {
    const chip = newChip("run A3");
    run({ type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 });
    age(chip);
    run({
      type: "set_step",
      stepId: firstStep(chip),
      plannedParams: { durationS: 170 },
      plannedMaterials: {},
      note: "",
    });
    expect(updatedAt(chip) > LONG_AGO).toBe(true);
    expect(mod.listChips(designer)[0].updatedAt).toBe(updatedAt(chip));
  });

  it("moves only the flow the command was about", () => {
    const edited = newChip("edited");
    const left = newChip("left alone");
    age(edited);
    age(left);
    run({ type: "rename_chip", chipId: edited, name: "edited again" });
    expect(updatedAt(left)).toBe(LONG_AGO);
  });

  it("does not stamp a refused command", () => {
    const chip = newChip("run A3");
    age(chip);
    expect(() => run({ type: "delete_chip", chipId: chip, confirmName: "not its name" })).toThrow();
    expect(updatedAt(chip)).toBe(LONG_AGO);
  });

  it("deletes a flow without error", () => {
    const chip = newChip("run A3");
    run({ type: "delete_chip", chipId: chip, confirmName: "run A3" });
    expect(fixture.db.prepare("SELECT count(*) AS n FROM chips").get()).toEqual({ n: 0 });
  });
});

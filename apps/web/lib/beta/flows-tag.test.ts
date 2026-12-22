import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The tags through the route's own path, flowCommandSchema then runFlowCommand,
 * against a migrated database, for the reason flows.test.ts gives.
 */

type Flows = typeof import("./flows");

let fixture: MigratedDb;
let flows: Flows;

function insertPerson(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return { userId: id, username, status: "active", office: "none" } as unknown as ActiveCaller;
}

function run(caller: ActiveCaller, wire: unknown) {
  return flows.runFlowCommand(caller, flows.flowCommandSchema.parse(wire));
}

function newChip(caller: ActiveCaller, name: string) {
  return run(caller, {
    type: "create_chip",
    name,
    layoutId: null,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip;
}

function storedTags(chipId: number): string[] {
  return (
    fixture.db.prepare("SELECT tag FROM chip_tags WHERE chip_id = ? ORDER BY id").all(chipId) as { tag: string }[]
  ).map((row) => row.tag);
}

function setTags(caller: ActiveCaller, chipId: number, tags: readonly string[]) {
  return run(caller, { type: "set_chip_tags", chipId, tags }).chip;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  flows = await import("./flows");
});

afterEach(() => {
  fixture.close();
});

describe("tagging a flow", () => {
  it("replaces the whole list, in the order given, and an empty list clears it", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");

    expect(setTags(designer, chip.id, ["  Ring Bus ", "grating"]).tags).toEqual(["Ring Bus", "grating"]);
    expect(storedTags(chip.id)).toEqual(["Ring Bus", "grating"]);

    expect(setTags(designer, chip.id, ["grating", "taper"]).tags).toEqual(["grating", "taper"]);
    expect(storedTags(chip.id)).toEqual(["grating", "taper"]);

    expect(setTags(designer, chip.id, []).tags).toEqual([]);
    expect(storedTags(chip.id)).toEqual([]);
  });

  it("is idempotent: the same list twice stores the same rows", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["grating", "taper"]);
    setTags(designer, chip.id, ["grating", "taper"]);
    expect(storedTags(chip.id)).toEqual(["grating", "taper"]);
  });

  it("collapses duplicates ignoring case and stores a typed tag under the owner's spelling", () => {
    const designer = insertPerson("designer_one");
    const first = newChip(designer, "run A3");
    const third = newChip(designer, "run A5");
    setTags(designer, first.id, ["Ring Bus"]);

    setTags(designer, third.id, ["ring bus", "taper", "TAPER"]);

    expect(storedTags(third.id)).toEqual(["Ring Bus", "taper"]);
  });

  it("does not reuse another account's spelling", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    setTags(designer, newChip(designer, "run A3").id, ["Ring Bus"]);
    const theirs = newChip(other, "run B1");

    setTags(other, theirs.id, ["ring bus"]);

    expect(storedTags(theirs.id)).toEqual(["ring bus"]);
  });

  it("lets the only flow carrying a tag correct its case", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["ring bus"]);

    setTags(designer, chip.id, ["Ring Bus"]);

    expect(storedTags(chip.id)).toEqual(["Ring Bus"]);
  });

  it("answers not_found on somebody else's flow, and writes nothing to it", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["grating"]);

    expect(() => setTags(other, chip.id, ["mine now"])).toThrow(expect.objectContaining({ code: "not_found" }));
    expect(storedTags(chip.id)).toEqual(["grating"]);
  });

  it("refuses a tag over 40 characters, or a list over the cap, and keeps the list there", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["grating"]);

    expect(() => setTags(designer, chip.id, ["taper", "a".repeat(41)])).toThrow(
      expect.objectContaining({ code: "invalid_input" }),
    );
    const tooMany = Array.from({ length: 11 }, (_, at) => `t${at}`);
    expect(() => setTags(designer, chip.id, tooMany)).toThrow(expect.objectContaining({ code: "invalid_input" }));
    expect(storedTags(chip.id)).toEqual(["grating"]);
  });

  it("is carried whole by a duplicate, which is the same process laid out again", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["grating", "Ring Bus"]);

    const copy = run(designer, { type: "duplicate_chip", chipId: chip.id, name: "run A3 copy", layoutId: null }).chip;

    expect(copy.tags).toEqual(["grating", "Ring Bus"]);
    expect(storedTags(copy.id)).toEqual(["grating", "Ring Bus"]);
  });

  it("goes with the flow when the flow is deleted", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    setTags(designer, chip.id, ["grating"]);

    run(designer, { type: "delete_chip", chipId: chip.id, confirmName: "run A3" });

    expect(storedTags(chip.id)).toEqual([]);
  });
});

describe("the owner's tags", () => {
  it("lists each of the caller's tags once, in locale order, and nobody else's", () => {
    const designer = insertPerson("designer_one");
    const other = insertPerson("designer_two");
    for (const [name, tags] of [
      ["run A3", ["Ring Bus", "taper"]],
      ["run A4", ["grating"]],
      ["run A5", ["Ring Bus"]],
      ["run A6", []],
    ] as const) {
      setTags(designer, newChip(designer, name).id, tags);
    }
    setTags(other, newChip(other, "run B1").id, ["mmi"]);

    expect(flows.listChipTags(designer)).toEqual(["grating", "Ring Bus", "taper"]);
  });

  it("reaches the listing and the flow page", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    newChip(designer, "run A4");
    setTags(designer, chip.id, ["taper", "grating"]);

    expect(flows.listChips(designer).map((row) => [row.name, row.tags])).toEqual([
      ["run A4", []],
      ["run A3", ["taper", "grating"]],
    ]);
    expect(flows.readChipFlow(designer, chip.id).chip.tags).toEqual(["taper", "grating"]);
  });

  it("no longer takes the one-tag command", () => {
    const designer = insertPerson("designer_one");
    const chip = newChip(designer, "run A3");
    expect(() => run(designer, { type: "set_chip_tag", chipId: chip.id, tag: "grating" })).toThrow();
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/** 0068 through SQL, so the table's rules hold without lib/beta in front of it. */

let fixture: MigratedDb;
let chipId: number;

function insertPerson(db: MigratedDb["db"], username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertChip(db: MigratedDb["db"], owner: number, name = "run A3"): number {
  return Number(db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)").run(owner, name).lastInsertRowid);
}

function addTag(tag: string, chip = chipId): void {
  fixture.db.prepare("INSERT INTO chip_tags (chip_id, tag) VALUES (?, ?)").run(chip, tag);
}

function tagsOf(chip = chipId): string[] {
  return (
    fixture.db.prepare("SELECT tag FROM chip_tags WHERE chip_id = ? ORDER BY id").all(chip) as { tag: string }[]
  ).map((row) => row.tag);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  chipId = insertChip(fixture.db, insertPerson(fixture.db, "designer_one"));
});

afterEach(() => {
  fixture.close();
});

describe("chip_tags", () => {
  it("holds several tags of 1 to 40 characters per chip, in insertion order", () => {
    addTag("Ring Bus");
    addTag("가".repeat(40));
    expect(tagsOf()).toEqual(["Ring Bus", "가".repeat(40)]);
  });

  it.each([
    ["empty", ""],
    ["41 characters", "a".repeat(41)],
    ["leading space", " Ring Bus"],
    ["trailing space", "Ring Bus "],
  ])("refuses %s", (_case, tag) => {
    expect(() => addTag(tag)).toThrow(/CHECK constraint failed/);
  });

  it("holds one tag once per chip, ignoring case, and the same tag on another chip", () => {
    addTag("Ring Bus");
    expect(() => addTag("ring bus")).toThrow(/UNIQUE constraint failed/);
    const other = insertChip(fixture.db, insertPerson(fixture.db, "designer_two"));
    addTag("Ring Bus", other);
    expect(tagsOf(other)).toEqual(["Ring Bus"]);
  });

  it("goes with its chip", () => {
    addTag("Ring Bus");
    fixture.db.prepare("DELETE FROM chips WHERE id = ?").run(chipId);
    expect(tagsOf()).toEqual([]);
  });

  it("is the only place a tag lives: chips has no tag column", () => {
    const columns = (fixture.db.prepare("PRAGMA table_info(chips)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).not.toContain("tag");
  });
});

describe("0068 over a database at 0067", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("makes every chip's one tag its first tag and leaves an untagged chip with none", async () => {
    partial = await createDbAtVersion(67);
    const owner = insertPerson(partial.db, "designer_two");
    const tagged = insertChip(partial.db, owner, "run A3");
    const untagged = insertChip(partial.db, owner, "run A4");
    partial.db.prepare("UPDATE chips SET tag = 'Ring Bus' WHERE id = ?").run(tagged);
    await partial.applyRest();

    expect(partial.db.prepare("SELECT chip_id, tag FROM chip_tags ORDER BY id").all()).toEqual([
      { chip_id: tagged, tag: "Ring Bus" },
    ]);
    expect(partial.db.prepare("SELECT id, name FROM chips ORDER BY id").all()).toEqual([
      { id: tagged, name: "run A3" },
      { id: untagged, name: "run A4" },
    ]);
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});

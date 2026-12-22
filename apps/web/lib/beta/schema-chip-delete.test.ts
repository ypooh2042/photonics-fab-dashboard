import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0015 deletes the archive off chips. It rewrites a table that is full on every
 * live database, so the second block runs it against one stopped at 0014 and
 * written to the old way, which is what every live database looks like to it.
 *
 * Everything here goes through SQL rather than lib/beta/flows.ts, for the reason
 * schema-flows.test.ts gives: a constraint exists to hold when a route forgets.
 */

let fresh: MigratedDb;
let old: PartialDb;

function insertOwner(db: MigratedDb["db"], username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertChip(db: MigratedDb["db"], owner: number, name: string): number {
  return Number(
    db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)").run(owner, name).lastInsertRowid,
  );
}

function insertStep(db: MigratedDb["db"], chip: number, position: number, stepType: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
         VALUES (?, ?, ?, '{}')`,
      )
      .run(chip, position, stepType).lastInsertRowid,
  );
}

function columnsOf(db: MigratedDb["db"], table: string): string[] {
  return (db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as { name: string }[]).map(
    (row) => row.name,
  );
}

beforeEach(async () => {
  fresh = await createMigratedDb();
  old = await createDbAtVersion(14);
});

afterEach(() => {
  fresh.close();
  old.close();
});

describe("the archive, after 0015", () => {
  it("is not a column a reader can find, so nothing can filter on it again", () => {
    expect(columnsOf(fresh.db, "chips")).not.toContain("archived_at");
  });

  it("leaves the owner's listing an index to read, on the two columns it now orders by", () => {
    const index = fresh.db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_chips_owner'")
      .get() as { sql: string } | undefined;

    expect(index?.sql).toContain("owner_user_id");
    expect(index?.sql).toContain("created_at");
    expect(index?.sql).not.toContain("archived_at");
  });

  /** A chip is deleted for real now, and 0007 wrote the cascade for exactly this path. */
  it("lets a chip take its steps with it", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const chip = insertChip(fresh.db, owner, "run A3");
    insertStep(fresh.db, chip, 1, "cleaning");
    insertStep(fresh.db, chip, 2, "etch");

    fresh.db.prepare("DELETE FROM chips WHERE id = ?").run(chip);

    expect(
      (fresh.db.prepare("SELECT COUNT(*) AS n FROM flow_steps").get() as { n: number }).n,
    ).toBe(0);
  });
});

describe("a database that was in use before 0015", () => {
  it("keeps every chip and every step through the rewrite, archived ones included", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const kept = insertChip(old.db, owner, "run A3");
    const wasArchived = insertChip(old.db, owner, "run A2");
    old.db.prepare("UPDATE chips SET archived_at = '2026-10-01 01:00:00' WHERE id = ?").run(wasArchived);
    insertStep(old.db, kept, 1, "cleaning");
    insertStep(old.db, wasArchived, 1, "etch");

    await old.applyRest();

    expect(
      old.db.prepare("SELECT id, name FROM chips ORDER BY id").all(),
    ).toEqual([
      { id: kept, name: "run A3" },
      { id: wasArchived, name: "run A2" },
    ]);
    expect(
      old.db.prepare("SELECT chip_id, step_type FROM flow_steps ORDER BY chip_id").all(),
    ).toEqual([
      { chip_id: kept, step_type: "cleaning" },
      { chip_id: wasArchived, step_type: "etch" },
    ]);
    expect(columnsOf(old.db, "chips")).not.toContain("archived_at");
  });

  /**
   * The rewrite is a DROP COLUMN, which is the cheap half of SQLite's 12-step
   * procedure and has one thing the full rebuild does not: it leaves the child
   * table's references alone rather than re-pointing them. This is the check
   * that they still point at a chip.
   */
  it("still cascades a delete from the rewritten table", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const chip = insertChip(old.db, owner, "run A3");
    insertStep(old.db, chip, 1, "cleaning");

    await old.applyRest();
    old.db.prepare("DELETE FROM chips WHERE id = ?").run(chip);

    expect((old.db.prepare("SELECT COUNT(*) AS n FROM flow_steps").get() as { n: number }).n).toBe(0);
  });
});

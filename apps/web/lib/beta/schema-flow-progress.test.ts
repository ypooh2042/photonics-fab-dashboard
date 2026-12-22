import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0016 puts the designer's own progress on the step. It adds a column to a
 * table that is full on every live database, so the second block runs it
 * against one stopped at 0015 and written to the old way.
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

beforeEach(async () => {
  fresh = await createMigratedDb();
  old = await createDbAtVersion(15);
});

afterEach(() => {
  fresh.close();
  old.close();
});

describe("a step's progress", () => {
  it("starts unmarked, because nothing infers that a step is done", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const chip = insertChip(fresh.db, owner, "run A3");
    const step = insertStep(fresh.db, chip, 1, "cleaning");

    expect(fresh.db.prepare("SELECT completed_at FROM flow_steps WHERE id = ?").get(step)).toEqual({
      completed_at: null,
    });
  });

  it("refuses a value that is only the shape of a date, so a reader cannot be handed one", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const chip = insertChip(fresh.db, owner, "run A3");
    const step = insertStep(fresh.db, chip, 1, "cleaning");

    for (const value of ["9999-99-99 99:99:99", "2026-11-19", "not a date", "2026-11-19T01:00:00Z"]) {
      expect(() =>
        fresh.db.prepare("UPDATE flow_steps SET completed_at = ? WHERE id = ?").run(value, step),
      ).toThrow(/CHECK constraint failed/);
    }

    expect(() =>
      fresh.db.prepare("UPDATE flow_steps SET completed_at = ? WHERE id = ?").run("2026-11-19 01:00:00", step),
    ).not.toThrow();
  });

  it("goes with the chip, because a mark is one line of one chip's record", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const chip = insertChip(fresh.db, owner, "run A3");
    const step = insertStep(fresh.db, chip, 1, "cleaning");
    fresh.db.prepare("UPDATE flow_steps SET completed_at = '2026-11-19 01:00:00' WHERE id = ?").run(step);

    fresh.db.prepare("DELETE FROM chips WHERE id = ?").run(chip);

    expect((fresh.db.prepare("SELECT COUNT(*) AS n FROM flow_steps").get() as { n: number }).n).toBe(0);
  });
});

describe("a database that was in use before 0016", () => {
  it("keeps every step and reads them all back unmarked, which is where a flow starts", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const chip = insertChip(old.db, owner, "run A3");
    insertStep(old.db, chip, 1, "cleaning");
    insertStep(old.db, chip, 2, "etch");

    await old.applyRest();

    expect(
      old.db.prepare("SELECT position, step_type, completed_at FROM flow_steps ORDER BY position").all(),
    ).toEqual([
      { position: 1, step_type: "cleaning", completed_at: null },
      { position: 2, step_type: "etch", completed_at: null },
    ]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0039 against chips somebody has already been running.
 *
 * The file adds a column to the one table every flow hangs off, so what has to
 * be shown is that the chips already stored keep their bytes and read back NULL
 * in the new column. 0024 makes the same claim about slots in prose; this is it
 * as an assertion, because a reader cannot tell a column SQLite defaulted to
 * NULL from one a migration filled in by looking at the file.
 *
 * The fixture stops at 38 and writes the chips the old way, flow progress
 * included, so the rows under test are rows that existed before the column did.
 */

let fixture: PartialDb;

function insertDesigner(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertChip(owner: number, name: string, mode = "self_run"): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, ?, ?)")
      .run(owner, name, mode).lastInsertRowid,
  );
}

function chips(): { name: string; mode: string; completed: string | null }[] {
  return (
    fixture.db
      .prepare("SELECT name, ebeam_mode, completed_at FROM chips ORDER BY id")
      .all() as { name: string; ebeam_mode: string; completed_at: string | null }[]
  ).map((row) => ({ name: row.name, mode: row.ebeam_mode, completed: row.completed_at }));
}

beforeEach(async () => {
  fixture = await createDbAtVersion(38);
});

afterEach(() => {
  fixture.close();
});

describe("0039 against the chips already there", () => {
  it("keeps every chip, and none of them arrives closed", async () => {
    const designer = insertDesigner("designer_one");
    insertChip(designer, "첫 번째 플로우");
    insertChip(designer, "두 번째 플로우", "commissioned");

    await fixture.applyRest();

    expect(chips()).toEqual([
      { name: "첫 번째 플로우", mode: "self_run", completed: null },
      { name: "두 번째 플로우", mode: "commissioned", completed: null },
    ]);
  });

  /**
   * A chip whose every step was already stamped, which is the state the new
   * column is about. The migration must not read it as closed: the stamps are
   * 0016's fact and this column is the designer's answer to a question nobody
   * had asked them yet.
   */
  it("leaves a flow whose spine was already full open", async () => {
    const designer = insertDesigner("designer_one");
    const chipId = insertChip(designer, "다 채운 플로우");
    for (const position of [1, 2, 3]) {
      fixture.db
        .prepare(
          `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, completed_at)
           VALUES (?, ?, 'cleaning', '{}', '2026-01-0${position} 09:00:00')`,
        )
        .run(chipId, position);
    }

    await fixture.applyRest();

    expect(chips()).toEqual([{ name: "다 채운 플로우", mode: "self_run", completed: null }]);
    expect(
      fixture.db
        .prepare("SELECT completed_at FROM flow_steps WHERE chip_id = ? ORDER BY position")
        .all(chipId),
    ).toEqual([
      { completed_at: "2026-01-01 09:00:00" },
      { completed_at: "2026-01-02 09:00:00" },
      { completed_at: "2026-01-03 09:00:00" },
    ]);
  });

  it("refuses a stamp that is only the shape of a date", async () => {
    const designer = insertDesigner("designer_one");
    const chipId = insertChip(designer, "플로우");
    await fixture.applyRest();

    expect(() =>
      fixture.db.prepare("UPDATE chips SET completed_at = '9999-99-99 99:99:99' WHERE id = ?").run(chipId),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      fixture.db.prepare("UPDATE chips SET completed_at = '2026-01-02 03:04:05' WHERE id = ?").run(chipId),
    ).not.toThrow();
  });

  it("leaves no foreign key violation behind, which the runner also checks", async () => {
    const designer = insertDesigner("designer_one");
    insertChip(designer, "플로우");

    await fixture.applyRest();

    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });
});

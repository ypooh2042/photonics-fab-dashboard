import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0047 puts the dicing request sheets inside the per-account allowance. It
 * rebuilds a table and fills a NOT NULL column that no row on any existing
 * database has, so the second block runs it against one stopped at 0046 and
 * written to the old way, which is what a live database looks like to it.
 *
 * Everything here goes through SQL rather than lib/beta/step-files.ts, for the
 * reason schema-flows.test.ts gives: a constraint exists to hold when a route
 * forgets.
 */

let fresh: MigratedDb;
let old: PartialDb;

type Db = MigratedDb["db"];

function insertOwner(db: Db, username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertStep(db: Db, owner: number, name: string): number {
  const chip = Number(
    db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)").run(owner, name).lastInsertRowid,
  );
  return Number(
    db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
         VALUES (?, 1, 'dicing', '{}')`,
      )
      .run(chip).lastInsertRowid,
  );
}

/** The columns 0020 had. `uploadedBy` is separate so a test can make it differ from the chip's owner. */
function insertOldSheet(db: Db, step: number, uploadedBy: number, byteSize: number): void {
  db.prepare(
    `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                             original_filename, uploaded_by_user_id)
     VALUES (?, ?, ?, ?, 'application/pdf', 'request.pdf', ?)`,
  ).run(step, `s${step}-0123456789abcdef.pdf`, byteSize, "a".repeat(64), uploadedBy);
}

function columnsOf(db: Db, table: string): string[] {
  return (db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as { name: string }[]).map(
    (row) => row.name,
  );
}

beforeEach(async () => {
  fresh = await createMigratedDb();
  old = await createDbAtVersion(46);
});

afterEach(() => {
  fresh.close();
  old.close();
});

describe("what step_files holds after 0047", () => {
  it("carries the three columns the usage query reads", () => {
    expect(columnsOf(fresh.db, "step_files")).toEqual(
      expect.arrayContaining(["owner_user_id", "byte_size", "deleted_at"]),
    );
  });

  it("refuses a sheet with no owner, which is the hole F4 was", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const step = insertStep(fresh.db, owner, "chip one");

    expect(() =>
      fresh.db
        .prepare(
          `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                                   original_filename, uploaded_by_user_id)
           VALUES (?, 's1-0123456789abcdef.pdf', 1024, ?, 'application/pdf', 'request.pdf', ?)`,
        )
        .run(step, "a".repeat(64), owner),
    ).toThrow(/NOT NULL constraint failed: step_files.owner_user_id/);
  });

  it("keeps one sheet per step, which is the rule 0020 wrote and the rebuild had to carry", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const step = insertStep(fresh.db, owner, "chip one");
    const insert = fresh.db.prepare(
      `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                               original_filename, owner_user_id, uploaded_by_user_id)
       VALUES (?, ?, 1024, ?, 'application/pdf', 'request.pdf', ?, ?)`,
    );
    insert.run(step, "first.pdf", "a".repeat(64), owner, owner);

    expect(() => insert.run(step, "second.pdf", "b".repeat(64), owner, owner)).toThrow(/UNIQUE/);
  });

  it("still takes the sheet away with its step, which is 0020's cascade", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const step = insertStep(fresh.db, owner, "chip one");
    fresh.db
      .prepare(
        `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                                 original_filename, owner_user_id, uploaded_by_user_id)
         VALUES (?, 'sheet.pdf', 1024, ?, 'application/pdf', 'request.pdf', ?, ?)`,
      )
      .run(step, "a".repeat(64), owner, owner);

    fresh.db.prepare("DELETE FROM flow_steps WHERE id = ?").run(step);

    expect(
      (fresh.db.prepare("SELECT COUNT(*) AS n FROM step_files").get() as { n: number }).n,
    ).toBe(0);
  });

  it("gives the usage SUM an index to read, as 0001 gave layout_files", () => {
    const index = fresh.db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_step_files_owner'")
      .get() as { sql: string } | undefined;

    expect(index?.sql).toContain("owner_user_id");
    expect(index?.sql).toContain("deleted_at");
  });
});

describe("0047 against a database that already holds sheets", () => {
  it("charges each one to the owner of the chip its step is on, not to whoever uploaded it", async () => {
    const designer = insertOwner(old.db, "designer_one");
    const other = insertOwner(old.db, "designer_two");
    const mine = insertStep(old.db, designer, "chip one");
    const theirs = insertStep(old.db, other, "chip two");
    // The uploader is the same person on both rows on purpose: it is the column
    // 0020 already had, and a backfill reading it would have charged both sheets
    // to one allowance.
    insertOldSheet(old.db, mine, designer, 4096);
    insertOldSheet(old.db, theirs, designer, 2048);

    await old.applyRest();

    expect(
      old.db
        .prepare("SELECT flow_step_id, owner_user_id, byte_size, deleted_at FROM step_files ORDER BY id")
        .all(),
    ).toEqual([
      { flow_step_id: mine, owner_user_id: designer, byte_size: 4096, deleted_at: null },
      { flow_step_id: theirs, owner_user_id: other, byte_size: 2048, deleted_at: null },
    ]);
  });

  it("keeps every other column of a row it rewrites", async () => {
    const designer = insertOwner(old.db, "designer_one");
    const step = insertStep(old.db, designer, "chip one");
    insertOldSheet(old.db, step, designer, 1234);
    const before = old.db.prepare("SELECT * FROM step_files").get();

    await old.applyRest();

    expect(old.db.prepare("SELECT * FROM step_files").get()).toEqual({
      ...(before as object),
      owner_user_id: designer,
      deleted_at: null,
    });
  });

  it("rolls the whole file back rather than silently dropping a sheet whose step is gone", async () => {
    const designer = insertOwner(old.db, "designer_one");
    const step = insertStep(old.db, designer, "chip one");
    insertOldSheet(old.db, step, designer, 4096);
    // The one state the backfill cannot answer for, reachable only with the
    // foreign key off. An INNER JOIN would have dropped this row and lost its
    // bytes without a word.
    old.db.pragma("foreign_keys = OFF");
    old.db.prepare("DELETE FROM flow_steps WHERE id = ?").run(step);

    await expect(old.applyRest()).rejects.toThrow(/NOT NULL constraint failed/);

    expect(columnsOf(old.db, "step_files")).not.toContain("owner_user_id");
    expect((old.db.prepare("SELECT COUNT(*) AS n FROM step_files").get() as { n: number }).n).toBe(1);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OWNED_BYTE_TABLES } from "./storage";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Storage usage is derived from OWNED_BYTE_TABLES on every read. Nothing in the
 * type system stops a later unit from adding a table of user-owned bytes and
 * forgetting to extend that list, and the cost would be a quota that silently
 * undercounts. So the check is here instead of in a comment.
 *
 * The risk is a table of owned *bytes*, so the detector asks for owner_user_id
 * and byte_size together. owner_user_id alone was the earlier question and it
 * asked the wrong one: `layouts` attributes a domain object to a person and
 * stores no bytes of its own, and the one honest answer for it is to stay off
 * the list. Counting it would double every layout, because its bytes are
 * already counted on the layout_files rows it points at.
 */

let fixture: MigratedDb;

function columnsOf(table: string): string[] {
  return (fixture.db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as { name: string }[]).map(
    (row) => row.name,
  );
}

function allTables(): string[] {
  return (
    fixture.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

function tablesWithOwnedBytes(): string[] {
  return allTables()
    .filter((table) => {
      const columns = columnsOf(table);
      return columns.includes("owner_user_id") && columns.includes("byte_size");
    })
    .sort();
}

function tablesWithOwnerColumn(): string[] {
  return allTables()
    .filter((table) => columnsOf(table).includes("owner_user_id"))
    .sort();
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("storage accounting drift", () => {
  it("accounts for every table in the database that carries owned bytes", () => {
    expect(tablesWithOwnedBytes()).toEqual([...OWNED_BYTE_TABLES].sort());
  });

  it("gives every accounted table the three columns the usage query reads", () => {
    for (const table of OWNED_BYTE_TABLES) {
      expect(columnsOf(table)).toEqual(expect.arrayContaining(["owner_user_id", "byte_size", "deleted_at"]));
    }
  });

  it("leaves a table that attributes a thing rather than bytes off the list", () => {
    expect(tablesWithOwnerColumn()).toContain("layouts");
    expect(columnsOf("layouts")).not.toContain("byte_size");
    expect(tablesWithOwnedBytes()).not.toContain("layouts");
  });

  it("sees a new table of owned bytes as unaccounted", () => {
    fixture.db.exec(
      `CREATE TABLE later_unit_artifacts (
         id INTEGER PRIMARY KEY,
         owner_user_id INTEGER NOT NULL REFERENCES users(id),
         byte_size INTEGER NOT NULL,
         deleted_at TEXT
       )`,
    );

    expect(tablesWithOwnedBytes()).toContain("later_unit_artifacts");
    expect([...OWNED_BYTE_TABLES] as string[]).not.toContain("later_unit_artifacts");
  });
});

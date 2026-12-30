import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0078, the read-only link to one flow. Through SQL rather than
 * lib/beta/flow-shares.ts, because a constraint exists to hold when that forgets.
 */

type Db = MigratedDb["db"];

let fresh: MigratedDb;

const TOKEN_A = "a".repeat(43);
const TOKEN_B = "b".repeat(43);

function insertChip(db: Db, name: string): number {
  const owner = Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(`owner_${name}`, `Owner ${name}`, `${name}@lab.example`).lastInsertRowid,
  );
  return Number(db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)").run(owner, name).lastInsertRowid);
}

function insertShare(db: Db, chip: number, token: string, created = "2026-01-05 01:00:00", expires = "2026-02-04 01:00:00") {
  db.prepare("INSERT INTO flow_shares (chip_id, token, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    chip,
    token,
    created,
    expires,
  );
}

function shares(db: Db): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM flow_shares").get() as { n: number }).n;
}

beforeEach(async () => {
  fresh = await createMigratedDb();
});

afterEach(() => fresh.close());

describe("flow_shares", () => {
  it("holds one link for a flow and refuses a second", () => {
    const chip = insertChip(fresh.db, "a");
    insertShare(fresh.db, chip, TOKEN_A);
    expect(() => insertShare(fresh.db, chip, TOKEN_B)).toThrow(/UNIQUE|PRIMARY/);
  });

  it("refuses the same token on two flows", () => {
    insertShare(fresh.db, insertChip(fresh.db, "a"), TOKEN_A);
    const other = insertChip(fresh.db, "b");
    expect(() => insertShare(fresh.db, other, TOKEN_A)).toThrow(/UNIQUE/);
  });

  it("goes with its chip, so the next chip to get that number has no link", () => {
    const chip = insertChip(fresh.db, "a");
    insertShare(fresh.db, chip, TOKEN_A);
    fresh.db.prepare("DELETE FROM chips WHERE id = ?").run(chip);
    expect(insertChip(fresh.db, "b")).toBe(chip);
    expect(shares(fresh.db)).toBe(0);
  });

  it("refuses a short token, a date that does not exist and an end before the start", () => {
    const chip = insertChip(fresh.db, "a");
    expect(() => insertShare(fresh.db, chip, "short")).toThrow(/CHECK/);
    expect(() => insertShare(fresh.db, chip, TOKEN_A, "2026-01-05 01:00:00", "2026-02-31 01:00:00")).toThrow(/CHECK/);
    expect(() => insertShare(fresh.db, chip, TOKEN_A, "2026-01-05 01:00:00", "2026-01-05 01:00:00")).toThrow(/CHECK/);
  });
});

describe("a database that was in use before 0078", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(77);
  });

  afterEach(() => old.close());

  it("keeps every chip, shares none of them, and takes a link afterwards", async () => {
    const chip = insertChip(old.db, "a");
    await old.applyRest();
    expect(old.db.prepare("SELECT id, name FROM chips").all()).toEqual([{ id: chip, name: "a" }]);
    expect(shares(old.db)).toBe(0);
    insertShare(old.db, chip, TOKEN_A);
    expect(shares(old.db)).toBe(1);
    expect(old.db.pragma("foreign_key_check")).toEqual([]);
  });
});

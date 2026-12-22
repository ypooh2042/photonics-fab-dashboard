import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0062 and 0072 against a fresh install, through SQL rather than through lib/beta, so a
 * bad state is refused by the table even when a later writer skips the module.
 */

let fixture: MigratedDb;
let creator: number;

function insertPerson(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertMachine(columns: Record<string, unknown>): number {
  const row = { group_key: "etch", name: "RIE 1", created_by_user_id: creator, ...columns };
  const names = Object.keys(row);
  return Number(
    fixture.db
      .prepare(`INSERT INTO equipment (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
      .run(...Object.values(row)).lastInsertRowid,
  );
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  creator = insertPerson("operator_one");
});

afterEach(() => {
  fixture.close();
});

describe("the equipment table", () => {
  it("stores a machine as available with an empty spec and no status change", () => {
    const id = insertMachine({});
    expect(
      fixture.db
        .prepare(
          "SELECT status, status_reason, status_changed_by_user_id, status_changed_at, spec_json FROM equipment WHERE id = ?",
        )
        .get(id),
    ).toEqual({
      status: "available",
      status_reason: null,
      status_changed_by_user_id: null,
      status_changed_at: null,
      spec_json: "[]",
    });
  });

  it("refuses a blank institution, so absent has one spelling", () => {
    expect(() => insertMachine({ institution: "  " })).toThrow(/CHECK constraint failed/);
    expect(() => insertMachine({ institution: "" })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a blank name and a blank info", () => {
    expect(() => insertMachine({ name: " " })).toThrow(/CHECK constraint failed/);
    expect(() => insertMachine({ info: "" })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a reason on an available machine", () => {
    expect(() =>
      insertMachine({
        status_reason: "pump down",
        status_changed_by_user_id: creator,
        status_changed_at: "2026-12-19 01:00:00",
      }),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses an unavailable machine with no reason", () => {
    expect(() =>
      insertMachine({
        status: "unavailable",
        status_changed_by_user_id: creator,
        status_changed_at: "2026-12-19 01:00:00",
      }),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses a changer without a time, and a time without a changer", () => {
    expect(() => insertMachine({ status_changed_by_user_id: creator })).toThrow(/CHECK constraint failed/);
    expect(() => insertMachine({ status_changed_at: "2026-12-19 01:00:00" })).toThrow(
      /CHECK constraint failed/,
    );
  });

  it("refuses a status the registry does not name", () => {
    expect(() => insertMachine({ status: "broken" })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a spec that is not a JSON array", () => {
    expect(() => insertMachine({ spec_json: "{}" })).toThrow(/CHECK constraint failed/);
    expect(() => insertMachine({ spec_json: "not json" })).toThrow(/CHECK constraint failed/);
  });

  it("refuses the same machine twice in one group at one institution, case aside", () => {
    insertMachine({ name: "Alpha-Step", institution: "Fab A" });
    expect(() => insertMachine({ name: "alpha-step", institution: "fab a" })).toThrow(/UNIQUE/);
  });

  it("keeps two machines of one name at two institutions, or with none, apart", () => {
    insertMachine({ name: "Alpha-Step", institution: "Fab A" });
    insertMachine({ name: "Alpha-Step", institution: "Fab B" });
    insertMachine({ name: "Alpha-Step" });
    expect(() => insertMachine({ name: "Alpha-Step" })).toThrow(/UNIQUE/);
    insertMachine({ name: "Alpha-Step", group_key: "measurement" });
  });
});

describe("the equipment_photos table", () => {
  function insertPhoto(equipmentId: number, contentType = "image/png") {
    return fixture.db
      .prepare(
        `INSERT INTO equipment_photos (equipment_id, relative_path, byte_size, sha256, content_type, uploaded_by_user_id)
         VALUES (?, 'e1.png', 10, ?, ?, ?)`,
      )
      .run(equipmentId, "a".repeat(64), contentType, creator);
  }

  it("holds one photo per machine and goes with the machine", () => {
    const id = insertMachine({});
    insertPhoto(id);
    expect(() => insertPhoto(id)).toThrow(/UNIQUE/);

    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(id);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_photos").get()).toEqual({ n: 0 });
  });

  it("refuses a format a browser would run as a document", () => {
    const id = insertMachine({});
    expect(() => insertPhoto(id, "image/svg+xml")).toThrow(/CHECK constraint failed/);
  });
});

describe("the equipment_manuals table", () => {
  function insertManual(equipmentId: number, filename = "manual.pdf") {
    return fixture.db
      .prepare(
        `INSERT INTO equipment_manuals (equipment_id, relative_path, byte_size, sha256, original_filename, uploaded_by_user_id)
         VALUES (?, 'm1.pdf', 10, ?, ?, ?)`,
      )
      .run(equipmentId, "a".repeat(64), filename, creator);
  }

  it("holds one manual per machine and goes with the machine", () => {
    const id = insertMachine({});
    insertManual(id);
    expect(() => insertManual(id)).toThrow(/UNIQUE/);

    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(id);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_manuals").get()).toEqual({ n: 0 });
  });

  it("refuses a blank name and one past 255 characters", () => {
    const id = insertMachine({});
    expect(() => insertManual(id, "  ")).toThrow(/CHECK constraint failed/);
    expect(() => insertManual(id, "a".repeat(256))).toThrow(/CHECK constraint failed/);
  });
});

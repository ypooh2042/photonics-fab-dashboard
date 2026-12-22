import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0005's constraints, driven as raw SQL against a database built the way a fresh
 * install is built, the way schema-accounts.test.ts and schema-layouts.test.ts
 * drive theirs.
 *
 * step-catalog.test.ts goes through the module and therefore through zod, so it
 * proves what a caller sees and cannot prove what the column refuses. Strip a
 * CHECK out of the migration and every one of those cases still passes, because
 * the schema validated the same thing first. These are the cases that go red,
 * which matters most for the constraints nothing can roll back.
 */

let fixture: MigratedDb;

function run(sql: string, ...params: unknown[]): void {
  fixture.db.prepare(sql).run(...params);
}

function insertAdmin(): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('verify_admin', '관리자', 'admin@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
}

function insertOption(
  columns: { catalog_key?: string; label?: string; label_en?: string | null; spin_curve_json?: string | null },
): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO step_catalog_options (catalog_key, label, label_en, spin_curve_json, created_by_user_id)
         VALUES (:catalog_key, :label, :label_en, :spin_curve_json, :created_by_user_id)`,
      )
      .run({
        catalog_key: "cleaning_chemistry",
        label: "피라냐",
        label_en: null,
        spin_curve_json: null,
        created_by_user_id: adminId,
        ...columns,
      }).lastInsertRowid,
  );
}

let adminId: number;

beforeEach(async () => {
  fixture = await createMigratedDb();
  adminId = insertAdmin();
});

afterEach(() => {
  fixture.close();
});

describe("the option table's own guards", () => {
  it("refuses a label that is blank or only spaces, so one option cannot be nameless", () => {
    expect(() => insertOption({ label: "" })).toThrow(/CHECK constraint failed/);
    expect(() => insertOption({ label: "   " })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a blank English label, so NULL is the only way to say there is none", () => {
    expect(() => insertOption({ label_en: "  " })).toThrow(/CHECK constraint failed/);
    expect(() => insertOption({ label_en: null })).not.toThrow();
  });

  it("refuses an option created by nobody", () => {
    fixture.db.pragma("foreign_keys = ON");
    expect(() => insertOption({ created_by_user_id: 9999 } as never)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });
});

describe("the spin curve column", () => {
  const curve = JSON.stringify([
    { rpm: 1000, thicknessNm: 520 },
    { rpm: 3000, thicknessNm: 300 },
  ]);

  it("takes a two-point array", () => {
    expect(() => insertOption({ catalog_key: "resist", label: "ZEP520A", spin_curve_json: curve })).not.toThrow();
  });

  it("refuses an empty array and a single point, so NULL is the only way to say there is no curve", () => {
    expect(() => insertOption({ catalog_key: "resist", label: "a", spin_curve_json: "[]" })).toThrow(
      /CHECK constraint failed/,
    );
    expect(() =>
      insertOption({ catalog_key: "resist", label: "b", spin_curve_json: '[{"rpm":1,"thicknessNm":2}]' }),
    ).toThrow(/CHECK constraint failed/);
  });

  it("refuses something that is not JSON, and something that is JSON but not an array", () => {
    expect(() => insertOption({ catalog_key: "resist", label: "c", spin_curve_json: "not json" })).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertOption({ catalog_key: "resist", label: "d", spin_curve_json: "{}" })).toThrow(
      /CHECK constraint failed/,
    );
  });

  /**
   * Deliberate. 0005 refuses to name a catalog key in a CHECK, because SQLite
   * cannot widen one without rebuilding the table, and spin-on glass belongs in
   * 'film' with a curve of its own. newCatalogOptionSchema holds that rule, and
   * step-catalog.test.ts is where it is asserted.
   */
  it("does not ask what catalog the option is in, leaving that rule to the write schema", () => {
    expect(() => insertOption({ catalog_key: "film", label: "SOG", spin_curve_json: curve })).not.toThrow();
  });
});

describe("retirement", () => {
  it("moves the date and the person together or not at all", () => {
    const id = insertOption({});

    expect(() => run("UPDATE step_catalog_options SET retired_at = datetime('now') WHERE id = ?", id)).toThrow(
      /CHECK constraint failed/,
    );
    expect(() =>
      run("UPDATE step_catalog_options SET retired_by_user_id = ? WHERE id = ?", adminId, id),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      run(
        "UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?",
        adminId,
        id,
      ),
    ).not.toThrow();
  });

  it("can be cleared again, both columns at once, on the row that was always there", () => {
    const id = insertOption({});
    run(
      "UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?",
      adminId,
      id,
    );

    expect(() =>
      run("UPDATE step_catalog_options SET retired_at = NULL, retired_by_user_id = NULL WHERE id = ?", id),
    ).not.toThrow();
  });
});

describe("two live options that would read the same", () => {
  it("cannot share a primary label in one catalog, whatever the case", () => {
    insertOption({ label: "Acetone" });

    expect(() => insertOption({ label: "Acetone" })).toThrow(/UNIQUE constraint failed/);
    expect(() => insertOption({ label: "acetone" })).toThrow(/UNIQUE constraint failed/);
  });

  /**
   * The case only the primary-label index can catch. With different English
   * names the COALESCE index sees two different keys and allows the pair, so
   * this is what pins COLLATE NOCASE on the label index specifically. Measured:
   * dropping NOCASE from that one index leaves every other case here green.
   */
  it("cannot share a primary label differing only in case, even with different English names", () => {
    insertOption({ label: "Acetone", label_en: "Acetone (tech grade)" });

    expect(() => insertOption({ label: "acetone", label_en: "Acetone (VLSI)" })).toThrow(
      /UNIQUE constraint failed/,
    );
  });

  it("cannot share the name an English reader sees, which is what COALESCE keys on", () => {
    insertOption({ label: "피라냐", label_en: "Piranha" });

    // A different Korean name whose English name collides.
    expect(() => insertOption({ label: "피라냐2", label_en: "piranha" })).toThrow(/UNIQUE constraint failed/);
    // No English name of its own, so it reads in English as its primary name,
    // which is the live English name above. An index on label_en alone misses this.
    expect(() => insertOption({ label: "Piranha" })).toThrow(/UNIQUE constraint failed/);
  });

  it("may share a label across two catalogs, because those are different questions", () => {
    insertOption({ label: "피라냐" });

    expect(() => insertOption({ catalog_key: "resist", label: "피라냐" })).not.toThrow();
  });

  it("lets a retired namesake coexist with a live one, and with each other", () => {
    const first = insertOption({ label: "피라냐", label_en: "Piranha" });
    run(
      "UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?",
      adminId,
      first,
    );
    const second = insertOption({ label: "피라냐", label_en: "Piranha" });
    run(
      "UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?",
      adminId,
      second,
    );

    expect(() => insertOption({ label: "피라냐", label_en: "Piranha" })).not.toThrow();
    expect(
      (fixture.db.prepare("SELECT COUNT(*) AS n FROM step_catalog_options").get() as { n: number }).n,
    ).toBe(3);
  });
});

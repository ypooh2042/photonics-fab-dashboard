import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStoredDetails } from "./catalog-details";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0021 against substrates written while the box asked for nanometres.
 *
 * The rows are read back through readStoredDetails and not only out of SQLite,
 * because the thing that can go wrong here is silent: STORED.substrate is
 * non-strict, so a key the conversion missed or misspelled is dropped by the
 * reader rather than refused, and the page then draws an empty box where a
 * measured oxide was. A test that only asked SQLite for the JSON would pass on
 * a row the page has already lost.
 */

const SQL_0021 = readFileSync(
  path.resolve(import.meta.dirname, "../../../../db/migrations/0021_substrate_oxide_micron.sql"),
  "utf8",
);

let fixture: PartialDb;

function entry(id: number, catalogKey: string, label: string, details: unknown): void {
  fixture.db
    .prepare(
      `INSERT INTO step_catalog_options (id, catalog_key, label, details_json, created_by_user_id)
       VALUES (?, ?, ?, ?, 1)`,
    )
    .run(id, catalogKey, label, JSON.stringify(details));
}

/** What the page would draw for this entry, which is the only reading that matters. */
function shownFor(id: number): Record<string, unknown> {
  const row = fixture.db
    .prepare("SELECT catalog_key AS k, details_json AS d FROM step_catalog_options WHERE id = ?")
    .get(id) as { k: string; d: string };
  return readStoredDetails(
    row.k as Parameters<typeof readStoredDetails>[0],
    JSON.parse(row.d) as unknown,
  ) as Record<string, unknown>;
}

function storedFor(id: number): Record<string, unknown> {
  const row = fixture.db.prepare("SELECT details_json AS d FROM step_catalog_options WHERE id = ?").get(id) as {
    d: string;
  };
  return JSON.parse(row.d) as Record<string, unknown>;
}

beforeEach(async () => {
  fixture = await createDbAtVersion(20);
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'manager', '관리자', 'manager@lab.invalid', 'x', 'active');
  `);
});

afterEach(() => {
  fixture.close();
});

describe("0021 against substrates measured in nanometres", () => {
  it("divides the oxide by a thousand rather than renaming the key over its value", async () => {
    entry(1, "substrate", "SOI-A", {
      subMaterial: "Ge",
      subThicknessUm: 300,
      lowerOxideThicknessNm: 2000,
      topMaterial: "AlN",
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      subMaterial: "Ge",
      subThicknessUm: 300,
      lowerOxideThicknessUm: 2,
      topMaterial: "AlN",
    });
    expect(shownFor(1).lowerOxideThicknessUm).toBe(2);
  });

  it("keeps a sub-micron oxide, which is why the division is by 1000.0", async () => {
    entry(1, "substrate", "SOI-B", { lowerOxideThicknessNm: 500 });

    await fixture.applyRest();

    expect(shownFor(1)).toEqual({ lowerOxideThicknessUm: 0.5 });
  });

  it("leaves a substrate that never carried an oxide exactly as it was", async () => {
    entry(1, "substrate", "벌크 Si", { subMaterial: "Si", subThicknessUm: 525 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ subMaterial: "Si", subThicknessUm: 525 });
  });

  /**
   * Asserted on disk and not through the reader, because the reader cannot see
   * this statement at all: the key is one the schema no longer names, so it is
   * stripped whether it is still on the row or not. An earlier version of this
   * case read it back through readStoredDetails and therefore passed with the
   * statement it was written for deleted.
   */
  it("takes a value nothing could read as a thickness off the row", async () => {
    entry(1, "substrate", "손으로 고친 행", {
      subMaterial: "Si",
      subThicknessUm: 525,
      lowerOxideThicknessNm: "이천",
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ subMaterial: "Si", subThicknessUm: 525 });
    expect(shownFor(1)).toEqual({ subMaterial: "Si", subThicknessUm: 525 });
  });

  /**
   * A row can carry both spellings, because addCatalogOption's revival path
   * merges rather than replaces. The micron value is the one somebody typed and
   * the nanometre value is the stale half, so the stale half must not win.
   */
  it("keeps a micron value already on the row rather than overwriting it with the stale one", async () => {
    entry(1, "substrate", "다시 등록한 기판", {
      subMaterial: "Si",
      lowerOxideThicknessNm: 10000,
      lowerOxideThicknessUm: 3,
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ subMaterial: "Si", lowerOxideThicknessUm: 3 });
  });

  /**
   * The 0019 trap in its last reachable form. An overflowed REAL passes the
   * type guard and divides to infinity, which json_set stores as 9e999 and
   * z.number() then refuses, blanking the whole entry for every reader. The row
   * has to come out reading exactly as it went in.
   */
  it("declines a value that would divide to something the reader refuses", async () => {
    fixture.db
      .prepare(
        `INSERT INTO step_catalog_options (id, catalog_key, label, details_json, created_by_user_id)
         VALUES (1, 'substrate', '손으로 고친 행 2',
                 json_set(json_object('subMaterial', 'Si'), '$.lowerOxideThicknessNm', 1e400), 1)`,
      )
      .run();
    const before = shownFor(1);

    await fixture.applyRest();

    expect(shownFor(1)).toEqual(before);
    expect(shownFor(1)).toEqual({ subMaterial: "Si" });
  });

  /**
   * The row carries the key this file converts, so the catalog_key filter is
   * the only thing keeping it. A fixture whose keys differed would have passed
   * with the filter deleted.
   */
  it("leaves another catalog's entry alone even when it carries the same key", async () => {
    entry(1, "film", "LP SiO2", { fixedThicknessNm: 500, lowerOxideThicknessNm: 10000 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ fixedThicknessNm: 500, lowerOxideThicknessNm: 10000 });
  });

  it("converges rather than dividing twice when it runs again", async () => {
    entry(1, "substrate", "SOI-A", { lowerOxideThicknessNm: 2000 });

    await fixture.applyRest();
    const once = storedFor(1);
    fixture.db.exec(SQL_0021);

    expect(storedFor(1)).toEqual(once);
    expect(shownFor(1)).toEqual({ lowerOxideThicknessUm: 2 });
  });
});

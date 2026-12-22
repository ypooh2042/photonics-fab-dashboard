import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStoredDetails } from "./catalog-details";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0022 against etch recipes written when a recipe had one gas.
 *
 * Read back through readStoredDetails rather than out of SQLite alone, for the
 * reason 0021's file gives: a key this missed is dropped by a non-strict reader
 * rather than refused, so the page loses the gas with nothing raised.
 *
 * NO FIXTURE HERE CARRIES A SCALAR `selectivity`, and that is deliberate rather
 * than an accident of rewriting. `applyRest` runs every file above 21, 0031
 * among them, and 0031 turns that scalar into a `selectivities` list naming
 * ZEP520A. A fixture carrying one would make every assertion in this file also
 * an assertion about 0031, so the recipes here state a rate instead and
 * schema-resist-selectivity.test.ts owns the conversion.
 */

const SQL_0022 = readFileSync(
  path.resolve(import.meta.dirname, "../../../../db/migrations/0022_etch_gas_list.sql"),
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
  fixture = await createDbAtVersion(21);
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'manager', '관리자', 'manager@lab.invalid', 'x', 'active');
  `);
});

afterEach(() => {
  fixture.close();
});

describe("0022 against recipes that named one gas", () => {
  it("makes the one gas and its flow the first entry of the list", async () => {
    entry(1, "etch_chemistry", "AlN 식각", {
      etches: "AlN",
      etchRateNmPerMin: 60,
      gas: "Cl2",
      flowSccm: 25,
    });

    await fixture.applyRest();

    expect(shownFor(1)).toEqual({
      etches: "AlN",
      etchRateNmPerMin: 60,
      gases: [{ gas: "Cl2", flowSccm: 25 }],
    });
  });

  /**
   * z.number().optional() refuses a null, so an entry spelled with one would
   * fail the whole schema and blank the selectivity beside it. The key has to
   * be absent, which is what json_patch does with a null member.
   */
  it("leaves the flow key off a gas nobody measured rather than writing a null", async () => {
    entry(1, "etch_chemistry", "SiN 식각", { etchRateNmPerMin: 90, gas: "CF4" });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ etchRateNmPerMin: 90, gases: [{ gas: "CF4" }] });
    expect(shownFor(1).etchRateNmPerMin).toBe(90);
  });

  it("leaves a recipe that never named a gas exactly as it was", async () => {
    entry(1, "etch_chemistry", "SiN 식각", { etches: "SiN", pressureMtorr: 10 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ etches: "SiN", pressureMtorr: 10 });
  });

  /**
   * Asserted on disk, because the reader cannot see this statement: both keys
   * are gone from the schema, so they are stripped whether they are still on
   * the row or not. 0021's file carries the same correction.
   */
  it("takes a flow that had no gas beside it off the row", async () => {
    entry(1, "etch_chemistry", "반쯤 적힌 레시피", { etchRateNmPerMin: 90, flowSccm: 25 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ etchRateNmPerMin: 90 });
    expect(shownFor(1)).toEqual({ etchRateNmPerMin: 90 });
  });

  /**
   * The row carries the keys this file converts, so the catalog_key filter is
   * the only thing keeping them. A fixture whose keys differed would have
   * passed with the filter deleted.
   */
  it("leaves another catalog's entry alone even when it carries the same keys", async () => {
    entry(1, "substrate", "SOI-A", { subMaterial: "Ge", gas: "Cl2", flowSccm: 25 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ subMaterial: "Ge", gas: "Cl2", flowSccm: 25 });
  });

  /**
   * A row that already holds a list is a working copy where the new code ran
   * before this file. The list is the truth and the one gas is the stale half.
   */
  it("keeps a list already on the row rather than replacing it with the stale gas", async () => {
    entry(1, "etch_chemistry", "SiN 식각", {
      gas: "CF4",
      flowSccm: 40,
      gases: [{ gas: "SF6", flowSccm: 20 }],
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ gases: [{ gas: "SF6", flowSccm: 20 }] });
  });

  it("converges rather than wrapping the gas twice when it runs again", async () => {
    entry(1, "etch_chemistry", "AlN 식각", { gas: "Cl2", flowSccm: 25 });

    await fixture.applyRest();
    const once = storedFor(1);
    fixture.db.exec(SQL_0022);

    expect(storedFor(1)).toEqual(once);
    expect(shownFor(1)).toEqual({ gases: [{ gas: "Cl2", flowSccm: 25 }] });
  });
});

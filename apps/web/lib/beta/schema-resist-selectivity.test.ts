import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStoredDetails } from "./catalog-details";
import { listedChoice } from "./choice";
import { selectivityFor } from "./etch-prediction";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0031 against etch recipes written when a recipe had one selectivity.
 *
 * Asserted on disk rather than through readStoredDetails, which is the opposite
 * of what 0022's file does and is deliberate. The question every case here asks
 * is which resist the migration attributed the figure to, and a choice resolves
 * to a row id that only the stored JSON records. The reader-level assertion that
 * the figure still reaches the page belongs with the schema change and is made
 * there.
 */

const SQL_0031 = readFileSync(
  path.resolve(import.meta.dirname, "../../../../db/migrations/0031_resist_selectivity.sql"),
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

/** retired_at and retired_by_user_id move together, which 0005 states as a CHECK. */
function resist(id: number, label: string, labelEn: string | null, retired: boolean): void {
  fixture.db
    .prepare(
      `INSERT INTO step_catalog_options
         (id, catalog_key, label, label_en, retired_at, retired_by_user_id, details_json, created_by_user_id)
       VALUES (?, 'resist', ?, ?, ?, ?, '{}', 1)`,
    )
    .run(id, label, labelEn, retired ? "2026-01-01 00:00:00" : null, retired ? 1 : null);
}

function storedFor(id: number): Record<string, unknown> {
  const row = fixture.db.prepare("SELECT details_json AS d FROM step_catalog_options WHERE id = ?").get(id) as {
    d: string;
  };
  return JSON.parse(row.d) as Record<string, unknown>;
}

beforeEach(async () => {
  fixture = await createDbAtVersion(30);
  fixture.db.exec(`
    INSERT INTO users (id, username, display_name, email, password_hash, status)
      VALUES (1, 'manager', '관리자', 'manager@lab.invalid', 'x', 'active');
  `);
});

afterEach(() => {
  fixture.close();
});

describe("0031 against recipes that held one selectivity", () => {
  /**
   * The published resist row is named by id, and the rest of the recipe is
   * carried through beside it. A statement that rebuilt details_json instead of
   * patching it would pass an assertion on the list alone.
   */
  it("names the live ZEP520A row and keeps the rest of the recipe", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "AlN 식각", {
      etches: "AlN",
      selectivity: 1.5,
      etchRateNmPerMin: 42,
      gases: [{ gas: "Cl2", flowSccm: 25 }],
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      etches: "AlN",
      etchRateNmPerMin: 42,
      gases: [{ gas: "Cl2", flowSccm: 25 }],
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 1.5 }],
    });
  });

  /**
   * No row to name, so the figure keeps the name it was measured against as
   * text. Skipping the row would leave the number under a key no schema names,
   * and a listed choice would name an id nothing resolves.
   */
  it("types the name when the lab has published no resist at all", async () => {
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "typed", text: "ZEP520A" }, ratio: 1.5 }],
    });
  });

  /** A retired row is one a designer cannot pick, so it is not the row to name. */
  it("does not name a retired ZEP520A row", async () => {
    resist(7, "ZEP520A", null, true);
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "typed", text: "ZEP520A" }, ratio: 1.5 }],
    });
  });

  /** The catalog carries two names per entry and the match has to read both. */
  it("finds the row whose English name is the one the owner stated", async () => {
    resist(7, "제프 520A", "ZEP520A", false);
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 1.5 }],
    });
  });

  /** Somebody who published `zep520a ` meant the resist the owner named. */
  it("matches through case and surrounding whitespace", async () => {
    resist(7, "  zep520A ", null, false);
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 1.5 }],
    });
  });

  /**
   * Two live rows read as the name, one on each label, which 0005's two partial
   * unique indexes permit. A bare scalar subquery would attribute the figure to
   * whichever row SQLite reached first. Declining to choose is the honest
   * answer, because nothing on either row says which was meant.
   */
  it("declines to pick when two live rows read as the name", async () => {
    resist(7, "제프 520A", "ZEP520A", false);
    resist(8, "ZEP520A", "ZEP 520A (resist)", false);
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "typed", text: "ZEP520A" }, ratio: 1.5 }],
    });
  });

  /**
   * A row carrying both spellings is a working copy where the new build ran
   * before this file. The list is the truth and the scalar is the stale half,
   * so the list stands and the scalar goes rather than overwriting it.
   */
  it("keeps a list already on the row and drops the stale scalar beside it", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "AlN 식각", {
      selectivity: 1.5,
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 3.25 }],
    });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 3.25 }],
    });
  });

  /** An empty list is not the same fact as no list, so neither key is invented. */
  it("leaves a recipe that never held a selectivity exactly as it was", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "SiN 식각", { etches: "SiN", pressureMtorr: 25 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ etches: "SiN", pressureMtorr: 25 });
  });

  /**
   * Nothing could read this as a ratio, so there is no figure to attribute and
   * no list to write. Only a hand edit or an import can create one, since the
   * box has always been a number.
   */
  it("takes off a selectivity that is not a number without writing a list", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "AlN 식각", { selectivity: "높음", etches: "AlN" });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ etches: "AlN" });
  });

  /**
   * The row carries the key this file converts, so the catalog_key filter is the
   * only thing keeping it. A fixture whose key differed would have passed with
   * the filter deleted.
   */
  it("leaves another catalog's entry alone even when it carries the same key", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "substrate", "SOI-A", { subMaterial: "Ge", selectivity: 1.5 });

    await fixture.applyRest();

    expect(storedFor(1)).toEqual({ subMaterial: "Ge", selectivity: 1.5 });
  });

  it("converges rather than wrapping the figure twice when it runs again", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "AlN 식각", { etches: "AlN", selectivity: 1.5 });

    await fixture.applyRest();
    const once = storedFor(1);
    fixture.db.exec(SQL_0031);

    expect(storedFor(1)).toEqual(once);
    expect(once).toEqual({
      etches: "AlN",
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 1.5 }],
    });
  });

  /**
   * The one assertion in this file that goes through the reader, which is the
   * half the on-disk cases cannot make.
   *
   * 0021's file gives the reason it has to exist at all: a key a migration
   * missed is dropped by a non-strict reader rather than refused, so the page
   * would lose the figure with nothing raised anywhere. The converted row has to
   * come back out of readStoredDetails as a list the pane can read, and the
   * selectivity lookup the etch step makes has to find the figure under the
   * resist the migration named. Asserting the two together is what proves the
   * conversion landed in the shape the application reads rather than merely in
   * the shape this file wrote.
   */
  it("comes back out of the reader as a selectivity the etch step can look up", async () => {
    resist(7, "ZEP520A", null, false);
    entry(1, "etch_chemistry", "AlN 식각", { etches: "AlN", selectivity: 1.5 });

    await fixture.applyRest();

    const details = readStoredDetails("etch_chemistry", storedFor(1));
    expect(details).toEqual({
      etches: "AlN",
      selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 1.5 }],
    });
    expect(selectivityFor(details, listedChoice(7))).toBe(1.5);
    expect(selectivityFor(details, listedChoice(8))).toBeNull();
  });
});

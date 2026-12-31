import { createHash } from "node:crypto";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogEditorCaller } from "./session";
import type { CatalogOptionId } from "./step-registry";
import { catalogStorageRoot } from "./storage";
import { seenNow, type WithSeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The trail the catalog leaves: who did which of the six things, and what the
 * entry said before and after. Read straight off audit_log, because the row is
 * the promise and catalog-history.ts is only one reader of it.
 */

type Modules = WithSeenNow<typeof import("./step-catalog")>;

let fixture: MigratedDb;
let mod: Modules;
let operator: CatalogEditorCaller;

const png = (fill: number) =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, fill)]);

interface TrailRow {
  readonly actor: string;
  readonly action: string;
  readonly entity_id: number;
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown> | null;
}

function trail(): readonly TrailRow[] {
  const rows = fixture.db
    .prepare(
      `SELECT actor, action, entity_id, before_json, after_json FROM audit_log
        WHERE entity_type = 'step_catalog_options' ORDER BY id`,
    )
    .all() as { actor: string; action: string; entity_id: number; before_json: string | null; after_json: string | null }[];
  return rows.map(({ before_json, after_json, ...row }) => ({
    ...row,
    before: before_json === null ? null : JSON.parse(before_json),
    after: after_json === null ? null : JSON.parse(after_json),
  }));
}

const add = (catalogKey: string, label: string, more: Record<string, unknown> = {}) =>
  mod.addCatalogOption(operator, mod.newCatalogOptionSchema.parse({ catalogKey, label, ...more })).option;
const edit = (id: CatalogOptionId, body: Record<string, unknown>) =>
  mod.renameCatalogOption(operator, id, mod.renameCatalogOptionSchema.parse(body));

function useInAStep(id: CatalogOptionId): void {
  const chip = fixture.db
    .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, '칩', 'self_run')")
    .run(operator.userId).lastInsertRowid;
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
       VALUES (?, 1, 'cleaning', '{"durationS":60}', json_object('cleaning_chemistry', ?))`,
    )
    .run(chip, id);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const catalog = await import("./step-catalog");
  mod = { ...catalog, ...seenNow(fixture.db, catalog, await import("./catalog-files")) };
  const userId = fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES ('operator_one', 'Person', 'operator_one@lab.example', 'not-a-real-hash', 'active')`,
    )
    .run().lastInsertRowid;
  operator = { userId: Number(userId), office: "none", isSlotOperator: true } as unknown as CatalogEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("what each of the six leaves behind", () => {
  it("records a registration, with nothing before it", () => {
    const film = add("film", "SiN", { labelEn: "Nitride", details: { fixedThicknessNm: 200 } });
    expect(trail()).toEqual([
      {
        actor: `user:${operator.userId}`,
        action: "catalog_entry.added",
        entity_id: film.id,
        before: null,
        after: expect.objectContaining({
          catalogKey: "film",
          label: "SiN",
          labelEn: "Nitride",
          details: { fixedThicknessNm: 200 },
        }),
      },
    ]);
  });

  it("records an edit with both sides whole", () => {
    const film = add("film", "SiN", { details: { fixedThicknessNm: 200 } });
    edit(film.id, { label: "SiN", details: { fixedThicknessNm: 300 } });
    expect(trail()[1]).toMatchObject({
      actor: `user:${operator.userId}`,
      action: "catalog_entry.edited",
      entity_id: film.id,
      before: { label: "SiN", details: { fixedThicknessNm: 200 } },
      after: { label: "SiN", details: { fixedThicknessNm: 300 } },
    });
  });

  it("counts a developer's pairing as an edit, and names what it points at", () => {
    const resist = add("resist", "R1");
    const developer = add("developer", "D1");
    edit(developer.id, { label: "D1", resistIds: [resist.id] });
    expect(trail().at(-1)).toMatchObject({
      action: "catalog_entry.edited",
      before: { pairedResistIds: [] },
      after: { pairedResistIds: [resist.id], names: { [resist.id]: { label: "R1", labelEn: null } } },
    });
  });

  it("records an archive and a revival, whose before is the archived row", () => {
    const bottle = add("cleaning_chemistry", "SPM");
    useInAStep(bottle.id);
    mod.deleteCatalogOption(operator, bottle.id, "SPM");
    add("cleaning_chemistry", "SPM", { labelEn: "Piranha" });
    const [, archived, revived] = trail();
    expect(archived).toMatchObject({
      action: "catalog_entry.archived",
      entity_id: bottle.id,
      before: { label: "SPM", retiredAt: null },
      after: { label: "SPM", retiredAt: expect.any(String) },
    });
    expect(revived).toMatchObject({
      actor: `user:${operator.userId}`,
      action: "catalog_entry.revived",
      entity_id: bottle.id,
      before: { label: "SPM", labelEn: null, retiredAt: expect.any(String) },
      after: { label: "SPM", labelEn: "Piranha", retiredAt: null },
    });
  });

  it("records an erase, with nothing after it", () => {
    const metal = add("metal", "Ti");
    mod.deleteCatalogOption(operator, metal.id, "Ti");
    expect(trail()[1]).toMatchObject({
      actor: `user:${operator.userId}`,
      action: "catalog_entry.erased",
      entity_id: metal.id,
      before: { catalogKey: "metal", label: "Ti" },
      after: null,
    });
  });

  it("records the pairing an erased resist takes with it, on every developer that named it", () => {
    const resist = add("resist", "Curve", { labelEn: "Curve EN" });
    const other = add("resist", "Other");
    const [listed, archived, unpaired] = ["D1", "D2", "D3"].map((label) => add("developer", label));
    for (const developer of [listed!, archived!]) edit(developer.id, { label: developer.label, resistIds: [other.id, resist.id] });
    edit(unpaired!.id, { label: "D3", resistIds: [other.id] });
    fixture.db.prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = 1 WHERE id = ?").run(archived!.id);
    const already = trail().length;
    mod.deleteCatalogOption(operator, resist.id, "Curve");
    const left = trail().slice(already);
    expect(left.map((row) => [row.action, row.entity_id])).toEqual([
      ["catalog_entry.erased", resist.id],
      ["catalog_entry.edited", listed!.id],
      ["catalog_entry.edited", archived!.id],
    ]);
    for (const row of left.slice(1)) {
      expect(row).toMatchObject({
        actor: `user:${operator.userId}`,
        before: { pairedResistIds: [resist.id, other.id], names: { [resist.id]: { label: "Curve", labelEn: "Curve EN" } } },
        after: { pairedResistIds: [other.id] },
      });
    }
  });

  it("records a picture by what its bytes are", () => {
    const resist = add("resist", "R1");
    mod.storeCatalogImage(operator, resist.id, "curve.png", png(1));
    mod.storeCatalogImage(operator, resist.id, "curve.png", png(2));
    const [, first, second] = trail();
    expect(first).toMatchObject({ action: "catalog_entry.pictured", before: { picture: null } });
    expect(first.after?.picture).toMatch(/^[0-9a-f]{64}$/);
    expect(second.before?.picture).toBe(first.after?.picture);
    expect(second.after?.picture).not.toBe(first.after?.picture);
  });
});

describe("what leaves nothing", () => {
  it("is a save that changed nothing, and the picture already stored", () => {
    const resist = add("resist", "R1", { details: { tone: "positive" }, spinCurve: [{ rpm: 1000, thicknessNm: 520 }, { rpm: 2000, thicknessNm: 400 }] });
    mod.storeCatalogImage(operator, resist.id, "curve.png", png(1));
    const before = trail();
    edit(resist.id, { label: " R1 ", labelEn: "", details: { tone: "positive" }, spinCurve: [{ rpm: 2000, thicknessNm: 400 }, { rpm: 1000, thicknessNm: 520 }] });
    mod.storeCatalogImage(operator, resist.id, "again.png", png(1));
    expect(trail()).toEqual(before);
  });

  it("is a command that failed, at whatever point it failed", () => {
    const kept = add("developer", "D1");
    const other = add("developer", "D2");
    const metal = add("metal", "Ti");
    const before = trail();
    expect(() => add("developer", "D1")).toThrow("catalog_option_exists");
    expect(() => edit(other.id, { label: "D1" })).toThrow("catalog_option_exists");
    expect(() => edit(kept.id, { label: "D9", resistIds: [metal.id] })).toThrow("catalog_choice_unlisted");
    expect(() => mod.deleteCatalogOption(operator, kept.id, "nope")).toThrow("confirmation_name_mismatch");
    expect(() => mod.storeCatalogImage(operator, metal.id, "curve.png", png(1))).toThrow("invalid_input");
    expect(trail()).toEqual(before);
    expect(mod.offeredOptions(operator).developer.map((entry) => entry.label)).toEqual(["D1", "D2"]);
  });

  it("rolls the write back when the trail cannot be written", () => {
    const metal = add("metal", "Ti");
    fixture.db.exec(
      "CREATE TRIGGER no_trail BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'no trail'); END",
    );
    expect(() => edit(metal.id, { label: "Cr" })).toThrow("no trail");
    expect(() => mod.deleteCatalogOption(operator, metal.id, "Ti")).toThrow("no trail");
    expect(() => add("metal", "Au")).toThrow("no trail");
    expect(mod.offeredOptions(operator).metal.map((entry) => entry.label)).toEqual(["Ti"]);
  });

  it("leaves the disk as it was when a picture cannot be recorded", () => {
    const resist = add("resist", "R1");
    mod.storeCatalogImage(operator, resist.id, "curve.png", png(1));
    const stored = () => readdirSync(catalogStorageRoot()).filter((name) => name.startsWith(`o${resist.id}-`)).sort();
    const held = stored();
    // A file from before, under the name the next upload builds for these bytes.
    const lying = `o${resist.id}-${createHash("sha256").update(png(3)).digest("hex").slice(0, 16)}.png`;
    writeFileSync(path.join(catalogStorageRoot(), lying), png(3));
    fixture.db.exec(
      "CREATE TRIGGER no_trail BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'no trail'); END",
    );
    for (const fill of [2, 3]) {
      expect(() => mod.storeCatalogImage(operator, resist.id, "curve.png", png(fill))).toThrow("no trail");
    }
    expect(stored()).toEqual([...held, lying].sort());
  });
});

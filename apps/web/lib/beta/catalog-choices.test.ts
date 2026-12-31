import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogEditorCaller } from "./session";
import { CATALOG_KEYS, stageMaterialsOf, stepTypeOfRecipe, type CatalogKey, type CatalogOptionId } from "./step-registry";
import { seenNow, type WithSeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * What an entry may be made to point at: a row that is there, in the list its
 * box offers, and still on that list. Somebody else can take a row off the list
 * while a form that picked it is open, and that form used to save.
 */

let fixture: MigratedDb;
let mod: WithSeenNow<typeof import("./step-catalog")>;
let operator: CatalogEditorCaller;

const UNLISTED = "catalog_choice_unlisted";
const NOWHERE = 9_999;

const listed = (optionId: number) => ({ kind: "listed", optionId });
const add = (catalogKey: CatalogKey, label: string, details: Record<string, unknown> = {}) =>
  mod.addCatalogOption(operator, mod.newCatalogOptionSchema.parse({ catalogKey, label, details })).option;
const edit = (id: CatalogOptionId, body: Record<string, unknown>) =>
  mod.renameCatalogOption(operator, id, mod.renameCatalogOptionSchema.parse(body));
/** Taken off the list with its row kept, which is what a delete does to anything a record names. */
const archive = (id: number) =>
  fixture.db
    .prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?")
    .run(operator.userId, id);
const rows = () => fixture.db.prepare("SELECT * FROM step_catalog_options ORDER BY id").all();
const trail = () => fixture.db.prepare("SELECT * FROM audit_log").all();

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const catalog = await import("./step-catalog");
  mod = { ...catalog, ...seenNow(fixture.db, catalog) };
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

/** Every box that points at another entry: the catalog it is on, the list it takes, and the details that fill it. */
const BOXES: readonly (readonly [CatalogKey, CatalogKey, (id: number) => Record<string, unknown>])[] = [
  ["photo_recipe", "resist", (id) => ({ resist: listed(id) })],
  ["photo_recipe", "developer", (id) => ({ developer: listed(id) })],
  ["ebeam_recipe", "resist", (id) => ({ resist: listed(id) })],
  ["ebeam_recipe", "developer", (id) => ({ developer: listed(id) })],
  ["cleaning_recipe", "cleaning_chemistry", (id) => ({ stages: [{ cleaning_chemistry: listed(id) }] })],
  ["coating_recipe", "resist", (id) => ({ stages: [{ resist: listed(id) }] })],
  ["deposition_recipe", "metal", (id) => ({ stages: [{ metal: listed(id) }] })],
  ["polish_recipe", "slurry", (id) => ({ stages: [{ slurry: listed(id), polish_pad: { kind: "typed", text: "P" } }] })],
  ["polish_recipe", "polish_pad", (id) => ({ stages: [{ polish_pad: listed(id), slurry: { kind: "typed", text: "S" } }] })],
  ["etch_chemistry", "resist", (id) => ({ selectivities: [{ resist: listed(id), ratio: 2 }] })],
  ["etch_chemistry", "film", (id) => ({ selectivities: [{ resist: listed(id), ratio: 2 }] })],
];

describe.each(BOXES)("%s pointing at a %s", (catalogKey, takes, holding) => {
  const wrongList: CatalogKey = "substrate";

  it("takes a listed one, on the way in and on an edit", () => {
    const picked = add(takes, "Picked");
    expect(add(catalogKey, "New", holding(picked.id)).details).toMatchObject(holding(picked.id));
    const entry = add(catalogKey, "Old");
    expect(edit(entry.id, { label: "Old", details: holding(picked.id) }).details).toMatchObject(holding(picked.id));
  });

  it("refuses one that is gone, off the list or from another list, and stores nothing", () => {
    const entry = add(catalogKey, "Old");
    const retired = add(takes, "Retired");
    archive(retired.id);
    const other = add(wrongList, "Other");
    const before = [rows(), trail()];
    for (const id of [NOWHERE, retired.id, other.id]) {
      expect(() => add(catalogKey, "New", holding(id))).toThrow(UNLISTED);
      expect(() => edit(entry.id, { label: "Renamed", details: holding(id) })).toThrow(UNLISTED);
    }
    expect([rows(), trail()]).toEqual(before);
  });

  it("keeps the one it already held after that one left the list", () => {
    const held = add(takes, "Held");
    const entry = add(catalogKey, "Old", holding(held.id));
    archive(held.id);
    expect(edit(entry.id, { label: "Renamed", details: holding(held.id) }).label).toBe("Renamed");

    archive(entry.id);
    const back = mod.addCatalogOption(operator, mod.newCatalogOptionSchema.parse({ catalogKey, label: "Renamed", details: holding(held.id) }));
    expect([back.revived, back.option.id]).toEqual([true, entry.id]);
    expect(() => add(catalogKey, "Another", holding(held.id))).toThrow(UNLISTED);
  });
});

it("covers every stage material the registry names", () => {
  const stages = CATALOG_KEYS.flatMap((key) => {
    const step = stepTypeOfRecipe(key);
    return step === null ? [] : stageMaterialsOf(step).map((material) => `${key} ${material}`);
  });
  expect(BOXES.map(([key, takes]) => `${key} ${takes}`)).toEqual(expect.arrayContaining(stages));
});

it("does not let an entry held in one box into a box that takes another list", () => {
  const resist = add("resist", "R1");
  const recipe = add("photo_recipe", "P", { resist: listed(resist.id) });
  expect(() => edit(recipe.id, { label: "P", details: { resist: listed(resist.id), developer: listed(resist.id) } })).toThrow(UNLISTED);
});

it("judges a revival by what the archived row held and not by the names on the list", () => {
  const resist = add("resist", "R1");
  const recipe = add("photo_recipe", "P");
  archive(recipe.id);
  archive(resist.id);
  expect(() => add("photo_recipe", "P", { resist: listed(resist.id) })).toThrow(UNLISTED);
  expect(mod.offeredOptions(operator).photo_recipe).toEqual([]);
});

describe("a developer's pairing", () => {
  it("refuses a resist that is gone, off the list or no resist, and keeps one it held", () => {
    const [held, retired] = [add("resist", "Held"), add("resist", "Retired")];
    const metal = add("metal", "Ti");
    const developer = add("developer", "D1");
    edit(developer.id, { label: "D1", resistIds: [held.id] });
    archive(held.id);
    archive(retired.id);
    for (const id of [NOWHERE, retired.id, metal.id]) {
      expect(() => edit(developer.id, { label: "D9", resistIds: [held.id, id] })).toThrow(UNLISTED);
    }
    expect(edit(developer.id, { label: "D2", resistIds: [held.id] })).toMatchObject({ label: "D2", pairedResistIds: [held.id] });
  });
});

it("names every pick that is not on the list, so the form can let go of all of them at once", () => {
  const kept = add("resist", "Kept");
  const developer = add("developer", "D1");
  const refused = (() => {
    try {
      return edit(developer.id, { label: "D1", resistIds: [NOWHERE, kept.id, NOWHERE + 1] });
    } catch (error) {
      return (error as { detail: unknown }).detail;
    }
  })();
  expect(refused).toEqual({ optionIds: [NOWHERE, NOWHERE + 1] });
});

describe("bringing a recipe back with the other kind of answer", () => {
  const typed = { kind: "typed", text: "Free" };

  it.each(["listed to typed", "typed to listed"])("stores the new answer whole, %s, and keeps the boxes left blank", (way) => {
    const resist = add("resist", "R1");
    const [had, gives] = way === "listed to typed" ? [listed(resist.id), typed] : [typed, listed(resist.id)];
    const recipe = add("photo_recipe", "P", { resist: had, developer: typed, developS: 60 });
    archive(recipe.id);
    const back = add("photo_recipe", "P", { resist: gives });
    expect(back.id).toBe(recipe.id);
    expect(back.details).toEqual({ resist: gives, developer: typed, developS: 60 });
    const stored = fixture.db.prepare("SELECT details_json FROM step_catalog_options WHERE id = ?").pluck().get(recipe.id) as string;
    expect(JSON.parse(stored).resist).toEqual(gives);
  });
});

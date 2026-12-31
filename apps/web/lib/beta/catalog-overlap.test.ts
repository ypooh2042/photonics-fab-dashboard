import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entryVersion } from "./catalog-entry-state";
import type { CatalogOptionId } from "./step-registry";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Two people on one entry, taken through the real routes.
 *
 * One person used to edit these lists and now several do. A form opened before
 * somebody else's save used to store its own old values over theirs and say
 * nothing.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Option = { readonly id: number; readonly label: string; readonly version: string; readonly details: unknown };
type Answer = { readonly status: number; readonly code: string | undefined; readonly option: Option | undefined };

let fixture: MigratedDb;
let collection: typeof import("@/app/api/beta/admin/catalog/route");
let one: typeof import("@/app/api/beta/admin/catalog/[id]/route");
let image: typeof import("@/app/api/beta/admin/catalog/[id]/image/route");

const at = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const request = (method: string, body: unknown) =>
  new Request("http://localhost/api/beta/admin/catalog", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function answerOf(response: Response): Promise<Answer> {
  const body = (await response.json()) as { error?: { code: string }; option?: Option };
  return { status: response.status, code: body.error?.code, option: body.option };
}

/** What the page would hand a form opened now. */
const versionOf = (id: number): string => entryVersion(fixture.db, id as CatalogOptionId)!;

async function add(catalogKey: string, label: string, more: Record<string, unknown> = {}): Promise<Option> {
  const { option } = await answerOf(await collection.POST(request("POST", { catalogKey, label, ...more }), at(0)));
  return { ...option!, version: versionOf(option!.id) };
}
const save = async (id: number, body: Record<string, unknown>) =>
  answerOf(await one.PATCH(request("PATCH", body), at(id)));
const remove = async (id: number, body: Record<string, unknown>) =>
  answerOf(await one.DELETE(request("DELETE", body), at(id)));

async function upload(id: number, version: string | undefined, fill = 1): Promise<Answer> {
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, fill)]);
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], "curve.png", { type: "image/png" }));
  if (version !== undefined) form.set("version", version);
  return answerOf(await image.POST(new Request("http://localhost/", { method: "POST", body: form }), at(id)));
}

const labels = () =>
  (fixture.db.prepare("SELECT label FROM step_catalog_options WHERE retired_at IS NULL ORDER BY id").all() as { label: string }[]).map(
    (row) => row.label,
  );
const pictures = () => (fixture.db.prepare("SELECT COUNT(*) AS n FROM catalog_files").get() as { n: number }).n;

const CHANGED = { status: 409, code: "catalog_entry_changed" };

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const { createSession } = await import("./session");
  collection = await import("@/app/api/beta/admin/catalog/route");
  one = await import("@/app/api/beta/admin/catalog/[id]/route");
  image = await import("@/app/api/beta/admin/catalog/[id]/image/route");
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('operator_one', 'Person', 'operator_one@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(userId, userId);
  cookie = createSession(fixture.db, userId as never);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a form opened before somebody else's save", () => {
  it("is refused, and the first save stands", async () => {
    const film = await add("film", "SiN", { details: { fixedThicknessNm: 200 } });
    const first = await save(film.id, { label: "SiN", details: { fixedThicknessNm: 300 }, version: film.version });
    expect(first.status).toBe(200);
    expect(await save(film.id, { label: "SiNx", details: { fixedThicknessNm: 200 }, version: film.version })).toMatchObject(CHANGED);
    expect(fixture.db.prepare("SELECT label, details_json FROM step_catalog_options WHERE id = ?").get(film.id)).toEqual({
      label: "SiN",
      details_json: '{"fixedThicknessNm":300}',
    });
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'catalog_entry.edited'").get()).toEqual({ n: 1 });
  });

  it("cannot delete or put a picture on what it has not seen", async () => {
    const resist = await add("resist", "R1");
    await save(resist.id, { label: "R2", version: resist.version });
    expect(await remove(resist.id, { confirmName: "R2", version: resist.version })).toMatchObject(CHANGED);
    expect(await upload(resist.id, resist.version)).toMatchObject(CHANGED);
    expect([labels(), pictures()]).toEqual([["R2"], 0]);
  });

  it("is refused when only the picture moved, even onto the id the last one had", async () => {
    const resist = await add("resist", "R1");
    await upload(resist.id, resist.version, 1);
    const seen = (await save(resist.id, { label: "R1", version: versionOf(resist.id) })).option!;
    await upload(resist.id, seen.version, 2);
    expect(await save(resist.id, { label: "R9", version: seen.version })).toMatchObject(CHANGED);
  });

  it("is refused when the pairing it holds went with an erased resist", async () => {
    const resist = await add("resist", "R1");
    const developer = await add("developer", "D1");
    const paired = (await save(developer.id, { label: "D1", resistIds: [resist.id], version: developer.version })).option!;
    await remove(resist.id, { confirmName: "R1", version: resist.version });
    expect(await save(developer.id, { label: "D1", resistIds: [resist.id], version: paired.version })).toMatchObject(CHANGED);
  });

  it("is refused once the entry left the list, archived or erased", async () => {
    const metal = await add("metal", "Ti");
    await remove(metal.id, { confirmName: "Ti", version: metal.version });
    expect(await save(metal.id, { label: "Cr", version: metal.version })).toMatchObject(CHANGED);

    const kept = await add("metal", "Au");
    fixture.db.prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = 1 WHERE id = ?").run(kept.id);
    expect(await save(kept.id, { label: "Cr", version: kept.version })).toMatchObject(CHANGED);
  });

  it("cannot reach an entry registered in the erased one's place, same name, boxes and second", async () => {
    const old = await add("resist", "R1", { details: { tone: "positive" } });
    await remove(old.id, { confirmName: "R1", version: old.version });
    const next = await add("resist", "R1", { details: { tone: "positive" } });
    expect(next.id).toBeGreaterThan(old.id);
    for (const id of [old.id, next.id]) {
      expect(await save(id, { label: "R9", version: old.version })).toMatchObject(CHANGED);
      expect(await remove(id, { confirmName: "R1", version: old.version })).toMatchObject(CHANGED);
      expect(await upload(id, old.version)).toMatchObject(CHANGED);
    }
    expect([labels(), pictures()]).toEqual([["R1"], 0]);
  });

  it("is refused over values that went away and came back", async () => {
    const metal = await add("metal", "Before");
    const away = (await save(metal.id, { label: "After", version: metal.version })).option!;
    await save(metal.id, { label: "Before", version: away.version });
    expect(await save(metal.id, { label: "Stale", version: metal.version })).toMatchObject(CHANGED);
    expect(labels()).toEqual(["Before"]);
  });

  it("is refused over an entry that left the list and was brought back by its name", async () => {
    const metal = await add("metal", "Ti");
    await add("deposition_recipe", "Evaporation", { details: { stages: [{ metal: { kind: "listed", optionId: metal.id } }] } });
    await remove(metal.id, { confirmName: "Ti", version: metal.version });
    expect((await add("metal", "Ti")).id).toBe(metal.id);
    expect(await save(metal.id, { label: "Stale", version: metal.version })).toMatchObject(CHANGED);
  });
});

describe("a picture's address", () => {
  const fileOf = (id: number) =>
    (fixture.db.prepare("SELECT id FROM catalog_files WHERE option_id = ?").get(id) as { id: number }).id;

  it("never comes to show another entry's picture, however the first one went", async () => {
    const first = await add("resist", "R1");
    await upload(first.id, first.version, 1);
    const shown = fileOf(first.id);
    await upload(first.id, versionOf(first.id), 2);
    const replaced = fileOf(first.id);
    await remove(first.id, { confirmName: "R1", version: versionOf(first.id) });
    const next = await add("resist", "R2");
    await upload(next.id, next.version, 3);
    expect([replaced > shown, fileOf(next.id) > replaced]).toEqual([true, true]);
  });
});

describe("one person's own commands", () => {
  it("lets the picture follow the save it came with, and the next save follow both", async () => {
    const resist = await add("resist", "R1");
    const saved = (await save(resist.id, { label: "R2", version: resist.version })).option!;
    expect((await upload(resist.id, saved.version)).status).toBe(200);
    expect((await save(resist.id, { label: "R3", version: versionOf(resist.id) })).status).toBe(200);
    expect([labels(), pictures()]).toEqual([["R3"], 1]);
  });

  it("lets a save that changed nothing leave the other person's form good", async () => {
    const metal = await add("metal", "Ti");
    await save(metal.id, { label: "Ti", version: metal.version });
    expect((await save(metal.id, { label: "Cr", version: metal.version })).status).toBe(200);
  });
});

describe("a request that does not say what it saw", () => {
  it("is told to refresh, which is a window opened before the site was updated", async () => {
    const resist = await add("resist", "R1");
    const stale = { status: 409, code: "stale_state" };
    expect(await save(resist.id, { label: "R2" })).toMatchObject(stale);
    expect(await remove(resist.id, { confirmName: "R1" })).toMatchObject(stale);
    expect(await upload(resist.id, undefined)).toMatchObject(stale);
    expect([labels(), pictures()]).toEqual([["R1"], 0]);
  });
});

describe("the page", () => {
  it("opens each form with the version a save is compared with", async () => {
    const resist = await add("resist", "R1");
    const metal = await add("metal", "Ti");
    await upload(resist.id, resist.version);
    const { managedOptions } = await import("./step-catalog");
    const listing = managedOptions({} as never);
    expect([listing.resist[0]!.version, listing.metal[0]!.version]).toEqual([versionOf(resist.id), metal.version]);
  });
});

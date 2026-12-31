import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entryVersion } from "./catalog-entry-state";
import type { CatalogOptionId } from "./step-registry";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Who may write to the process catalog, taken through the real routes, and what
 * the same people still may not do.
 *
 * 아냐 단위 관리는 열어줘도 되긴할듯. 계정 관리는 관리자 메뉴에서만. And after it:
 * 아니 레시피 단위 보관하고 약품 레지스트 공정항목 관리도 운영 권한자가 쓸수있게
 * 해줘.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: async () => "ko" }));

type Routes = {
  collection: typeof import("@/app/api/beta/admin/catalog/route");
  one: typeof import("@/app/api/beta/admin/catalog/[id]/route");
  image: typeof import("@/app/api/beta/admin/catalog/[id]/image/route");
  accounts: typeof import("@/app/api/beta/admin/accounts/[id]/command/route");
  timetables: typeof import("@/app/api/beta/slot-timetables/route");
  placement: typeof import("@/app/api/beta/slot-timetables/placement/route");
  placeNow: typeof import("@/app/api/beta/slot-placement/route");
};

type Who = "designer" | "operator" | "admin";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

let fixture: MigratedDb;
let routes: Routes;
let createSession: typeof import("./session").createSession;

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

function signInAs(who: Who): number {
  const userId = insertPerson(`${who}_one`);
  if (who === "operator") {
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(userId, userId);
  }
  if (who === "admin") fixture.db.prepare("INSERT INTO site_admin (user_id) VALUES (?)").run(userId);
  cookie = createSession(fixture.db, userId as never);
  return userId;
}

function seedResist(label: string): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES ('resist', ?, ?)")
      .run(label, insertPerson(`seed_${label.toLowerCase()}`)).lastInsertRowid,
  );
}

function json(method: string, body: unknown): Request {
  return new Request("http://localhost/api/beta/admin/catalog", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function pictureForm(version: string): Request {
  const form = new FormData();
  form.set("version", version);
  form.set("file", new File([new Uint8Array(PNG)], "curve.png", { type: "image/png" }));
  return new Request("http://localhost/api/beta/admin/catalog/1/image", { method: "POST", body: form });
}

const at = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

/** Every write the catalog has, each answering with its status. */
async function writes(id: number): Promise<Record<string, number>> {
  const seen = () => entryVersion(fixture.db, id as CatalogOptionId)!;
  return {
    add: (await routes.collection.POST(json("POST", { catalogKey: "unit", label: "mTorr" }), at(0))).status,
    edit: (await routes.one.PATCH(json("PATCH", { label: "R2", version: seen() }), at(id))).status,
    picture: (await routes.image.POST(pictureForm(seen()), at(id))).status,
    remove: (await routes.one.DELETE(json("DELETE", { confirmName: "R2", version: seen() }), at(id))).status,
  };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  createSession = (await import("./session")).createSession;
  routes = {
    collection: await import("@/app/api/beta/admin/catalog/route"),
    one: await import("@/app/api/beta/admin/catalog/[id]/route"),
    image: await import("@/app/api/beta/admin/catalog/[id]/image/route"),
    accounts: await import("@/app/api/beta/admin/accounts/[id]/command/route"),
    timetables: await import("@/app/api/beta/slot-timetables/route"),
    placement: await import("@/app/api/beta/slot-timetables/placement/route"),
    placeNow: await import("@/app/api/beta/slot-placement/route"),
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("writing to the process catalog", () => {
  it("refuses every write from a designer without the grant", async () => {
    const id = seedResist("R1");
    signInAs("designer");
    expect(await writes(id)).toEqual({ add: 403, edit: 403, picture: 403, remove: 403 });
    expect(fixture.db.prepare("SELECT label FROM step_catalog_options").all()).toEqual([{ label: "R1" }]);
  });

  it.each<Who>(["operator", "admin"])("accepts every write from the %s", async (who) => {
    const id = seedResist("R1");
    signInAs(who);
    expect(await writes(id)).toEqual({ add: 200, edit: 200, picture: 200, remove: 200 });
  });
});

describe("the catalog page's door", () => {
  const open = async () => {
    const { default: Page } = await import("@/app/(beta)/admin/catalog/page");
    return Page({ searchParams: Promise.resolve({}) });
  };

  it("sends a designer home", async () => {
    signInAs("designer");
    await expect(open()).rejects.toThrow("redirect /");
  });

  it.each<Who>(["operator", "admin"])("opens for the %s", async (who) => {
    signInAs(who);
    await expect(open()).resolves.toBeTruthy();
  });
});

describe("what stays the site admin's", () => {
  it("sends an operator home from the accounts page", async () => {
    signInAs("operator");
    const { default: Page } = await import("@/app/(beta)/admin/accounts/page");
    await expect(Page()).rejects.toThrow("redirect /");
  });

  it("refuses an operator every account command, the grant they hold themselves included", async () => {
    signInAs("operator");
    const other = insertPerson("other_one");
    for (const command of [
      { type: "suspend", expectedFrom: "active" },
      { type: "set_slot_operator", granted: true, expectedFrom: "active" },
    ]) {
      expect((await routes.accounts.POST(json("POST", command), at(other))).status, command.type).toBe(403);
    }
    expect(fixture.db.prepare("SELECT status FROM users WHERE id = ?").get(other)).toEqual({ status: "active" });
  });

  it("refuses an operator the standing runs' schedules, their switch and their placement", async () => {
    signInAs("operator");
    const { DEFAULT_SLOT_TIMETABLE_SCHEDULES, SLOT_TIMETABLE_KEYS } = await import("./slot-timetables");
    const timetable = SLOT_TIMETABLE_KEYS[0];
    const reschedule = { timetable, ...DEFAULT_SLOT_TIMETABLE_SCHEDULES[timetable] };
    expect((await routes.placement.POST(json("POST", { timetable, placing: false }), at(0))).status).toBe(403);
    expect((await routes.placeNow.POST(json("POST", {}), at(0))).status).toBe(403);
    expect((await routes.timetables.POST(json("POST", reschedule), at(0))).status).toBe(403);
  });
});

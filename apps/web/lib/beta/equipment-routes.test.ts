import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Who may write to the machine registry, taken through the real routes.
 *
 * Under lib/ because vitest.config.ts collects lib/**\/*.test.ts only.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Routes = {
  collection: typeof import("@/app/api/beta/equipment/route");
  one: typeof import("@/app/api/beta/equipment/[id]/route");
  status: typeof import("@/app/api/beta/equipment/[id]/status/route");
  photo: typeof import("@/app/api/beta/equipment/[id]/photo/route");
  manual: typeof import("@/app/api/beta/equipment/[id]/manual/route");
};

let fixture: MigratedDb;
let routes: Routes;
let createSession: typeof import("./session").createSession;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

type Who = "designer" | "operator" | "admin";

function signInAs(who: Who): void {
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(`${who}_one`, `Person ${who}`, `${who}_one@lab.example`).lastInsertRowid,
  );
  if (who === "operator") {
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(userId, userId);
  }
  if (who === "admin") fixture.db.prepare("INSERT INTO site_admin (user_id) VALUES (?)").run(userId);
  cookie = createSession(fixture.db, userId as never);
}

function seedMachine(): number {
  const creator = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('seed_one', 'Seed', 'seed_one@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare("INSERT INTO equipment (group_key, name, created_by_user_id) VALUES ('etch', 'RIE 1', ?)")
      .run(creator).lastInsertRowid,
  );
}

function json(method: string, body: unknown): Request {
  return new Request("http://localhost/api/beta/equipment", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function photoForm(): Request {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(PNG)], "tool.png", { type: "image/png" }));
  return new Request("http://localhost/api/beta/equipment/1/photo", { method: "POST", body: form });
}

function manualForm(filename: string, content = "%PDF-1.7 a few bytes"): Request {
  const form = new FormData();
  form.set("file", new File([content], filename, { type: "application/pdf" }));
  return new Request("http://localhost/api/beta/equipment/1/manual", { method: "POST", body: form });
}

function at(id: number) {
  return { params: Promise.resolve({ id: String(id) }) };
}

const DRAFT = { group: "etch", name: "ICP", institution: "", info: "", spec: [], capabilities: [], method: null, directUse: true, sampleSizes: [], substrates: [], etchMaterials: [] };

/** Every write the registry has, each answering with its status. */
async function writes(id: number): Promise<Record<string, number>> {
  return {
    create: (await routes.collection.POST(json("POST", DRAFT), at(0))).status,
    update: (await routes.one.PATCH(json("PATCH", { ...DRAFT, name: "RIE 9" }), at(id))).status,
    status: (await routes.status.POST(json("POST", { kind: "unavailable", reason: "pump down" }), at(id))).status,
    photo: (await routes.photo.POST(photoForm(), at(id))).status,
    manual: (await routes.manual.POST(manualForm("manual.pdf"), at(id))).status,
    removeManual: (await routes.manual.DELETE(json("DELETE", {}), at(id))).status,
    removePhoto: (await routes.photo.DELETE(json("DELETE", {}), at(id))).status,
    remove: (await routes.one.DELETE(json("DELETE", {}), at(id))).status,
  };
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  createSession = (await import("./session")).createSession;
  routes = {
    collection: await import("@/app/api/beta/equipment/route"),
    one: await import("@/app/api/beta/equipment/[id]/route"),
    status: await import("@/app/api/beta/equipment/[id]/status/route"),
    photo: await import("@/app/api/beta/equipment/[id]/photo/route"),
    manual: await import("@/app/api/beta/equipment/[id]/manual/route"),
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("writing to the machine registry", () => {
  it("refuses every write from a designer without the grant", async () => {
    const id = seedMachine();
    signInAs("designer");
    expect(await writes(id)).toEqual({
      create: 403,
      update: 403,
      status: 403,
      photo: 403,
      manual: 403,
      removeManual: 403,
      removePhoto: 403,
      remove: 403,
    });
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment").get()).toEqual({ n: 1 });
  });

  it.each<Who>(["operator", "admin"])("accepts every write from the %s", async (who) => {
    const id = seedMachine();
    signInAs(who);
    expect(await writes(id)).toEqual({
      create: 200,
      update: 200,
      status: 200,
      photo: 200,
      manual: 200,
      removeManual: 200,
      removePhoto: 200,
      remove: 200,
    });
  });

  it("refuses a signed-out request before it reads the body", async () => {
    const response = await routes.collection.POST(json("POST", DRAFT), at(0));
    expect(response.status).toBe(401);
  });
});

describe("reading a machine's photo", () => {
  it("serves the photo to a designer, as the type it was sniffed as", async () => {
    const id = seedMachine();
    signInAs("operator");
    expect((await routes.photo.POST(photoForm(), at(id))).status).toBe(200);

    signInAs("designer");
    const response = await routes.photo.GET(new Request("http://localhost/"), at(id));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("lets the browser keep the photo only under the address of the bytes it holds", async () => {
    const id = seedMachine();
    signInAs("operator");
    await routes.photo.POST(photoForm(), at(id));
    const { readEquipment } = await import("./equipment");
    const version = readEquipment(id as never)!.photo!.version;
    const cacheOf = async (query: string) =>
      (await routes.photo.GET(new Request(`http://localhost/api/beta/equipment/${id}/photo${query}`), at(id))).headers.get(
        "cache-control",
      );

    expect(await cacheOf(`?v=${version}`)).toBe("private, max-age=31536000, immutable");
    for (const other of ["", "?v=", "?v=0000000000000000"]) expect(await cacheOf(other)).toContain("no-store");
  });

  it("answers 404 for a machine with no photo", async () => {
    const id = seedMachine();
    signInAs("designer");
    expect((await routes.photo.GET(new Request("http://localhost/"), at(id))).status).toBe(404);
  });
});

describe("downloading a machine's manual", () => {
  const read = (id: number) => routes.manual.GET(new Request("http://localhost/"), at(id));

  it("hands a designer the file as an attachment under its own Korean name", async () => {
    const id = seedMachine();
    signInAs("operator");
    expect((await routes.manual.POST(manualForm("식각 장비 사용법.pdf"), at(id))).status).toBe(200);

    signInAs("designer");
    const response = await read(id);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("%PDF-1.7 a few bytes");
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const disposition = response.headers.get("content-disposition")!;
    expect(disposition).toMatch(/^attachment;/);
    expect(decodeURIComponent(disposition.split("filename*=UTF-8''")[1])).toBe("식각 장비 사용법.pdf");
  });

  it("answers the refusal's own code for a file that is not a PDF", async () => {
    const id = seedMachine();
    signInAs("operator");
    const response = await routes.manual.POST(manualForm("manual.pdf", "<html>"), at(id));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("equipment_manual_unreadable");
  });

  it("answers 404 for a machine with no manual and 401 signed out", async () => {
    const id = seedMachine();
    expect((await read(id)).status).toBe(401);
    signInAs("designer");
    expect((await read(id)).status).toBe(404);
  });
});

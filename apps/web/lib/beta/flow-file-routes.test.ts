import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** The flow file's four routes and the command, as a browser reaches them. */

let cookie: string | undefined;
let lang: "ko" | "en" = "ko";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: async () => lang }));

let fixture: MigratedDb;
let routes: {
  readonly flows: typeof import("@/app/api/beta/flows/route");
  readonly check: typeof import("@/app/api/beta/flows/file/check/route");
  readonly guide: typeof import("@/app/api/beta/flows/file/guide/route");
  readonly example: typeof import("@/app/api/beta/flows/file/example/route");
  readonly one: typeof import("@/app/api/beta/flows/file/[id]/route");
};
let createSession: typeof import("./session").createSession;

function signInAs(username: string): void {
  const userId = fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
    )
    .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid;
  cookie = createSession(fixture.db, Number(userId) as never);
}

function post(body: unknown): Request {
  return new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
}

/** What Next 16 really hands a route with no dynamic segment. An empty object here hid a 400 on the guide and the example. */
const nothing = { params: Promise.resolve(undefined as never) };
const get = new Request("http://localhost/x");

function rowsIn(table: string): number {
  return (fixture.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  cookie = undefined;
  lang = "ko";
  routes = {
    flows: await import("@/app/api/beta/flows/route"),
    check: await import("@/app/api/beta/flows/file/check/route"),
    guide: await import("@/app/api/beta/flows/file/guide/route"),
    example: await import("@/app/api/beta/flows/file/example/route"),
    one: await import("@/app/api/beta/flows/file/[id]/route"),
  };
  ({ createSession } = await import("./session"));
});

afterEach(() => fixture.close());

describe("the flow file's routes", () => {
  it("turn away a reader who is not signed in", async () => {
    const answers = [
      await routes.guide.GET(get, nothing),
      await routes.example.GET(get, nothing),
      await routes.one.GET(get, { params: Promise.resolve({ id: "1" }) }),
      await routes.check.POST(post({ text: "{}" }), nothing),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401, 401]);
  });

  it("take the example they hand out from the check through to a flow and out again", async () => {
    signInAs("designer_one");
    for (const reader of ["ko", "en"] as const) {
      lang = reader;
      const example = await (await routes.example.GET(get, nothing)).text();
      const checked = await (await routes.check.POST(post({ text: example }), nothing)).json();
      expect(checked).toMatchObject({ ok: true, preview: { layoutId: null } });
      expect(checked.preview.steps).toHaveLength(7);
      expect(checked.preview.steps[2].process).toContain(reader === "ko" ? "의뢰 묶음" : "commission");
      expect(checked.preview.steps[1].planned.join("\n")).toContain("60");

      const made = await (
        await routes.flows.POST(
          post({ type: "create_chip_from_file", text: example, name: checked.preview.name, layoutId: null, fingerprint: checked.fingerprint }),
          nothing,
        )
      ).json();
      const again = await routes.one.GET(get, { params: Promise.resolve({ id: String(made.chip.id) }) });
      const file = await again.json();
      expect(file).toMatchObject({ name: checked.preview.name, notices: [] });
      expect(JSON.parse(file.text)).toMatchObject({ name: checked.preview.name, ebeam: "commissioned" });
    }
  });

  it("answer a wrong file with its problems and write nothing", async () => {
    signInAs("designer_one");
    const wrong = await routes.check.POST(post({ text: "안녕하세요" }), nothing);
    expect(wrong.status).toBe(200);
    expect(await wrong.json()).toMatchObject({ ok: false, problems: [{ where: "1번째 줄" }], more: 0 });

    const refused = await routes.flows.POST(
      post({ type: "create_chip_from_file", text: "안녕하세요", name: "이름", layoutId: null, fingerprint: "x" }),
      nothing,
    );
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: { code: "flow_file_invalid" } });
    expect(rowsIn("chips")).toBe(0);
  });

  it("answer with the layouts as they are at the check and not as the page had them", async () => {
    signInAs("designer_one");
    const text = JSON.stringify({ format: "fab-flow", version: 1, name: "보기", ebeam: "self_run", substrate: "기판", layout: "새것.gds", steps: [] });
    const before = await (await routes.check.POST(post({ text }), nothing)).json();
    expect(before).toMatchObject({ ok: true, preview: { layoutId: null }, layouts: [] });
    const fileId = fixture.db
      .prepare("INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind) SELECT id, 'x.gds', 1, 'x', 'gds' FROM users")
      .run().lastInsertRowid;
    const layer = { layer: 7, datatype: 0, area_um2: 1, bbox: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 } };
    const id = Number(
      fixture.db
        .prepare(
          `INSERT INTO layouts (owner_user_id, original_filename, layers_json, bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
           SELECT id, '새것.gds', ?, 0, 0, 1, 1, ? FROM users`,
        )
        .run(JSON.stringify([layer]), fileId).lastInsertRowid,
    );
    const after = await (await routes.check.POST(post({ text }), nothing)).json();
    expect(after).toMatchObject({ preview: { layoutId: id }, layouts: [{ id, name: "새것.gds", analysis: "ready", layers: ["7/0"] }] });
    // Which layout is suggested is no part of the plan: the designer may choose another.
    expect(after.fingerprint).toBe(before.fingerprint);
  });

  it("turn away a body far past a file's size before reading what is in it", async () => {
    signInAs("designer_one");
    const huge = `{"text": "${"가".repeat(1_500_000)}`;
    for (const route of [routes.check, routes.flows]) {
      const counted = await route.POST(new Request("http://localhost/x", { method: "POST", body: huge }), nothing);
      expect(counted.status).toBe(413);
      expect(await counted.json()).toMatchObject({ error: { code: "body_too_large" } });
      const declared = new Request("http://localhost/x", { method: "POST", body: "{}", headers: { "content-length": "9000000" } });
      expect((await route.POST(declared, nothing)).status).toBe(413);
    }
    // One just past the file's own limit is still answered in words.
    const over = await routes.check.POST(post({ text: "가".repeat(400_000) }), nothing);
    expect(await over.json()).toMatchObject({ ok: false, problems: [{ says: expect.stringContaining("MB까지") }] });
  });

  it("hand a guide in the reader's language, with today on it", async () => {
    signInAs("designer_one");
    lang = "en";
    const guide = await routes.guide.GET(get, nothing);
    expect(guide.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(guide.headers.get("cache-control")).toBe("private, no-store");
    const { labToday } = await import("./lab-time");
    expect(await guide.text()).toContain(labToday());
  });
});

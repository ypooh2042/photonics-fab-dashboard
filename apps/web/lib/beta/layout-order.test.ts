import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The order a designer sets on their own layouts, through the route the page
 * posts to and read back through the listing every page reads.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  enqueueLayout: typeof import("./layouts").enqueueLayout;
  deleteLayout: typeof import("./layouts").deleteLayout;
  listLayouts: typeof import("./layouts").listLayouts;
  createSession: typeof import("./session").createSession;
  order: typeof import("@/app/api/beta/layouts/order/route").POST;
};

let fixture: MigratedDb;
let mod: Modules;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  const layouts = await import("./layouts");
  const session = await import("./session");
  const route = await import("@/app/api/beta/layouts/order/route");
  mod = {
    enqueueLayout: layouts.enqueueLayout,
    deleteLayout: layouts.deleteLayout,
    listLayouts: layouts.listLayouts,
    createSession: session.createSession,
    order: route.POST,
  };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

function designer(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return {
    userId: id,
    username,
    displayName: `Designer ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

/** Uploads, oldest first, and answers their ids in that order. */
function upload(owner: ActiveCaller, ...names: string[]): number[] {
  return names.map(
    (name) => mod.enqueueLayout(owner, { originalFilename: name, gds: Buffer.from(`GDS ${name}`), tone: null }).id,
  );
}

function shelf(owner: ActiveCaller): string[] {
  return mod.listLayouts(owner).map((layout) => layout.originalFilename);
}

function post(owner: ActiveCaller, order: readonly number[]): Promise<Response> {
  cookie = mod.createSession(fixture.db, owner.userId as never);
  return mod.order(
    new Request("http://localhost/api/beta/layouts/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ order }),
    }),
    { params: Promise.resolve({}) },
  );
}

describe("the order a designer sets", () => {
  it("lists a shelf nobody has reordered newest first, as it always did", () => {
    const owner = designer("designer_one");
    upload(owner, "a.gds", "b.gds", "c.gds");

    expect(shelf(owner)).toEqual(["c.gds", "b.gds", "a.gds"]);
  });

  it("persists the order sent and reads it back on the next listing", async () => {
    const owner = designer("designer_one");
    const [a, b, c] = upload(owner, "a.gds", "b.gds", "c.gds");

    const answer = await post(owner, [b, a, c]);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ order: [b, a, c] });
    expect(shelf(owner)).toEqual(["b.gds", "a.gds", "c.gds"]);
  });

  it("lands on the same order when the same request arrives twice", async () => {
    const owner = designer("designer_one");
    const [a, b, c] = upload(owner, "a.gds", "b.gds", "c.gds");

    await post(owner, [a, c, b]);
    const stored = fixture.db.prepare("SELECT id, sort_order FROM layouts ORDER BY id").all();
    await post(owner, [a, c, b]);

    expect(fixture.db.prepare("SELECT id, sort_order FROM layouts ORDER BY id").all()).toEqual(stored);
    expect(shelf(owner)).toEqual(["a.gds", "c.gds", "b.gds"]);
  });

  it("covers layouts still being analyzed, which is every layout an upload makes", async () => {
    const owner = designer("designer_one");
    const [a, b] = upload(owner, "a.gds", "b.gds");

    await post(owner, [a, b]);

    expect(mod.listLayouts(owner).map((layout) => [layout.originalFilename, layout.analysis])).toEqual([
      ["a.gds", "waiting"],
      ["b.gds", "waiting"],
    ]);
  });

  it("puts a new upload at the front of a reordered shelf", async () => {
    const owner = designer("designer_one");
    const [a, b] = upload(owner, "a.gds", "b.gds");
    await post(owner, [a, b]);

    upload(owner, "new.gds");

    expect(shelf(owner)).toEqual(["new.gds", "a.gds", "b.gds"]);
  });
});

describe("what a request cannot reach", () => {
  it("leaves another designer's layouts where they were", async () => {
    const mine = designer("designer_one");
    const theirs = designer("designer_two");
    const [a, b] = upload(mine, "a.gds", "b.gds");
    const [x, y] = upload(theirs, "x.gds", "y.gds");
    const before = fixture.db.prepare("SELECT sort_order FROM layouts WHERE owner_user_id = ? ORDER BY id").all(theirs.userId);

    const answer = await post(mine, [x, a, y, b]);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ order: [a, b] });
    expect(fixture.db.prepare("SELECT sort_order FROM layouts WHERE owner_user_id = ? ORDER BY id").all(theirs.userId)).toEqual(
      before,
    );
    expect(shelf(theirs)).toEqual(["y.gds", "x.gds"]);
  });

  it("ignores a deleted layout a stale page still names, and orders the rest", async () => {
    const owner = designer("designer_one");
    const [a, b, c] = upload(owner, "a.gds", "b.gds", "c.gds");
    mod.deleteLayout(owner, b as never);

    const answer = await post(owner, [c, b, a]);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ order: [c, a] });
    expect(shelf(owner)).toEqual(["c.gds", "a.gds"]);
  });

  it("puts a layout the page did not know about first", async () => {
    const owner = designer("designer_one");
    const [a, b] = upload(owner, "a.gds", "b.gds");
    const [late] = upload(owner, "late.gds");

    await post(owner, [a, b]);

    expect(shelf(owner)).toEqual(["late.gds", "a.gds", "b.gds"]);
    expect(late).toBeGreaterThan(b);
  });

  it("refuses a body naming one layout twice and changes nothing", async () => {
    const owner = designer("designer_one");
    const [a, b] = upload(owner, "a.gds", "b.gds");

    const answer = await post(owner, [a, a, b]);

    expect(answer.status).toBe(400);
    expect(shelf(owner)).toEqual(["b.gds", "a.gds"]);
  });
});

describe("0055 on a database that already holds layouts", () => {
  it("numbers every designer's shelf in the order it was listed before", async () => {
    const partial = await createDbAtVersion(54);
    try {
      const db = partial.db;
      const user = (name: string) =>
        Number(
          db
            .prepare(
              `INSERT INTO users (username, display_name, email, password_hash, status)
               VALUES (?, ?, ?, 'x', 'active')`,
            )
            .run(name, name, `${name}@lab.example`).lastInsertRowid,
        );
      const one = user("one");
      const two = user("two");
      const layout = (owner: number, name: string, createdAt: string) => {
        const file = Number(
          db
            .prepare(
              `INSERT INTO layout_files (owner_user_id, kind, relative_path, byte_size, sha256)
               VALUES (?, 'gds', ?, 1, ?)`,
            )
            .run(owner, `${name}.gds`, name.padEnd(64, "0")).lastInsertRowid,
        );
        db.prepare(
          `INSERT INTO layouts (owner_user_id, original_filename, gds_file_id, analysis_state, created_at)
           VALUES (?, ?, ?, 'waiting', ?)`,
        ).run(owner, name, file, createdAt);
      };
      layout(one, "old", "2026-01-01 00:00:00");
      layout(two, "theirs", "2026-01-02 00:00:00");
      layout(one, "tie-first", "2026-01-03 00:00:00");
      layout(one, "tie-second", "2026-01-03 00:00:00");

      await partial.applyRest();

      expect(
        partial.db.prepare("SELECT original_filename, sort_order FROM layouts ORDER BY owner_user_id, sort_order").all(),
      ).toEqual([
        { original_filename: "tie-second", sort_order: 1 },
        { original_filename: "tie-first", sort_order: 2 },
        { original_filename: "old", sort_order: 3 },
        { original_filename: "theirs", sort_order: 1 },
      ]);
    } finally {
      partial.close();
    }
  });
});

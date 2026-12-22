import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The preview a designer's browser actually receives, taken through the real
 * download route rather than asserted on the row behind it. The content type is
 * the whole point of storing the kind, and it is the one thing a row read
 * cannot show: a PNG answered as image/svg+xml renders as nothing.
 *
 * Under lib/ because apps/web/vitest.config.ts collects lib/**\/*.test.ts, so a
 * file beside the route would never run.
 */

/** The cookie the mocked next/headers hands back, so each case picks who is asking. */
let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  readyLayout: typeof import("./testing/ready-layout").readyLayout;
  createSession: typeof import("./session").createSession;
  GET: typeof import("@/app/api/beta/files/[id]/route").GET;
};

const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

let fixture: MigratedDb;
let mod: Modules;

function analysis(overrides: Partial<LayoutAnalysis> = {}): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: 1234.5, bbox: { xmin: -50, ymin: -50, xmax: 50, ymax: 50 } }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
    png_base64: "",
    overall_bbox: { xmin: -7000, ymin: -7000, xmax: 7000, ymax: 7000 },
    ...overrides,
  };
}

function signIn(username: string): ActiveCaller {
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  cookie = mod.createSession(fixture.db, userId as never);
  return {
    userId,
    username,
    displayName: `Designer ${username}`,
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: false,
  } as unknown as ActiveCaller;
}

function download(fileId: number): Promise<Response> {
  return mod.GET(new Request(`http://localhost/api/beta/files/${fileId}`), {
    params: Promise.resolve({ id: String(fileId) }),
  });
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  const ready = await import("./testing/ready-layout");
  const session = await import("./session");
  const route = await import("@/app/api/beta/files/[id]/route");
  mod = { readyLayout: ready.readyLayout, createSession: session.createSession, GET: route.GET };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("downloading the preview of a layout", () => {
  it("answers a PNG preview as image/png, with the bytes the analyzer drew", async () => {
    const owner = signIn("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    const response = await download(layout.previewFileId!);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(Buffer.from(ONE_PIXEL_PNG, "base64"));
  });

  it("answers the pattern document as image/svg+xml", async () => {
    const owner = signIn("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis({ png_base64: "" }),
      tone: null,
    });

    const response = await download(layout.patternSvgFileId!);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
  });

  it("stops serving a preview once its layout is deleted", async () => {
    const owner = signIn("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    const previewId = layout.previewFileId!;
    const layoutsModule = await import("./layouts");

    layoutsModule.deleteLayout(owner, layout.id);

    expect((await download(previewId)).status).toBe(404);
  });

  it("answers another designer's preview the way it answers one that never existed", async () => {
    const owner = signIn("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    signIn("designer_two");

    expect((await download(layout.previewFileId!)).status).toBe(404);
    expect((await download(9999)).status).toBe(404);
  });
});

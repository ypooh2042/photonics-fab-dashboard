import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The layouts module against a real migrated database and a real temporary
 * data directory. The quota and the bytes on disk are the two things an upload
 * can disagree about, so both are read back on every case.
 *
 * The conversion route is driven here too, and `stubSidecar` below is what made
 * that possible: a case that has to show a refusal leaving no row behind needs
 * the database this file already builds, and the one thing it was missing was
 * somewhere for the accepted case's sidecar call to land.
 */

/** The session cookie the mocked next/headers hands back, so a case can say who is asking. */
let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

// The conversion's output joins the analysis queue, which layout-analysis-queue.test.ts
// drives; started here, it would outlive the case that started it.
vi.mock("@/lib/beta/layout-analysis-queue", () => ({ kickLayoutAnalysis: () => undefined }));

type Modules = {
  readyLayout: typeof import("./testing/ready-layout").readyLayout;
  deleteLayout: typeof import("./layouts").deleteLayout;
  listLayouts: typeof import("./layouts").listLayouts;
  renameLayout: typeof import("./layouts").renameLayout;
  downloadNameFor: typeof import("./layouts").downloadNameFor;
  attachPatternDocument: typeof import("./layouts").attachPatternDocument;
  patternDocumentOf: typeof import("./layouts").patternDocumentOf;
  enqueueConversion: typeof import("./layouts").enqueueConversion;
  findOwnedLayoutFile: typeof import("./storage").findOwnedLayoutFile;
  getStorageUsage: typeof import("./storage").getStorageUsage;
  createSession: typeof import("./session").createSession;
  convert: typeof import("@/app/api/beta/layouts/convert/route").POST;
};

let fixture: MigratedDb;
let mod: Modules;

/**
 * The analyzer's per-layer document, which upload keeps as a third file from
 * 0041 and which this fixture's default `svg` is. Named because almost every
 * byte figure below is the sum of the GDS, the preview and this, and a literal
 * at each of them is three places to get the arithmetic wrong.
 */
const LAYER_SVG = "<svg xmlns='http://www.w3.org/2000/svg'></svg>";

function analysis(overrides: Partial<LayoutAnalysis> = {}): LayoutAnalysis {
  return {
    layers: [
      { layer: 1, datatype: 0, area_um2: 1234.5, bbox: { xmin: -50, ymin: -50, xmax: 50, ymax: 50 } },
      { layer: 99, datatype: 0, area_um2: 400, bbox: { xmin: -7000, ymin: -7000, xmax: 7000, ymax: 7000 } },
    ],
    svg: LAYER_SVG,
    png_base64: "",
    overall_bbox: { xmin: -7000, ymin: -7000, xmax: 7000, ymax: 7000 },
    ...overrides,
  };
}

/**
 * A real 1x1 PNG, so the fallback below is tested against a file the signature
 * check accepts rather than against a fixture merely shaped like one.
 */
const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

function insertOwner(username: string, quotaBytes = 2147483648): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', ?)`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`, quotaBytes).lastInsertRowid,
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

function storageDirOf(caller: ActiveCaller): string {
  return path.join(fixture.dataRoot, "layouts", `u${caller.userId}`);
}

function storedFiles(caller: ActiveCaller): string[] {
  const dir = storageDirOf(caller);
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}

function kindOf(fileId: number): string {
  return (fixture.db.prepare("SELECT kind FROM layout_files WHERE id = ?").get(fileId) as { kind: string })
    .kind;
}

function pathOf(fileId: number): string {
  return (
    fixture.db.prepare("SELECT relative_path AS p FROM layout_files WHERE id = ?").get(fileId) as {
      p: string;
    }
  ).p;
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

/**
 * A sidecar that answers one `/convert-positive` and records that it was asked.
 *
 * Recording the call is half of what the refusal cases assert. A gap the route
 * turns down must leave no row, and the cheaper proof that it was turned down
 * at the boundary rather than after the work is that nothing was ever sent.
 */
let sidecar: Server | undefined;
const sidecarSockets = new Set<{ destroy(): void }>();

function stubSidecar(handler: RequestListener): Promise<void> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.on("connection", (socket) => {
      sidecarSockets.add(socket);
      socket.on("close", () => sidecarSockets.delete(socket));
    });
    sidecar = server;
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      process.env.GDS_ANALYZER_URL = `http://127.0.0.1:${
        typeof address === "object" && address ? address.port : 0
      }`;
      resolve();
    });
  });
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  const layouts = await import("./layouts");
  const storage = await import("./storage");
  const session = await import("./session");
  const convertRoute = await import("@/app/api/beta/layouts/convert/route");
  mod = {
    createSession: session.createSession,
    convert: convertRoute.POST,
    readyLayout: (await import("./testing/ready-layout")).readyLayout,
    deleteLayout: layouts.deleteLayout,
    listLayouts: layouts.listLayouts,
    renameLayout: layouts.renameLayout,
    downloadNameFor: layouts.downloadNameFor,
    attachPatternDocument: layouts.attachPatternDocument,
    patternDocumentOf: layouts.patternDocumentOf,
    enqueueConversion: layouts.enqueueConversion,
    findOwnedLayoutFile: storage.findOwnedLayoutFile,
    getStorageUsage: storage.getStorageUsage,
  };
});

afterEach(async () => {
  fixture.close();
  delete process.env.DB_PATH;
  delete process.env.GDS_ANALYZER_URL;
  if (sidecar) {
    const server = sidecar;
    sidecar = undefined;
    for (const socket of sidecarSockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

describe("recording an uploaded layout", () => {
  it("stores the analyzer's numbers as they arrived, the bbox included", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis(),
      tone: null,
    });

    expect(layout.originalFilename).toBe("ring resonator.gds");
    expect(layout.layers.map((entry) => [entry.layer, entry.area_um2])).toEqual([
      [1, 1234.5],
      [99, 400],
    ]);
    expect(layout.bbox).toEqual({ xmin: -7000, ymin: -7000, xmax: 7000, ymax: 7000 });
    expect(mod.listLayouts(owner).map((entry) => entry.id)).toEqual([layout.id]);
  });

  it("puts the bytes under the owner's own directory and counts them against the quota", () => {
    const owner = insertOwner("designer_one");
    const gds = Buffer.from("G".repeat(500));
    const svg = "<svg></svg>";

    mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds,
      analysis: analysis({ svg, png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    const files = storedFiles(owner);
    // The GDS, the PNG preview, and the per-layer document the figure draws from.
    expect(files).toHaveLength(3);
    expect(files.filter((name) => name.endsWith(".gds"))).toHaveLength(1);
    expect(readFileSync(path.join(storageDirOf(owner), files.find((n) => n.endsWith(".gds"))!))).toEqual(gds);
    expect(mod.getStorageUsage(owner)).toMatchObject({
      usedBytes:
        gds.byteLength + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength + Buffer.byteLength(svg),
      layoutCount: 1,
    });
  });

  /**
   * D199. The owner read `저장된 파일 수 14` over seven layouts and reported it
   * as double, and it was: the figure was `layout_files` rows and every layout
   * carries the analyzer's preview beside its GDS.
   *
   * Both halves in one case, because the fix is that they disagree on purpose.
   * The count is per layout and the bytes are per file, so a test that asserted
   * only the count would pass just as well if the preview had stopped being
   * charged for.
   */
  it("counts the layout once and every file it came to against the bytes", () => {
    const owner = insertOwner("designer_one");
    const gds = Buffer.from("G".repeat(500));
    const svg = "<svg></svg>";

    mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds,
      analysis: analysis({ svg, png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    // Three rows and one layout from 0041, where it was two and one. The
    // figure a reader reads is still per layout and the bytes are still per
    // file, which is the disagreement this case is for rather than the numbers.
    expect(countOf("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?", owner.userId)).toBe(3);
    expect(mod.getStorageUsage(owner)).toMatchObject({
      layoutCount: 1,
      usedBytes: gds.byteLength + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength + Buffer.byteLength(svg),
    });
  });

  /** A layout whose analysis drew nothing is one file and still one layout, so the count is not `rows / 2`. */
  it("counts a layout that arrived with no preview the same once", () => {
    const owner = insertOwner("designer_one");
    const gds = Buffer.from("G".repeat(500));

    mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds,
      analysis: analysis({ svg: "", png_base64: "" }),
      tone: null,
    });

    expect(countOf("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?", owner.userId)).toBe(1);
    expect(mod.getStorageUsage(owner)).toMatchObject({ layoutCount: 1, usedBytes: gds.byteLength });
  });

  /**
   * The upload route reads the request body once and hands that one buffer to
   * both the analyzer and this, so a truncated or re-sliced read would be
   * invisible except here. The digest is compared against the bytes handed in
   * and against the one the row records, because the row's sha256 is what a
   * download and any later audit trust rather than re-reading the file.
   *
   * 3 MiB, since a payload small enough to move in one piece proves nothing
   * about a partial read.
   */
  it("stores the bytes it was handed byte for byte, and records their digest", () => {
    const owner = insertOwner("designer_one");
    const gds = randomBytes(3 * 1024 * 1024);

    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds,
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    const stored = storedFiles(owner);
    expect(stored).toHaveLength(1);
    const onDisk = readFileSync(path.join(storageDirOf(owner), stored[0]));
    const digest = createHash("sha256").update(gds).digest("hex");

    expect(onDisk.byteLength).toBe(gds.byteLength);
    expect(createHash("sha256").update(onDisk).digest("hex")).toBe(digest);
    expect(
      fixture.db.prepare("SELECT sha256, byte_size FROM layout_files WHERE id = ?").get(layout.gdsFileId),
    ).toEqual({ sha256: digest, byte_size: gds.byteLength });
  });

  it("keeps the designer's name readable without letting it reach the filesystem", () => {
    const owner = insertOwner("designer_one");

    mod.readyLayout(owner, {
      originalFilename: "../../etc/passwd.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    const stored = storedFiles(owner);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatch(/^[0-9a-f]{12}_[a-z0-9._-]+\.gds$/);
    expect(existsSync(path.join(fixture.dataRoot, "etc"))).toBe(false);
  });

  it("records no preview when the analyzer had nothing to draw", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "empty.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "   ", layers: [] }),
      tone: null,
    });

    expect(layout.previewFileId).toBeNull();
    expect(storedFiles(owner)).toHaveLength(1);
  });

  it("lets two owners each store a layout of the same name", () => {
    const first = insertOwner("designer_one");
    const second = insertOwner("designer_two");

    mod.readyLayout(first, { originalFilename: "chip.gds", gds: Buffer.from("A"), analysis: analysis(), tone: null });
    expect(() =>
      mod.readyLayout(second, { originalFilename: "chip.gds", gds: Buffer.from("B"), analysis: analysis(), tone: null }),
    ).not.toThrow();

    expect(mod.listLayouts(first)).toHaveLength(1);
    expect(mod.listLayouts(second)).toHaveLength(1);
  });
});

describe("which drawing becomes the stored preview", () => {
  it("stores the PNG, so the page gets the preview a browser can actually render", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    expect(layout.previewFileId).not.toBeNull();
    expect(kindOf(layout.previewFileId!)).toBe("png");
    expect(storedFiles(owner).filter((name) => name.endsWith(".png"))).toHaveLength(1);
    // The preview is the PNG and nothing else is. The per-layer document is
    // stored beside it under its own extension, which is what this asks about
    // rather than about `.svg` files in general: the point #141 made is that
    // the picture a shelf shows may not be the one with the markers in it.
    expect(pathOf(layout.previewFileId!)).toMatch(/\.png$/);
    expect(pathOf(layout.patternSvgFileId!)).toMatch(/\.layers\.svg$/);
    expect(mod.getStorageUsage(owner)).toMatchObject({
      usedBytes: 400 + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength + Buffer.byteLength(LAYER_SVG),
      layoutCount: 1,
    });
  });

  /**
   * The flat SVG draws layer 100, and a card shows its preview in an `<img>`
   * that no stylesheet can reach into, so an SVG preview is a thumbnail with the
   * field blocks on it. The owner's rule is that a thumbnail never shows them. No preview is the answer, and the pattern document is still kept.
   */
  it("stores no preview when the analyzer sent no PNG, and keeps the pattern document", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: "" }),
      tone: null,
    });

    expect(layout.previewFileId).toBeNull();
    expect(pathOf(layout.patternSvgFileId!)).toMatch(/\.layers\.svg$/);
    expect(storedFiles(owner)).toHaveLength(2);
    expect(mod.getStorageUsage(owner).usedBytes).toBe(400 + Buffer.byteLength(LAYER_SVG));
  });

  it("stores no preview rather than bytes that are not a PNG", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: Buffer.from("not a png").toString("base64") }),
      tone: null,
    });

    expect(layout.previewFileId).toBeNull();
    expect(storedFiles(owner).filter((name) => name.endsWith(".png"))).toHaveLength(0);
  });

  /**
   * A row stored before PNG previews existed names a flat SVG in svg_file_id.
   * Its bytes are still on the disk and still charged, and the card must not
   * draw them, so the row reads as having no preview.
   */
  it("reads a legacy row whose preview is an SVG as having no preview", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "legacy.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    fixture.db
      .prepare("UPDATE layout_files SET kind = 'svg' WHERE id = ?")
      .run(layout.previewFileId);

    const [listed] = mod.listLayouts(owner);
    expect(listed.analysis).toBe("ready");
    expect(listed.analysis === "ready" ? listed.previewFileId : "not ready").toBeNull();
  });

  it("records no preview when the analyzer drew neither", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "empty.gds",
      gds: Buffer.from("G"),
      analysis: analysis({ svg: "  ", png_base64: "", layers: [] }),
      tone: null,
    });

    expect(layout.previewFileId).toBeNull();
    expect(storedFiles(owner)).toHaveLength(1);
  });
});

/**
 * Unit 144. The figure beside the exposure layer list draws the layout's own
 * polygons, which means upload has to keep the drawing the analyzer has always
 * sent and that the preview pick dropped. These cases are about the third file alone;
 * every one of them reads the preview back as well, because the one thing that
 * must not change is which picture a shelf and a hero show.
 */
describe("the per-layer document the exposure figure draws", () => {
  it("keeps the analyzer's layer-grouped SVG beside whichever preview it chose", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    expect(layout.patternSvgFileId).not.toBeNull();
    expect(kindOf(layout.patternSvgFileId!)).toBe("svg");
    expect(layout.patternSvgFileId).not.toBe(layout.previewFileId);
    expect(kindOf(layout.previewFileId!)).toBe("png");
    expect(
      readFileSync(path.join(storageDirOf(owner), pathOf(layout.patternSvgFileId!)), "utf8"),
    ).toBe(LAYER_SVG);
  });

  it("answers null for a layout the analyzer drew no polygons for", () => {
    const owner = insertOwner("designer_one");

    for (const [name, svg] of [
      ["empty.gds", ""],
      ["blank.gds", "   "],
    ] as const) {
      const layout = mod.readyLayout(owner, {
        originalFilename: name,
        gds: Buffer.from("G"),
        analysis: analysis({ svg, png_base64: ONE_PIXEL_PNG }),
        tone: null,
      });

      expect(layout.patternSvgFileId).toBeNull();
    }
  });

  /**
   * A layout this dense is the one whose figure matters most, and until
   * 2026-12-16 it was the one that lost it: `MAX_PATTERN_SVG_BYTES` was 16 MiB
   * and a document over it was built, charged nothing and dropped, leaving the
   * dialog drawing rectangles with nothing said. 20 MiB is over that old line on
   * purpose, so this case fails against the version that discarded it.
   */
  it("stores a document far over the old 16 MiB line, and charges it", () => {
    const owner = insertOwner("designer_one");
    const dense = `<svg viewBox="0 0 1 1">${"d".repeat(20 * 1024 * 1024)}</svg>`;

    const layout = mod.readyLayout(owner, {
      originalFilename: "dense.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ svg: dense, png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    expect(layout.patternSvgFileId).not.toBeNull();
    expect(kindOf(layout.previewFileId!)).toBe("png");
    expect(storedFiles(owner)).toHaveLength(3);
    expect(mod.getStorageUsage(owner).usedBytes).toBe(
      400 + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength + Buffer.byteLength(dense),
    );
  });

  /**
   * What the backfill does to a row written before 0041, which is every live
   * layout the day the column lands. Driven here rather than only through the
   * script, because the bytes-before-rows order and the containment check are
   * this module's and the script is one caller of them.
   */
  it("gives a layout stored without one its document, bytes and row and column", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ svg: "", png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    expect(layout.patternSvgFileId).toBeNull();
    const document = Buffer.from(LAYER_SVG);

    const fileId = mod.attachPatternDocument(fixture.db, layout, document);

    expect(mod.listLayouts(owner)[0]).toMatchObject({ analysis: "ready", patternSvgFileId: fileId });
    expect(kindOf(fileId)).toBe("svg");
    expect(readFileSync(path.join(storageDirOf(owner), pathOf(fileId)))).toEqual(document);
    expect(mod.getStorageUsage(owner)).toMatchObject({
      usedBytes: 400 + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength + document.byteLength,
      layoutCount: 1,
    });
  });

  it("takes the document it attached when the layout is deleted, like the other two", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ svg: "", png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    mod.attachPatternDocument(fixture.db, layout, Buffer.from(LAYER_SVG));
    expect(storedFiles(owner)).toHaveLength(3);

    // Read back rather than reused, because deleteLayout works off the row and
    // the row is what attachPatternDocument wrote.
    mod.deleteLayout(owner, mod.listLayouts(owner)[0].id);

    expect(storedFiles(owner)).toEqual([]);
    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: 0, layoutCount: 0 });
  });

  it("reads the two answers apart rather than collapsing them into null", () => {
    expect(mod.patternDocumentOf(analysis({ svg: "" }))).toEqual({ kind: "none" });
    expect(mod.patternDocumentOf(analysis({ svg: LAYER_SVG }))).toEqual({
      kind: "stored",
      bytes: Buffer.from(LAYER_SVG),
    });
  });
});

describe("the quota, enforced before the bytes land", () => {
  it("refuses the upload that would cross the allowance and leaves no row and no file", () => {
    const owner = insertOwner("designer_one", 1000);
    mod.readyLayout(owner, {
      originalFilename: "first.gds",
      gds: Buffer.from("G".repeat(800)),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    expect(() =>
      mod.readyLayout(owner, {
        originalFilename: "second.gds",
        gds: Buffer.from("G".repeat(300)),
        analysis: analysis({ svg: "" }),
        tone: null,
      }),
    ).toThrow(/quota_exceeded/);

    expect(countOf("SELECT COUNT(*) AS n FROM layouts WHERE owner_user_id = ?", owner.userId)).toBe(1);
    expect(countOf("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?", owner.userId)).toBe(1);
    expect(storedFiles(owner)).toHaveLength(1);
    expect(mod.getStorageUsage(owner).usedBytes).toBe(800);
  });
});

describe("deleting a layout", () => {
  it("frees the allowance, removes the bytes, and keeps the tombstone", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });

    mod.deleteLayout(owner, layout.id);

    expect(mod.listLayouts(owner)).toEqual([]);
    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: 0, layoutCount: 0 });
    expect(storedFiles(owner)).toEqual([]);
    expect(countOf("SELECT COUNT(*) AS n FROM layouts WHERE owner_user_id = ?", owner.userId)).toBe(1);
    expect(
      countOf(
        "SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ? AND deleted_at IS NOT NULL",
        owner.userId,
      ),
    ).toBe(3);
  });

  it("releases a PNG preview's bytes from the owner's usage as well", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "hologram.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    expect(mod.getStorageUsage(owner).usedBytes).toBeGreaterThan(400);

    mod.deleteLayout(owner, layout.id);

    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: 0, layoutCount: 0 });
    expect(storedFiles(owner)).toEqual([]);
  });

  /**
   * #126 WAS THIS SHAPE AND IS WHAT THIS CASE IS FOR. The stored-file count read
   * double over the owner's layouts because one reader had been extended for the
   * preview and another had not, and a delete that misses a column leaves bytes
   * on the disk for ever while the allowance says they are gone. So the
   * assertions are the disk and the usage together: either on its own passes
   * while the other is wrong.
   *
   * Three distinct files on purpose, with a PNG preview, so a delete that took
   * only the preview and a delete that took only the document both fail here
   * rather than one of them passing on bytes that happened to be shared.
   */
  it("takes the GDS, the preview and the per-layer document, all three", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    expect(storedFiles(owner)).toHaveLength(3);

    mod.deleteLayout(owner, layout.id);

    expect(storedFiles(owner)).toEqual([]);
    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: 0, layoutCount: 0 });
    expect(
      countOf(
        "SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ? AND deleted_at IS NULL",
        owner.userId,
      ),
    ).toBe(0);
  });

  it("takes the one file of a layout that had no preview", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "empty.gds",
      gds: Buffer.from("G".repeat(400)),
      analysis: analysis({ svg: "", layers: [] }),
      tone: null,
    });

    mod.deleteLayout(owner, layout.id);

    expect(storedFiles(owner)).toEqual([]);
    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: 0, layoutCount: 0 });
  });

  it("answers somebody else's layout the same way it answers one that never existed", () => {
    const first = insertOwner("designer_one");
    const second = insertOwner("designer_two");
    const layout = mod.readyLayout(first, {
      originalFilename: "chip.gds",
      gds: Buffer.from("G"),
      analysis: analysis(),
      tone: null,
    });

    expect(() => mod.deleteLayout(second, layout.id)).toThrow(/not_found/);
    expect(() => mod.deleteLayout(second, 9999 as typeof layout.id)).toThrow(/not_found/);
    expect(mod.listLayouts(first)).toHaveLength(1);
  });
});

describe("renaming a layout", () => {
  it("changes what the listing and a download are called, and not what is on disk", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });
    const onDisk = storedFiles(owner);

    const renamed = mod.renameLayout(owner, layout.id, "  링 공진기 v3.gds  ");

    expect(renamed.originalFilename).toBe("링 공진기 v3.gds");
    expect(mod.listLayouts(owner).map((entry) => entry.originalFilename)).toEqual(["링 공진기 v3.gds"]);
    expect(mod.downloadNameFor(mod.findOwnedLayoutFile(fixture.db, owner, layout.gdsFileId)!)).toBe(
      "링 공진기 v3.gds",
    );
    expect(storedFiles(owner)).toEqual(onDisk);
  });

  it("keeps the extension the upload had when the designer types a bare name", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "pattern.oas",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    expect(mod.renameLayout(owner, layout.id, "test chip").originalFilename).toBe("test chip.oas");
  });

  it("refuses a name that would reach a header or a path, and changes nothing", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    for (const name of ["", "   ", "../../etc/passwd.gds", 'a"; filename="b.gds', "a\r\nX: 1.gds"]) {
      expect(() => mod.renameLayout(owner, layout.id, name)).toThrow(/invalid_input/);
    }

    expect(mod.listLayouts(owner).map((entry) => entry.originalFilename)).toEqual(["chip.gds"]);
  });

  it("writing the same name twice converges rather than failing", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "chip.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    mod.renameLayout(owner, layout.id, "ring.gds");

    expect(mod.renameLayout(owner, layout.id, "ring.gds").originalFilename).toBe("ring.gds");
  });

  it("answers somebody else's layout the same way it answers one that never existed", () => {
    const first = insertOwner("designer_one");
    const second = insertOwner("designer_two");
    const layout = mod.readyLayout(first, {
      originalFilename: "chip.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ svg: "" }),
      tone: null,
    });

    expect(() => mod.renameLayout(second, layout.id, "mine.gds")).toThrow(/not_found/);
    expect(() => mod.renameLayout(second, 9999 as typeof layout.id, "mine.gds")).toThrow(/not_found/);
    expect(mod.listLayouts(first).map((entry) => entry.originalFilename)).toEqual(["chip.gds"]);
  });
});

describe("what a download of a layout file is called", () => {
  it("gives the GDS the name the owner gave the layout, not the storage name", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });
    const file = mod.findOwnedLayoutFile(fixture.db, owner, layout.gdsFileId)!;

    expect(file.relativePath).not.toBe("ring resonator.gds");
    expect(mod.downloadNameFor(file)).toBe("ring resonator.gds");
  });

  it("names the preview and the pattern document after the layout too, each with its own extension", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    const preview = mod.findOwnedLayoutFile(fixture.db, owner, layout.previewFileId!)!;
    const pattern = mod.findOwnedLayoutFile(fixture.db, owner, layout.patternSvgFileId!)!;

    expect(mod.downloadNameFor(preview)).toBe("ring resonator.png");
    expect(mod.downloadNameFor(pattern)).toBe("ring resonator.layers.svg");
  });

  it("names a legacy SVG preview after the layout, as an SVG", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.oas",
      gds: Buffer.from("GDS"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    fixture.db.prepare("UPDATE layout_files SET kind = 'svg' WHERE id = ?").run(layout.previewFileId);
    const preview = mod.findOwnedLayoutFile(fixture.db, owner, layout.previewFileId!)!;

    expect(mod.downloadNameFor(preview)).toBe("ring resonator.svg");
  });

  it("stops answering with the name once the layout is deleted, for every file it had", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis({ png_base64: ONE_PIXEL_PNG }),
      tone: null,
    });
    const files = [layout.gdsFileId, layout.previewFileId!, layout.patternSvgFileId!].map(
      (id) => mod.findOwnedLayoutFile(fixture.db, owner, id)!,
    );

    mod.deleteLayout(owner, layout.id);

    for (const file of files) expect(mod.downloadNameFor(file)).toBe(file.relativePath);
  });
});

/**
 * The tone, and the reader that gives a conversion the bytes it converts.
 *
 * Over the module rather than over the route, which is still the right split for
 * these two cases: what they decide is whether a converted row is
 * distinguishable from the file it came off, and a sidecar has no say in that.
 * The gap bound below needs the route itself and brings its own sidecar.
 */
describe("a layout's resist tone", () => {
  it("stores null for an upload, because nothing in a GDS says which resist it is for", () => {
    const owner = insertOwner("designer_one");

    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });

    expect(layout.tone).toBeNull();
    expect(mod.listLayouts(owner)[0]!.tone).toBeNull();
  });

  it("reads a stated tone back, which is what tells two near-identical layouts apart", () => {
    const owner = insertOwner("designer_one");

    // Same owner, same extent, same layer set, names one suffix apart. The tone
    // is the only field these two rows differ on, which is 0050's argument.
    mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });
    mod.readyLayout(owner, {
      originalFilename: "ring_positive.gds",
      gds: Buffer.from("MOAT"),
      analysis: analysis(),
      tone: "positive",
    });

    const byName = new Map(mod.listLayouts(owner).map((layout) => [layout.originalFilename, layout.tone]));
    expect(byName.get("ring.gds")).toBeNull();
    expect(byName.get("ring_positive.gds")).toBe("positive");
  });
});

describe("queueing a conversion of a stored layout", () => {
  const ONE_LAYER = { kind: "tone" as const, layers: [{ layer: 1, datatype: 0 }], isolationGapUm: 5 };

  it("stores its own copy of the source's bytes, so deleting the source leaves the conversion its input", () => {
    const owner = insertOwner("designer_one");
    const bytes = Buffer.from("GDS BYTES, EXACTLY THESE");
    const source = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: bytes,
      analysis: analysis(),
      tone: null,
    });

    const queued = mod.enqueueConversion(owner, source.id, ONE_LAYER);
    mod.deleteLayout(owner, source.id);

    const stored = fixture.db
      .prepare(
        `SELECT f.relative_path FROM layouts l JOIN layout_files f ON f.id = l.gds_file_id
          WHERE l.id = ? AND f.deleted_at IS NULL`,
      )
      .get(queued.id) as { relative_path: string };
    expect(readFileSync(path.join(fixture.dataRoot, "layouts", `u${owner.userId}`, stored.relative_path)).equals(bytes)).toBe(
      true,
    );
    expect(queued).toMatchObject({ originalFilename: "ring resonator_positive.gds", tone: "positive", analysis: "waiting" });
    expect(mod.getStorageUsage(owner).usedBytes).toBe(bytes.byteLength);
  });

  it("refuses somebody else's layout the same way it refuses one that never existed", () => {
    const mine = insertOwner("designer_one");
    const theirs = insertOwner("designer_two");
    const layout = mod.readyLayout(theirs, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });

    expect(() => mod.enqueueConversion(mine, layout.id, ONE_LAYER)).toThrow("not_found");
    expect(() => mod.enqueueConversion(mine, (layout.id + 1000) as typeof layout.id, ONE_LAYER)).toThrow("not_found");
    expect(countOf("SELECT COUNT(*) AS n FROM layouts")).toBe(1);
  });

  it("refuses a deleted layout rather than copying a file that is gone", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });

    mod.deleteLayout(owner, layout.id);

    expect(() => mod.enqueueConversion(owner, layout.id, ONE_LAYER)).toThrow("not_found");
  });

  it("refuses a layer the stored file does not draw, before anything is written", () => {
    const owner = insertOwner("designer_one");
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring.gds",
      gds: Buffer.from("GDS"),
      analysis: analysis(),
      tone: null,
    });

    expect(() =>
      mod.enqueueConversion(owner, layout.id, { kind: "tone", layers: [{ layer: 7, datatype: 0 }], isolationGapUm: 5 }),
    ).toThrow("invalid_input");
    expect(countOf("SELECT COUNT(*) AS n FROM layouts")).toBe(1);
  });
});

/**
 * The gap a conversion will actually run at, driven through the real route.
 *
 * 변환 갭은 상항 20마이크로미터로 하자, 2026-12-13. Asserted on what a designer
 * can see rather than on `MAX_ISOLATION_GAP_UM`: a case reading the constant
 * back would pass against a route that imported it and never compared it.
 *
 * THE REFUSAL'S WHOLE CLAIM IS THAT NOTHING HAPPENED, which is why each of these
 * reads the counts and the sidecar's own call log. A bound that refused after
 * the sidecar had run would still answer 400 and would still have charged the
 * designer for the bytes it made.
 */
describe("the isolation gap the conversion will run at", () => {
  /** One stored layout belonging to a signed-in designer, which is all a conversion needs. */
  function shelved(): { owner: ActiveCaller; layoutId: number } {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const layout = mod.readyLayout(owner, {
      originalFilename: "ring resonator.gds",
      gds: Buffer.from("GDS BYTES"),
      analysis: analysis(),
      tone: null,
    });
    return { owner, layoutId: layout.id };
  }

  function convert(layoutId: number, isolationGapUm: number): Promise<Response> {
    return mod.convert(
      new Request("http://localhost/api/beta/layouts/convert", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ layoutId, layers: [{ layer: 1, datatype: 0 }], isolationGapUm }),
      }),
      { params: Promise.resolve({}) },
    );
  }

  it("queues a conversion at 20, which is the owner's bound and is inclusive", async () => {
    const { layoutId } = shelved();

    const answer = await convert(layoutId, 20);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ name: "ring resonator_positive.gds" });
    expect(countOf("SELECT COUNT(*) AS n FROM layouts WHERE deleted_at IS NULL")).toBe(2);
    expect(
      countOf(
        `SELECT COUNT(*) AS n FROM layouts
          WHERE tone = 'positive' AND analysis_state = 'waiting'
            AND json_extract(pending_conversion_json, '$.isolationGapUm') = 20`,
      ),
    ).toBe(1);
  });

  it("refuses 20.1, and the designer's shelf and allowance do not move", async () => {
    const asked: string[] = [];
    await stubSidecar((request, response) => {
      asked.push(request.url ?? "");
      response.writeHead(500);
      response.end();
    });
    const { owner, layoutId } = shelved();
    const filesBefore = countOf("SELECT COUNT(*) AS n FROM layout_files");
    const usedBefore = mod.getStorageUsage(owner).usedBytes;

    const answer = await convert(layoutId, 20.1);

    expect(answer.status).toBe(400);
    expect(await answer.json()).toMatchObject({ error: { code: "invalid_input" } });
    // Never sent, so the refusal cost the designer nothing but the press.
    expect(asked).toEqual([]);
    expect(countOf("SELECT COUNT(*) AS n FROM layouts")).toBe(1);
    expect(countOf("SELECT COUNT(*) AS n FROM layout_files")).toBe(filesBefore);
    expect(mod.getStorageUsage(owner).usedBytes).toBe(usedBefore);
    expect(storedFiles(owner)).toHaveLength(filesBefore);
  });

  it("still refuses a gap at or below zero, which is the other end of the same range", async () => {
    const { layoutId } = shelved();

    for (const gap of [0, -5]) {
      const answer = await convert(layoutId, gap);
      expect(answer.status, String(gap)).toBe(400);
      expect(countOf("SELECT COUNT(*) AS n FROM layouts"), String(gap)).toBe(1);
    }
  });
});

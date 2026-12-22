import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * scripts/redraw-layout-preview.ts, one layout's turn at a time, against a real
 * migrated database, a real data directory and a stub analyzer that counts
 * what it is asked.
 *
 * What a run may change is one column and the file rows behind it, so every
 * case that writes reads the rest of the row back too.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const PATTERN_SVG = "<svg xmlns='http://www.w3.org/2000/svg'><g data-layer='99:0'/></svg>";

function analysis(png: string): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 } }],
    svg: PATTERN_SVG,
    png_base64: png,
    overall_bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 },
  };
}

let fixture: MigratedDb;
let layouts: typeof import("./layouts");
let readyLayout: typeof import("./testing/ready-layout").readyLayout;
let redraw: typeof import("./layout-preview-redraw");
let analyzer: Server;
let asked: string[];
let answerPng: string;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  layouts = await import("./layouts");
  readyLayout = (await import("./testing/ready-layout")).readyLayout;
  redraw = await import("./layout-preview-redraw");
  asked = [];
  answerPng = ONE_PIXEL_PNG;
  analyzer = createServer((request, response) => {
    asked.push(request.url ?? "");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(analysis(answerPng)));
  });
  await new Promise<void>((resolve) => analyzer.listen(0, "127.0.0.1", resolve));
  const address = analyzer.address();
  process.env.GDS_ANALYZER_URL = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterEach(async () => {
  fixture.close();
  delete process.env.DB_PATH;
  delete process.env.GDS_ANALYZER_URL;
  analyzer.closeAllConnections();
  await new Promise<void>((resolve) => analyzer.close(() => resolve()));
});

function owner(): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES ('designer_one', 'Designer', 'designer@lab.example', 'not-a-real-hash', 'active')`,
      )
      .run().lastInsertRowid,
  );
  return { userId: id, username: "designer_one", status: "active" } as unknown as ActiveCaller;
}

/** A layout stored the way the first uploads were: its preview a flat SVG. */
function legacyLayout(caller: ActiveCaller): { id: number; svgRow: number } {
  const stored = readyLayout(caller, {
    originalFilename: "first.gds",
    gds: Buffer.from("GDS BYTES"),
    analysis: analysis(""),
    tone: null,
  });
  const relativePath = "aaaaaaaaaaaa_first.svg";
  const svgRow = Number(
    fixture.db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, ?, ?, 'x', 'svg')`,
      )
      .run(caller.userId, relativePath, Buffer.byteLength(PATTERN_SVG)).lastInsertRowid,
  );
  writeFileSync(path.join(storageDir(caller), relativePath), PATTERN_SVG);
  fixture.db.prepare("UPDATE layouts SET svg_file_id = ? WHERE id = ?").run(svgRow, stored.id);
  return { id: stored.id, svgRow };
}

function storageDir(caller: ActiveCaller): string {
  return path.join(fixture.dataRoot, "layouts", `u${caller.userId}`);
}

/** Every column but the preview, which is what a run must leave as it was. */
function restOfRow(id: number): unknown {
  return fixture.db
    .prepare(
      `SELECT owner_user_id, original_filename, layers_json, bbox_xmin_um, bbox_ymin_um, bbox_xmax_um,
              bbox_ymax_um, gds_file_id, pattern_svg_file_id, tone, analysis_state, analysis_failure,
              created_at, deleted_at
         FROM layouts WHERE id = ?`,
    )
    .get(id);
}

function previewOf(id: number): { id: number; kind: string; deleted_at: string | null; relative_path: string } {
  return fixture.db
    .prepare(
      `SELECT f.id, f.kind, f.deleted_at, f.relative_path FROM layouts l
         JOIN layout_files f ON f.id = l.svg_file_id WHERE l.id = ?`,
    )
    .get(id) as { id: number; kind: string; deleted_at: string | null; relative_path: string };
}

function fileRow(id: number): { deleted_at: string | null; relative_path: string; owner_user_id: number } {
  return fixture.db
    .prepare("SELECT deleted_at, relative_path, owner_user_id FROM layout_files WHERE id = ?")
    .get(id) as { deleted_at: string | null; relative_path: string; owner_user_id: number };
}

function livePreviewRows(caller: ActiveCaller): number {
  return (
    fixture.db
      .prepare("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ? AND kind = 'png' AND deleted_at IS NULL")
      .get(caller.userId) as { n: number }
  ).n;
}

async function run(id: number, options = { force: false, dryRun: false }) {
  const [row] = layouts.layoutsForPreviewRedraw(fixture.db, id);
  return redraw.redrawLayoutPreview(fixture.db, row, options);
}

describe("redrawing a legacy layout's preview", () => {
  it("stores the analyzer's PNG as the preview, charged to the owner, and retires the flat SVG", async () => {
    const caller = owner();
    const { id, svgRow } = legacyLayout(caller);
    const before = restOfRow(id);
    const usedBefore = (await import("./storage")).getStorageUsage(caller).usedBytes;

    const outcome = await run(id);

    expect(outcome).toMatchObject({ kind: "stored", retired: { kind: "retired", fileId: svgRow } });
    expect(asked).toEqual(["/analyze"]);
    const preview = previewOf(id);
    expect(preview).toMatchObject({ kind: "png", deleted_at: null });
    expect(preview.relative_path).toMatch(/^[0-9a-f]{12}_first\.png$/);
    expect(fileRow(preview.id).owner_user_id).toBe(caller.userId);
    expect(fileRow(svgRow).deleted_at).not.toBeNull();
    expect(existsSync(path.join(storageDir(caller), fileRow(svgRow).relative_path))).toBe(false);
    expect(restOfRow(id)).toEqual(before);
    expect((await import("./storage")).getStorageUsage(caller).usedBytes).toBe(
      usedBefore - Buffer.byteLength(PATTERN_SVG) + Buffer.from(ONE_PIXEL_PNG, "base64").byteLength,
    );
    const [listed] = layouts.listLayouts(caller);
    expect(listed.analysis === "ready" ? listed.previewFileId : null).toBe(preview.id);
  });

  it("does nothing on a second run, and does not ask the analyzer", async () => {
    const caller = owner();
    const { id } = legacyLayout(caller);
    await run(id);
    const preview = previewOf(id);
    asked = [];

    const outcome = await run(id);

    expect(outcome).toEqual({ kind: "has_png", fileId: preview.id });
    expect(asked).toEqual([]);
    expect(previewOf(id)).toEqual(preview);
  });

  it("converges under --force: one live preview, every earlier one retired, the rest of the row unchanged", async () => {
    const caller = owner();
    const { id } = legacyLayout(caller);
    const before = restOfRow(id);

    await run(id, { force: true, dryRun: false });
    const first = previewOf(id);
    await run(id, { force: true, dryRun: false });
    const second = previewOf(id);

    expect(asked).toEqual(["/analyze", "/analyze"]);
    expect(second.id).not.toBe(first.id);
    expect(fileRow(first.id).deleted_at).not.toBeNull();
    expect(existsSync(path.join(storageDir(caller), first.relative_path))).toBe(false);
    expect(livePreviewRows(caller)).toBe(1);
    expect(restOfRow(id)).toEqual(before);
  });

  it("keeps the old row and its bytes when another column still names it", async () => {
    const caller = owner();
    const { id, svgRow } = legacyLayout(caller);
    fixture.db.prepare("UPDATE layouts SET pattern_svg_file_id = ? WHERE id = ?").run(svgRow, id);

    const outcome = await run(id);

    expect(outcome).toMatchObject({ kind: "stored", retired: { kind: "shared", fileId: svgRow } });
    expect(fileRow(svgRow).deleted_at).toBeNull();
    expect(existsSync(path.join(storageDir(caller), fileRow(svgRow).relative_path))).toBe(true);
    expect(previewOf(id).kind).toBe("png");
  });

  it("writes nothing when the analyzer sends no PNG", async () => {
    const caller = owner();
    const { id, svgRow } = legacyLayout(caller);
    answerPng = "";

    expect(await run(id)).toEqual({ kind: "no_png" });
    expect(previewOf(id).id).toBe(svgRow);
    expect(livePreviewRows(caller)).toBe(0);
  });

  it("writes nothing on a dry run, and still asks the analyzer", async () => {
    const caller = owner();
    const { id, svgRow } = legacyLayout(caller);

    expect(await run(id, { force: false, dryRun: true })).toEqual({
      kind: "would_store",
      bytes: Buffer.from(ONE_PIXEL_PNG, "base64").byteLength,
    });
    expect(asked).toEqual(["/analyze"]);
    expect(previewOf(id).id).toBe(svgRow);
    expect(livePreviewRows(caller)).toBe(0);
  });

  it("lists only live ready layouts, oldest first", async () => {
    const caller = owner();
    const first = legacyLayout(caller).id;
    const second = readyLayout(caller, {
      originalFilename: "second.gds",
      gds: Buffer.from("G"),
      analysis: analysis(ONE_PIXEL_PNG),
      tone: null,
    }).id;
    const gone = readyLayout(caller, {
      originalFilename: "gone.gds",
      gds: Buffer.from("G"),
      analysis: analysis(ONE_PIXEL_PNG),
      tone: null,
    }).id;
    layouts.deleteLayout(caller, gone as never);

    expect(layouts.layoutsForPreviewRedraw(fixture.db).map((row) => row.id)).toEqual([first, second]);
  });
});

describe("the command line", () => {
  const REPO = path.resolve(import.meta.dirname, "../../../..");
  const tsx = createRequire(import.meta.url).resolve("tsx/cli");

  function cli(...args: string[]) {
    return spawnSync(
      process.execPath,
      [tsx, "--tsconfig", "scripts/tsconfig.dom-coupled.json", "scripts/redraw-layout-preview.ts", ...args],
      { cwd: REPO, encoding: "utf8", env: { ...process.env, DB_PATH: "/nonexistent/should-not-be-read.sqlite" } },
    );
  }

  it("refuses without --db rather than reaching for any default", () => {
    const result = cli("--layout", "1");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--db <path> is required");
  });

  it("refuses a run that names neither one layout nor all of them", () => {
    const result = cli("--db", fixture.dbPath);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("exactly one of --layout <id> and --all");
  });
}, 60_000);

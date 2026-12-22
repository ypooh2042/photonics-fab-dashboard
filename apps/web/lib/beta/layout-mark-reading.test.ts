import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0061's column, filled as an analysis lands and, for a layout analysed before
 * it, by scripts/read-align-marks.ts. Against a real migrated database and a
 * stub analyzer that counts what it is asked.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const FOUR = [
  { x_um: -9000, y_um: 6000 },
  { x_um: 9000, y_um: 6000 },
  { x_um: -9000, y_um: -6000 },
  { x_um: 9000, y_um: -6000 },
];

function analysis(marks: LayoutAnalysis["align_marks"]): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 } }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
    png_base64: "",
    overall_bbox: { xmin: -5, ymin: -5, xmax: 5, ymax: 5 },
    ...(marks === undefined ? {} : { align_marks: marks }),
  };
}

let fixture: MigratedDb;
let layouts: typeof import("./layouts");
let readyLayout: typeof import("./testing/ready-layout").readyLayout;
let reading: typeof import("./layout-mark-reading");
let analyzer: Server;
let asked: string[];
let answer: LayoutAnalysis;

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  layouts = await import("./layouts");
  readyLayout = (await import("./testing/ready-layout")).readyLayout;
  reading = await import("./layout-mark-reading");
  asked = [];
  answer = analysis(FOUR);
  analyzer = createServer((request, response) => {
    asked.push(request.url ?? "");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(answer));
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

function stored(caller: ActiveCaller, name: string, marks: LayoutAnalysis["align_marks"]): number {
  return readyLayout(caller, { originalFilename: name, gds: Buffer.from("GDS BYTES"), analysis: analysis(marks), tone: null })
    .id;
}

function column(id: number): string | null {
  return (fixture.db.prepare("SELECT align_marks_json AS c FROM layouts WHERE id = ?").get(id) as { c: string | null }).c;
}

/** Every column but the new one, which is what a reading must leave as it was. */
function restOfRow(id: number): unknown {
  return fixture.db
    .prepare(
      `SELECT owner_user_id, original_filename, layers_json, bbox_xmin_um, bbox_ymin_um, bbox_xmax_um,
              bbox_ymax_um, gds_file_id, svg_file_id, pattern_svg_file_id, tone, analysis_state,
              analysis_failure, created_at, deleted_at
         FROM layouts WHERE id = ?`,
    )
    .get(id);
}

describe("an analysis landing", () => {
  it("stores the centres the analyzer read, and the layout reads them back", () => {
    const caller = owner();
    const id = stored(caller, "four.gds", FOUR);

    expect(JSON.parse(column(id)!)).toEqual(FOUR);
    const [listed] = layouts.listLayouts(caller);
    expect(listed.analysis === "ready" ? listed.alignMarks : undefined).toEqual([
      { xUm: -9000, yUm: 6000 },
      { xUm: 9000, yUm: 6000 },
      { xUm: -9000, yUm: -6000 },
      { xUm: 9000, yUm: -6000 },
    ]);
  });

  it("stores an empty list for a layout with no marks, and NULL from an analyzer that did not read any", () => {
    const caller = owner();
    const none = stored(caller, "none.gds", []);
    const unread = stored(caller, "old.gds", undefined);

    expect(column(none)).toBe("[]");
    expect(column(unread)).toBeNull();
    const byId = new Map(layouts.listLayouts(caller).map((entry) => [entry.id as number, entry]));
    const marksOf = (id: number) => {
      const entry = byId.get(id)!;
      return entry.analysis === "ready" ? entry.alignMarks : undefined;
    };
    expect(marksOf(none)).toEqual([]);
    expect(marksOf(unread)).toBeNull();
  });
});

describe("the backfill", () => {
  it("selects only live ready layouts whose marks are unread, oldest first", () => {
    const caller = owner();
    const first = stored(caller, "first.gds", undefined);
    stored(caller, "read.gds", FOUR);
    stored(caller, "empty.gds", []);
    const second = stored(caller, "second.gds", undefined);
    const gone = stored(caller, "gone.gds", undefined);
    layouts.deleteLayout(caller, gone as never);
    layouts.enqueueLayout(caller, { originalFilename: "waiting.gds", gds: Buffer.from("G"), tone: null });

    expect(layouts.layoutsForMarkReading(fixture.db).map((row) => row.id)).toEqual([first, second]);
    expect(layouts.layoutsForMarkReading(fixture.db, second).map((row) => row.id)).toEqual([second]);
  });

  it("writes the centres and nothing else, asking /analyze", async () => {
    const caller = owner();
    const id = stored(caller, "old.gds", undefined);
    const before = restOfRow(id);
    const [row] = layouts.layoutsForMarkReading(fixture.db, id);

    expect(await reading.readLayoutMarks(fixture.db, row, { dryRun: false })).toEqual({ kind: "stored", count: 4 });
    expect(asked).toEqual(["/analyze"]);
    expect(JSON.parse(column(id)!)).toEqual(FOUR);
    expect(restOfRow(id)).toEqual(before);
    expect(layouts.layoutsForMarkReading(fixture.db)).toEqual([]);
  });

  it("does not overwrite a column filled between the selection and the write", async () => {
    const caller = owner();
    const id = stored(caller, "old.gds", undefined);
    const [row] = layouts.layoutsForMarkReading(fixture.db, id);
    fixture.db.prepare("UPDATE layouts SET align_marks_json = '[]' WHERE id = ?").run(id);

    expect(await reading.readLayoutMarks(fixture.db, row, { dryRun: false })).toEqual({ kind: "already_read" });
    expect(column(id)).toBe("[]");
  });

  it("writes nothing on a dry run, or when the analyzer predates the field", async () => {
    const caller = owner();
    const id = stored(caller, "old.gds", undefined);
    const [row] = layouts.layoutsForMarkReading(fixture.db, id);

    expect(await reading.readLayoutMarks(fixture.db, row, { dryRun: true })).toEqual({ kind: "would_store", count: 4 });
    answer = analysis(undefined);
    expect(await reading.readLayoutMarks(fixture.db, row, { dryRun: false })).toEqual({ kind: "no_marks" });
    expect(column(id)).toBeNull();
  });
});

describe("the command line", () => {
  const REPO = path.resolve(import.meta.dirname, "../../../..");
  const tsx = createRequire(import.meta.url).resolve("tsx/cli");

  /** Asynchronous, because the stub analyzer answers on this process's event loop. */
  function cli(...args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
    const child = spawn(
      process.execPath,
      [tsx, "--tsconfig", "scripts/tsconfig.dom-coupled.json", "scripts/read-align-marks.ts", ...args],
      { cwd: REPO, env: { ...process.env, DB_PATH: "/nonexistent/should-not-be-read.sqlite" } },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    return new Promise((resolve) => child.on("close", (status) => resolve({ status, stdout, stderr })));
  }

  it("refuses without --db rather than reaching for any default", async () => {
    const result = await cli("--all");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--db <path> is required");
  });

  it("fills every unread layout, and a second run finds nothing to do", async () => {
    const caller = owner();
    const id = stored(caller, "old.gds", undefined);

    const first = await cli("--db", fixture.dbPath, "--all");
    expect(first.status).toBe(0);
    expect(first.stdout).toContain("found   1 live ready layout(s) whose marks are unread");
    expect(JSON.parse(column(id)!)).toEqual(FOUR);

    const second = await cli("--db", fixture.dbPath, "--all");
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("found   0 live ready layout(s) whose marks are unread");
    expect(asked).toEqual(["/analyze"]);
  });
}, 60_000);

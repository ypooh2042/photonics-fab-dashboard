import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The analysis queue against a real migrated database, a real data directory
 * and a stub analyzer that holds each request until the case releases it. What
 * a designer can see is the listing, the files and the allowance, so those are
 * what every case reads back.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  enqueueLayout: typeof import("./layouts").enqueueLayout;
  listLayouts: typeof import("./layouts").listLayouts;
  deleteLayout: typeof import("./layouts").deleteLayout;
  retryLayoutAnalysis: typeof import("./layouts").retryLayoutAnalysis;
  claimNextLayoutAnalysis: typeof import("./layouts").claimNextLayoutAnalysis;
  kickLayoutAnalysis: typeof import("./layout-analysis-queue").kickLayoutAnalysis;
  resumeLayoutAnalysis: typeof import("./layout-analysis-queue").resumeLayoutAnalysis;
  getStorageUsage: typeof import("./storage").getStorageUsage;
  createSession: typeof import("./session").createSession;
  upload: typeof import("@/app/api/beta/layouts/route").POST;
  retry: typeof import("@/app/api/beta/layouts/analysis/route").POST;
  convert: typeof import("@/app/api/beta/layouts/convert/route").POST;
  marks: typeof import("@/app/api/beta/layouts/marks/route").POST;
  download: typeof import("@/app/api/beta/files/[id]/route").GET;
};

let fixture: MigratedDb;
let mod: Modules;

const LAYER_SVG = "<svg xmlns='http://www.w3.org/2000/svg'><g data-layer='1:0'/></svg>";
const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const PNG_BYTES = Buffer.from(ONE_PIXEL_PNG, "base64").byteLength;

function analysisOf(name: string): LayoutAnalysis {
  return {
    layers: [{ layer: 1, datatype: 0, area_um2: name.length, bbox: { xmin: 0, ymin: 0, xmax: 10, ymax: 20 } }],
    svg: LAYER_SVG,
    png_base64: ONE_PIXEL_PNG,
    overall_bbox: { xmin: 0, ymin: 0, xmax: 10, ymax: 20 },
  };
}

/** One request the stub has in hand, which the case answers when it chooses. */
interface Held {
  readonly name: string;
  readonly path: string;
  readonly body: Buffer;
  answer(status: number, body?: unknown): void;
}

let analyzer: Server | undefined;
let held: Held[] = [];
let arrivals: string[] = [];
let inFlight = 0;
let mostInFlight = 0;

function startAnalyzer(): Promise<void> {
  return new Promise((resolve) => {
    const server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = Buffer.concat(chunks);
        const name = /filename="([^"]+)"/.exec(body.toString("latin1"))?.[1] ?? "?";
        const requestPath = request.url ?? "";
        arrivals.push(requestPath === "/analyze" ? name : `${requestPath} ${name}`);
        inFlight += 1;
        mostInFlight = Math.max(mostInFlight, inFlight);
        held.push({
          name,
          path: requestPath,
          body,
          answer(status, answerBody) {
            inFlight -= 1;
            if (Buffer.isBuffer(answerBody)) {
              response.writeHead(status, { "content-type": "application/octet-stream" });
              response.end(answerBody);
              return;
            }
            response.writeHead(status, { "content-type": "application/json" });
            response.end(JSON.stringify(answerBody ?? {}));
          },
        });
      });
    });
    analyzer = server;
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      process.env.GDS_ANALYZER_URL = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
      resolve();
    });
  });
}

async function until(what: string, predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** The request the analyzer is holding for this file at this path, once it has arrived. */
async function heldFor(name: string, at = "/analyze"): Promise<Held> {
  const matches = (entry: Held) => entry.name === name && entry.path === at;
  await until(`the analyzer to receive ${name} at ${at}`, () => held.some(matches));
  const index = held.findIndex(matches);
  const [entry] = held.splice(index, 1);
  return entry;
}

async function analyze(name: string): Promise<void> {
  (await heldFor(name)).answer(200, analysisOf(name));
}

function insertOwner(username: string): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return { userId: id, username, status: "active", office: "none" } as unknown as ActiveCaller;
}

function enqueue(owner: ActiveCaller, name: string) {
  const layout = mod.enqueueLayout(owner, { originalFilename: name, gds: Buffer.from(`GDS ${name}`), tone: null });
  mod.kickLayoutAnalysis();
  return layout;
}

function stateOf(owner: ActiveCaller, name: string): string | undefined {
  return mod.listLayouts(owner).find((entry) => entry.originalFilename === name)?.analysis;
}

/** Every layouts row the database holds for this name, tombstones included. */
function rowsNamed(name: string): number {
  return (fixture.db.prepare("SELECT COUNT(*) AS n FROM layouts WHERE original_filename = ?").get(name) as { n: number }).n;
}

function storedFiles(owner: ActiveCaller): string[] {
  const dir = path.join(fixture.dataRoot, "layouts", `u${owner.userId}`);
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}

/**
 * The queue's running flag lives on globalThis so that every bundle of one
 * server shares it. Each case is a fresh server process, so it starts without
 * one.
 */
function freshProcess(): void {
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("fab-dashboard.layout-analysis-queue")];
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  held = [];
  arrivals = [];
  inFlight = 0;
  mostInFlight = 0;
  freshProcess();
  vi.resetModules();
  const layouts = await import("./layouts");
  const queue = await import("./layout-analysis-queue");
  const storage = await import("./storage");
  const session = await import("./session");
  const uploadRoute = await import("@/app/api/beta/layouts/route");
  const retryRoute = await import("@/app/api/beta/layouts/analysis/route");
  const convertRoute = await import("@/app/api/beta/layouts/convert/route");
  const marksRoute = await import("@/app/api/beta/layouts/marks/route");
  const filesRoute = await import("@/app/api/beta/files/[id]/route");
  mod = {
    enqueueLayout: layouts.enqueueLayout,
    listLayouts: layouts.listLayouts,
    deleteLayout: layouts.deleteLayout,
    retryLayoutAnalysis: layouts.retryLayoutAnalysis,
    claimNextLayoutAnalysis: layouts.claimNextLayoutAnalysis,
    kickLayoutAnalysis: queue.kickLayoutAnalysis,
    resumeLayoutAnalysis: queue.resumeLayoutAnalysis,
    getStorageUsage: storage.getStorageUsage,
    createSession: session.createSession,
    upload: uploadRoute.POST,
    retry: retryRoute.POST,
    convert: convertRoute.POST,
    marks: marksRoute.POST,
    download: filesRoute.GET,
  };
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await startAnalyzer();
});

afterEach(async () => {
  await until("the queue to settle", () => {
    for (const entry of held.splice(0)) entry.answer(503);
    const busy = fixture.db
      .prepare("SELECT COUNT(*) AS n FROM layouts WHERE analysis_state IN ('waiting', 'analyzing') AND deleted_at IS NULL")
      .get() as { n: number };
    return busy.n === 0 && inFlight === 0;
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const server = analyzer;
  analyzer = undefined;
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  fixture.close();
  delete process.env.DB_PATH;
  delete process.env.GDS_ANALYZER_URL;
  vi.restoreAllMocks();
});

describe("an upload", () => {
  it("answers once the bytes are stored, and the card is listed analyzing before the analyzer has answered", async () => {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const form = new FormData();
    form.append("file", new File([Buffer.from("GDS BYTES")], "ring.gds"));

    const answer = await mod.upload(new Request("http://localhost/api/beta/layouts", { method: "POST", body: form }), {
      params: Promise.resolve({}),
    });

    expect(answer.status).toBe(200);
    const { layoutId } = (await answer.json()) as { layoutId: number };
    await heldFor("ring.gds").then((request) => {
      expect(mod.listLayouts(owner)).toEqual([
        expect.objectContaining({ id: layoutId, originalFilename: "ring.gds", analysis: "analyzing" }),
      ]);
      expect(mod.listLayouts(owner)[0]).not.toHaveProperty("layers");
      request.answer(200, analysisOf("ring.gds"));
    });
    await until("the layout to be ready", () => stateOf(owner, "ring.gds") === "ready");
    expect(mod.listLayouts(owner)[0]).toMatchObject({
      analysis: "ready",
      layers: analysisOf("ring.gds").layers,
      bbox: { xmin: 0, ymin: 0, xmax: 10, ymax: 20 },
    });
  });

  it("charges the GDS at once and the drawings when they land", async () => {
    const owner = insertOwner("designer_one");
    enqueue(owner, "ring.gds");
    expect(mod.getStorageUsage(owner)).toMatchObject({ usedBytes: "GDS ring.gds".length, layoutCount: 1 });

    await analyze("ring.gds");
    await until("the layout to be ready", () => stateOf(owner, "ring.gds") === "ready");

    // The GDS at once, then the PNG preview and the pattern document when the
    // analysis lands.
    expect(mod.getStorageUsage(owner)).toMatchObject({
      usedBytes: "GDS ring.gds".length + PNG_BYTES + LAYER_SVG.length,
      layoutCount: 1,
    });
    expect(storedFiles(owner)).toHaveLength(3);
  });
});

describe("the queue", () => {
  it("analyzes one layout at a time, oldest upload first", async () => {
    const owner = insertOwner("designer_one");
    const other = insertOwner("designer_two");
    enqueue(owner, "a.gds");
    enqueue(other, "b.gds");
    enqueue(owner, "c.gds");

    const first = await heldFor("a.gds");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(arrivals).toEqual(["a.gds"]);
    expect([stateOf(owner, "a.gds"), stateOf(other, "b.gds"), stateOf(owner, "c.gds")]).toEqual([
      "analyzing",
      "waiting",
      "waiting",
    ]);

    first.answer(200, analysisOf("a.gds"));
    await analyze("b.gds");
    await analyze("c.gds");
    await until("all three to be ready", () => stateOf(owner, "c.gds") === "ready");

    expect(arrivals).toEqual(["a.gds", "b.gds", "c.gds"]);
    expect(mostInFlight).toBe(1);
    expect([stateOf(owner, "a.gds"), stateOf(other, "b.gds")]).toEqual(["ready", "ready"]);
  });

  it("stops when nothing is waiting and starts again for the next upload", async () => {
    const owner = insertOwner("designer_one");
    enqueue(owner, "a.gds");
    await analyze("a.gds");
    await until("a to be ready", () => stateOf(owner, "a.gds") === "ready");

    enqueue(owner, "b.gds");
    await analyze("b.gds");
    await until("b to be ready", () => stateOf(owner, "b.gds") === "ready");
    expect(arrivals).toEqual(["a.gds", "b.gds"]);
  });
});

describe("a server restart", () => {
  it("puts an analysis it cut off back in the queue and finishes it", async () => {
    const owner = insertOwner("designer_one");
    mod.enqueueLayout(owner, { originalFilename: "cut.gds", gds: Buffer.from("GDS cut.gds"), tone: null });
    mod.enqueueLayout(owner, { originalFilename: "next.gds", gds: Buffer.from("GDS next.gds"), tone: null });
    // The old process claimed the first and died before the analyzer answered.
    expect(mod.claimNextLayoutAnalysis(fixture.db)?.id).toBeDefined();
    expect(stateOf(owner, "cut.gds")).toBe("analyzing");

    freshProcess();
    expect(mod.resumeLayoutAnalysis()).toBe(1);
    await analyze("cut.gds");
    await analyze("next.gds");
    await until("both to be ready", () => stateOf(owner, "next.gds") === "ready");

    expect(arrivals).toEqual(["cut.gds", "next.gds"]);
    expect(stateOf(owner, "cut.gds")).toBe("ready");
    expect(storedFiles(owner)).toHaveLength(6);
  });

  it("converges when it starts twice over the same rows", async () => {
    const owner = insertOwner("designer_one");
    mod.enqueueLayout(owner, { originalFilename: "cut.gds", gds: Buffer.from("GDS cut.gds"), tone: null });
    mod.claimNextLayoutAnalysis(fixture.db);

    freshProcess();
    mod.resumeLayoutAnalysis();
    const request = await heldFor("cut.gds");
    // A second start while the first's analysis is in flight finds nothing it
    // may requeue and starts no second loop.
    expect(mod.resumeLayoutAnalysis()).toBe(0);
    request.answer(200, analysisOf("cut.gds"));
    await until("the layout to be ready", () => stateOf(owner, "cut.gds") === "ready");

    expect(arrivals).toEqual(["cut.gds"]);
    expect(storedFiles(owner)).toHaveLength(3);
  });
});

describe("deleting a layout", () => {
  it("while it waits leaves nothing, and the queue skips it", async () => {
    const owner = insertOwner("designer_one");
    enqueue(owner, "a.gds");
    const waiting = enqueue(owner, "b.gds");
    mod.deleteLayout(owner, waiting.id);

    await analyze("a.gds");
    await until("a to be ready", () => stateOf(owner, "a.gds") === "ready");

    expect(arrivals).toEqual(["a.gds"]);
    expect(mod.listLayouts(owner).map((entry) => entry.originalFilename)).toEqual(["a.gds"]);
    expect(rowsNamed("b.gds")).toBe(0);
    expect(storedFiles(owner)).toHaveLength(3);
  });

  it("while it is analyzed leaves no row, no file and no charge when the answer arrives", async () => {
    const owner = insertOwner("designer_one");
    const doomed = enqueue(owner, "doomed.gds");
    const request = await heldFor("doomed.gds");

    mod.deleteLayout(owner, doomed.id);
    expect(mod.listLayouts(owner)).toEqual([]);
    request.answer(200, analysisOf("doomed.gds"));

    // The next upload's analysis starting is what says the first one is done.
    enqueue(owner, "after.gds");
    await analyze("after.gds");
    await until("the next upload to be ready", () => stateOf(owner, "after.gds") === "ready");

    expect(mod.listLayouts(owner).map((entry) => entry.originalFilename)).toEqual(["after.gds"]);
    expect(rowsNamed("doomed.gds")).toBe(0);
    expect(storedFiles(owner)).toHaveLength(3);
    expect(mod.getStorageUsage(owner)).toMatchObject({
      usedBytes: "GDS after.gds".length + PNG_BYTES + LAYER_SVG.length,
      layoutCount: 1,
    });
  });
});

describe("deleting a layout that is ready", () => {
  it("still leaves the tombstone a chip naming it reads", async () => {
    const owner = insertOwner("designer_one");
    const layout = enqueue(owner, "kept.gds");
    await analyze("kept.gds");
    await until("the layout to be ready", () => stateOf(owner, "kept.gds") === "ready");

    mod.deleteLayout(owner, layout.id);

    expect(mod.listLayouts(owner)).toEqual([]);
    expect(rowsNamed("kept.gds")).toBe(1);
    expect(storedFiles(owner)).toEqual([]);
  });
});

describe("a failed analysis", () => {
  it("says the analyzer did not answer, and 다시 분석 puts it back and recovers", async () => {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const layout = enqueue(owner, "ring.gds");
    (await heldFor("ring.gds")).answer(503);
    await until("the layout to fail", () => stateOf(owner, "ring.gds") === "failed");
    expect(mod.listLayouts(owner)[0]).toMatchObject({ analysis: "failed", failure: "analyzer_unreachable" });

    const answer = await mod.retry(
      new Request("http://localhost/api/beta/layouts/analysis", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ layoutId: layout.id }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(answer.status).toBe(200);

    await analyze("ring.gds");
    await until("the layout to be ready", () => stateOf(owner, "ring.gds") === "ready");
    expect(arrivals).toEqual(["ring.gds", "ring.gds"]);
  });

  it("says the file could not be read when the analyzer refuses it", async () => {
    const owner = insertOwner("designer_one");
    enqueue(owner, "notgds.gds");
    (await heldFor("notgds.gds")).answer(400, { detail: "failed to parse GDS" });
    await until("the layout to fail", () => stateOf(owner, "notgds.gds") === "failed");

    expect(mod.listLayouts(owner)[0]).toMatchObject({ failure: "layout_unreadable" });
    expect(storedFiles(owner)).toHaveLength(1);
  });

  it("is put back once however often 다시 분석 is pressed, and a ready layout is left alone", async () => {
    const owner = insertOwner("designer_one");
    const layout = enqueue(owner, "ring.gds");
    (await heldFor("ring.gds")).answer(503);
    await until("the layout to fail", () => stateOf(owner, "ring.gds") === "failed");

    expect(mod.retryLayoutAnalysis(owner, layout.id).analysis).toBe("waiting");
    expect(mod.retryLayoutAnalysis(owner, layout.id).analysis).toBe("waiting");
    mod.kickLayoutAnalysis();
    await analyze("ring.gds");
    await until("the layout to be ready", () => stateOf(owner, "ring.gds") === "ready");

    expect(mod.retryLayoutAnalysis(owner, layout.id).analysis).toBe("ready");
    expect(arrivals).toEqual(["ring.gds", "ring.gds"]);
  });

  it("cannot be put back by somebody else", async () => {
    const owner = insertOwner("designer_one");
    const stranger = insertOwner("designer_two");
    const layout = enqueue(owner, "ring.gds");
    (await heldFor("ring.gds")).answer(503);
    await until("the layout to fail", () => stateOf(owner, "ring.gds") === "failed");

    expect(() => mod.retryLayoutAnalysis(stranger, layout.id)).toThrow("not_found");
    expect(stateOf(owner, "ring.gds")).toBe("failed");
  });
});

describe("a tone conversion", () => {
  const MOAT = "MOAT BYTES";

  function converted(): unknown {
    return { ...analysisOf("ring.gds"), png_base64: undefined, gds_base64: Buffer.from(MOAT).toString("base64") };
  }

  /** A ready layout to convert, owned by a signed-in designer. */
  async function shelvedSource(): Promise<{ owner: ActiveCaller; sourceId: number }> {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const source = enqueue(owner, "ring.gds");
    await analyze("ring.gds");
    await until("the source to be ready", () => stateOf(owner, "ring.gds") === "ready");
    return { owner, sourceId: source.id };
  }

  function pressConvert(sourceId: number): Promise<Response> {
    return mod.convert(
      new Request("http://localhost/api/beta/layouts/convert", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ layoutId: sourceId, layers: [{ layer: 1, datatype: 0 }], isolationGapUm: 5 }),
      }),
      { params: Promise.resolve({}) },
    );
  }

  /** The route's answer, or a failure if it waits on the analyzer for longer than a request may. */
  async function answeredAtOnce(answer: Promise<Response>): Promise<Response> {
    const late = new Promise<never>((_resolve, reject) =>
      setTimeout(() => reject(new Error("the convert route waited on the analyzer")), 1000),
    );
    return Promise.race([answer, late]);
  }

  function rowOf(id: number) {
    return fixture.db
      .prepare(
        `SELECT l.analysis_state, l.analysis_failure, l.pending_conversion_json, f.relative_path, f.id AS gds_file_id
           FROM layouts l JOIN layout_files f ON f.id = l.gds_file_id WHERE l.id = ?`,
      )
      .get(id) as {
      analysis_state: string;
      analysis_failure: string | null;
      pending_conversion_json: string | null;
      relative_path: string;
      gds_file_id: number;
    };
  }

  function gdsBytesOf(owner: ActiveCaller, id: number): string {
    return readFileSync(path.join(fixture.dataRoot, "layouts", `u${owner.userId}`, rowOf(id).relative_path), "latin1");
  }

  function downloadFile(id: number): Promise<Response> {
    return mod.download(new Request(`http://localhost/api/beta/files/${id}`), { params: Promise.resolve({ id: String(id) }) });
  }

  it("answers before the analyzer has said anything, leaving a waiting row that carries the conversion", async () => {
    const { owner, sourceId } = await shelvedSource();

    const answer = await answeredAtOnce(pressConvert(sourceId));

    expect(answer.status).toBe(200);
    const { layoutId, name } = (await answer.json()) as { layoutId: number; name: string };
    expect(name).toBe("ring_positive.gds");
    const row = rowOf(layoutId);
    expect(["waiting", "analyzing"]).toContain(row.analysis_state);
    expect(JSON.parse(row.pending_conversion_json ?? "null")).toEqual({
      kind: "tone",
      layers: [{ layer: 1, datatype: 0 }],
      isolationGapUm: 5,
    });
    expect(mod.listLayouts(owner).find((entry) => entry.id === layoutId)).toMatchObject({
      originalFilename: "ring_positive.gds",
      tone: "positive",
      gdsFileId: null,
    });
    expect(gdsBytesOf(owner, layoutId)).toBe("GDS ring.gds");
    expect(mod.getStorageUsage(owner).layoutCount).toBe(2);
  });

  it("converts in the queue, swaps in the converted bytes, then analyzes them and lands ready with a preview", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };
    const copyFileId = rowOf(layoutId).gds_file_id;

    const conversion = await heldFor("ring_positive.gds", "/convert-positive");
    expect(conversion.body.toString("latin1")).toContain("GDS ring.gds");
    conversion.answer(200, converted());
    const analysis = await heldFor("ring_positive.gds");
    expect(analysis.body.toString("latin1")).toContain(MOAT);
    expect(analysis.body.toString("latin1")).not.toContain("GDS ring.gds");
    analysis.answer(200, analysisOf("ring_positive.gds"));
    await until("the converted layout to be ready", () => rowOf(layoutId).analysis_state === "ready");

    expect(gdsBytesOf(owner, layoutId)).toBe(MOAT);
    expect(rowOf(layoutId).pending_conversion_json).toBeNull();
    const ready = mod.listLayouts(owner).find((entry) => entry.id === layoutId) as {
      previewFileId: number | null;
      gdsFileId: number | null;
    };
    expect(ready.gdsFileId).toBe(rowOf(layoutId).gds_file_id);
    const kind = fixture.db.prepare("SELECT kind FROM layout_files WHERE id = ?").get(ready.previewFileId) as {
      kind: string;
    };
    expect(kind.kind).toBe("png");
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM layout_files WHERE id = ?").get(copyFileId)).toEqual({ n: 0 });
    expect(storedFiles(owner)).toHaveLength(6);
    expect(arrivals).toEqual(["ring.gds", "/convert-positive ring_positive.gds", "ring_positive.gds"]);
    expect(mod.getStorageUsage(owner).usedBytes).toBe(
      "GDS ring.gds".length + MOAT.length + 2 * (PNG_BYTES + LAYER_SVG.length),
    );

    const fetched = await downloadFile(ready.gdsFileId!);
    expect(fetched.status).toBe(200);
    expect(Buffer.from(await fetched.arrayBuffer()).toString("latin1")).toBe(MOAT);
  });

  it("does not hand out the unconverted copy under the converted name", async () => {
    const { sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };

    expect((await downloadFile(rowOf(layoutId).gds_file_id)).status).toBe(404);
  });

  it("lands failed with the refusal when the analyzer finds the gap too small, and offers no retry that would repeat it", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };

    (await heldFor("ring_positive.gds", "/convert-positive")).answer(400, {
      detail: "isolation_gap_um이 너무 작아 노광할 영역이 없습니다",
    });
    await until("the conversion to fail", () => rowOf(layoutId).analysis_state === "failed");

    expect(mod.listLayouts(owner).find((entry) => entry.id === layoutId)).toMatchObject({
      analysis: "failed",
      failure: "conversion_refused",
    });
    expect(mod.retryLayoutAnalysis(owner, layoutId as never).analysis).toBe("failed");
    expect(arrivals).toEqual(["ring.gds", "/convert-positive ring_positive.gds"]);
  });

  it("runs the conversion again on 다시 분석 when the analyzer did not answer it", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };

    (await heldFor("ring_positive.gds", "/convert-positive")).answer(503);
    await until("the conversion to fail", () => rowOf(layoutId).analysis_state === "failed");
    expect(rowOf(layoutId).analysis_failure).toBe("analyzer_unreachable");

    expect(mod.retryLayoutAnalysis(owner, layoutId as never).analysis).toBe("waiting");
    mod.kickLayoutAnalysis();
    (await heldFor("ring_positive.gds", "/convert-positive")).answer(200, converted());
    await analyze("ring_positive.gds");
    await until("the converted layout to be ready", () => rowOf(layoutId).analysis_state === "ready");
    expect(gdsBytesOf(owner, layoutId)).toBe(MOAT);
  });

  it("converges after a restart that cut it off before the conversion landed", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };
    const cut = await heldFor("ring_positive.gds", "/convert-positive");

    freshProcess();
    expect(mod.resumeLayoutAnalysis()).toBe(1);
    (await heldFor("ring_positive.gds", "/convert-positive")).answer(200, converted());
    await analyze("ring_positive.gds");
    await until("the converted layout to be ready", () => rowOf(layoutId).analysis_state === "ready");
    cut.answer(200, converted());
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(gdsBytesOf(owner, layoutId)).toBe(MOAT);
    expect(rowOf(layoutId).pending_conversion_json).toBeNull();
    expect(storedFiles(owner)).toHaveLength(6);
  });

  it("converges after a restart that cut it off between the conversion and the analysis, without converting twice", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await answeredAtOnce(pressConvert(sourceId))).json()) as { layoutId: number };
    (await heldFor("ring_positive.gds", "/convert-positive")).answer(200, converted());
    const cut = await heldFor("ring_positive.gds");
    expect(rowOf(layoutId).pending_conversion_json).toBeNull();

    freshProcess();
    expect(mod.resumeLayoutAnalysis()).toBe(1);
    await analyze("ring_positive.gds");
    await until("the converted layout to be ready", () => rowOf(layoutId).analysis_state === "ready");
    cut.answer(200, analysisOf("ring_positive.gds"));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(arrivals).toEqual([
      "ring.gds",
      "/convert-positive ring_positive.gds",
      "ring_positive.gds",
      "ring_positive.gds",
    ]);
    expect(gdsBytesOf(owner, layoutId)).toBe(MOAT);
    expect(storedFiles(owner)).toHaveLength(6);
  });
});

/** One form part of a request the stub holds, as text. */
function partOf(body: Buffer, name: string): string | null {
  const text = body.toString("latin1");
  const match = new RegExp(`name="${name}"[^\r]*\r\n(?:[^\r\n]+\r\n)*\r\n([\\s\\S]*?)\r\n--`).exec(text);
  return match?.[1] ?? null;
}

describe("정렬 마크 추가", () => {
  const MARKED = "MARKED BYTES";
  const TWO_MARKS = {
    centres: [
      { xUm: -9000, yUm: 6000 },
      { xUm: 9000, yUm: -6000 },
    ],
    crossSizeUm: 3000,
    crossWidthUm: 5,
    brackets: true,
    clearExisting: true,
  };

  async function shelvedSource(): Promise<{ owner: ActiveCaller; sourceId: number }> {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const source = enqueue(owner, "ring.gds");
    await analyze("ring.gds");
    await until("the source to be ready", () => stateOf(owner, "ring.gds") === "ready");
    return { owner, sourceId: source.id };
  }

  function pressAdd(sourceId: number, marks: unknown = TWO_MARKS): Promise<Response> {
    return mod.marks(
      new Request("http://localhost/api/beta/layouts/marks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ layoutId: sourceId, marks }),
      }),
      { params: Promise.resolve({}) },
    );
  }

  function pendingOf(id: number): unknown {
    const row = fixture.db.prepare("SELECT pending_conversion_json AS p FROM layouts WHERE id = ?").get(id) as {
      p: string | null;
    };
    return row.p === null ? null : JSON.parse(row.p);
  }

  function gdsOf(owner: ActiveCaller, id: number): string {
    const row = fixture.db
      .prepare("SELECT f.relative_path FROM layouts l JOIN layout_files f ON f.id = l.gds_file_id WHERE l.id = ?")
      .get(id) as { relative_path: string };
    return readFileSync(path.join(fixture.dataRoot, "layouts", `u${owner.userId}`, row.relative_path), "latin1");
  }

  it("answers at once with a new layout named _marks that waits on its marks, the original untouched", async () => {
    const { owner, sourceId } = await shelvedSource();
    const before = fixture.db.prepare("SELECT * FROM layouts WHERE id = ?").get(sourceId);

    const answer = await pressAdd(sourceId);

    expect(answer.status).toBe(200);
    const { layoutId, name } = (await answer.json()) as { layoutId: number; name: string };
    expect(name).toBe("ring_marks.gds");
    expect(pendingOf(layoutId)).toEqual({
      kind: "marks",
      marks: TWO_MARKS,
      base: { layers: analysisOf("ring.gds").layers, patternSvg: expect.stringMatching(/_ring_marks\.layers\.svg$/) },
    });
    expect(mod.listLayouts(owner).find((entry) => entry.id === layoutId)).toMatchObject({
      originalFilename: "ring_marks.gds",
      tone: null,
      gdsFileId: null,
    });
    expect(fixture.db.prepare("SELECT * FROM layouts WHERE id = ?").get(sourceId)).toEqual(before);
    expect(mod.getStorageUsage(owner).layoutCount).toBe(2);
  });

  it("sends the analyzer every mark's polygons for the marker layer, then analyzes what it answers", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await pressAdd(sourceId)).json()) as { layoutId: number };

    const merge = await heldFor("ring_marks.gds", "/add-polygons");
    expect(merge.body.toString("latin1")).toContain("GDS ring.gds");
    expect([partOf(merge.body, "layer"), partOf(merge.body, "datatype"), partOf(merge.body, "clear_layer")]).toEqual([
      "99",
      "0",
      "true",
    ]);
    const polygons = JSON.parse(partOf(merge.body, "polygons") ?? "[]") as number[][][];
    expect(polygons).toHaveLength(2 * 677);
    expect(polygons).toContainEqual([
      [-9002.5, 4500],
      [-9002.5, 5997.5],
      [-10500, 5997.5],
      [-10500, 6002.5],
      [-9002.5, 6002.5],
      [-9002.5, 7500],
      [-8997.5, 7500],
      [-8997.5, 6002.5],
      [-7500, 6002.5],
      [-7500, 5997.5],
      [-8997.5, 5997.5],
      [-8997.5, 4500],
    ]);
    merge.answer(200, Buffer.from(MARKED));

    const analysis = await heldFor("ring_marks.gds", "/reanalyze");
    expect(analysis.body.toString("latin1")).toContain(MARKED);
    analysis.answer(200, analysisOf("ring_marks.gds"));
    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");

    expect(gdsOf(owner, layoutId)).toBe(MARKED);
    expect(gdsOf(owner, sourceId)).toBe("GDS ring.gds");
    expect(pendingOf(layoutId)).toBeNull();
    expect(arrivals).toEqual(["ring.gds", "/add-polygons ring_marks.gds", "/reanalyze ring_marks.gds"]);
  });

  it("analyzes the marked file against its source's analysis, with only the marker layer changed", async () => {
    const { owner, sourceId } = await shelvedSource();
    await pressAdd(sourceId);
    (await heldFor("ring_marks.gds", "/add-polygons")).answer(200, Buffer.from(MARKED));

    const analysis = await heldFor("ring_marks.gds", "/reanalyze");

    expect(partOf(analysis.body, "changed")).toBe("99/0");
    expect(JSON.parse(partOf(analysis.body, "base_layers") ?? "null")).toEqual(analysisOf("ring.gds").layers);
    expect(partOf(analysis.body, "base_svg")).toBe(LAYER_SVG);
    const answered = { ...analysisOf("ring_marks.gds"), overall_bbox: { xmin: -5, ymin: -5, xmax: 10, ymax: 20 } };
    analysis.answer(200, answered);
    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");
    expect(mod.listLayouts(owner).find((entry) => entry.originalFilename === "ring_marks.gds")).toMatchObject({
      layers: answered.layers,
      bbox: answered.overall_bbox,
    });
  });

  it("keeps its base when the source is deleted before the queue reaches it, and leaves no file behind", async () => {
    const { owner, sourceId } = await shelvedSource();
    const shelved = storedFiles(owner);
    const { layoutId } = (await (await pressAdd(sourceId)).json()) as { layoutId: number };
    const merge = await heldFor("ring_marks.gds", "/add-polygons");

    mod.deleteLayout(owner, sourceId as never);
    merge.answer(200, Buffer.from(MARKED));
    const analysis = await heldFor("ring_marks.gds", "/reanalyze");

    expect(partOf(analysis.body, "base_svg")).toBe(LAYER_SVG);
    analysis.answer(200, analysisOf("ring_marks.gds"));
    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");
    expect(storedFiles(owner)).toHaveLength(shelved.length);
    expect(storedFiles(owner).every((name) => name.includes("ring_marks"))).toBe(true);
    expect(gdsOf(owner, layoutId)).toBe(MARKED);
  });

  it("takes its base's link with it when the waiting layout is deleted", async () => {
    const { owner, sourceId } = await shelvedSource();
    const shelved = storedFiles(owner);
    const { layoutId } = (await (await pressAdd(sourceId)).json()) as { layoutId: number };
    const merge = await heldFor("ring_marks.gds", "/add-polygons");

    mod.deleteLayout(owner, layoutId as never);

    expect(storedFiles(owner)).toEqual(shelved);
    merge.answer(503);
  });

  it("analyzes the whole file when the source has no pattern document to start from", async () => {
    const owner = insertOwner("designer_one");
    cookie = mod.createSession(fixture.db, owner.userId as never);
    const source = enqueue(owner, "ring.gds");
    (await heldFor("ring.gds")).answer(200, { ...analysisOf("ring.gds"), svg: "" });
    await until("the source to be ready", () => stateOf(owner, "ring.gds") === "ready");
    const { layoutId } = (await (await pressAdd(source.id)).json()) as { layoutId: number };

    expect(pendingOf(layoutId)).toEqual({ kind: "marks", marks: TWO_MARKS });
    (await heldFor("ring_marks.gds", "/add-polygons")).answer(200, Buffer.from(MARKED));
    await analyze("ring_marks.gds");
    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");
  });

  it("analyzes the whole file when the analyzer predates /reanalyze", async () => {
    const { owner, sourceId } = await shelvedSource();
    await pressAdd(sourceId);
    (await heldFor("ring_marks.gds", "/add-polygons")).answer(200, Buffer.from(MARKED));

    (await heldFor("ring_marks.gds", "/reanalyze")).answer(404, { detail: "Not Found" });
    await analyze("ring_marks.gds");

    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");
  });

  it("keeps the old marker shapes when asked to", async () => {
    const { sourceId } = await shelvedSource();
    await pressAdd(sourceId, { ...TWO_MARKS, clearExisting: false, brackets: false });

    const merge = await heldFor("ring_marks.gds", "/add-polygons");

    expect(partOf(merge.body, "clear_layer")).toBe("false");
    expect(JSON.parse(partOf(merge.body, "polygons") ?? "[]")).toHaveLength(2);
    merge.answer(503);
  });

  it("lands failed as unreadable when the analyzer refuses the file, and 다시 분석 runs the marks again", async () => {
    const { owner, sourceId } = await shelvedSource();
    const { layoutId } = (await (await pressAdd(sourceId)).json()) as { layoutId: number };

    (await heldFor("ring_marks.gds", "/add-polygons")).answer(400, { detail: "failed to add polygons" });
    await until("the addition to fail", () => stateOf(owner, "ring_marks.gds") === "failed");
    expect(mod.listLayouts(owner).find((entry) => entry.id === layoutId)).toMatchObject({
      failure: "layout_unreadable",
    });

    expect(mod.retryLayoutAnalysis(owner, layoutId as never).analysis).toBe("waiting");
    mod.kickLayoutAnalysis();
    (await heldFor("ring_marks.gds", "/add-polygons")).answer(200, Buffer.from(MARKED));
    (await heldFor("ring_marks.gds", "/reanalyze")).answer(200, analysisOf("ring_marks.gds"));
    await until("the marked layout to be ready", () => stateOf(owner, "ring_marks.gds") === "ready");
    expect(gdsOf(owner, layoutId)).toBe(MARKED);
  });

  it("refuses a request the dialog would refuse, and writes nothing", async () => {
    const { owner, sourceId } = await shelvedSource();

    const one = await pressAdd(sourceId, { ...TWO_MARKS, centres: [TWO_MARKS.centres[0]] });
    const wide = await pressAdd(sourceId, { ...TWO_MARKS, crossSizeUm: 1000, crossWidthUm: 1000 });
    const small = await pressAdd(sourceId, { ...TWO_MARKS, crossSizeUm: 999 });

    expect([one.status, wide.status, small.status]).toEqual([400, 400, 400]);
    expect(mod.getStorageUsage(owner).layoutCount).toBe(1);
  });

  it("is charged like the conversion, and refused before anything is written past the allowance", async () => {
    const { owner, sourceId } = await shelvedSource();
    const used = mod.getStorageUsage(owner).usedBytes;
    fixture.db.prepare("UPDATE users SET storage_quota_bytes = ? WHERE id = ?").run(used + 1, owner.userId);

    const refused = await pressAdd(sourceId);

    expect(refused.status).toBe(413);
    expect(mod.getStorageUsage(owner).layoutCount).toBe(1);
    expect(storedFiles(owner).filter((name) => name.includes("marks"))).toEqual([]);
  });
});

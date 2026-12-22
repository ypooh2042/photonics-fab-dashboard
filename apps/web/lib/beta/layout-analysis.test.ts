import { createHash, randomBytes } from "node:crypto";
import { createServer, type RequestListener, type Server } from "node:http";
import { createServer as createSocketServer, type Server as SocketServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { AccountError } from "./errors";
import {
  analyzeLayout,
  convertLayoutToPositive,
  hasLayoutExtension,
  MAX_LAYOUT_BYTES,
  type LayoutAnalysis,
} from "./layout-analysis";

/**
 * The analyzer is a separate process, so these cases are the ways it can let
 * the web app down. The sidecar being unreachable and the file being unreadable
 * must not collapse into one message: the old surface collapses them and a
 * sidecar that is simply down gets reported to the designer as a bad GDS.
 */

let sidecar: Server | SocketServer | undefined;
const sockets = new Set<{ destroy(): void }>();

/** The aborted request leaves its socket open, and server.close() waits for it. */
function track(socket: { destroy(): void; on(event: "close", fn: () => void): unknown }): void {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
}

async function closeSidecar(): Promise<void> {
  if (!sidecar) return;
  const server = sidecar;
  sidecar = undefined;
  for (const socket of sockets) socket.destroy();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function serving(handler: RequestListener): Promise<string> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.on("connection", track);
    sidecar = server;
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`);
    });
  });
}

/** Accepts the connection and never writes a byte, which is what a hung sidecar looks like. */
function blackHole(): Promise<string> {
  return new Promise((resolve) => {
    const server = createSocketServer(track);
    sidecar = server;
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`);
    });
  });
}

/** A GDS header record and nothing else. No case below reaches a real parser. */
const GDS_BYTES = new Uint8Array([0, 6, 0, 2, 0, 7]);

function ask(timeoutMs?: number): Promise<LayoutAnalysis> {
  return analyzeLayout(GDS_BYTES, "chip.gds", timeoutMs);
}

async function failureOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
  } catch (error) {
    return error instanceof AccountError ? error.code : `not an AccountError: ${String(error)}`;
  }
  return "no failure";
}

afterEach(async () => {
  delete process.env.GDS_ANALYZER_URL;
  await closeSidecar();
});

describe("asking the analyzer about a layout", () => {
  it("parses the answer into the typed model", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          layers: [{ layer: 1, datatype: 0, area_um2: 900.25, bbox: { xmin: 0, ymin: 0, xmax: 3, ymax: 4 } }],
          svg: "<svg></svg>",
          overall_bbox: { xmin: 0, ymin: 0, xmax: 3, ymax: 4 },
        }),
      );
    });

    const analysis = await ask();

    expect(analysis.layers).toEqual([
      { layer: 1, datatype: 0, area_um2: 900.25, bbox: { xmin: 0, ymin: 0, xmax: 3, ymax: 4 } },
    ]);
    expect(analysis.overall_bbox).toEqual({ xmin: 0, ymin: 0, xmax: 3, ymax: 4 });
    // The answer above carries no png_base64, which is what a sidecar build
    // older than the field looks like. It has to read as "no PNG" rather than
    // failing the parse, because the upload then stores the SVG as it always
    // did instead of refusing the file.
    expect(analysis.png_base64).toBe("");
  });

  it("gives up on a sidecar that accepts and never answers, rather than hanging", async () => {
    process.env.GDS_ANALYZER_URL = await blackHole();

    expect(await failureOf(ask(150))).toBe("analyzer_unreachable");
  });

  it("blames the file when the sidecar refuses it, and the service when the service broke", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(400, { "content-type": "application/json" });
      response.end('{"detail":"not a layout"}');
    });
    expect(await failureOf(ask())).toBe("layout_unreadable");

    await closeSidecar();
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(500);
      response.end("boom");
    });
    expect(await failureOf(ask())).toBe("analyzer_unreachable");
  });

  it("refuses an answer it cannot read rather than storing a half-typed one", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end('{"layers":[{"layer":"one"}],"svg":"","overall_bbox":{}}');
    });

    expect(await failureOf(ask())).toBe("analyzer_unreachable");
  });

  it("reports nothing listening as the service rather than the file", async () => {
    // Port 1 is privileged and nothing in this environment binds it.
    process.env.GDS_ANALYZER_URL = "http://127.0.0.1:1";

    expect(await failureOf(ask())).toBe("analyzer_unreachable");
  });
});

/**
 * Asking the analyzer to convert one, which is the same send with two text
 * parts in front of the file and one extra field in the answer.
 *
 * TWO ARMS, BECAUSE THE DESIGNER DOES SOMETHING DIFFERENT ABOUT EACH. The
 * geometry refused, which is a gap they change, or the service did not answer,
 * which is ours. The old page collapsed both into the sidecar's own `detail`
 * string, so a lab member read a Python sentence about `isolation_gap_um` and a
 * dead service in the same red text.
 *
 * Running out of time is the service arm. The conversion runs in the analysis
 * queue under the queue's own deadline, so a conversion past it fails the way an
 * analysis past it does, and 다시 분석 is the remedy for both.
 */
describe("asking the analyzer to convert a layout", () => {
  function convert(timeoutMs?: number): Promise<Buffer> {
    return convertLayoutToPositive(GDS_BYTES, "chip.gds", ["1/0"], 5, timeoutMs);
  }

  const MOAT_GDS = Buffer.from("CONVERTED GDS BYTES");

  function converted(overrides: Record<string, unknown> = {}): string {
    return JSON.stringify({
      layers: [{ layer: 1, datatype: 0, area_um2: 44.5, bbox: { xmin: 0, ymin: 0, xmax: 3, ymax: 4 } }],
      svg: "<svg></svg>",
      overall_bbox: { xmin: 0, ymin: 0, xmax: 3, ymax: 4 },
      // The sidecar answers this and nothing here reads it, which is the field
      // zod has to strip rather than refuse.
      grid_bounds: { leftUm: 0, bottomUm: 0, rightUm: 1000, topUm: 1000 },
      gds_base64: MOAT_GDS.toString("base64"),
      ...overrides,
    });
  }

  it("answers the converted bytes", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(converted());
    });

    expect((await convert()).equals(MOAT_GDS)).toBe(true);
  });

  it("sends the layer keys as repeated parts and the gap beside them", async () => {
    let body = Buffer.alloc(0);
    let contentType = "";
    process.env.GDS_ANALYZER_URL = await serving((request, response) => {
      contentType = request.headers["content-type"] ?? "";
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        body = Buffer.concat(chunks);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(converted());
      });
    });

    await convertLayoutToPositive(GDS_BYTES, "chip.gds", ["1/0", "2/0"], 5, 5_000);

    const text = body.toString("latin1");
    // Repeated, because FastAPI reads a repeated name as the list the sidecar's
    // `layers: list[str]` wants. One part holding `1/0,2/0` would arrive as one
    // key and fail the sidecar's own parse.
    expect(text.match(/name="layers"/g)).toHaveLength(2);
    expect(text).toContain('name="layers"\r\n\r\n1/0\r\n');
    expect(text).toContain('name="layers"\r\n\r\n2/0\r\n');
    expect(text).toContain('name="isolation_gap_um"\r\n\r\n5\r\n');
    // The file part still comes last and still names the file, which is what
    // the sidecar checks the extension of.
    expect(text.indexOf('name="file"')).toBeGreaterThan(text.indexOf('name="isolation_gap_um"'));
    expect(contentType).toContain("multipart/form-data; boundary=");
  });

  it("blames the geometry for a refusal and the service for its own trouble", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(400, { "content-type": "application/json" });
      response.end('{"detail":"isolation_gap_um이 너무 작아 노광할 영역이 없습니다"}');
    });
    expect(await failureOf(convert())).toBe("conversion_refused");

    await closeSidecar();
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(500);
      response.end("boom");
    });
    expect(await failureOf(convert())).toBe("analyzer_unreachable");
  });

  it("reports running out of time as the service, like an analysis that runs out of time", async () => {
    process.env.GDS_ANALYZER_URL = await blackHole();
    expect(await failureOf(convert(150))).toBe("analyzer_unreachable");

    await closeSidecar();
    // Port 1 is privileged and nothing in this environment binds it, so the
    // connection is refused before the deadline can fire.
    process.env.GDS_ANALYZER_URL = "http://127.0.0.1:1";
    expect(await failureOf(convert(5_000))).toBe("analyzer_unreachable");
  });

  it("refuses an answer carrying no bytes rather than storing an empty GDS", async () => {
    // base64 decoding never throws and discards what it cannot read, so a
    // truncated field would otherwise be charged to the designer's allowance as
    // a file KLayout cannot open.
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(converted({ gds_base64: "%%%%" }));
    });

    expect(await failureOf(convert())).toBe("analyzer_unreachable");
  });

  it("refuses an answer with no converted file in it at all", async () => {
    process.env.GDS_ANALYZER_URL = await serving((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(converted({ gds_base64: "" }));
    });

    expect(await failureOf(convert())).toBe("analyzer_unreachable");
  });
});

/**
 * The upload reads the request body once and hands the same buffer to the
 * analyzer and to storage, so the analyzer is the only place that can prove the
 * send still carries every byte. It is a hand-written multipart body now
 * rather than a FormData one, and a framing bug there would truncate a layout
 * silently: the sidecar would answer about a prefix of the file and the row
 * would record a measurement of something the designer never submitted.
 */
describe("what the analyzer is actually sent", () => {
  function sentFilePart(received: Buffer, contentType: string): { filename: string; bytes: Buffer } {
    const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
    if (!boundary) throw new Error(`no boundary in ${contentType}`);
    const headerEnd = received.indexOf("\r\n\r\n");
    const headers = received.subarray(0, headerEnd).toString("latin1");
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "latin1");
    expect(received.subarray(received.byteLength - tail.byteLength).equals(tail)).toBe(true);
    return {
      filename: /filename="([^"]*)"/.exec(headers)?.[1] ?? "",
      bytes: received.subarray(headerEnd + 4, received.byteLength - tail.byteLength),
    };
  }

  async function partFor(bytes: Uint8Array, filename: string) {
    let part: { filename: string; bytes: Buffer } | undefined;
    let declaredLength = "";
    process.env.GDS_ANALYZER_URL = await serving((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        declaredLength = request.headers["content-length"] ?? "";
        part = sentFilePart(Buffer.concat(chunks), request.headers["content-type"] ?? "");
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({ layers: [], svg: "", overall_bbox: { xmin: 0, ymin: 0, xmax: 1, ymax: 1 } }),
        );
      });
    });

    await analyzeLayout(bytes, filename);
    if (!part) throw new Error("the sidecar never saw a body");
    return { ...part, declaredLength };
  }

  // 3 MiB of non-repeating bytes, because the body is emitted in 1 MiB views
  // and a single-chunk payload would not exercise the loop at all.
  it("delivers the exact bytes it was given, across chunk boundaries", async () => {
    const layout = randomBytes(3 * 1024 * 1024);
    const part = await partFor(layout, "chip.gds");

    expect(createHash("sha256").update(part.bytes).digest("hex")).toBe(
      createHash("sha256").update(layout).digest("hex"),
    );
    expect(part.bytes.byteLength).toBe(layout.byteLength);
    expect(part.filename).toBe("chip.gds");
    expect(Number(part.declaredLength)).toBeGreaterThan(layout.byteLength);
  });

  it("cannot have its part headers rewritten by a layout's own name", async () => {
    const part = await partFor(GDS_BYTES, 'ev"il\r\nContent-Disposition: form-data; name="other".gds');

    expect(part.filename).toBe("ev%22il%0D%0AContent-Disposition: form-data; name=%22other%22.gds");
    expect(part.bytes.equals(Buffer.from(GDS_BYTES))).toBe(true);
  });
});

/** Next parses this option with the `bytes` package, whose units are powers of 1024. */
function sizeLimitBytes(value: string | number | undefined): number {
  if (typeof value === "number") return value;
  const match = /^(\d+)(b|kb|mb|gb)$/.exec(String(value));
  if (!match) throw new Error(`not a size Next would accept: ${String(value)}`);
  const units = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 };
  return Number(match[1]) * units[match[2] as keyof typeof units];
}

describe("what counts as a layout file before anything is parsed", () => {
  it("takes the three extensions the old surface takes, in any case", () => {
    expect(["chip.gds", "chip.GDS", "chip.gds2", "chip.oas"].map(hasLayoutExtension)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(["chip.png", "chip", "chip.gds.zip"].map(hasLayoutExtension)).toEqual([false, false, false]);
  });

  /**
   * The cap and the proxy's body limit drifted apart once already: the proxy
   * was raised to follow nginx and this cap was left at 32 MiB, which refused
   * layouts the transport in front of it would have carried. Nothing but a
   * comment tied the two numbers together, and comments do not fail.
   */
  it("caps one file at exactly the body size the proxy will buffer", () => {
    const configured = nextConfig.experimental?.proxyClientMaxBodySize;
    expect(configured).toBeDefined();
    expect(sizeLimitBytes(configured)).toBe(MAX_LAYOUT_BYTES);
  });
});

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MARK_LAYER, markPolygons, type AlignMarks } from "./align-marks";
import { AccountError } from "./errors";

/**
 * The boundary between the new surface and the GDS analyzer sidecar, which is a
 * separate FastAPI process. Everything the sidecar says about a layout arrives
 * here, is parsed into the typed model, and is stored verbatim; nothing
 * downstream re-derives a number from the file.
 *
 * Every call carries a timeout and an AbortSignal. The surface this replaced had
 * a client of its own with neither.
 */

/**
 * 1 GiB. Both halves of the reasoning this number used to carry are now false.
 * It was 32 MiB, which was 1.5x the largest layout anyone here had submitted at
 * the time, and it sat under a proxy ceiling of 50mb. Real work has since
 * arrived at 509 MB, and the proxy ceiling is 1G, so the old cap refused files
 * the transport in front of it would have carried.
 *
 * 1 GiB is the transport ceiling itself, in three places that have to agree:
 * nginx's client_max_body_size, next.config.ts's proxyClientMaxBodySize, and
 * this. Matching them is what makes a refusal above the cap a clean 413 from
 * this handler rather than a body something upstream truncated mid-boundary.
 * layout-analysis.test.ts asserts that this and the Next config still agree,
 * because the last time they drifted neither comment said so.
 *
 * What bounds the number is memory, not disk. Proxy buffers the whole body to
 * let proxy.ts and the handler both read it, so a single upload of N bytes
 * costs several times N in the server's heap for the length of the request.
 * Measured on a 509 MB layout through the real routes, twice: 3.49 GiB peak
 * RSS both times, about 7x the file. A 1 GiB upload is therefore not a 1 GiB
 * server, and raising this constant again without measuring would be.
 *
 * The old /api/submissions/upload has no server-side cap at all and relies on
 * the browser, which a scripted upload simply ignores.
 */
export const MAX_LAYOUT_BYTES = 1024 * 1024 * 1024;

/** The same three the old surface accepts, so both agree on what a layout file is. */
export const LAYOUT_EXTENSIONS = [".gds", ".gds2", ".oas"] as const;

/**
 * 60 s. Size is the wrong metric and an earlier version of this comment used
 * it. Vertex count is what costs, and bytes anti-correlate with it: measured
 * against the running sidecar, a 22 MB layout answers in 7.0 s while a 2.0 MB
 * AWG array takes 19.6 s and a 1.6 MB one takes 26.2 s. So the real margin on
 * the worst real upload is about 2.3x, not the 9x this once claimed. The number
 * exists at all because the shared client has no timeout: a sidecar that
 * accepts the connection and never answers would otherwise hold the request
 * open until something upstream gave up, and the designer would read nothing.
 *
 * 60 s became the binding limit once the cap above rose. Measured against this
 * sidecar, the 509 MB layout answers in 60 to 62 s: of three uploads through
 * the real route, two were answered and one was abandoned here. A designer read
 * "the analyzer is unreachable" one time in three, after waiting a minute.
 *
 * 300 s, and flat. Scaling it by upload size is the obvious move and the
 * figures above rule it out, since bytes anti-correlate with cost: the budget a
 * 1.6 MB layout needs is four times the one a 22 MB layout needs. A single
 * number generous enough for the worst measured analysis is the honest shape,
 * and 300 s is about five times that 62 s.
 *
 * IT BOUNDS THE ANALYSIS QUEUE NOW AND NOT A REQUEST. An upload answers once
 * its bytes are stored and layout-analysis-queue.ts runs this afterwards, so
 * nginx's 60 s default, which used to cut the browser's connection before this
 * fired, is no longer in front of it. The owner's own layout analyzes in 106 s
 * and that now fits. What a dead sidecar costs is the queue held for five
 * minutes, after which the layout fails as analyzer_unreachable and the next
 * one starts.
 *
 * A TONE CONVERSION RUNS IN THAT QUEUE UNDER THE SAME NUMBER. It used to run on
 * the request under 45 s, set below nginx's 60 s, and the analyzer does its
 * klayout work one request at a time: a press made while a 233 MB upload was
 * being analyzed (55.6 s idle) waited behind it and answered 504, and a
 * conversion abandoned at 45 s went on holding the analyzer, so the next one took
 * 4 min 48 s against 8.6 s alone. In the queue nothing waits on the analyzer but
 * the queue.
 */
export const ANALYZER_TIMEOUT_MS = 300_000;

const bboxSchema = z.object({
  xmin: z.number(),
  ymin: z.number(),
  xmax: z.number(),
  ymax: z.number(),
});

export const layerSchema = z.object({
  layer: z.number().int(),
  datatype: z.number().int(),
  /** Real polygon area from KLayout's region.area(), not the bbox. */
  area_um2: z.number(),
  bbox: bboxSchema,
});

/** The sidecar's answer is external data, so the schema is what defines the type rather than a hand-written interface beside it. */
const analysisSchema = z.object({
  layers: z.array(layerSchema),
  svg: z.string(),
  /**
   * The whole layout, every layer composited, as a PNG in base64 with no
   * `data:` prefix. Empty when the sidecar drew nothing.
   *
   * Defaulted rather than required. A sidecar build that predates the field
   * then reads as "no PNG" and the layout is stored with no preview; required,
   * a web deploy that landed ahead of the sidecar's would refuse every upload
   * with analyzer_unreachable.
   */
  png_base64: z.string().default(""),
  overall_bbox: bboxSchema,
  /**
   * The centre of every alignment mark on layer 99, top row first. Absent from
   * a sidecar that predates the field, which a row stores as NULL, "not read",
   * rather than as `[]`, "read, none"; 0061 says why the two differ.
   */
  align_marks: z.array(z.object({ x_um: z.number(), y_um: z.number() })).optional(),
});

/**
 * The converted file, and only that.
 *
 * The sidecar answers the output's measurements and drawing beside its bytes,
 * and none of them are read: `/convert-positive` composites no PNG, so a row
 * stored from that answer had no thumbnail. The output goes through the
 * analysis queue like an upload instead, and the queue's `/analyze` is what
 * measures and draws it. zod strips the rest.
 */
const convertSchema = z.object({ gds_base64: z.string().min(1) });

export type LayoutBBox = z.infer<typeof bboxSchema>;
export type LayoutLayer = z.infer<typeof layerSchema>;
export type LayoutAnalysis = z.infer<typeof analysisSchema>;

export function hasLayoutExtension(filename: string): boolean {
  const lowered = filename.toLowerCase();
  return LAYOUT_EXTENSIONS.some((extension) => lowered.endsWith(extension));
}

function analyzerUrl(path: string): string {
  return `${process.env.GDS_ANALYZER_URL ?? "http://127.0.0.1:8003"}${path}`;
}

/** 1 MiB. Each chunk is a view into the caller's buffer, so the size only decides how often the socket's backpressure is consulted. */
const UPLOAD_CHUNK_BYTES = 1024 * 1024;

/**
 * What undici does to a form-data filename, done here because this request no
 * longer goes through FormData. Without it a layout named with a quote or a
 * newline would write its own part headers.
 */
function escapeFieldName(filename: string): string {
  return filename.replace(/\r/g, "%0D").replace(/\n/g, "%0A").replace(/"/g, "%22");
}

/**
 * The same bytes on the wire that `FormData` + `fetch` produced, emitted from
 * the caller's buffer instead of from a copy of it.
 *
 * FormData is the obvious way to write this and was how it was written. It
 * costs too much here. `FormData.append` takes a Blob, `new Blob([bytes])`
 * copies, and undici then builds the body from that copy. Measured in
 * isolation on a 509 MB buffer: the Blob alone was +509 MiB of RSS and the
 * fetch that followed +1.5 GiB, against +0.5 GiB for the whole send when it is
 * 1 MiB views of one buffer. The part this writes is byte-identical to
 * undici's, captured off the wire from the implementation it replaces.
 */
/**
 * The text parts that precede the file, as the pairs the sidecar's `Form(...)`
 * arguments read.
 *
 * FastAPI takes a repeated name as a list, which is how `layers` carries more
 * than one key, so this is a list of pairs rather than an object: a record would
 * have made the one field that must repeat the one field it cannot express.
 *
 * `utf8` and not `latin1` like the frame around it. A part's VALUE is bytes and
 * the sidecar decodes them as UTF-8; the headers are ASCII either way. Nothing
 * this surface sends is non-ASCII today, since a layer key is digits and a gap
 * is a number, and writing it the other way would be a latent defect waiting for
 * the first field that is not.
 */
export type MultipartField = readonly [name: string, value: string];

/**
 * A second file part, which follows the layout's.
 *
 * A FILE AND NOT A FIELD because Starlette refuses a form field over 1 MB and a
 * file part has no such ceiling: 정렬 마크 추가's polygons at the largest cross
 * are about 3 MB of JSON. AFTER THE LAYOUT so the layout's part is still the
 * first file in the body, which is what anything reading a request's filename
 * off the front of it sees.
 */
export interface MultipartAttachment {
  readonly name: string;
  readonly filename: string;
  readonly contentType: string;
  readonly content: Buffer;
}

function multipartFrame(
  filename: string,
  boundary: string,
  fields: readonly MultipartField[] = [],
  attachments: readonly MultipartAttachment[] = [],
) {
  const parts = fields
    .map(
      ([name, value]) =>
        `--${boundary}\r\nContent-Disposition: form-data; name="${escapeFieldName(name)}"\r\n\r\n${value}\r\n`,
    )
    .join("");
  const trailing = attachments.flatMap((attachment) => [
    Buffer.from(
      `\r\n--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${escapeFieldName(attachment.name)}"; ` +
        `filename="${escapeFieldName(attachment.filename)}"\r\n` +
        `Content-Type: ${attachment.contentType}\r\n\r\n`,
      "latin1",
    ),
    attachment.content,
  ]);
  return {
    head: Buffer.concat([
      Buffer.from(parts, "utf8"),
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="file"; filename="${escapeFieldName(filename)}"\r\n` +
          "Content-Type: application/octet-stream\r\n\r\n",
        "latin1",
      ),
    ]),
    tail: Buffer.concat([...trailing, Buffer.from(`\r\n--${boundary}--\r\n`, "latin1")]),
  };
}

async function* multipartBody(gds: Uint8Array, frame: ReturnType<typeof multipartFrame>) {
  yield frame.head;
  for (let offset = 0; offset < gds.byteLength; offset += UPLOAD_CHUNK_BYTES) {
    yield gds.subarray(offset, Math.min(offset + UPLOAD_CHUNK_BYTES, gds.byteLength));
  }
  yield frame.tail;
}

/**
 * Three failures a designer has to be able to tell apart, because the action
 * differs: the sidecar could not read the file, the sidecar is not answering,
 * or the sidecar answered something this code does not understand. The old
 * surface collapses all of them into one message that reads like a bad file,
 * which is why a sidecar that is simply down gets blamed on the GDS.
 */
export async function analyzeLayout(
  gds: Uint8Array,
  filename: string,
  timeoutMs: number = ANALYZER_TIMEOUT_MS,
): Promise<LayoutAnalysis> {
  return analysisFrom(await sendLayout("/analyze", gds, filename, [], timeoutMs));
}

async function analysisFrom(response: Response): Promise<LayoutAnalysis> {
  if (!response.ok) {
    // The sidecar answers 400 for a file it cannot parse and 5xx for its own
    // trouble, so the status is what separates "your file" from "our service".
    throw new AccountError(response.status < 500 ? "layout_unreadable" : "analyzer_unreachable", {
      analyzerStatus: response.status,
    });
  }

  const parsed = analysisSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new AccountError("analyzer_unreachable", { malformedAnswer: true });
  return parsed.data;
}

/**
 * What `/reanalyze` starts from: a layout's own analysis, as its stored row and
 * pattern document hold it.
 */
export interface AnalysisBase {
  readonly layers: readonly LayoutLayer[];
  readonly svg: Buffer;
}

/**
 * `analyzeLayout` of a layout that differs from `base`'s only on `changedLayers`.
 * The sidecar reuses every other layer's union and drawing, which is the part of
 * an analysis that costs, and answers what `/analyze` would; its
 * `reanalyze_layers` says why that is the same answer.
 *
 * A 404 IS AN ANALYZER THAT PREDATES THE ENDPOINT, and the answer is then the
 * full analysis rather than a failure. The web half and the sidecar deploy
 * separately, and read as a refusal the 404 would land every 정렬 마크 추가 made
 * in between as an unreadable layout.
 */
export async function reanalyzeLayout(
  gds: Uint8Array,
  filename: string,
  changedLayers: readonly string[],
  base: AnalysisBase,
  timeoutMs: number = ANALYZER_TIMEOUT_MS,
): Promise<LayoutAnalysis> {
  const fields: MultipartField[] = [
    ...changedLayers.map((key): MultipartField => ["changed", key]),
    ["base_layers", JSON.stringify(base.layers)],
  ];
  const document: MultipartAttachment = {
    name: "base_svg",
    filename: "base.layers.svg",
    contentType: "image/svg+xml",
    content: base.svg,
  };
  const response = await sendLayout("/reanalyze", gds, filename, fields, timeoutMs, [document]);
  if (response.status === 404) return analyzeLayout(gds, filename, timeoutMs);
  return analysisFrom(response);
}

/**
 * The same layout drawn for the other resist tone: a `gap`-wide moat hugging
 * every polygon on each named layer, with every other layer carried through
 * unchanged.
 *
 * ON THIS CLIENT AND NOT lib/gds-client.ts, WHICH ALREADY HAS A
 * `convertToPositive`. That one has no timeout and no AbortSignal to carry one,
 * which is this module's own founding reason, and it builds its body with
 * `new Blob([buffer])`: measured in isolation on a 509 MB layout, the Blob alone
 * is +509 MiB of RSS before the fetch adds its own. Calling it from here would
 * import both of those into the new surface to save one function.
 *
 * TWO FAILURES THE DESIGNER ACTS ON DIFFERENTLY, which is why the arms are
 * separate codes rather than one `conversion_failed`. The sidecar refused the
 * geometry, which means a gap they can change. Or the sidecar did not answer,
 * in time or at all, which is ours to fix and theirs to retry. The old page
 * collapsed both into the raw `detail` string, so a lab member read
 * `isolation_gap_um이 너무 작아...` and a dead service in the same red text.
 *
 * The queue is the caller, so the deadline is the queue's: a conversion past
 * ANALYZER_TIMEOUT_MS fails as an analysis past it does.
 */
export async function convertLayoutToPositive(
  gds: Uint8Array,
  filename: string,
  layerKeys: readonly string[],
  isolationGapUm: number,
  timeoutMs: number = ANALYZER_TIMEOUT_MS,
): Promise<Buffer> {
  const fields: MultipartField[] = [
    ...layerKeys.map((key): MultipartField => ["layers", key]),
    ["isolation_gap_um", String(isolationGapUm)],
  ];
  const response = await sendLayout("/convert-positive", gds, filename, fields, timeoutMs);

  if (!response.ok) {
    // 400 here is the geometry and not the file. The layer keys come off the
    // stored `layers_json`, so `file has no layer(s)` is unreachable from this
    // surface and what is left is a gap too small to open a ring on some layer.
    throw new AccountError(response.status < 500 ? "conversion_refused" : "analyzer_unreachable", {
      analyzerStatus: response.status,
    });
  }

  const parsed = convertSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new AccountError("analyzer_unreachable", { malformedAnswer: true });
  const bytes = Buffer.from(parsed.data.gds_base64, "base64");
  // base64 decoding never throws and discards what it cannot read, so an answer
  // truncated in transit would otherwise be stored as a GDS KLayout cannot open
  // and charged to the designer's allowance. previewPngOf guards the PNG the same
  // way and for the same reason.
  if (bytes.byteLength === 0) throw new AccountError("analyzer_unreachable", { malformedAnswer: true });
  return bytes;
}

/**
 * The layout with 정렬 마크 추가's marks drawn on the marker layer, and the
 * marker shapes it already had cleared first when the designer asked.
 *
 * THE MARKS GO AS POLYGONS, from align-marks.ts, which is the one definition
 * of a mark the dialog's preview also draws. The sidecar's endpoint is a merge
 * of given polygons onto a layer and knows nothing about marks.
 *
 * A REFUSAL IS THE FILE, NOT THE MARKS. Every polygon has passed the route's
 * schema and comes off align-marks.ts, so a 4xx is the sidecar failing to read
 * or write this layout, which is `layout_unreadable` with 다시 분석 on offer,
 * as for an upload it cannot read.
 *
 * The answer is the new file's bytes, raw: base64 inside JSON would make a
 * layout of hundreds of megabytes a third larger on its way back.
 */
export async function addAlignMarks(
  gds: Uint8Array,
  filename: string,
  marks: AlignMarks,
  timeoutMs: number = ANALYZER_TIMEOUT_MS,
): Promise<Buffer> {
  const fields: MultipartField[] = [
    ["layer", String(MARK_LAYER.layer)],
    ["datatype", String(MARK_LAYER.datatype)],
    ["clear_layer", String(marks.clearExisting)],
  ];
  const polygons: MultipartAttachment = {
    name: "polygons",
    filename: "polygons.json",
    contentType: "application/json",
    content: Buffer.from(JSON.stringify(markPolygons(marks)), "utf8"),
  };
  const response = await sendLayout("/add-polygons", gds, filename, fields, timeoutMs, [polygons]);

  if (!response.ok) {
    throw new AccountError(response.status < 500 ? "layout_unreadable" : "analyzer_unreachable", {
      analyzerStatus: response.status,
    });
  }
  const bytes = Buffer.from(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
  // An empty answer is a sidecar that died mid-write, and storing it would
  // charge the designer for a file KLayout cannot open.
  if (bytes.byteLength === 0) throw new AccountError("analyzer_unreachable", { malformedAnswer: true });
  return bytes;
}

/** One streamed multipart POST to the sidecar, which is the half every call shares. */
async function sendLayout(
  path: string,
  gds: Uint8Array,
  filename: string,
  fields: readonly MultipartField[],
  timeoutMs: number,
  attachments: readonly MultipartAttachment[] = [],
): Promise<Response> {
  // Random, because a layout's own bytes must not be able to contain the
  // delimiter that ends it.
  const boundary = `----layoutdata-${randomUUID()}`;
  const frame = multipartFrame(filename, boundary, fields, attachments);
  /**
   * Cast because neither half of a streamed request body exists in the DOM
   * `RequestInit` these types come from. Node's fetch takes an async iterable
   * as a body and requires `duplex: "half"` to accept one, meaning the request
   * is written in full before the response is read.
   */
  const init = {
    method: "POST",
    body: multipartBody(gds, frame),
    duplex: "half",
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
      // Known up front, so the send stays a plain sized body rather than a
      // chunked one. FormData sent a sized body and the sidecar is entitled to
      // keep seeing one.
      "content-length": String(frame.head.byteLength + gds.byteLength + frame.tail.byteLength),
    },
    signal: AbortSignal.timeout(timeoutMs),
  } as unknown as RequestInit;

  try {
    return await fetch(analyzerUrl(path), init);
  } catch {
    throw new AccountError("analyzer_unreachable", { timeoutMs });
  }
}

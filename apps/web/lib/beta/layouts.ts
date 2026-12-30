import { randomBytes, createHash } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { alignMarksSchema, type MarkCentre } from "./align-marks";
import { AccountError } from "./errors";
import { sameLayer } from "./exposure-layer-pick";
import type { UserId } from "./ids";
import { MAX_ISOLATION_GAP_UM } from "./isolation-gap";
import { layerSchema, type AnalysisBase, type LayoutAnalysis, type LayoutBBox, type LayoutLayer } from "./layout-analysis";
import {
  LAYOUT_ANALYSIS_FAILURES,
  LAYOUT_ANALYSIS_MOVES,
  LAYOUT_ANALYSIS_STATES,
  RETRY_OFFERED,
  type LayoutAnalysisFailure,
} from "./layout-analysis-state";
import { storedMarks } from "./layout-marks";
import { displayLayoutName, marksLayoutName, parseLayoutName, positiveLayoutName } from "./layout-name";
import { RESIST_TONES, type ResistTone } from "./step-registry";
import type { ActiveCaller } from "./session";
import type { FlowReader } from "./flow-shares";
import { extentRatio, previewBox } from "./layout-extent";
import type { SlotRunner } from "./slots";
import { assertWithinQuota, layoutStorageDir, type LayoutFile } from "./storage";

/**
 * The only module that issues SQL against layouts, and the only one that writes
 * a byte into a person's layout storage.
 *
 * A layout is one uploaded GDS, what the analyzer measured about it, and the
 * layout_files rows that hold its bytes. The measurement is stored exactly as
 * the analyzer answered and is never re-derived here, so a layout has one
 * source of truth for its geometry for as long as it exists.
 *
 * The measurement arrives after the layout does. Upload stores the GDS and a
 * row in `waiting`, and the queue in layout-analysis-queue.ts moves it through
 * the states layout-analysis-state.ts names. A conversion, the tone conversion or
 * 정렬 마크 추가, stores a row in `waiting` too, holding a link to its source's
 * bytes and the conversion still to run, and the queue converts it before it
 * analyzes it. `Layout` is the ready shape and the only one that carries
 * layers, a bbox and drawings; `LayoutEntry` is any state, which is what a
 * listing answers.
 */

declare const layoutIdBrand: unique symbol;
export type LayoutId = number & { readonly [layoutIdBrand]: true };

/** What every layout has from the moment its GDS is stored, whatever its analysis says. */
interface LayoutFacts {
  readonly id: LayoutId;
  readonly ownerUserId: UserId;
  readonly originalFilename: string;
  /**
   * The GDS to download, or null while the row still holds its source's bytes
   * waiting on a conversion. Those bytes are not this layout's, so nothing may
   * hand them out under its name.
   */
  readonly gdsFileId: number | null;
  readonly gdsByteSize: number;
  /**
   * Which resist tone this layout's shapes are drawn for, or null for a row
   * nobody stated it on.
   *
   * 0050 holds the whole decision, the standing policy it breaks and why the
   * absence is a third answer rather than a default. What matters at the call
   * sites: an uploaded layout is always null, because no reading of a GDS says
   * which resist a designer meant it for; a tone-converted layout is always
   * `positive`, because the tone is the whole of what the conversion changed;
   * and a layout 정렬 마크 추가 made carries its source's, because marks change
   * where the shapes are aligned and not what resist they are drawn for.
   *
   * It is a `ResistTone` and shares nothing else with a resist. The catalog's
   * tone says what develops; this says what the shapes are for. They are the
   * same word with no code coupling, and 0050 says to keep it that way.
   */
  readonly tone: ResistTone | null;
  readonly createdAt: string;
}

/** A layout whose analysis is done, and the only shape that carries what the analyzer measured. */
export interface Layout extends LayoutFacts {
  readonly analysis: "ready";
  readonly gdsFileId: number;
  readonly layers: readonly LayoutLayer[];
  /** The layout's real extent in micrometres, which the booking boundary will compare against a slot's requirements. */
  readonly bbox: LayoutBBox;
  /**
   * The PNG preview a card and the hero show, or null for a layout that has
   * none. Never an SVG: the analyzer's flat SVG draws the align markers and the
   * field blocks, layers 99 and 100, and an `<img>` is out of a stylesheet's
   * reach, so an SVG thumbnail always shows them. A row stored before PNG
   * previews names a flat SVG in `svg_file_id`, and it reads as null here until
   * scripts/redraw-layout-preview.ts gives it a PNG.
   */
  readonly previewFileId: number | null;
  /**
   * The analyzer's per-layer polygon document, which is a different drawing of
   * the same file from the preview above and answers a different question:
   * where each layer's patterns are, rather than what the layout looks like.
   * Null for a layout stored without one, and 0041 names the three ways that
   * happens.
   */
  readonly patternSvgFileId: number | null;
  /**
   * Where the alignment marks on layer 99 are, which 파일 정보 shows and
   * nothing else reads, or null for a layout analysed before they were read.
   * 0061 holds the column.
   */
  readonly alignMarks: readonly MarkCentre[] | null;
}

/** Stored and in the queue, or being analyzed now. Nothing about its geometry is known yet. */
export interface PendingLayout extends LayoutFacts {
  readonly analysis: "waiting" | "analyzing";
}

/** The analysis ended without an answer. 다시 분석 puts it back in the queue. */
export interface FailedLayout extends LayoutFacts {
  readonly analysis: "failed";
  readonly failure: LayoutAnalysisFailure;
}

export type LayoutEntry = Layout | PendingLayout | FailedLayout;

export function isReadyLayout(entry: LayoutEntry): entry is Layout {
  return entry.analysis === "ready";
}

/**
 * A tone conversion: which layers to draw a moat around, and how wide. The wire
 * and the stored row are both parsed by this one schema, so a row cannot hold a
 * conversion the route would refuse.
 */
export const toneConversionSchema = z.object({
  /**
   * At least one, because a conversion naming no layer is the identity and the
   * sidecar refuses it in Korean of its own. Refusing it here is what keeps that
   * sentence off a surface that is already bilingual.
   *
   * A layer as a pair and not as `"1:0"`. This surface holds a layer as
   * `{layer, datatype}` everywhere a dose names one, so the malformed-key arm of
   * the sidecar's own parse cannot be reached from here: `"1:"`, `"1:0:0"` and
   * `"waveguide"` are not values of this type. lib/beta/exposure-layer-pick.ts's
   * `layerKey` is where the pair becomes the sidecar's spelling, once, in the
   * queue.
   */
  layers: z.array(z.object({ layer: z.number().int(), datatype: z.number().int() })).min(1),
  /**
   * Finite and above zero, which is the sidecar's own precondition said in the
   * type system. A gap of zero makes `sized(0) − region` empty on every layer,
   * so the whole file comes back drawing nothing.
   *
   * AND AT MOST MAX_ISOLATION_GAP_UM, WHICH IS THE OWNER'S OWN BOUND. A request
   * need not come from the dialog. The dialog's own box refuses the same value
   * and says so in a sentence, which is the half that reaches a person before
   * they press, and it is the half a curl or a stale tab does not run.
   *
   * NO DEFAULT HERE, AND THE DIALOG'S PREFILL IS NOT ONE. The lab's 5 µm is a
   * generation rule in docs/layout-design-rules.md and the dialog opens with it
   * in the box, which is a value the designer can read and change. A default
   * would be a conversion run at a number nobody chose.
   */
  isolationGapUm: z.number().positive().finite().max(MAX_ISOLATION_GAP_UM),
});

/** What a route asks to have made of a ready layout. */
export type ConversionRequest =
  | (z.infer<typeof toneConversionSchema> & { readonly kind: "tone" })
  | { readonly kind: "marks"; readonly marks: z.infer<typeof alignMarksSchema> };

/**
 * The work a new layout waits on before the queue analyzes it: a tone
 * conversion, or 정렬 마크 추가's marks. Both make a second layout out of a
 * ready one and leave that one as it was, so they share the row shape, the
 * charge, the download refusal, the retry and the restart behaviour this module
 * and the queue already give a conversion; only what the analyzer is asked to
 * do differs, and `kind` says which. 0059 tagged the rows stored before it.
 *
 * MARKS CARRY THEIR SOURCE'S ANALYSIS AS `base`, because they change the marker
 * layer and nothing else, and the queue then has the analyzer reuse every other
 * layer rather than measure the marked file from scratch: 15.1 s against 0.94 s
 * in the sidecar on a synthetic two-layer grating. `patternSvg` is this row's
 * own link to the source's pattern document, made at enqueue for the reason the
 * GDS link is, so a delete of the source meanwhile cannot take it away; it has
 * no file row, and `landConversion` and `deleteLayout` unlink it. A source with
 * no pattern document crossed the analyzer's ceiling, the sidecar could reuse
 * nothing from it, and the row has no base. Optional, so the rows stored before
 * it parse and are analyzed in full.
 */
export const pendingConversionSchema = z.discriminatedUnion("kind", [
  toneConversionSchema.extend({ kind: z.literal("tone") }),
  z.object({
    kind: z.literal("marks"),
    marks: alignMarksSchema,
    base: z.object({ layers: z.array(layerSchema), patternSvg: z.string().min(1) }).optional(),
  }),
]);
export type PendingConversion = z.infer<typeof pendingConversionSchema>;

/** An upload, which is the bytes and nothing the analyzer has said about them yet. */
export interface UploadedLayout {
  readonly originalFilename: string;
  readonly gds: Buffer;
  readonly tone: ResistTone | null;
}

export const layoutIdSchema: z.ZodType<LayoutId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as LayoutId);

interface LayoutRow {
  id: number;
  owner_user_id: number;
  original_filename: string;
  layers_json: string | null;
  align_marks_json: string | null;
  bbox_xmin_um: number | null;
  bbox_ymin_um: number | null;
  bbox_xmax_um: number | null;
  bbox_ymax_um: number | null;
  gds_file_id: number;
  gds_byte_size: number;
  svg_file_id: number | null;
  preview_kind: string | null;
  pattern_svg_file_id: number | null;
  tone: string | null;
  analysis_state: string;
  analysis_failure: string | null;
  pending_conversion_json: string | null;
  created_at: string;
  deleted_at: string | null;
}

/**
 * Every column a Layout is built from. Split out from the WHERE below because
 * one reader here is gated on a slot runner's proof rather than on ownership,
 * and a second column list would be the thing that drifted.
 */
const SELECT_LAYOUT_COLUMNS = `
  SELECT l.id, l.owner_user_id, l.original_filename, l.layers_json, l.align_marks_json,
         l.bbox_xmin_um, l.bbox_ymin_um, l.bbox_xmax_um, l.bbox_ymax_um,
         l.gds_file_id, l.svg_file_id, l.pattern_svg_file_id, l.tone, l.created_at, l.deleted_at,
         l.analysis_state, l.analysis_failure, l.pending_conversion_json,
         f.byte_size AS gds_byte_size, p.kind AS preview_kind
    FROM layouts l
    JOIN layout_files f ON f.id = l.gds_file_id
    LEFT JOIN layout_files p ON p.id = l.svg_file_id`;

const SELECT_LAYOUTS = `${SELECT_LAYOUT_COLUMNS}
   WHERE l.owner_user_id = ? AND l.deleted_at IS NULL`;

/** A new layout's `sort_order`, which is the front of its designer's shelf. Binds the owner's id. */
const FRONT_OF_SHELF = `(SELECT COALESCE(MIN(sort_order), 1) - 1 FROM layouts
                          WHERE owner_user_id = ? AND deleted_at IS NULL)`;

const layersSchema = z.array(
  z.object({
    layer: z.number().int(),
    datatype: z.number().int(),
    area_um2: z.number(),
    bbox: z.object({ xmin: z.number(), ymin: z.number(), xmax: z.number(), ymax: z.number() }),
  }),
);

/**
 * The tone as stored, parsed rather than cast, for the reason `layersSchema`
 * above is parsed: a stored row is external data like any other. The column
 * carries a CHECK so SQLite will not write a third value, and this is what
 * decides where a value that somehow got past it fails. Parsed, it fails here;
 * cast, it reaches a card as a dictionary key that does not exist.
 */
const toneSchema = z.enum(RESIST_TONES).nullable();

const analysisStateSchema = z.enum(LAYOUT_ANALYSIS_STATES);
const analysisFailureSchema = z.enum(LAYOUT_ANALYSIS_FAILURES);
const bboxSchema = z.object({ xmin: z.number(), ymin: z.number(), xmax: z.number(), ymax: z.number() });

function entryFrom(row: LayoutRow): LayoutEntry {
  const facts: LayoutFacts = {
    id: row.id as LayoutId,
    ownerUserId: row.owner_user_id as UserId,
    originalFilename: row.original_filename,
    gdsFileId: row.pending_conversion_json === null ? row.gds_file_id : null,
    gdsByteSize: row.gds_byte_size,
    tone: toneSchema.parse(row.tone),
    createdAt: row.created_at,
  };
  const state = analysisStateSchema.parse(row.analysis_state);
  switch (state) {
    case "waiting":
    case "analyzing":
      return { ...facts, analysis: state };
    case "failed":
      return { ...facts, analysis: state, failure: analysisFailureSchema.parse(row.analysis_failure) };
    case "ready":
      return {
        ...facts,
        analysis: state,
        gdsFileId: row.gds_file_id,
        // A stored row is external data like any other, so the array is parsed
        // rather than cast. A row the analyzer never wrote would otherwise reach a
        // page as a typed value and break it at render time instead of here.
        layers: layersSchema.parse(JSON.parse(row.layers_json ?? "null")),
        bbox: bboxSchema.parse({
          xmin: row.bbox_xmin_um,
          ymin: row.bbox_ymin_um,
          xmax: row.bbox_xmax_um,
          ymax: row.bbox_ymax_um,
        }),
        previewFileId: row.preview_kind === "png" ? row.svg_file_id : null,
        patternSvgFileId: row.pattern_svg_file_id,
        alignMarks: storedMarks(row.align_marks_json),
      };
  }
}

/**
 * The row as a ready layout, for a reader that wants what the analyzer
 * measured. A layout still in the queue or failed answers not_found, the same
 * answer a deleted one gives: there is nothing to read yet, and no page offers
 * such a layout to anything that would ask.
 */
function readyFrom(row: LayoutRow): Layout {
  const entry = entryFrom(row);
  if (!isReadyLayout(entry)) throw new AccountError("not_found", { analysis: entry.analysis });
  return entry;
}

/**
 * Every live layout of this designer, in the order they set, which is the order
 * the shelf, the list and every layout picker show. 0055 holds the column; a
 * designer who never reordered reads newest first, as before it.
 */
export function listLayouts(caller: ActiveCaller): LayoutEntry[] {
  const rows = getDb()
    .prepare(`${SELECT_LAYOUTS} ORDER BY l.sort_order, l.id DESC`)
    .all(caller.userId) as LayoutRow[];
  return rows.map(entryFrom);
}

/**
 * Sets the order of this designer's live layouts, as the whole list, and
 * answers the order now stored.
 *
 * THE WHOLE ORDER AND NOT A MOVE, so a retried request lands on the same
 * numbers rather than moving a layout twice.
 *
 * AN ID THAT IS NOT ONE OF THIS DESIGNER'S LIVE LAYOUTS IS IGNORED, NOT
 * REFUSED. A tab opened before a delete still names the deleted layout, and
 * what the designer asked for is the order of the rest, so refusing would throw
 * away a drag over a fact the drag is not about. Somebody else's id gets the
 * same answer, and the UPDATE is keyed on the owner as well, so it cannot reach
 * their rows either way.
 *
 * A LIVE LAYOUT THE REQUEST DOES NOT NAME GOES FIRST, in its stored order. The
 * page that sent the order listed every layout it had, so one it did not know
 * about arrived after that page loaded, and a new layout's place is the front.
 */
export function setLayoutOrder(caller: ActiveCaller, order: readonly LayoutId[]): readonly LayoutId[] {
  const db = getDb();
  const apply = db.transaction(() => {
    const live = (
      db
        .prepare(
          `SELECT id FROM layouts WHERE owner_user_id = ? AND deleted_at IS NULL ORDER BY sort_order, id DESC`,
        )
        .all(caller.userId) as { id: number }[]
    ).map((row) => row.id as LayoutId);
    const liveIds = new Set(live);
    const named = [...new Set(order)].filter((id) => liveIds.has(id));
    const namedIds = new Set(named);
    const stored = [...live.filter((id) => !namedIds.has(id)), ...named];
    const write = db.prepare("UPDATE layouts SET sort_order = ? WHERE id = ? AND owner_user_id = ?");
    stored.forEach((id, index) => write.run(index + 1, id, caller.userId));
    return stored;
  });
  return apply.immediate();
}

/**
 * A storage name that keeps the designer's filename readable in a download and
 * is never the designer's filename. The random token makes it unique without a
 * round trip. basename drops the directory part and the slug then drops every
 * character a path parser could read, so `../../etc/passwd.gds` arrives as
 * `<token>_passwd.gds` and is one path segment by construction.
 */
function storedFileName(originalFilename: string, extension: string): string {
  const slug = path
    .basename(originalFilename)
    .toLowerCase()
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-z0-9._-]+/g, "_")
    .slice(0, 48);
  return `${randomBytes(6).toString("hex")}_${slug || "layout"}${extension}`;
}

/**
 * Every path this module reads or unlinks goes through here, and it has to come
 * out a direct child of its owner's directory. The slug above already makes a
 * traversal impossible on the way in, so this is the second check rather than
 * the only one: deleteSubmission on the old surface calls fs.rmSync on a stored
 * path with no check at all, and a single guard somewhere else is how that
 * became possible.
 */
function containedPath(userId: UserId, relativePath: string): string {
  const dir = path.resolve(layoutStorageDir(userId));
  const file = path.resolve(dir, relativePath);
  if (path.dirname(file) !== dir) {
    throw new Error(`refusing to touch ${file}: it is not a direct child of ${dir}`);
  }
  return file;
}

interface StoredBytes {
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly byteSize: number;
  readonly sha256: string;
}

function writeStored(userId: UserId, name: string, bytes: Buffer): StoredBytes {
  const absolutePath = containedPath(userId, name);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, bytes);
  return {
    relativePath: name,
    absolutePath,
    byteSize: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

function insertFileRow(
  db: Database.Database,
  userId: UserId,
  stored: StoredBytes,
  kind: LayoutFile["kind"],
): number {
  const result = db
    .prepare(
      `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(userId, stored.relativePath, stored.byteSize, stored.sha256, kind);
  return Number(result.lastInsertRowid);
}

interface FileRefs {
  readonly gdsFileId: number;
  readonly svgFileId: number | null;
  readonly patternSvgFileId: number | null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * So the pattern document is told apart from the preview, in the directory
 * listing and in the name `downloadNameFor` gives it. `layout_files.kind`, not
 * this, is what the download route serves the content type by.
 */
const PATTERN_SVG_EXTENSION = ".layers.svg";

/**
 * The analyzer's PNG preview, or null when it sent none a browser can open.
 *
 * THE PNG OR NOTHING, AND NEVER THE SVG. The flat SVG draws layer 100, the
 * field blocks, and the owner's rule is that a thumbnail on 내 레이아웃 never
 * shows them. The PNG leaves them out; the SVG cannot, and a card shows its preview in an `<img>` no stylesheet reaches
 * into. So a layout with no PNG gets a card that says it has no preview, and
 * its SVG is still kept as the pattern document, which is a different drawing
 * for a different reader.
 *
 * The signature test is the only guard between the sidecar and bytes served as
 * image/png. Buffer.from(..., "base64") decodes whatever it can and never
 * throws, so without it a truncated or mangled field would be stored and
 * served as a PNG no viewer can open.
 */
export function previewPngOf(analysis: LayoutAnalysis): Buffer | null {
  const png = Buffer.from(analysis.png_base64, "base64");
  return png.subarray(0, PNG_SIGNATURE.byteLength).equals(PNG_SIGNATURE) ? png : null;
}

/**
 * 16 MiB, which is the most document the exposure dialog will be handed.
 *
 * MEASURED, AND NOT WHERE THE DIALOG BREAKS, BECAUSE IT DOES NOT BREAK. Driven
 * through the real page on the verification harness, one chip's e-beam card,
 * the pen pressed and the figure zoomed once, timed inside the page from the
 * press to the frame the polygons were on. The document was the analyzer's own
 * answer for a 15 mm three-layer fixture, grown to each size by repeating every
 * path with its coordinates displaced, so each repeat is distinct geometry
 * inside the same frame rather than the same shape drawn twice:
 *
 *   86 KB (the fixture's own)   58, 59, 58 ms      zoom 31-32 ms      5 paths
 *   2.5 MiB                     79, 82, 84 ms      zoom 18-21 ms    140 paths
 *   8.8 MiB                    154, 156, 158 ms    zoom 22-24 ms    485 paths
 *   35 MiB                     350, 352, 366 ms    zoom 20-25 ms   1950 paths
 *   71 MiB                     685, 689 ms         zoom 15-29 ms   3900 paths
 *   141 MiB                   1288, 1289 ms        zoom  9-29 ms   7800 paths
 *
 * Nothing collapses anywhere on that curve. It is a straight line of about
 * 8.7 ms per MiB over a 58 ms floor and it never bends across a 1600x range,
 * and the zoom is flat at 9 to 32 ms whether the figure holds 5 paths or 7800.
 * So the cost is reading the document and not drawing it: the fetch, the
 * string, the component's own regex over it, and the innerHTML parse. The zoom
 * is a CSS transform on a wrapper, which is why its figure is independent of
 * the geometry under it.
 *
 * THAT LAST SENTENCE IS TRUE OF THE COMPONENT THIS TABLE WAS DRIVEN ON AND WAS
 * FALSE OF THE OTHER ONE, which is the correction a zoom investigation returned
 * on 2026-12-16. The table above came off the chip page's figure, and its
 * `useTransformEffect` lives in `ScaleBar`, a leaf that renders nothing but the
 * bar, so a zoom there never reaches the innerHTML. The loadings popup put
 * `useZoom()` in the component that renders the document, so every zoom frame
 * re-rendered it, and React's `setProp` has no arm comparing the html it is
 * handed against what the element holds: reaching the `dangerouslySetInnerHTML`
 * case writes the whole string. Measured at 23.5 ms a frame and 44 fps on the
 * largest document the app serves today, 150,000 points, of which 21 ms was
 * script. Fixed by hoisting the object; `PatternPreviewFigure` carries the
 * numbers.
 *
 * AND THE TABLE READ FLAT FOR A SECOND REASON. It grew the fixture by repeating
 * whole paths, so it scaled path count, and the variable is points. A 1M-point
 * document in 250 paths measured about 20% CHEAPER to zoom than the same points
 * in three, because the limiter is single-threaded path parsing at a constant
 * 155 MB/s and that tracks bytes. So read these rows as a bound on opening a
 * document, which is what they measure, and not as a claim about zooming one.
 *
 * SO THE CEILING IS BOUGHT SOMEWHERE ELSE, and this is the part the figures
 * above cannot settle. Every one of them is over loopback, and the download
 * route sends `private, no-store`, so a document is pulled again on every page
 * load whose dialog is opened. The lab's own site is served through nginx
 * behind a domain and a tailnet, and a transfer over that is not measured here
 * and would dominate at these sizes.
 *
 * 16 MiB WAS SIZED OFF THAT UNMEASURED TRANSFER AND IT IS NOW 128 MiB, on the
 * owner's instruction of 2026-12-16: 버리게 하지마. svg는 일단 분석 후에 저장하는
 * 걸로 해. What it was throwing away was not hypothetical. Their own layout runs
 * the real analyzer in 106.69 s and 6.19 GB to a 38,303,501 byte document, and
 * at 16 MiB every second of that was spent on something this constant then
 * discarded. 36.5 MiB now stores, with the open landing near 375 ms by the
 * slope above.
 *
 * WHY THERE IS STILL A NUMBER HERE AT ALL, rather than none. 141 MiB is the
 * largest document anyone has opened in this dialog and it is the top row of the
 * table above, so 128 MiB is the round figure under the largest size measured to
 * work. Past it nobody has measured anything, and the analyzer's own
 * `_SVG_VERTEX_CEILING` cannot bound it: the bytes a vertex range over 4x across
 * real files, so 25M vertices could in principle reach a few hundred MiB. This
 * is a crash guard on that case and no longer a policy on ordinary ones.
 *
 * The transfer half is still the unmeasured risk and it is now load-bearing,
 * because documents in the tens of MiB are the normal case rather than the
 * refused one. A reader on the tailnet pays it on every dialog open, and the
 * `private, no-store` on the download route means no second open is cheaper.
 *
 * One figure measured and deliberately not used: the tab's JS heap read 7 to
 * 10 MB at every size on the list, 141 MiB included. A 141 MiB document is held
 * as a string in React state throughout, so that cannot be the whole truth and
 * nothing here explains it. An unexplained number does not get to set a
 * constant, so the DOM node count is what is reported above instead: 511 for
 * the fixture, 8263 at 141 MiB.
 *
 * THERE IS NO BYTE LIMIT HERE ANY MORE, and it was removed on the owner's
 * instruction of 2026-12-16: 버리게 하지마. svg는 일단 분석 후에 저장하는 걸로 해.
 * `MAX_PATTERN_SVG_BYTES` was 16 MiB, and their own layout runs the real
 * analyzer for 106.69 s and 6.19 GB to a 38,303,501 byte document that the
 * constant then dropped on the floor.
 *
 * It was called a backstop and it never was one. Nothing crashed at the
 * threshold and nothing was protected. `writeDrawings` writes the pattern file
 * only for `kind: "stored"`, so crossing the line left `pattern_svg_file_id`
 * null and the dialog drawing `layerExtentSvg`'s rectangles, with no error and
 * no way for the designer to learn why their shapes had gone. Raising the
 * number would only have moved where that silent drop happened.
 *
 * WHAT ACTUALLY BOUNDS THE DISK IS `assertWithinQuota`, at 3 GB a user, and it
 * is a different kind of thing: it refuses with a message, before the upload's
 * GDS reaches disk, rather than discarding finished work afterwards. The
 * drawings an analysis makes later are stored whatever it says by then, which
 * `enqueueLayout` records. A document in the tens of MiB is a few percent of one
 * allowance. One gate on storage is enough and the quota is the one that tells
 * the truth.
 *
 * What a very large document costs now is a slow open, on the 8.7 ms per MiB
 * slope above, and nothing else: the zoom figure in that table is flat across a
 * 1600x range. A figure that takes a moment to appear beats a figure that
 * silently becomes a rectangle.
 */
export type PatternDocument =
  | { readonly kind: "stored"; readonly bytes: Buffer }
  | { readonly kind: "none" };

/**
 * NOT THE PREVIEW, AND IT MUST NOT BECOME ONE. `previewPngOf` reads the
 * analyzer's PNG and nothing else. This reads the other field unconditionally,
 * because the question is not "which drawing can a card show" but "did the
 * analyzer hand over a document with layers in it".
 *
 * The empty string is what the analyzer answers for a layout it drew nothing
 * for and for one that crossed its own vertex ceiling, and its own comment says
 * why the second is empty rather than partial: a partial document would claim
 * the layers it did reach are the whole layout.
 */
export function patternDocumentOf(analysis: LayoutAnalysis): PatternDocument {
  const bytes = Buffer.from(analysis.svg.trim(), "utf8");
  if (bytes.byteLength === 0) return { kind: "none" };
  return { kind: "stored", bytes };
}

/** The analyzer's two drawings of one layout, picked but not yet written. */
interface Drawings {
  readonly preview: Buffer | null;
  readonly pattern: PatternDocument;
}

function drawingsOf(analysis: LayoutAnalysis): Drawings {
  return { preview: previewPngOf(analysis), pattern: patternDocumentOf(analysis) };
}

interface StoredDrawings {
  readonly preview: StoredBytes | null;
  readonly pattern: StoredBytes | null;
}

/**
 * Both drawings on the disk, each pushed onto `written` as soon as it lands, so
 * the caller's cleanup reaches a first file when the second write throws.
 */
function writeDrawings(
  userId: UserId,
  originalFilename: string,
  drawings: Drawings,
  written: StoredBytes[],
): StoredDrawings {
  const preview = drawings.preview
    ? writeStored(userId, storedFileName(originalFilename, ".png"), drawings.preview)
    : null;
  if (preview) written.push(preview);
  const pattern =
    drawings.pattern.kind === "stored"
      ? writeStored(userId, storedFileName(originalFilename, PATTERN_SVG_EXTENSION), drawings.pattern.bytes)
      : null;
  if (pattern) written.push(pattern);
  return { preview, pattern };
}

function insertDrawingRows(
  db: Database.Database,
  userId: UserId,
  drawings: StoredDrawings,
): Omit<FileRefs, "gdsFileId"> {
  return {
    svgFileId: drawings.preview ? insertFileRow(db, userId, drawings.preview, "png") : null,
    patternSvgFileId: drawings.pattern ? insertFileRow(db, userId, drawings.pattern, "svg") : null,
  };
}

/** The analyzer's answer as the columns a ready row carries, in the order finishLayoutAnalysis binds them. */
function measuredColumns(
  analysis: LayoutAnalysis,
): readonly [string, string | null, number, number, number, number] {
  const { overall_bbox: bbox } = analysis;
  return [JSON.stringify(analysis.layers), marksColumn(analysis), bbox.xmin, bbox.ymin, bbox.xmax, bbox.ymax];
}

/** 0061's column: the analyzer's centres, or NULL from a sidecar that did not read them. */
function marksColumn(analysis: LayoutAnalysis): string | null {
  return analysis.align_marks === undefined ? null : JSON.stringify(analysis.align_marks);
}

/**
 * Records one uploaded GDS and puts its analysis in the queue. The caller
 * starts the queue; this only writes.
 *
 * THE QUOTA IS ASSERTED ON THE GDS ALONE, because the drawings do not exist
 * yet and their size is the analyzer's to decide. They are stored when the
 * analysis lands whatever the allowance then says: 버리게 하지마. svg는 일단
 * 분석 후에 저장하는걸로 해. So an allowance can end up over by one layout's
 * drawings, and the next upload is the one refused.
 *
 * Bytes go down before their rows, the opposite of the order retirement uses.
 * A file with no row is invisible and a sweep can clear it; a row pointing at a
 * file that was never written is a lie the download route would answer with a
 * 404 forever. If the insert fails the bytes are unlinked, so the losing case
 * is the invisible one either way.
 */
export function enqueueLayout(caller: ActiveCaller, upload: UploadedLayout): LayoutEntry {
  assertWithinQuota(caller, upload.gds.byteLength);
  const gds = writeStored(caller.userId, storedFileName(upload.originalFilename, ".gds"), upload.gds);
  return insertQueuedLayout(caller, gds, {
    originalFilename: upload.originalFilename,
    tone: upload.tone,
    conversion: null,
  });
}

/**
 * Records a conversion of one ready layout this designer owns, as a new layout
 * waiting in the queue, and answers it. The caller starts the queue.
 *
 * THE ROW HOLDS ITS OWN LINK TO THE SOURCE'S BYTES. `gds_file_id` is NOT NULL
 * and UNIQUE, so the row needs a file of its own before the conversion has
 * written one, and a second name for the same bytes costs no disk and outlives
 * a delete of the source, which only unlinks the source's name. The queue
 * converts those bytes, swaps the converted file in and drops the link.
 *
 * CHARGED LIKE AN UPLOAD OF THE SOURCE'S SIZE, here, before anything is
 * written. The converted file replaces the link at its own size when it lands,
 * and nothing is refused then, for the reason the drawings are not.
 *
 * THE ORIGINAL IS NOT TOUCHED, so a designer who converts can still book it,
 * and a conversion they did not mean to run is a delete away.
 */
export function enqueueConversion(caller: ActiveCaller, id: LayoutId, request: ConversionRequest): LayoutEntry {
  const db = getDb();
  const source = readyFrom(readOwnedRow(db, caller, id));
  const output = conversionOutput(source, request);

  const file = db
    .prepare(
      `SELECT relative_path, byte_size, sha256 FROM layout_files
        WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL`,
    )
    .get(source.gdsFileId, caller.userId) as { relative_path: string; byte_size: number; sha256: string } | undefined;
  // A live layouts row whose GDS row is gone is the one shape 0004's RESTRICT
  // was meant to make impossible, so this is not_found rather than a throw.
  if (file === undefined) throw new AccountError("not_found", { missingGds: true });
  assertWithinQuota(caller, file.byte_size);

  const base = request.kind === "marks" ? linkedBase(db, caller, source, output.originalFilename) : undefined;
  try {
    const relativePath = storedFileName(output.originalFilename, ".gds");
    const absolutePath = containedPath(caller.userId, relativePath);
    linkSync(containedPath(caller.userId, file.relative_path), absolutePath);
    const copy: StoredBytes = { relativePath, absolutePath, byteSize: file.byte_size, sha256: file.sha256 };
    const conversion: PendingConversion = request.kind === "marks" && base !== undefined ? { ...request, base } : request;
    return insertQueuedLayout(caller, copy, { ...output, conversion });
  } catch (error) {
    if (base !== undefined) rmSync(containedPath(caller.userId, base.patternSvg), { force: true });
    throw error;
  }
}

/** The source's analysis for a marks row, its pattern document linked under the new layout's name, or none to start from. */
function linkedBase(
  db: Database.Database,
  caller: ActiveCaller,
  source: Layout,
  originalFilename: string,
): { layers: LayoutLayer[]; patternSvg: string } | undefined {
  if (source.patternSvgFileId === null) return undefined;
  const file = db
    .prepare("SELECT relative_path FROM layout_files WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL")
    .get(source.patternSvgFileId, caller.userId) as { relative_path: string } | undefined;
  if (file === undefined) return undefined;
  const patternSvg = storedFileName(originalFilename, PATTERN_SVG_EXTENSION);
  linkSync(containedPath(caller.userId, file.relative_path), containedPath(caller.userId, patternSvg));
  return { layers: [...source.layers], patternSvg };
}

/**
 * The marked file's starting point, read off the disk, or null for a job that
 * has none or whose link is gone. Read before the conversion lands, because
 * landing unlinks it.
 */
export function readConversionBase(job: LayoutAnalysisJob): AnalysisBase | null {
  const base = job.conversion?.kind === "marks" ? job.conversion.base : undefined;
  if (base === undefined) return null;
  try {
    return { layers: base.layers, svg: readFileSync(containedPath(job.ownerUserId, base.patternSvg)) };
  } catch {
    return null;
  }
}

/** This row's own link to its source's pattern document, which no file row names. */
function basePathOf(userId: UserId, conversion: PendingConversion | null): string | null {
  const base = conversion?.kind === "marks" ? conversion.base : undefined;
  return base === undefined ? null : containedPath(userId, base.patternSvg);
}

/**
 * What a conversion makes of its source: the new layout's name and tone, or a
 * refusal of a conversion this source cannot take.
 *
 * A TONE CONVERSION'S LAYERS ARE CHECKED AGAINST THE STORED ROW and not against
 * what the browser sent. A layer the file does not draw is a 400 from the
 * sidecar carrying a Python list, and the designer's own page is where it
 * should be refused, before the press is queued behind somebody else's upload.
 * The template layers are not refused: 99 and 100 are the lab template's align
 * markers and field blocks, and the dialog's tick list hides both for #141's
 * reason. A second refusal here would be the same rule in a second place, and it
 * would refuse a designer's own file on their behalf: the shapes are theirs and
 * the sidecar converts them correctly.
 *
 * MARKS KEEP THE SOURCE'S TONE, because they change where the shapes are
 * aligned and not what resist they are drawn for.
 */
function conversionOutput(
  source: Layout,
  conversion: ConversionRequest,
): { readonly originalFilename: string; readonly tone: ResistTone | null } {
  switch (conversion.kind) {
    case "tone": {
      const absent = conversion.layers.filter((pick) => !source.layers.some((drawn) => sameLayer(drawn, pick)));
      if (absent.length > 0) throw new AccountError("invalid_input", { layersNotInLayout: absent.length });
      return { originalFilename: positiveLayoutName(source.originalFilename), tone: "positive" };
    }
    case "marks":
      return { originalFilename: marksLayoutName(source.originalFilename), tone: source.tone };
  }
}

/** The row and its GDS's file row for bytes already on the disk, which are unlinked if the insert fails. */
function insertQueuedLayout(
  caller: ActiveCaller,
  gds: StoredBytes,
  layout: { originalFilename: string; tone: ResistTone | null; conversion: PendingConversion | null },
): LayoutEntry {
  const db = getDb();
  try {
    const insert = db.transaction(() => {
      const gdsFileId = insertFileRow(db, caller.userId, gds, "gds");
      return Number(
        db
          .prepare(
            `INSERT INTO layouts (owner_user_id, original_filename, gds_file_id, tone, analysis_state,
                                  pending_conversion_json, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ${FRONT_OF_SHELF})`,
          )
          .run(
            caller.userId,
            layout.originalFilename,
            gdsFileId,
            layout.tone,
            LAYOUT_ANALYSIS_MOVES.claim.from,
            layout.conversion === null ? null : JSON.stringify(layout.conversion),
            caller.userId,
          ).lastInsertRowid,
      );
    });
    const id = insert.immediate();
    return entryFrom(db.prepare(`${SELECT_LAYOUTS} AND l.id = ?`).get(caller.userId, id) as LayoutRow);
  } catch (error) {
    rmSync(gds.absolutePath, { force: true });
    throw error;
  }
}

/** One layout the queue has claimed, with what the analyzer needs to read it. */
export interface LayoutAnalysisJob {
  readonly id: LayoutId;
  readonly ownerUserId: UserId;
  readonly originalFilename: string;
  /** Through `containedPath`, like every path this module hands out. */
  readonly gdsPath: string;
  /**
   * The conversion to run over `gdsPath` before it is analyzed, or null when
   * the bytes are already the layout's own.
   */
  readonly conversion: PendingConversion | null;
}

/**
 * Moves the oldest waiting layout to `analyzing` and answers it, or null when
 * nothing is waiting.
 *
 * Oldest by id, which is upload order: a rowid is always one past the largest
 * live one, so a later upload never takes a smaller id. A retried layout goes
 * back to its upload's place rather than to the end.
 */
export function claimNextLayoutAnalysis(db: Database.Database): LayoutAnalysisJob | null {
  const { claim } = LAYOUT_ANALYSIS_MOVES;
  const take = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT l.id, l.owner_user_id, l.original_filename, l.pending_conversion_json, f.relative_path
           FROM layouts l
           JOIN layout_files f ON f.id = l.gds_file_id
          WHERE l.analysis_state = ? AND l.deleted_at IS NULL
          ORDER BY l.id
          LIMIT 1`,
      )
      .get(claim.from) as
      | {
          id: number;
          owner_user_id: number;
          original_filename: string;
          pending_conversion_json: string | null;
          relative_path: string;
        }
      | undefined;
    if (row === undefined) return null;
    db.prepare("UPDATE layouts SET analysis_state = ? WHERE id = ? AND analysis_state = ?").run(
      claim.to,
      row.id,
      claim.from,
    );
    return {
      id: row.id as LayoutId,
      ownerUserId: row.owner_user_id as UserId,
      originalFilename: row.original_filename,
      gdsPath: containedPath(row.owner_user_id as UserId, row.relative_path),
      conversion:
        row.pending_conversion_json === null
          ? null
          : pendingConversionSchema.parse(JSON.parse(row.pending_conversion_json)),
    };
  });
  return take.immediate();
}

/**
 * Swaps a claimed conversion's converted bytes in for the source's, and answers
 * the job the analysis then runs, or null for a layout deleted meanwhile.
 *
 * ONE STATEMENT MOVES THE ROW FROM ONE SHAPE TO THE OTHER. Before it the row
 * holds the link to its source's bytes and the conversion; after it, the
 * converted file and no conversion. A restart on either side requeues a row in
 * one of those two shapes, and the next claim converts the first or analyzes
 * the second, so a conversion is never run over bytes it already converted.
 *
 * The converted bytes go down first and the link comes off the disk last, for
 * enqueueLayout's reason: a crash between leaves a file no row names, which is
 * invisible, rather than a row naming a file that is gone. The link's file row
 * is deleted outright rather than tombstoned, because nothing but this row
 * could ever have named it.
 */
export function landConversion(
  db: Database.Database,
  job: LayoutAnalysisJob,
  converted: Buffer,
): LayoutAnalysisJob | null {
  const stored = writeStored(job.ownerUserId, storedFileName(job.originalFilename, ".gds"), converted);
  let link: string | null = null;
  try {
    const swap = db.transaction(() => {
      const row = db
        .prepare(
          `SELECT l.gds_file_id, f.relative_path FROM layouts l JOIN layout_files f ON f.id = l.gds_file_id
            WHERE l.id = ? AND l.analysis_state = ? AND l.deleted_at IS NULL
              AND l.pending_conversion_json IS NOT NULL`,
        )
        .get(job.id, LAYOUT_ANALYSIS_MOVES.finish.from) as { gds_file_id: number; relative_path: string } | undefined;
      if (row === undefined) return null;
      const fileId = insertFileRow(db, job.ownerUserId, stored, "gds");
      db.prepare("UPDATE layouts SET gds_file_id = ?, pending_conversion_json = NULL WHERE id = ?").run(fileId, job.id);
      db.prepare("DELETE FROM layout_files WHERE id = ?").run(row.gds_file_id);
      return row.relative_path;
    });
    link = swap.immediate();
  } finally {
    if (link === null) rmSync(stored.absolutePath, { force: true });
  }
  if (link === null) return null;
  rmSync(containedPath(job.ownerUserId, link), { force: true });
  const base = basePathOf(job.ownerUserId, job.conversion);
  if (base !== null) rmSync(base, { force: true });
  return { ...job, gdsPath: stored.absolutePath, conversion: null };
}

/**
 * Whether an analysis's result reached its row. `gone` is a layout deleted
 * while it was being analyzed, and the result then leaves nothing behind.
 */
export type AnalysisLanding = "landed" | "gone";

function stillAnalyzing(db: Database.Database, id: LayoutId): boolean {
  return (
    db
      .prepare("SELECT 1 FROM layouts WHERE id = ? AND analysis_state = ? AND deleted_at IS NULL")
      .get(id, LAYOUT_ANALYSIS_MOVES.finish.from) !== undefined
  );
}

/**
 * Stores what the analyzer answered and makes the layout ready.
 *
 * A LAYOUT DELETED MID-ANALYSIS STAYS DELETED. The drawings are written first
 * and the row is checked inside the same write transaction that would insert
 * their file rows, so a delete that landed during the analysis is seen here,
 * the files are unlinked, and no file row is written: nothing is left on the
 * disk and nothing is charged to the allowance.
 */
export function finishLayoutAnalysis(
  db: Database.Database,
  job: LayoutAnalysisJob,
  analysis: LayoutAnalysis,
): AnalysisLanding {
  const { finish } = LAYOUT_ANALYSIS_MOVES;
  const written: StoredBytes[] = [];
  let landed = false;
  try {
    const stored = writeDrawings(job.ownerUserId, job.originalFilename, drawingsOf(analysis), written);
    const land = db.transaction(() => {
      if (!stillAnalyzing(db, job.id)) return false;
      const files = insertDrawingRows(db, job.ownerUserId, stored);
      db.prepare(
        `UPDATE layouts
            SET analysis_state = ?, layers_json = ?, align_marks_json = ?,
                bbox_xmin_um = ?, bbox_ymin_um = ?, bbox_xmax_um = ?, bbox_ymax_um = ?,
                svg_file_id = ?, pattern_svg_file_id = ?
          WHERE id = ? AND analysis_state = ?`,
      ).run(finish.to, ...measuredColumns(analysis), files.svgFileId, files.patternSvgFileId, job.id, finish.from);
      return true;
    });
    landed = land.immediate();
    return landed ? "landed" : "gone";
  } finally {
    if (!landed) for (const stored of written) rmSync(stored.absolutePath, { force: true });
  }
}

/** Records why an analysis ended without an answer. A layout deleted meanwhile stays deleted. */
export function failLayoutAnalysis(
  db: Database.Database,
  job: LayoutAnalysisJob,
  failure: LayoutAnalysisFailure,
): AnalysisLanding {
  const { fail } = LAYOUT_ANALYSIS_MOVES;
  const result = db
    .prepare(
      `UPDATE layouts SET analysis_state = ?, analysis_failure = ?
        WHERE id = ? AND analysis_state = ? AND deleted_at IS NULL`,
    )
    .run(fail.to, failure, job.id, fail.from);
  return result.changes > 0 ? "landed" : "gone";
}

/**
 * Puts every analysis a restart cut off back in the queue, and answers how
 * many. Run at server start, before the queue's first claim, when nothing in
 * this process can be analyzing anything. A deleted layout is never in this
 * state, because `deleteLayout` removes the row of one that is not ready.
 *
 * Re-running an analysis converges: it reads the same stored GDS and the
 * finish writes the whole of its result over a row that held none of it. A
 * conversion converges too, by `landConversion`'s one statement: the row comes
 * back either still holding its conversion or already holding the converted
 * file, and the next claim does whichever is left.
 */
export function requeueInterruptedAnalyses(db: Database.Database): number {
  const { requeue } = LAYOUT_ANALYSIS_MOVES;
  return db
    .prepare("UPDATE layouts SET analysis_state = ? WHERE analysis_state = ?")
    .run(requeue.to, requeue.from).changes;
}

/**
 * 다시 분석. A failed layout goes back in the queue; a layout in any other state
 * is left as it is, so a second press, or a press on a card that is no longer
 * failed, changes nothing. The caller starts the queue.
 *
 * A conversion that failed before it landed still holds its conversion, so it
 * goes back to be converted again. One the analyzer refused is left failed,
 * whoever asks: RETRY_OFFERED says why, and the card offers no press for it.
 */
export function retryLayoutAnalysis(caller: ActiveCaller, id: LayoutId): LayoutEntry {
  const db = getDb();
  readOwnedRow(db, caller, id);
  const { retry } = LAYOUT_ANALYSIS_MOVES;
  const retryable = LAYOUT_ANALYSIS_FAILURES.filter((failure) => RETRY_OFFERED[failure]);
  db.prepare(
    `UPDATE layouts SET analysis_state = ?, analysis_failure = NULL
      WHERE id = ? AND owner_user_id = ? AND analysis_state = ? AND deleted_at IS NULL
        AND analysis_failure IN (${retryable.map(() => "?").join(", ")})`,
  ).run(retry.to, id, caller.userId, retry.from, ...retryable);
  return entryFrom(readOwnedRow(db, caller, id));
}

/**
 * Whether this file is a conversion's link to its source's bytes. Those bytes
 * are the source's, so the download route refuses them rather than hand them
 * out under the converted layout's name.
 */
export function awaitsConversion(fileId: number): boolean {
  return (
    getDb()
      .prepare("SELECT 1 FROM layouts WHERE gds_file_id = ? AND pending_conversion_json IS NOT NULL")
      .get(fileId) !== undefined
  );
}

/**
 * Whether this person may point something of their own at this layout.
 *
 * Here rather than in the module that asks, because this file is the only one
 * that issues SQL against layouts. A layout somebody else owns, a soft-deleted
 * one and one that never existed all answer false, which is the same
 * indistinguishable answer readOwnedRow gives, so a caller cannot use it to
 * learn that another designer's layout exists.
 *
 * A layout whose analysis is not ready answers false too. Everything that
 * points at a layout reads its layers, and no picker offers one without them.
 */
export function ownsLayout(caller: ActiveCaller, id: LayoutId): boolean {
  const row = getDb()
    .prepare(`${SELECT_LAYOUTS} AND l.id = ? AND l.analysis_state = ?`)
    .get(caller.userId, id, LAYOUT_ANALYSIS_MOVES.finish.to);
  return row !== undefined;
}

/**
 * The measured per-layer geometry of one layout this person owns.
 *
 * Here rather than in the module that asks, because this file is the only one
 * that issues SQL against layouts. The booking boundary is the caller: it
 * checks a slot's requirements against these numbers and prices an exposure
 * from them, and it must never re-derive geometry of its own, which is the rule
 * this module's own header states from the writing end.
 *
 * Only the layers, not the whole Layout. A caller that wanted the files or the
 * filename would be doing something else, and handing over the full row makes
 * it easy to start reading the stored bbox as if it were the pattern's: the
 * stored bbox spans every layer including the align markers, which sit outside
 * the pattern square on purpose.
 */
export function readLayoutLayers(caller: ActiveCaller, id: LayoutId): readonly LayoutLayer[] {
  return readyFrom(readOwnedRow(getDb(), caller, id)).layers;
}

/**
 * The same geometry, for the person who has to run a slot that holds work drawn
 * from this layout.
 *
 * THE RUNNER'S PROOF IS THE PERMISSION, which is findLayoutFileAsRunner's shape
 * and for its reason: holding a `SlotRunner` is already the answer to "may this
 * caller see this commission", so an ungated reader need not exist and the
 * runner argument is read by tsc rather than by the body. bookings.ts decides
 * which bookings a runner may open, and it has a layout id to hand only once it
 * has decided.
 *
 * Null for a layout that has been soft-deleted or never existed. A designer can
 * delete a layout under an accepted booking, and a holding that answered an
 * empty layer list there would report a pattern of nothing against the slot's
 * rules, which reads as four rules failing rather than as a layout that is gone.
 * Null too for one not yet analyzed, which nothing can have booked against.
 */
export function layoutLayersAsRunner(
  db: Database.Database,
  runner: SlotRunner,
  id: LayoutId,
): readonly LayoutLayer[] | null {
  const row = db
    .prepare(`${SELECT_LAYOUT_COLUMNS} WHERE l.id = ? AND l.deleted_at IS NULL AND l.analysis_state = ?`)
    .get(id, LAYOUT_ANALYSIS_MOVES.finish.to) as LayoutRow | undefined;
  return row === undefined ? null : readyFrom(row).layers;
}

/** What a shared flow says about its layout: the name, and the picture where there is one. */
export interface SharedLayout {
  readonly name: string;
  /** The owner deleted it and the flow still names it. The page says so, for SELECT_CHIP_SUMMARIES' reason. */
  readonly deleted: boolean;
  /** Present only where findPreviewFileAsReader has a picture to serve. `ratio` is LayoutPreview's. */
  readonly preview: { readonly ratio: number | null } | null;
}

/** The layout of the flow a link opens, or null for a flow drawn from none. */
export function layoutAsReader(reader: FlowReader): SharedLayout | null {
  const row = getDb()
    .prepare(
      `${SELECT_LAYOUT_COLUMNS}
         JOIN chips c ON c.layout_id = l.id AND c.owner_user_id = l.owner_user_id
        WHERE c.id = ?`,
    )
    .get(reader.chipId) as LayoutRow | undefined;
  if (row === undefined) return null;
  if (row.deleted_at !== null) return { name: row.original_filename, deleted: true, preview: null };
  const entry = entryFrom(row);
  return {
    name: entry.originalFilename,
    deleted: false,
    preview:
      isReadyLayout(entry) && entry.previewFileId !== null
        ? { ratio: extentRatio(previewBox(entry)) }
        : null,
  };
}

/**
 * Renames one layout this person owns. No migration and no second column: the
 * name was always display-only, so making it editable is an UPDATE on the one
 * place it was already stored, and relative_path on the layout_files row is
 * still the only value that reaches the filesystem.
 *
 * Writing the same name twice converges rather than failing, which is what lets
 * a designer press save again on a request they are not sure arrived.
 */
export function renameLayout(caller: ActiveCaller, id: LayoutId, name: string): LayoutEntry {
  const db = getDb();
  const row = readOwnedRow(db, caller, id);
  const parsed = parseLayoutName(name, row.original_filename);

  db.prepare("UPDATE layouts SET original_filename = ? WHERE id = ? AND owner_user_id = ?").run(
    parsed,
    id,
    caller.userId,
  );
  return entryFrom(readOwnedRow(db, caller, id));
}

/**
 * What a download of this file should be called.
 *
 * Here rather than in the download route, because this file is the only one
 * that issues SQL against layouts. Before this the route answered with the
 * storage name, so a designer who uploaded `ring resonator.gds` got
 * `4f2a91c0b7e3_ring_resonator.gds` back, and an `.oas` upload came back named
 * `.gds` because storedFileName writes that extension whatever arrived.
 *
 * EVERY FILE A LAYOUT NAMES, EACH UNDER THE LAYOUT'S NAME. The GDS keeps the
 * stored name whole. The preview and the pattern document take the shown name
 * and an extension of their own: `.png` for a PNG preview, `.svg` for a legacy
 * SVG one, `.layers.svg` for the pattern document, so the two SVGs one layout
 * may hold do not save over each other. The lookup is the one
 * bookings.ts's runner check already makes, `? IN` over the three columns; only
 * gds_file_id is indexed, so it reads every layouts row, which is a few dozen
 * here. A file no live layout claims keeps its storage name.
 *
 * BY THE FILE ALONE, WITH NO OWNER CLAUSE, because enqueueLayout and
 * finishLayoutAnalysis write the layouts row and the layout_files rows it names
 * under one user id. An owner predicate here could therefore never exclude
 * anything; it only decided whose id to ask with, and asked with the reader's it
 * stopped matching the moment a 공정 관리자 became a legitimate reader. Who may
 * have the bytes is settled in the route before this is called.
 */
export function downloadNameFor(file: LayoutFile): string {
  const row = getDb()
    .prepare(
      `SELECT original_filename, gds_file_id, svg_file_id, pattern_svg_file_id FROM layouts
        WHERE ? IN (gds_file_id, svg_file_id, pattern_svg_file_id) AND deleted_at IS NULL`,
    )
    .get(file.id) as
    | { original_filename: string; gds_file_id: number; svg_file_id: number | null; pattern_svg_file_id: number | null }
    | undefined;

  if (row === undefined) return file.relativePath.split("/").pop() ?? "layout";
  if (row.gds_file_id === file.id) return row.original_filename;
  const shown = displayLayoutName(row.original_filename);
  if (row.pattern_svg_file_id === file.id) return `${shown}${PATTERN_SVG_EXTENSION}`;
  return `${shown}.${file.kind === "svg" ? "svg" : "png"}`;
}

function readOwnedRow(db: Database.Database, caller: ActiveCaller, id: LayoutId): LayoutRow {
  const row = db.prepare(`${SELECT_LAYOUTS} AND l.id = ?`).get(caller.userId, id) as LayoutRow | undefined;
  // Not found and not yours answer the same way, so this route cannot be used
  // to learn that somebody else's layout exists.
  if (!row) throw new AccountError("not_found");
  return row;
}

/**
 * Every file one layouts row points at, which is what a delete has to take.
 *
 * ONE LIST AND NOT A COLUMN NAMED AT EACH OF THE TWO STATEMENTS BELOW. The
 * unlink reads one set of ids and the tombstone writes another, so a column
 * added to the row and remembered in one of them is bytes that stay on the disk
 * for ever while the allowance says they are gone. #126 was that shape: the
 * stored-file count read double because one reader had been extended and
 * another had not.
 *
 * NULL is in the list rather than filtered out of it, because `id IN (?, ?, ?)`
 * never matches NULL and the statements take a fixed number of parameters. A
 * row whose preview is absent therefore needs nothing special here.
 */
function fileIdsOf(row: LayoutRow): readonly (number | null)[] {
  return [row.gds_file_id, row.svg_file_id, row.pattern_svg_file_id];
}

/**
 * Soft-deletes a layout and the rows for its bytes, then unlinks the bytes.
 * Usage is summed over the live rows, so the tombstones are what frees the
 * allowance and the unlink is what makes the disk agree with it. Removing the
 * files after the commit matches retirement: a stray file is sweepable, a row
 * pointing at nothing is not recoverable.
 *
 * A LAYOUT NO ANALYSIS LANDED ON LEAVES NO TOMBSTONE. The tombstone exists for
 * the chips and placements that name a deleted layout, and `ownsLayout` admits
 * only a ready one, so nothing can name a layout that is waiting, analyzing or
 * failed. Its row goes outright. One being analyzed right now is then simply
 * absent when the answer arrives, and `finishLayoutAnalysis` discards it.
 */
export function deleteLayout(caller: ActiveCaller, id: LayoutId): void {
  const db = getDb();
  const row = readOwnedRow(db, caller, id);
  const ids = fileIdsOf(row);
  const placeholders = ids.map(() => "?").join(", ");
  const paths = (
    db
      .prepare(
        `SELECT relative_path FROM layout_files
          WHERE owner_user_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
      )
      .all(caller.userId, ...ids) as { relative_path: string }[]
  ).map((file) => containedPath(caller.userId, file.relative_path));
  const base = basePathOf(
    caller.userId,
    row.pending_conversion_json === null ? null : pendingConversionSchema.parse(JSON.parse(row.pending_conversion_json)),
  );

  const apply = db.transaction(() => {
    const removed = db
      .prepare("DELETE FROM layouts WHERE id = ? AND owner_user_id = ? AND analysis_state != ?")
      .run(id, caller.userId, LAYOUT_ANALYSIS_MOVES.finish.to).changes;
    if (removed === 0) {
      db.prepare("UPDATE layouts SET deleted_at = datetime('now') WHERE id = ? AND owner_user_id = ?").run(
        id,
        caller.userId,
      );
    }
    db.prepare(
      `UPDATE layout_files SET deleted_at = datetime('now')
        WHERE owner_user_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
    ).run(caller.userId, ...ids);
  });
  apply.immediate();

  for (const file of base === null ? paths : [...paths, base]) rmSync(file, { force: true });
}

/** One live layout as the pattern-document backfill reads it. */
export interface PatternBackfillRow {
  readonly id: number;
  readonly ownerUserId: UserId;
  readonly originalFilename: string;
  /** Where the uploaded GDS is, through the containment check rather than joined by the caller. */
  readonly gdsPath: string;
  /** Already has one, so the run leaves it alone. The column is what makes the backfill safe to run twice. */
  readonly patternSvgFileId: number | null;
}

/**
 * Every live ready layout with what it takes to give it a pattern document, in
 * the order they were uploaded. One still in the queue gets its document from
 * its own analysis.
 *
 * HERE RATHER THAN IN THE SCRIPT, for this module's own rule: it is the only
 * one that issues SQL against layouts. It answers the rows that already have a
 * document as well as the ones that do not, because the script has to say what
 * it skipped and why, and a WHERE clause that hid them would make "nothing to
 * do" and "nothing found" the same output.
 *
 * `gdsPath` is absolute and goes through `containedPath`, so a relative_path a
 * path parser could read is refused here rather than opened by the caller.
 * Nothing has ever written one: storedFileName's slug makes a traversal
 * impossible on the way in, and this is the second check for the reason
 * containedPath states.
 */
export function layoutsForPatternBackfill(db: Database.Database): readonly PatternBackfillRow[] {
  const rows = db
    .prepare(
      `SELECT l.id, l.owner_user_id, l.original_filename, l.pattern_svg_file_id, f.relative_path
         FROM layouts l
         JOIN layout_files f ON f.id = l.gds_file_id
        WHERE l.deleted_at IS NULL AND l.analysis_state = ?
        ORDER BY l.id`,
    )
    .all(LAYOUT_ANALYSIS_MOVES.finish.to) as {
    id: number;
    owner_user_id: number;
    original_filename: string;
    pattern_svg_file_id: number | null;
    relative_path: string;
  }[];
  return rows.map((row) => ({
    id: row.id,
    ownerUserId: row.owner_user_id as UserId,
    originalFilename: row.original_filename,
    gdsPath: containedPath(row.owner_user_id as UserId, row.relative_path),
    patternSvgFileId: row.pattern_svg_file_id,
  }));
}

/**
 * Points a layout already stored at a pattern document it was stored without,
 * for the one-off that fills in the rows that predate 0041.
 *
 * HERE AND NOT IN THE SCRIPT THAT CALLS IT, because this module is the only one
 * that issues SQL against layouts and the only one that writes a byte into a
 * person's layout storage. A backfill carrying its own copy of the stored-name
 * slug, the containment check, the digest and the bytes-before-rows order would
 * be exactly the second writer those two rules exist to stop, and the slug and
 * the containment check are what keep a designer's own filename off the
 * filesystem.
 *
 * The caller decides whether this row wants one. It holds no quota assertion
 * and no idempotency check of its own: `assertWithinQuota` reads a session and
 * a backfill has none, and a row that already names a document is a row the
 * caller can see before it reads a GDS off the disk. scripts/backfill-layout-
 * pattern-svg.ts is the one caller and holds both.
 */
export function attachPatternDocument(
  db: Database.Database,
  layout: { readonly id: number; readonly ownerUserId: UserId; readonly originalFilename: string },
  bytes: Buffer,
): number {
  const stored = writeStored(
    layout.ownerUserId,
    storedFileName(layout.originalFilename, PATTERN_SVG_EXTENSION),
    bytes,
  );
  try {
    const apply = db.transaction(() => {
      const fileId = insertFileRow(db, layout.ownerUserId, stored, "svg");
      db.prepare("UPDATE layouts SET pattern_svg_file_id = ? WHERE id = ? AND owner_user_id = ?").run(
        fileId,
        layout.id,
        layout.ownerUserId,
      );
      return fileId;
    });
    return apply.immediate();
  } catch (error) {
    rmSync(stored.absolutePath, { force: true });
    throw error;
  }
}

/** One live ready layout as the preview redraw reads it. */
export interface PreviewRedrawRow {
  readonly id: number;
  readonly ownerUserId: UserId;
  readonly originalFilename: string;
  /** Where the uploaded GDS is, through the containment check rather than joined by the caller. */
  readonly gdsPath: string;
  /** What `svg_file_id` names now, which the replacement retires. */
  readonly previewFileId: number | null;
  /** That file's kind. `png` is a layout that already has the preview a card may draw. */
  readonly previewKind: string | null;
}

const SELECT_PREVIEW_REDRAW = `
  SELECT l.id, l.owner_user_id, l.original_filename, l.svg_file_id, p.kind AS preview_kind,
         f.relative_path
    FROM layouts l
    JOIN layout_files f ON f.id = l.gds_file_id
    LEFT JOIN layout_files p ON p.id = l.svg_file_id AND p.deleted_at IS NULL
   WHERE l.deleted_at IS NULL AND l.analysis_state = ?`;

function previewRedrawRowOf(row: {
  id: number;
  owner_user_id: number;
  original_filename: string;
  svg_file_id: number | null;
  preview_kind: string | null;
  relative_path: string;
}): PreviewRedrawRow {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id as UserId,
    originalFilename: row.original_filename,
    gdsPath: containedPath(row.owner_user_id as UserId, row.relative_path),
    previewFileId: row.svg_file_id,
    previewKind: row.preview_kind,
  };
}

/**
 * Every live ready layout, oldest first, or the one named, for
 * scripts/redraw-layout-preview.ts. One still in the queue gets its preview
 * from its own analysis, and a deleted one has nothing to show.
 *
 * It answers the layouts that already have a PNG as well, because the script
 * has to say what it skipped, and a WHERE clause that hid them would make
 * "nothing to do" and "nothing found" the same output.
 */
export function layoutsForPreviewRedraw(db: Database.Database, only?: number): readonly PreviewRedrawRow[] {
  const ready = LAYOUT_ANALYSIS_MOVES.finish.to;
  const rows = (
    only === undefined
      ? db.prepare(`${SELECT_PREVIEW_REDRAW} ORDER BY l.created_at, l.id`).all(ready)
      : db.prepare(`${SELECT_PREVIEW_REDRAW} AND l.id = ?`).all(ready, only)
  ) as Parameters<typeof previewRedrawRowOf>[0][];
  return rows.map(previewRedrawRowOf);
}

/** One live ready layout whose alignment marks are unread, as scripts/read-align-marks.ts reads it. */
export interface MarkReadingRow {
  readonly id: number;
  readonly originalFilename: string;
  /** Where the uploaded GDS is, through the containment check rather than joined by the caller. */
  readonly gdsPath: string;
}

/**
 * Every live ready layout whose `align_marks_json` is NULL, oldest first, or
 * the one named if it is such a layout. A layout still in the queue gets its
 * marks from its own analysis, and one already read is never read again, which
 * is what makes the script safe to run twice.
 */
export function layoutsForMarkReading(db: Database.Database, only?: number): readonly MarkReadingRow[] {
  const select = `
    SELECT l.id, l.owner_user_id, l.original_filename, f.relative_path
      FROM layouts l
      JOIN layout_files f ON f.id = l.gds_file_id
     WHERE l.deleted_at IS NULL AND l.analysis_state = ? AND l.align_marks_json IS NULL`;
  const ready = LAYOUT_ANALYSIS_MOVES.finish.to;
  const rows = (
    only === undefined
      ? db.prepare(`${select} ORDER BY l.created_at, l.id`).all(ready)
      : db.prepare(`${select} AND l.id = ?`).all(ready, only)
  ) as { id: number; owner_user_id: number; original_filename: string; relative_path: string }[];
  return rows.map((row) => ({
    id: row.id,
    originalFilename: row.original_filename,
    gdsPath: containedPath(row.owner_user_id as UserId, row.relative_path),
  }));
}

/**
 * Writes one layout's marks, the analyzer's own answer, into a column still
 * NULL, and nothing else. False when the row was read, deleted or sent back to
 * the queue since it was selected: its own analysis then wins.
 */
export function recordAlignMarks(
  db: Database.Database,
  id: number,
  marks: NonNullable<LayoutAnalysis["align_marks"]>,
): boolean {
  const written = db
    .prepare(
      `UPDATE layouts SET align_marks_json = ?
        WHERE id = ? AND align_marks_json IS NULL AND deleted_at IS NULL AND analysis_state = ?`,
    )
    .run(JSON.stringify(marks), id, LAYOUT_ANALYSIS_MOVES.finish.to);
  return written.changes === 1;
}

/** What a replacement did with the preview it retired. */
export type RetiredPreview =
  | { readonly kind: "none" }
  /** Soft-deleted and its bytes unlinked. */
  | { readonly kind: "retired"; readonly fileId: number }
  /** Another column still names it, so its row and its bytes stay. */
  | { readonly kind: "shared"; readonly fileId: number };

/**
 * Points a ready layout at a new PNG preview, charged to its owner the way an
 * upload's is, and retires the preview it named before.
 *
 * HERE AND NOT IN THE SCRIPT, for `attachPatternDocument`'s reason: this module
 * is the only one that issues SQL against layouts and the only one that writes
 * a byte into a person's layout storage.
 *
 * Bytes go down before the rows, and the old bytes come off after the commit,
 * which is the order upload and delete use: a stray file is sweepable and a row
 * naming a missing file is not recoverable.
 *
 * THE OLD ROW IS RETIRED ONLY WHEN NOTHING ELSE NAMES IT. A layouts column
 * holding the same id, on this row or another, tombstones included, would be
 * left pointing at a soft-deleted file, so that row and its bytes stay where
 * they are and only `svg_file_id` moves.
 *
 * The UPDATE is guarded on the preview it read, so a layout deleted or changed
 * between the read and the write is refused here rather than overwritten, and
 * the new bytes are unlinked.
 */
export function replaceLayoutPreview(
  db: Database.Database,
  layout: PreviewRedrawRow,
  png: Buffer,
): { readonly fileId: number; readonly retired: RetiredPreview } {
  const stored = writeStored(layout.ownerUserId, storedFileName(layout.originalFilename, ".png"), png);
  try {
    const apply = db.transaction(() => {
      const fileId = insertFileRow(db, layout.ownerUserId, stored, "png");
      const moved = db
        .prepare(
          `UPDATE layouts SET svg_file_id = ?
            WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL AND analysis_state = ?
              AND svg_file_id IS ?`,
        )
        .run(fileId, layout.id, layout.ownerUserId, LAYOUT_ANALYSIS_MOVES.finish.to, layout.previewFileId);
      if (moved.changes !== 1) throw new Error(`layout ${layout.id} changed while its preview was redrawn`);

      const old = layout.previewFileId;
      if (old === null) return { fileId, retired: { kind: "none" } as RetiredPreview, unlink: null };
      const named = db
        .prepare(
          `SELECT COUNT(*) AS n FROM layouts
            WHERE ? IN (gds_file_id, svg_file_id, pattern_svg_file_id)`,
        )
        .get(old) as { n: number };
      if (named.n > 0) return { fileId, retired: { kind: "shared", fileId: old } as RetiredPreview, unlink: null };

      const file = db
        .prepare("SELECT relative_path FROM layout_files WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL")
        .get(old, layout.ownerUserId) as { relative_path: string } | undefined;
      db.prepare("UPDATE layout_files SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL").run(old);
      return {
        fileId,
        retired: { kind: "retired", fileId: old } as RetiredPreview,
        unlink: file ? containedPath(layout.ownerUserId, file.relative_path) : null,
      };
    });
    const { fileId, retired, unlink } = apply.immediate();
    if (unlink !== null) rmSync(unlink, { force: true });
    return { fileId, retired };
  } catch (error) {
    rmSync(stored.absolutePath, { force: true });
    throw error;
  }
}

/**
 * Drops every layout one person owns, tombstones included. Called inside
 * account retirement's transaction and before the layout_files rows go, because
 * layouts.gds_file_id restricts that delete: without this, retiring an account
 * that ever uploaded anything fails on a foreign key.
 */
export function deleteLayoutRows(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM layouts WHERE owner_user_id = ?").run(userId);
}

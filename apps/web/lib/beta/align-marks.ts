import { z } from "zod";
import { markerSpanUm } from "./alignment-markers";
import type { LayerId } from "./exposure-layer-pick";
import type { PatternRegion } from "./loading-pattern-list";
import { requirementSet } from "./slot-requirements";

/**
 * 정렬 마크 추가: the alignment marks a designer asks the site to draw into
 * their own layout, as the one definition of what such a mark is.
 *
 * The site no longer hands every designer the lab's marks through a template
 * file. A designer who wants an aligned exposure draws their own on the marker
 * layer, where they suit the layout, and drawing one by hand in KLayout is the
 * tedious, error-prone part this takes over.
 *
 * THE GEOMETRY LIVES HERE AND NOWHERE ELSE, which is why the analyzer is handed
 * polygons rather than parameters. The dialog's preview draws `markTemplate`'s
 * answer and the queue sends `markPolygons`' answer to the analyzer, which only
 * merges what it is given into the file. A second generator in Python, pinned to
 * this one by a test, was the alternative; it is two definitions that agree on
 * the cases somebody thought to test, where this is one that the preview and the
 * file cannot disagree about.
 *
 * Client-safe: zod, the requirement set and JobMaker's arm-to-span rule,
 * nothing that reaches a server API.
 */

/** The layer a mark goes on, which is the requirement set's own align-marker layer. */
export const MARK_LAYER: LayerId = (() => {
  const { layer, datatype } = requirementSet("kanc_ebeam_v1").alignMarkers;
  return { layer, datatype };
})();

/** The dialog's four rows. Any two or more of them make an addition. */
export const MARK_LETTERS = ["P", "Q", "R", "S"] as const;
export type MarkLetter = (typeof MARK_LETTERS)[number];

/** One mark's centre, in the layout's own micrometres. */
export interface MarkCentre {
  readonly xUm: number;
  readonly yUm: number;
}

/** The cross and its brackets, which every mark of one addition shares. */
export interface MarkShape {
  /** The cross's full extent, arm tip to arm tip. */
  readonly crossSizeUm: number;
  /** One arm's line width. */
  readonly crossWidthUm: number;
  readonly brackets: boolean;
}

/** What one 정렬 마크 추가 adds: the marks, and whether the old marker shapes go. */
export interface AlignMarks extends MarkShape {
  readonly centres: readonly MarkCentre[];
  readonly clearExisting: boolean;
}

/** A closed polygon as its vertices, `[x, y]` in micrometres, y up as GDS has it. */
export type Polygon = readonly (readonly [number, number])[];

/** The owner's floor on the cross, a 1 mm × 1 mm mark. */
export const MIN_CROSS_SIZE_UM = 1000;
/**
 * The ceiling, which the owner did not set and which bounds the work. Half the
 * lab's 22 mm chip, and 36,868 polygons for four marks, which the preview
 * redraws per keystroke and the analyzer merges in one pass.
 */
export const MAX_CROSS_SIZE_UM = 10_000;
/**
 * THE BOX TAKES THE ARM, HALF THE CROSS, as JobMaker's marker box does, so one
 * typed 1500 is a 3000 µm cross on both screens. Everything past the draft, the
 * wire and the queue included, speaks the full extent.
 */
export const MIN_ARM_UM = MIN_CROSS_SIZE_UM / 2;
export const MAX_ARM_UM = MAX_CROSS_SIZE_UM / 2;
export const DEFAULT_ARM_UM = 1500;
export const MIN_CROSS_WIDTH_UM = 5;
export const DEFAULT_CROSS_WIDTH_UM = 5;
/**
 * 100 mm either way from the origin, which is an 8-inch wafer's radius. GDS
 * stores a coordinate as a 32-bit count of database units, so at the finest unit
 * any layout here uses, 0.1 nm, this is half of what one can hold.
 */
export const MAX_CENTRE_UM = 100_000;

/**
 * The brackets are fixed and only their count follows the cross: 20 µm L shapes
 * of 5 µm line on a 100 µm pitch, the nearest held 200 µm clear of the arms, and
 * a ring drawn while its outer edge stays inside the cross's own extent. Measured
 * off the lab's template mark with klayout at 3000 / 5, where the nearest centre
 * is 212.5 µm out.
 *
 * THE KEEP-OUT IS FROM THE ARM'S EDGE, so a wider arm pushes the grid out rather
 * than growing into it. At the lab's 5 µm arm that is the template's own 212.5.
 */
const BRACKET_OUTER_UM = 20;
const BRACKET_LINE_UM = 5;
const BRACKET_PITCH_UM = 100;
const BRACKET_KEEP_OUT_UM = 200;

/** The cross as one 12-point polygon around (0, 0): two bars, each `size` long and `width` wide. */
function crossPolygon({ crossSizeUm, crossWidthUm }: MarkShape): Polygon {
  const h = crossSizeUm / 2;
  const a = crossWidthUm / 2;
  return [
    [-a, -h],
    [-a, -a],
    [-h, -a],
    [-h, a],
    [-a, a],
    [-a, h],
    [a, h],
    [a, a],
    [h, a],
    [h, -a],
    [a, -a],
    [a, -h],
  ];
}

/** One bracket centred on `(x, y)`, its corner pointing back at (0, 0). */
function bracketPolygon(x: number, y: number): Polygon {
  const sx = Math.sign(x);
  const sy = Math.sign(y);
  const half = BRACKET_OUTER_UM / 2;
  const [cx, cy] = [x - half * sx, y - half * sy];
  const [fx, fy] = [x + half * sx, y + half * sy];
  const [ix, iy] = [cx + BRACKET_LINE_UM * sx, cy + BRACKET_LINE_UM * sy];
  return [
    [cx, cy],
    [cx, fy],
    [ix, fy],
    [ix, iy],
    [fx, iy],
    [fx, cy],
  ];
}

/** The bracket centres' distances from an arm, nearest first. */
function bracketOffsets({ crossSizeUm, crossWidthUm }: MarkShape): readonly number[] {
  const first = crossWidthUm / 2 + BRACKET_KEEP_OUT_UM + BRACKET_OUTER_UM / 2;
  const offsets: number[] = [];
  for (let at = first; at + BRACKET_OUTER_UM / 2 <= crossSizeUm / 2; at += BRACKET_PITCH_UM) offsets.push(at);
  return offsets;
}

/** One mark around (0, 0): the cross, then the brackets of all four quadrants. */
export function markTemplate(shape: MarkShape): readonly Polygon[] {
  if (!shape.brackets) return [crossPolygon(shape)];
  const offsets = bracketOffsets(shape);
  const brackets = offsets.flatMap((x) =>
    offsets.flatMap((y) => [
      bracketPolygon(x, y),
      bracketPolygon(-x, y),
      bracketPolygon(-x, -y),
      bracketPolygon(x, -y),
    ]),
  );
  return [crossPolygon(shape), ...brackets];
}

/** Every polygon an addition draws, each mark the template moved to its centre. */
export function markPolygons(marks: AlignMarks): readonly Polygon[] {
  const template = markTemplate(marks);
  return marks.centres.flatMap(({ xUm, yUm }) =>
    template.map((polygon) => polygon.map(([x, y]) => [x + xUm, y + yUm] as const)),
  );
}

/** The box holding every cross whole, which the figure's frame grows to. */
export function marksExtent(marks: {
  readonly centres: readonly MarkCentre[];
  readonly crossSizeUm: number;
}): PatternRegion {
  const h = marks.crossSizeUm / 2;
  const xs = marks.centres.map((centre) => centre.xUm);
  const ys = marks.centres.map((centre) => centre.yUm);
  return {
    xminUm: Math.min(...xs) - h,
    yminUm: Math.min(...ys) - h,
    xmaxUm: Math.max(...xs) + h,
    ymaxUm: Math.max(...ys) + h,
  };
}

/** Polygons as one SVG path, y flipped to the analyzer's `svg_y = -y` like every figure on this surface. */
export function polygonsPath(polygons: readonly Polygon[]): string {
  return polygons
    .map((polygon) => `M${polygon.map(([x, y]) => `${x} ${-y}`).join("L")}Z`)
    .join("");
}

/**
 * The shape's two figures and their one joint rule, which the wire, the queue,
 * the dialog's verdict and the preview all read, so a draft the preview draws
 * a shape for is one whose shape the route accepts.
 */
const shapeFields = {
  crossSizeUm: z.number().finite().min(MIN_CROSS_SIZE_UM).max(MAX_CROSS_SIZE_UM),
  crossWidthUm: z.number().finite().min(MIN_CROSS_WIDTH_UM),
  brackets: z.boolean(),
};
function widthUnderSize(shape: { readonly crossSizeUm: number; readonly crossWidthUm: number }): boolean {
  return shape.crossWidthUm < shape.crossSizeUm;
}
const ON_WIDTH = { path: ["crossWidthUm"] };
const markShapeSchema = z.object(shapeFields).refine(widthUnderSize, ON_WIDTH);

const centreUm = z.number().finite().min(-MAX_CENTRE_UM).max(MAX_CENTRE_UM);

/** An addition, on the wire and in the queue. */
export const alignMarksSchema = z
  .object({
    ...shapeFields,
    centres: z
      .array(z.object({ xUm: centreUm, yUm: centreUm }))
      .min(2)
      .max(MARK_LETTERS.length),
    clearExisting: z.boolean(),
  })
  .refine(widthUnderSize, ON_WIDTH);

/** The dialog's boxes as typed, which is text until 확인. */
export interface MarksDraft {
  readonly rows: Readonly<Record<MarkLetter, { readonly x: string; readonly y: string }>>;
  /** The arm, which `markerSpanUm` doubles into the shape's `crossSizeUm`. */
  readonly armUm: string;
  readonly crossWidthUm: string;
  readonly brackets: boolean;
  readonly clearExisting: boolean;
}

/** What the dialog opens holding: no mark, the owner's defaults, brackets on and the old marks going. */
export function freshMarksDraft(): MarksDraft {
  return {
    rows: { P: { x: "", y: "" }, Q: { x: "", y: "" }, R: { x: "", y: "" }, S: { x: "", y: "" } },
    armUm: String(DEFAULT_ARM_UM),
    crossWidthUm: String(DEFAULT_CROSS_WIDTH_UM),
    brackets: true,
    clearExisting: true,
  };
}

/** Whether the draft can be sent, and what is wrong with it when it cannot. */
export type MarksVerdict =
  | { readonly kind: "ready"; readonly marks: AlignMarks }
  | { readonly kind: "half_row"; readonly letter: MarkLetter }
  | { readonly kind: "too_few" }
  | { readonly kind: "far" }
  | { readonly kind: "arm" }
  | { readonly kind: "cross_width"; readonly underUm: number };

function figure(raw: string): number | null {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  return trimmed !== "" && Number.isFinite(value) ? value : null;
}

function crossSizeOf(rawArm: string): number | null {
  const armUm = figure(rawArm);
  return armUm === null ? null : markerSpanUm({ armUm });
}

/** The cross the typed arm makes, which the dialog states under the box while it is positive. */
export function typedSpanUm(draft: MarksDraft): number | null {
  const span = crossSizeOf(draft.armUm);
  return span !== null && span > 0 ? span : null;
}

type RowReading =
  | { readonly kind: "empty" }
  | { readonly kind: "half" }
  | { readonly kind: "whole"; readonly centre: MarkCentre };

function readRow(row: { readonly x: string; readonly y: string }): RowReading {
  const [xUm, yUm] = [figure(row.x), figure(row.y)];
  if (xUm === null && yUm === null) return { kind: "empty" };
  if (xUm === null || yUm === null) return { kind: "half" };
  return { kind: "whole", centre: { xUm, yUm } };
}

/** The first thing wrong, in the order the boxes stand: the rows top down, then the cross. */
export function marksVerdict(draft: MarksDraft): MarksVerdict {
  const centres: MarkCentre[] = [];
  for (const letter of MARK_LETTERS) {
    const row = readRow(draft.rows[letter]);
    if (row.kind === "half") return { kind: "half_row", letter };
    if (row.kind === "whole") centres.push(row.centre);
  }
  const crossSizeUm = crossSizeOf(draft.armUm);
  const candidate = {
    centres,
    crossSizeUm,
    crossWidthUm: figure(draft.crossWidthUm),
    brackets: draft.brackets,
    clearExisting: draft.clearExisting,
  };
  const parsed = alignMarksSchema.safeParse(candidate);
  if (parsed.success) return { kind: "ready", marks: parsed.data };
  const fields = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  if (centres.length < 2) return { kind: "too_few" };
  if (fields.has("centres")) return { kind: "far" };
  if (fields.has("crossSizeUm") || crossSizeUm === null) return { kind: "arm" };
  return { kind: "cross_width", underUm: crossSizeUm };
}

/**
 * What the preview draws from a draft still being typed: every whole row, and
 * the shape once its two figures are sound. A shape out of range draws no
 * polygons, because a size past the ceiling is a bracket count nobody should
 * wait for a keystroke to compute.
 */
export function placedMarks(draft: MarksDraft): {
  readonly centres: readonly { readonly letter: MarkLetter; readonly centre: MarkCentre }[];
  readonly shape: MarkShape | null;
} {
  const centres = MARK_LETTERS.flatMap((letter) => {
    const row = readRow(draft.rows[letter]);
    return row.kind === "whole" ? [{ letter, centre: row.centre }] : [];
  });
  const shape = markShapeSchema.safeParse({
    crossSizeUm: crossSizeOf(draft.armUm),
    crossWidthUm: figure(draft.crossWidthUm),
    brackets: draft.brackets,
  });
  return { centres, shape: shape.success ? shape.data : null };
}

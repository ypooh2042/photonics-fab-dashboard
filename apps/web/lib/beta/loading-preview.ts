import {
  chipMarksAt,
  shownMarkers,
  type MarkerLetter,
  type MarkerPos,
} from "./alignment-markers";
import { figureLayerKeys } from "./exposure-layer-pick";
import { canvasFrame, jobAccent, type CanvasFrame } from "./loading-canvas";
import { chipsInWindow, type DrawnChip } from "./loading-view";
import type { CassetteWindow, SeatLetter } from "./cassette";
import { patternKey, type PatternRef } from "./loading-pattern-list";
import type { Loading, PatternSlot, PlacementId } from "./ebeam-jobs";
import { chunkPatternPaths } from "./pattern-chunks";
import { patternFrame, patternShift, type PatternFrame } from "./pattern-frame";
import { cursorDecimals, type CursorReading } from "../cursor-readout";
import { pointAt } from "../drawing-camera";
import { deepestScale, scaleBar, type ScaleBar, type ZoomView } from "../preview-zoom";

/**
 * WHAT THE BEAM ACTUALLY WRITES, as the pattern preview needs it.
 *
 * `실제 노광될 패턴이 어떻게 생겼는지 팝업으로 볼 수 있도록 하면 좋겠어. 콤보박스
 * 선택으로 윈도우 옮겨다니면서 볼 수 있고, overview로 카세트 전체 범위로도 볼 수
 * 있게 해줘.`
 *
 * THE BUILDER'S DRAWING ANSWERS "WHERE" AND THIS ONE ANSWERS "WHAT". `WindowCanvas`
 * draws a chip and a placed pattern as rectangles, so a reader can see the
 * arrangement and cannot see the shapes. At the machine the shapes are checked
 * before the cassette is hung, which is the step this popup is.
 *
 * SO THE PATTERN LIST IS THE AUTHORITY HERE AND THE PLACEMENT TABLE IS NOT.
 * `patternsOf` is a SELECTION out of the live set -- `노광을 안 할 수도 있는거니까
 * 시간 모자라서` -- so a placement whose step is no longer in the list is a
 * rectangle the machine will not shoot, and `patternFor` below is what drops it.
 * That one test subsumes both of `jobsInWindow`'s drops: a step that was deleted
 * and a step taken out of the list are both steps this list does not hold.
 *
 * AND THE LAYER NARROWING IS PART OF THE ANSWER. A pattern writes the layers its
 * pick names, or every layer the layout draws when it names none, less the two
 * the lab's template draws. `figureLayerKeys` is that rule and is already the one
 * the chip page's figure reveals groups by, so the popup and that dialog cannot
 * come apart about what a pick means.
 *
 * A MARKER IS DRAWN HERE ONLY IF THE PICK NAMES IT, WHICH IS THE OWNER'S LATER
 * SPLIT AND NOT A LOOSENING OF THE RULE ABOVE. `마커는 노광하는 패턴이 아니고
 * 그냥 윈도우에 표시만 되면 되는거니까 조심해!` is still what a pick that names no
 * layers means: it writes the pattern layers and no marker, so the
 * default answer on this surface is unchanged. `노광 시간에 포함이 될 수도 안
 * 될 수도 있으니까` is the other half, and once somebody has ticked the marker
 * layer the beam writes it, so a figure captioned "what gets exposed" that left
 * it out would be the wrong answer instead. lib/beta/alignment-markers.ts holds
 * why a marker and a placement are deliberately incompatible shapes.
 *
 * WHAT THIS MODULE DOES READ OF THE MARKERS IS WHERE THEIR CENTRES ARE, and
 * that is a dot rather than a shape. `패턴 미리보기 할 때 글로벌 마크(Job 설정 시
 * 마크)랑 칩 마크 중심 위치 점으로 찍어서 보여주기.` `PreviewPane.marks` is that
 * list, kept apart from `patterns` so nothing that decides what the beam
 * writes can reach it.
 *
 * Values only from pure modules and types only from the rest, so this is safe in
 * a client bundle; lib/beta/client-bundle-purity.test.ts is the gate.
 */

/** Which of the select's options is showing. `overview` is every window of the cassette at one scale. */
export type PreviewView =
  | { readonly kind: "window"; readonly letter: SeatLetter }
  | { readonly kind: "overview" };

export const OVERVIEW_VALUE = "overview";

/** The select's value for one option, and the option a value names. One spelling, so the two cannot drift. */
export function viewValue(view: PreviewView): string {
  return view.kind === "overview" ? OVERVIEW_VALUE : view.letter;
}

export function viewOfValue(loading: Loading, value: string): PreviewView {
  const found = loading.windows.find((win) => win.letter === value);
  return found === undefined ? { kind: "overview" } : { kind: "window", letter: found.letter };
}

/**
 * One placed pattern, with everything the figure needs to draw its real polygons.
 *
 * `centerXUm`/`centerYUm` ARE THE STORED FIGURES AND NOTHING HERE ROUNDS THEM.
 * The column holds what the drop wrote, which is not an integer count of
 * micrometres on every row, and a figure drawn off a rounded copy is a figure
 * that disagrees with the placement list beside it.
 */
export interface PreviewPattern {
  readonly id: PlacementId;
  /** The letter the pattern list calls this pattern by, which is what the figure writes at its centre. */
  readonly letter: string;
  readonly jobName: string;
  /** The Job's own ink, off its position in the loading, which is `jobsInWindow`'s rule and the same function. */
  readonly accent: string;
  readonly centerXUm: number;
  readonly centerYUm: number;
  /** The pattern's frame: the box drawn around the polygons, the only figure for a layout with no document, and the centre they are placed by. */
  readonly frame: PatternFrame | null;
  /** The layout's per-layer polygon document, as a file id. Null leaves this pattern on its rectangle. */
  readonly patternFileId: number | null;
  /** The analyzer's own `L:D` keys for the groups this pattern exposes. Empty writes nothing. */
  readonly exposedKeys: readonly string[];
}

/**
 * One mark's centre, which the figure draws as a dot of one screen size.
 *
 * `global` is a Job's own marker, measured from the window's centre; `chip` is
 * one of a placement's own chip marks, already moved into the window by
 * `chipMarksAt`. Either way `at` is in the window's micrometres, y up.
 */
export interface PreviewMark {
  readonly key: string;
  readonly kind: "global" | "chip";
  readonly letter: MarkerLetter;
  readonly at: MarkerPos;
}

/** One window's own panel of the figure: the rectangles in it, the patterns the beam writes there and the mark centres. */
export interface PreviewPane {
  readonly win: CassetteWindow;
  readonly chips: readonly DrawnChip[];
  readonly patterns: readonly PreviewPattern[];
  readonly marks: readonly PreviewMark[];
}

/** The pattern list's entry for one placement, which is what says the beam will shoot it at all. */
function patternFor(loading: Loading, placed: PatternRef | null): PatternSlot | null {
  if (placed === null) return null;
  const key = patternKey(placed);
  return loading.patterns.find((pattern) => patternKey(pattern) === key) ?? null;
}

/**
 * Every pattern this window's Jobs write, in the loading's own Job order.
 *
 * NOT BUILT ON `jobsInWindow`, and the reason is the file id. That function
 * answers the builder's canvas, whose placement carries a letter, a coordinate
 * and a frame, and the document this figure draws from is keyed by the pattern
 * none of those carry. Resolving the pattern against the list is therefore work
 * this has to do anyway, and once it is done the letter and the frame come off
 * the same row, through the same `patternFrame`. What is shared is `jobAccent`, so a Job's ink is the same
 * here as on the drawing behind the popup.
 */
export function patternsInWindow(loading: Loading, win: CassetteWindow): readonly PreviewPattern[] {
  return loading.jobs.flatMap((job, index) => {
    if (job.window.letter !== win.letter) return [];
    const accent = jobAccent(index);
    return job.placements.flatMap((placement) => {
      const pattern = patternFor(loading, placement.pattern);
      if (pattern === null) return [];
      return [
        {
          id: placement.id,
          letter: pattern.letter,
          jobName: job.name,
          accent,
          centerXUm: placement.centerXUm,
          centerYUm: placement.centerYUm,
          frame: patternFrame(pattern),
          patternFileId: pattern.patternSvgFileId,
          exposedKeys: [
            ...figureLayerKeys(pattern.layoutLayers, pattern.exposedLayers ?? []),
          ],
        },
      ];
    });
  });
}

/**
 * Every mark centre in one window: each Job's markers, then each placement's
 * own chip marks, so two placements of one pattern dot two different sets.
 *
 * EVERY Job's MARKERS AND NOT ONE, unlike the builder's canvas. That drawing has
 * a selected Job and draws its crosses alone, because two Jobs' crosses in two
 * inks at one coordinate misreported which Job had which. A dot is one ink for
 * every Job, so two Jobs at base.gds's defaults are one dot, which is the truth.
 *
 * A placement whose pattern left the list has no chip marks here, for the reason
 * `patternsInWindow` drops it: the list is what says the pattern is loaded.
 */
export function marksInWindow(loading: Loading, win: CassetteWindow): readonly PreviewMark[] {
  const jobs = loading.jobs.filter((job) => job.window.letter === win.letter);
  const global = jobs.flatMap((job) =>
    shownMarkers(job.markers).map(({ letter, at }) => ({
      key: `global-${job.id}-${letter}`,
      kind: "global" as const,
      letter,
      at,
    })),
  );
  const chip = jobs.flatMap((job) =>
    job.placements.flatMap((placement) => {
      const { chipMarks } = placement;
      if (chipMarks === null || patternFor(loading, placement.pattern) === null) return [];
      return chipMarksAt(chipMarks, placement).map(({ letter, at }) => ({
        key: `chip-${placement.id}-${letter}`,
        kind: "chip" as const,
        letter,
        at,
      }));
    }),
  );
  return [...global, ...chip];
}

/**
 * The panels the figure draws, which is one window or all of them.
 *
 * OVERVIEW IS EVERY WINDOW OF THE CASSETTE AND NOT EVERY WINDOW WITH SOMETHING
 * IN IT. A window the reader has put nothing in is part of what the cassette will
 * carry, and an overview that omitted it would make a Batch using two of three
 * windows look like a Batch for a two-window cassette.
 */
export function previewPanes(loading: Loading, view: PreviewView): readonly PreviewPane[] {
  const shown =
    view.kind === "overview"
      ? loading.windows
      : loading.windows.filter((win) => win.letter === view.letter);
  return shown.map((win) => ({
    win,
    chips: chipsInWindow(loading, win),
    patterns: patternsInWindow(loading, win),
    marks: marksInWindow(loading, win),
  }));
}

/** Every distinct document the panels need, so the figure asks for each one once however many placements draw it. */
export function documentIdsOf(panes: readonly PreviewPane[]): readonly number[] {
  return [
    ...new Set(
      panes.flatMap((pane) =>
        pane.patterns.flatMap((pattern) =>
          pattern.patternFileId === null || pattern.exposedKeys.length === 0
            ? []
            : [pattern.patternFileId],
        ),
      ),
    ),
  ];
}

/** One panel in the figure, placed in its own seat of the cassette. */
export interface PlacedPane {
  readonly pane: PreviewPane;
  readonly frame: CanvasFrame;
  /**
   * What the panel's ink is cut to: the window's rectangle with `PANE_BLEED_MM`
   * of room around it.
   *
   * IT IS NOT THE PANEL'S CELL, AND IT WAS, WHICH IS THE WHOLE OF WHY THIS
   * CARRIES ITS OWN FIGURES. The cell is `canvasFrame`'s box, which leaves
   * 3.5 mm beside the window for a chip's name and 3 mm more above and below it
   * for a ruler this figure does not draw. A single-window view is ONE cell, so
   * a clip at the cell is a clip at the drawing's own edge and cuts nothing at
   * all: measured on the harness at 1440, window B's clip landed on the figure's
   * box to the hundredth of a pixel, and the 40 mm `breaks-everything.gds`
   * placed in that 18 mm window painted 170 px above the window's rectangle,
   * 170 px below it and 46 px past its right edge, with nothing anywhere to say
   * those millimetres were outside the window.
   */
  readonly boxMm: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** Added to every coordinate inside the panel, so the panel's contents stay in the window's own millimetres. */
  readonly offsetXMm: number;
  readonly offsetYMm: number;
}

/** Every panel laid out, and the one box they are drawn in. */
export interface PreviewLayout {
  readonly viewBox: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly placed: readonly PlacedPane[];
}

/**
 * WHERE EACH SEAT IS. `배치는 왼쪽 위부터 시계 방향으로 A·B·C·D다. 그래서 위 줄이
 * A·B, 아래 줄이 D·C가 된다.`
 *
 * Read off `docs/chip_prep/cassette-windows.svg`, which is this repository's one
 * record of the arrangement, rather than derived from `SEAT_LETTERS`. The letters
 * run clockwise and a grid's cells do not, so deriving it would mean writing the
 * same turn out as arithmetic and would put C below A.
 */
/**
 * How far past its own window a panel is allowed to paint before it is cut.
 *
 * A PATTERN BIGGER THAN ITS WINDOW HAS TO BE SEEN BEING CUT, which is why this
 * is a band and not nought. `breaks-everything.gds` is 40 mm across in an 18 mm
 * window, and a figure that stopped its ink exactly on the window's rectangle
 * would draw that pattern as one filling the window, which is the one wrong
 * answer a reader checking a cassette cannot catch.
 *
 * AND IT IS SMALL BECAUSE THE WINDOW IS THE CONTAINER. The band's job is to say
 * "there is more of this past here", which two millimetres of cassette does at
 * every scale this figure is drawn at; a wider one is ink floating in the panel
 * with no edge to read it against, which is what the cell-sized clip left.
 *
 * TWO MILLIMETRES CLEARS THE PANEL'S OWN LABEL, which is the one thing besides
 * overflow that is drawn outside the window: `PatternPreviewFigure` sets its
 * baseline 0.8 mm above the window's top edge at a 1.4 mm font, so the glyphs
 * reach about 1.9 mm up. A band under that would cut the letter that says which
 * window a panel is.
 */
const PANE_BLEED_MM = 2;

const SEAT_CELL: Readonly<Record<SeatLetter, { readonly col: number; readonly row: number }>> = {
  A: { col: 0, row: 0 },
  B: { col: 1, row: 0 },
  C: { col: 1, row: 1 },
  D: { col: 0, row: 1 },
};

/**
 * The panels in the cassette's own seat grid, at one scale.
 *
 * ONE SCALE ACROSS THE WHOLE FIGURE IS THE POINT OF THE OVERVIEW. The three chip
 * windows are 8, 18 and 28 mm tall against a shared 50 mm width, so a figure that
 * fitted each panel to its own box would make them look alike and lose the one
 * comparison a whole-cassette view is for.
 *
 * `canvasFrame` AND NOT A SECOND FRAME, so a window in this popup is the same
 * rectangle, at the same margins, as the drawing the reader presses the button
 * from. The 3 mm that frame leaves for a ruler this figure does not draw becomes
 * the space between seats, which is why there is no gap constant here.
 *
 * THE SEATS ARE WHERE THEY ARE AND THE SPACING IS A DRAWING'S. The arrangement
 * above is recorded; the real distance between two seats is written down nowhere
 * in this repository, and `cassette-windows.svg` says so about itself by giving
 * its own spacing as a schematic at 1 mm to 3 px while keeping the window heights
 * to scale. This does the same.
 *
 * NOTHING ON THE FIGURE SAYS SO, AND THIS DOCBLOCK USED TO CLAIM OTHERWISE. It
 * named `betaLoadingPreviewNote` as where a reader is told, and that sentence
 * never mentioned the seats: it was about the markers, the solid box and the
 * dashed one. So the claim was false before unit 248 removed the sentence, and
 * removing it changed nothing but which half of the lie was checkable. The
 * honest statement is that the gap between seats is a drawing's and the scale
 * bar measures the window heights, which are the figures a reader reads a length
 * off. The alternative was a single column, which was measured and is worse on
 * both counts: it claims no arrangement at all, and a 57-by-103 figure in a
 * landscape popup came out 266 px wide where this one is three times that.
 *
 * A ROW AND A COLUMN WITH NOTHING IN THEM TAKE NO SPACE. `piece1` has two chip
 * windows and both are on the top row, so its overview is one row rather than one
 * row and an empty one below it, and a single-window view is one cell.
 *
 * THE TWO SEATS OF A ROW ARE CENTRED ON ONE AXIS, which is what the drawing
 * shows: an 8 mm window beside an 18 mm one sits across the middle of it rather
 * than along its top edge.
 */
export function previewLayout(panes: readonly PreviewPane[]): PreviewLayout {
  const measured = panes.map((pane) => {
    const frame = canvasFrame(pane.win);
    const [minX, minY, spanX, spanY] = frame.viewBox.split(" ").map(Number);
    return { pane, frame, minX, minY, spanX, spanY, ...SEAT_CELL[pane.win.letter] };
  });

  const cols = [...new Set(measured.map((entry) => entry.col))].sort((a, b) => a - b);
  const rows = [...new Set(measured.map((entry) => entry.row))].sort((a, b) => a - b);
  const colWidth = Math.max(...measured.map((entry) => entry.spanX));
  const rowHeight = rows.map((row) =>
    Math.max(...measured.filter((entry) => entry.row === row).map((entry) => entry.spanY)),
  );
  const rowTop = rows.map((_, index) => rowHeight.slice(0, index).reduce((a, b) => a + b, 0));

  return {
    viewBox: `0 0 ${cols.length * colWidth} ${rowHeight.reduce((a, b) => a + b, 0)}`,
    widthMm: cols.length * colWidth,
    heightMm: rowHeight.reduce((a, b) => a + b, 0),
    placed: measured.map((entry) => {
      const rowIndex = rows.indexOf(entry.row);
      const band = rowHeight[rowIndex];
      return {
        pane: entry.pane,
        frame: entry.frame,
        boxMm: {
          x: entry.frame.leftMm - PANE_BLEED_MM,
          y: entry.frame.topMm - PANE_BLEED_MM,
          width: entry.frame.widthMm + PANE_BLEED_MM * 2,
          height: entry.frame.heightMm + PANE_BLEED_MM * 2,
        },
        offsetXMm: cols.indexOf(entry.col) * colWidth - entry.minX,
        offsetYMm: rowTop[rowIndex] + (band - entry.spanY) / 2 - entry.minY,
      };
    }),
  };
}

/** The pointer's place in one window, in the micrometres a placement's centre is typed in. */
export interface WindowCursorReading extends CursorReading {
  readonly letter: SeatLetter;
}

/**
 * Slack on a window's edge, in millimetres, so a pointer the figure paints on
 * the outline reads as inside it after the round trip through screen pixels.
 */
const EDGE_MM = 1e-9;

const UM_PER_MM = 1000;

function insideWindow(placed: PlacedPane, xMm: number, yMm: number): boolean {
  const { frame } = placed;
  return (
    xMm >= frame.leftMm - EDGE_MM &&
    xMm <= frame.leftMm + frame.widthMm + EDGE_MM &&
    yMm >= frame.topMm - EDGE_MM &&
    yMm <= frame.topMm + frame.heightMm + EDGE_MM
  );
}

/**
 * The window point under box pixel `screen`, or null where no window is.
 *
 * `이 Batch 미리보기에도 구현해줬음 좋겠어. 대신에 Window 상의 좌표로 표시해 줘야겠디`.
 * WINDOW COORDINATES ARE A PLACEMENT'S: micrometres from the window's centre,
 * y up, which is what `placementRect` draws a typed centre from. So a reader can
 * point at a spot and read the number they would type.
 *
 * ONE PANEL READS EVERYWHERE AND SEVERAL READ ONLY OVER A WINDOW. A single
 * window's figure has one frame to read in, and its margin is still that
 * window's coordinates. Between the overview's windows is cassette that belongs
 * to no window, and a reading there would be a number in a frame the reader
 * cannot see.
 */
export function windowCursorReading(
  laid: PreviewLayout,
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  screen: { readonly x: number; readonly y: number },
): WindowCursorReading | null {
  const point = pointAt(view, box, { x: 0, y: 0, width: laid.widthMm, height: laid.heightMm }, screen);
  const local = (placed: PlacedPane) => ({
    xMm: point.x - placed.offsetXMm,
    yMm: point.y - placed.offsetYMm,
  });
  const hit =
    laid.placed.length === 1
      ? laid.placed[0]
      : laid.placed.find((placed) => {
          const { xMm, yMm } = local(placed);
          return insideWindow(placed, xMm, yMm);
        });
  if (hit === undefined) return null;
  const { xMm, yMm } = local(hit);
  return {
    letter: hit.pane.win.letter,
    xUm: xMm * UM_PER_MM,
    yUm: -yMm * UM_PER_MM,
    decimals: cursorDecimals(UM_PER_MM / (point.k * view.scale)),
  };
}

/**
 * A pattern document's groups, in the layout's own micrometres with SVG's
 * downward y. Its viewBox places nothing: the pattern's frame does.
 */
export interface DocumentFrame {
  readonly inner: string;
}

/**
 * One of the analyzer's per-layer documents, as its groups.
 *
 * THE SAME SHAPE `LayoutGridPreview` INSISTS ON, deliberately: that component
 * matches an `<svg>` opening with a four-number viewBox and draws
 * `previewUnavailable` for anything else, so a document this refuses is one the
 * chip page's figure would refuse too. A body that arrived truncated is a null
 * here and the pattern stays on its rectangle.
 *
 * THE GROUPS COME BACK WITH EACH LAYER'S ONE PATH CUT INTO MANY, which is what
 * keeps a zoom or a drag over a dense layout at frame rate. `pattern-chunks.ts`
 * holds the measurement and what the cut changes on screen.
 */
export function documentFrame(svg: string): DocumentFrame | null {
  const matched = svg
    .trimStart()
    .match(/^<svg[^>]*viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"[^>]*>([\s\S]*)<\/svg>\s*$/);
  if (matched === null) return null;
  return { inner: chunkPatternPaths(matched[5]) };
}

/**
 * Where one document's polygons go, as the transform the figure wraps them in.
 *
 * THE PATTERN FRAME'S CENTRE LANDS ON THE PLACEMENT'S COORDINATE, which is
 * `placementRect`'s rule and has to be, or the polygons would sit off the
 * rectangle drawn round them. The document is in the layout's own coordinates,
 * so the shapes keep their place inside the region the pick loads: a region
 * reaching further on one side than the shapes do shifts them the other way.
 *
 * MICROMETRES INSIDE AND MILLIMETRES OUTSIDE. The `scale` is outermost, so every
 * number written into the string is a micrometre figure of the same kind the
 * column holds, and no coordinate is divided on its way into the drawing. A
 * placement stored with a fraction of a micrometre keeps it.
 *
 * THE Y SIGN CHANGES HERE, and it is the only place in this module that it does.
 * A window's `center_y_um` grows upward; the document's y is already the
 * analyzer's `svg_y = -real_y`, so the placement's is the one that has to turn.
 */
export function patternTransform(
  frame: { readonly centreXUm: number; readonly centreYUm: number },
  at: { readonly centerXUm: number; readonly centerYUm: number },
): string {
  const shift = patternShift(frame, at);
  return `scale(0.001) translate(${shift.xUm} ${-shift.yUm})`;
}

/**
 * The figure's box, as the two numbers a magnification needs: what it draws and
 * how big it is drawn.
 *
 * ONE AXIS SETTLES EVERY FIGURE BELOW, and that is the one thing this differs
 * from `LayoutGridPreview`'s own scale bar about. That figure stands in a box a
 * flat 420px tall whose ratio has nothing to do with its document's, so SVG's
 * default `meet` letterboxes the drawing inside it and the limiting axis has to
 * be found with a `max` over both. This figure's box is BUILT at the drawing's
 * own ratio: `.pattern-preview-frame` carries `aspect-ratio:
 * var(--preview-ratio)` and that ratio is `widthMm / heightMm`. So there is no
 * letterbox, both axes give the same answer, and a second axis here would be a
 * branch no caller of this module can reach.
 */
export interface PreviewViewport {
  /** The drawing's own width in millimetres, which is `PreviewLayout.widthMm`. */
  readonly widthMm: number;
  /**
   * The box's on-screen width in CSS pixels, UNZOOMED.
   *
   * The zoom transforms what is inside the box and never the box, so this is a
   * figure a reader's own window and theme decide and a gesture never does.
   * Nought means it has not been measured yet, which every function here reads
   * as "no magnification to offer".
   */
  readonly widthPx: number;
}

/** What one CSS pixel of the drawing covers at rest, in micrometres. */
function restUmPerPixel(view: PreviewViewport): number {
  return (view.widthMm * 1000) / view.widthPx;
}

/**
 * The deepest zoom worth offering, as `react-zoom-pan-pinch`'s `maxScale`: the
 * one where the scale bar reads 100 nm.
 *
 * A LENGTH RATHER THAN A SCALE, WHICH IS WHAT LETS ONE RULE SERVE EVERY VIEW.
 * This figure's frame is a whole cassette, 114 mm across on a piece2 overview
 * and 57 mm on one window, so a flat number is a different length on each.
 * lib/preview-zoom.ts holds the rule, and `LayoutGridPreview` reads the same one
 * off its own box, so the two figures stop at the same bar.
 *
 * IT USED TO STOP AT HALF A MICROMETRE TO THE PIXEL, which put the lab's
 * finest line on one device pixel and made the shortest bar 20 um. That ceiling
 * was measured rather than chosen, and it answered "can a reader see the line";
 * the owner asked for more -- `100nm 축척까지도 갈 수 있으면 좋겠는데` -- so it
 * now answers "how close can a reader look".
 *
 * Never below 1, because 1 is this figure's `minScale`: the resting view already
 * fits the whole drawing in the box, so zooming out is a gesture whose only
 * product is white.
 */
export function previewMaxScale(view: PreviewViewport): number {
  if (!(view.widthMm > 0) || !(view.widthPx > 0)) return 1;
  return Math.max(1, deepestScale(restUmPerPixel(view)));
}

/**
 * What the scale bar draws at this zoom, or null while the box is unmeasured.
 *
 * A MAGNIFICATION WITHOUT A SCALE IS HALF AN ANSWER, which is why this is not
 * optional chrome. The reason a reader pulls on this figure is to find out
 * whether a 40mm layout overruns an 18mm window, and a drawing pulled to an
 * unknown magnification cannot answer a question about a length. The owner's own
 * instrument prints one on every image.
 */
export function previewScaleBar(view: PreviewViewport, scale: number): ScaleBar | null {
  return scaleBar(restUmPerPixel(view), scale);
}

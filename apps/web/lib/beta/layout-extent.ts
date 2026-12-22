import { withUnit } from "./fact-run";
import type { LayoutBBox, LayoutLayer } from "./layout-analysis";
import { requirementSet } from "./slot-requirements";

const MICROMETRES_PER_MILLIMETRE = 1000;

/**
 * Micrometres are what the analyzer answers and what the four bbox columns
 * store, so the conversion belongs at the point of display. Nothing upstream
 * of here may hold a layout's extent in millimetres.
 */
export function extentMillimetres(bbox: LayoutBBox): string {
  const width = (bbox.xmax - bbox.xmin) / MICROMETRES_PER_MILLIMETRE;
  const height = (bbox.ymax - bbox.ymin) / MICROMETRES_PER_MILLIMETRE;
  // D204. The extent is one fact and its `mm` governs both figures, so no part
  // of it may end a line. `LayoutRecord` got this from `factRun`; the hero on
  // / didn't, and read the same string with three break opportunities in it.
  // The two spaces are plain and `withUnit` is what makes them no-break, for
  // the reason fact-run.ts spells its own `NBSP` as a call rather than as a
  // character. Two raw U+00A0 stood here, indistinguishable in source from
  // the spaces a reader would read them as, and redundant either way.
  return withUnit(`${width.toFixed(3)} × ${height.toFixed(3)}`, "mm");
}

/**
 * An area the analyzer measured, as a designer reads it.
 *
 * ONE COPY, WHICH IS D204'S OTHER HALF. This was written twice, in
 * `BookingPanel.tsx` and in `ExposureLayersField.tsx`, with the same comment
 * over both. Two copies of a formatter is two places a unit can come unstuck
 * from its figure, and the panel and the field print the same measurement about
 * the same layout. It lives beside `extentMillimetres` because both are the same
 * decision: the analyzer answers in micrometres and the conversion belongs at
 * the point of display.
 */
export function squareMillimetres(areaUm2: number): string {
  return withUnit((areaUm2 / 1_000_000).toFixed(3), "mm²");
}

const TEMPLATE = requirementSet("kanc_ebeam_v1");

/**
 * Layer numbers the analyzer keeps out of the thumbnail, on every datatype: the
 * template's field blocks. They stay in `layers` and in the overall box, because
 * a slot judges a layout on them. The align markers are drawn, on the owner's
 * word of 2026-12-18: 근데 이렇게 할거면 썸네일에도 마크 사진 보여주는게 낫겠다.
 */
const PREVIEW_HIDDEN_LAYERS: ReadonlySet<number> = new Set([TEMPLATE.fieldBlocks.layer]);

/** Layer numbers the pattern size leaves out, on every datatype: the align markers and the field blocks. */
const TEMPLATE_LAYERS: ReadonlySet<number> = new Set([TEMPLATE.alignMarkers.layer, TEMPLATE.fieldBlocks.layer]);

/** The union of every listed layer whose number is not in `hidden`, or the whole layout's box when none is left. */
function boxWithout(
  layout: { readonly bbox: LayoutBBox; readonly layers: readonly LayoutLayer[] },
  hidden: ReadonlySet<number>,
): LayoutBBox {
  const shown = layout.layers.filter((one) => !hidden.has(one.layer));
  if (shown.length === 0) return layout.bbox;
  return {
    xmin: Math.min(...shown.map((one) => one.bbox.xmin)),
    ymin: Math.min(...shown.map((one) => one.bbox.ymin)),
    xmax: Math.max(...shown.map((one) => one.bbox.xmax)),
    ymax: Math.max(...shown.map((one) => one.bbox.ymax)),
  };
}

/**
 * The box the analyzer framed the thumbnail on: every listed layer but the field
 * blocks, or the whole layout's box when no other layer exists. It mirrors
 * `painted_box or overall_box` in services/gds-analyzer/app/gds.py, and it is
 * what the card's frame reads, so the frame is the picture the designer sees.
 *
 * By layer number and not by layer and datatype, unlike the template roles in
 * exposure-layer-pick.ts, because what this box has to agree with is the PNG
 * the analyzer drew, and the analyzer hides a layer on every datatype.
 */
export function previewBox(layout: { readonly bbox: LayoutBBox; readonly layers: readonly LayoutLayer[] }): LayoutBBox {
  return boxWithout(layout, PREVIEW_HIDDEN_LAYERS);
}

/**
 * The box 파일 정보's 패턴 크기 is read off: every listed layer but the align
 * markers and the field blocks, on the owner's earlier rule that the pattern
 * size is 99번, 100번 레이어를 제외한 크기. It was `previewBox` until the
 * thumbnail began drawing the marks, and the two now differ by layer 99.
 */
export function patternBox(layout: { readonly bbox: LayoutBBox; readonly layers: readonly LayoutLayer[] }): LayoutBBox {
  return boxWithout(layout, TEMPLATE_LAYERS);
}

/** JobMaker's 패턴 불러오기 grid, which the region's corners stand on. */
const REGION_GRID_UM = 1000;

/** The GDS database unit, 1 nm, as a count per micrometre. */
const NANOMETRES_PER_MICROMETRE = 1000;

/**
 * The 1000 µm grid square that holds the thumbnail's box: `previewBox`, so the
 * align marks are in it and the field blocks are not, with its lower-left
 * corner floored and its upper-right corner ceiled to the grid. It is the
 * region a designer types into JobMaker's 패턴 불러오기, on the owner's word:
 * 이 패턴 영역은 99번 레이어를 포함한 영역이어야 하고, 그 영역은 좌표는 um단위에,
 * 패턴을 포함하는 가장 작은 1000의 배수 꼴의 좌표를 갖는 사각형이어야 해.
 *
 * Rounded to the nanometre before it is snapped, because a corner the analyzer
 * read as 4000.0000000001 is 4000 in the file and would otherwise snap a whole
 * cell out. The snap itself runs on whole nanometres, where division is exact.
 */
export function patternRegion(layout: { readonly bbox: LayoutBBox; readonly layers: readonly LayoutLayer[] }): LayoutBBox {
  const framed = previewBox(layout);
  const gridNm = REGION_GRID_UM * NANOMETRES_PER_MICROMETRE;
  const snap = (um: number, round: (cells: number) => number): number => {
    const snapped = round(Math.round(um * NANOMETRES_PER_MICROMETRE) / gridNm) * REGION_GRID_UM;
    // `Math.ceil(-0.5)` is -0, which a template prints as 0 and `Intl` prints as -0.
    return snapped === 0 ? 0 : snapped;
  };
  return {
    xmin: snap(framed.xmin, Math.floor),
    ymin: snap(framed.ymin, Math.floor),
    xmax: snap(framed.xmax, Math.ceil),
    ymax: snap(framed.ymax, Math.ceil),
  };
}

/** A region as its two corners, lower-left then upper-right, in the bare integers the layout rules print. */
export function regionCorners(bbox: LayoutBBox): string {
  return `(${bbox.xmin}, ${bbox.ymin}) ~ (${bbox.xmax}, ${bbox.ymax})`;
}

/**
 * The shape of a box, as the number `aspect-ratio` takes, or null for a box
 * with no extent in one of its axes.
 *
 * D128. THE ANALYZER DRAWS A SQUARE AND THE SQUARE IS NOT THE LAYOUT. Its
 * preview is a 2400 × 2400 PNG whatever the layout is, so a wide layout and a
 * tall one arrive in the same frame. The shape has to come from numbers the
 * surface already holds, and `previewBox` is the box that PNG was framed on.
 *
 * WHAT MAKES THE CROP LOSSLESS, measured rather than assumed. The analyzer
 * fits its frame box into the square with a small pad and centres it; it does
 * not stretch it. So the drawing inside the PNG is at this ratio, centred, and
 * a frame at this ratio with `object-fit: cover` throws away only white.
 *
 * IT USED TO BE FED THE OVERALL BOX, and that held only while the analyzer
 * framed on the overall box too. Once the thumbnail was framed without the
 * template layers, a field-block layer reaching past the pattern gave the frame
 * one shape and the drawing another, and `cover` cut the drawing's edges off.
 *
 * A zero-area layer cannot widen either box: `_analyze_layout` skips it before
 * it is listed or counted, and `_render_png` paints only the listed layers.
 *
 * THERE IS NO SVG PATH. A preview is the analyzer's PNG or nothing, and
 * lib/beta/layouts.ts's `previewPngOf` holds why, so the padded viewBox of the
 * analyzer's SVG never reaches this crop.
 *
 * Null rather than 1 for the degenerate case, so the stylesheet's own fallback
 * is what draws a layout with nothing measurable in it and this function never
 * claims a shape it did not measure. `_analyze_layout` answers a zero box for a
 * layout with no area on any layer.
 */
export function extentRatio(bbox: LayoutBBox): number | null {
  const width = bbox.xmax - bbox.xmin;
  const height = bbox.ymax - bbox.ymin;
  return width > 0 && height > 0 ? width / height : null;
}

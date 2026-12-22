/**
 * HOW FAR A LAYOUT PREVIEW MAGNIFIES, WHAT ITS SCALE BAR SAYS, AND WHAT ONE
 * TURN OF THE WHEEL DOES. One rule for every figure that zooms a layout, which
 * today is `LayoutGridPreview` and the JobMaker's `PatternPreviewFigure`.
 *
 * `확대 50um 축척이 최대던데, 더 확대 가능하게 해주면 안돼? 100nm 축척까지도 갈
 * 수 있으면 좋겠는데.` The owner asked for a deeper zoom and named it as a scale
 * bar reading, so the ceiling is stated as that reading: the deepest zoom on
 * any of these figures is the one where the bar reads 100 nm. A flat scale
 * cannot say that, because the same 50x is 0.7 um to the pixel on a 21 mm
 * layout and 2.5 um on a 114 mm cassette.
 *
 * Pure, so a client component may import it and a test can hold it.
 */

/** The bar aims at about a ninth of a 900 px figure and is never longer. */
export const SCALE_BAR_TARGET_PX = 90;

/**
 * The shortest length the bar may read, which is what the deepest zoom is.
 *
 * The analyzer snaps the preview's coordinates to 10 nm and smooths curves by
 * up to 50 nm (`services/gds-analyzer/app/gds.py`), so at this depth a reader
 * sees the drawing's own grid. That was the owner's call to make and the
 * figure says nothing about it.
 */
export const SHORTEST_BAR_UM = 0.1;

/** A length the bar can stand for: 1, 2 or 5 times a power of ten micrometres. */
interface BarLength {
  readonly mantissa: 1 | 2 | 5;
  readonly exponent: number;
}

/**
 * The longest 1-2-5 length at or under `um`.
 *
 * A BILLIONTH OF SLACK BEFORE ROUNDING DOWN. At the ceiling the bar is exactly
 * 100 nm by construction, and the division that gets there lands on
 * 0.09999999999999999 as often as on 0.1, which would round down to 50 nm and
 * put a reader one notch short of the length they were promised.
 */
function barLengthUnder(um: number): BarLength {
  const nudged = um * (1 + 1e-9);
  const exponent = Math.floor(Math.log10(nudged));
  const base = nudged / 10 ** exponent;
  return { mantissa: base >= 5 ? 5 : base >= 2 ? 2 : 1, exponent };
}

/** Written from the decade rather than from a float, so `100 nm` can never print as `100.00000000000001 nm`. */
function labelOf({ mantissa, exponent }: BarLength): string {
  if (exponent >= 3) return `${mantissa * 10 ** (exponent - 3)} mm`;
  if (exponent >= 0) return `${mantissa * 10 ** exponent} µm`;
  return `${mantissa * 10 ** (exponent + 3)} nm`;
}

/** The bar under a figure: the length it stands for, how wide to draw it, and what to write beside it. */
export interface ScaleBar {
  /** The length in micrometres, a 1, 2 or 5 figure. */
  readonly um: number;
  /** Its width in CSS pixels at this zoom. */
  readonly px: number;
  readonly label: string;
}

/**
 * What the bar draws at this zoom, or null while the figure's box is unmeasured.
 *
 * `restUmPerPx` is what one CSS pixel covers at scale 1. Each figure measures
 * its own, because one is letterboxed in a fixed box and the other is built at
 * its drawing's ratio; from there the arithmetic is this one function.
 */
export function scaleBar(restUmPerPx: number, scale: number): ScaleBar | null {
  const umPerPx = restUmPerPx / scale;
  if (!Number.isFinite(umPerPx) || umPerPx <= 0) return null;
  const length = barLengthUnder(SCALE_BAR_TARGET_PX * umPerPx);
  const um = length.mantissa * 10 ** length.exponent;
  return { um, px: um / umPerPx, label: labelOf(length) };
}

/**
 * The zoom at which the bar reads `SHORTEST_BAR_UM`, as the library's `maxScale`.
 *
 * At that zoom one pixel covers a ninetieth of 100 nm, so the ceiling is the
 * resting micrometres per pixel times 900. Measured at 1440 that is about
 * 58,000 on a JobMaker single window and 135,000 on its piece2 overview.
 *
 * One when the box has not been measured, which no wheel event can beat: the
 * observer that measures it is installed before the figure can be scrolled.
 */
export function deepestScale(restUmPerPx: number): number {
  if (!Number.isFinite(restUmPerPx) || restUmPerPx <= 0) return 1;
  return (restUmPerPx * SCALE_BAR_TARGET_PX) / SHORTEST_BAR_UM;
}

/**
 * A mouse notch, as Chrome on Windows reports it in `deltaY`. The owner reads
 * this site there.
 */
const NOTCH_PX = 100;

/**
 * WHAT ONE NOTCH MULTIPLIES THE SCALE BY, AND THE TARGET IT WAS CHOSEN FROM.
 * Rest to the ceiling is ln(ceiling) / ln(1.5) notches, the last one cut short
 * at the ceiling. Measured with real wheel events on the harness at 1440x900: 28
 * on a JobMaker single window, 30 on its overview and 27 in the exposure-layer
 * dialog, with the bar first reading 100 nm two notches earlier on each. About
 * one turn of an ordinary 24-detent wheel plus a few. Rest to the old 50x
 * ceiling is 10.
 *
 * The library's own wheel added `0.015 * deltaY` to the scale, so a notch was
 * +1.5 whatever the scale was: from rest it took 33 notches to reach 50x, the
 * first notch more than doubled the view, and at 100x a notch was 1.5%.
 */
const NOTCH_FACTOR = 1.5;

const WHEEL_PER_PX = Math.log(NOTCH_FACTOR) / NOTCH_PX;

/**
 * Chromium sends a touchpad pinch as a ctrl+wheel whose `deltaY` is
 * `-100 * ln(step)` for a pinch that scaled by `step`, so this is the constant
 * that makes the drawing follow the fingers exactly. Measured through
 * `Input.synthesizePinchGesture` on both preview figures: pinches of 2, 0.5 and
 * 3 arrived as 31 to 61 ctrl+wheel events summing to exactly that, and moved
 * the zoom by exactly 2, 0.5 and 3. `touchpad_pinch_event_queue.cc` writes the
 * same `100 * log(scale)`. A mouse wheel turned with ctrl held arrives the same
 * way and zooms faster, which is the browser's own convention for ctrl+wheel.
 */
const PINCH_PER_PX = 1 / 100;

/** Firefox reports a notch as three lines when the page asks for `deltaMode`, which this does. */
const LINE_PX = NOTCH_PX / 3;

export interface WheelInput {
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
}

/**
 * What one wheel event multiplies the scale by.
 *
 * AN EXPONENTIAL, BECAUSE THE BROWSER SPLITS AND MERGES WHEEL EVENTS. Chrome
 * coalesces the events that arrive inside one frame into one event carrying
 * their summed delta, and a precision touchpad sends a swipe as dozens of small
 * deltas. `exp(-a) * exp(-b) = exp(-(a + b))`, so the scale a reader ends on
 * depends on how far they turned and not on how the browser chopped it up.
 */
export function wheelZoomFactor(wheel: WheelInput): number {
  const px = wheel.deltaMode === 0 ? wheel.deltaY : wheel.deltaY * LINE_PX;
  return Math.exp(-px * (wheel.ctrlKey ? PINCH_PER_PX : WHEEL_PER_PX));
}

/** Where the drawing sits: its scale, and the offset of its top-left corner in the box, in CSS pixels. */
export interface ZoomView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export interface ZoomBox {
  /** The viewport the drawing is seen through. */
  readonly width: number;
  readonly height: number;
  /** The drawing at scale 1. */
  readonly contentWidth: number;
  readonly contentHeight: number;
}

/**
 * Where the drawing must not go: the content may not leave a gap at an edge it
 * could cover, and a drawing smaller than the box stays inside it. The same
 * bounds `react-zoom-pan-pinch` holds a drag to, so a wheel and a drag never
 * disagree about where the edge is.
 */
function bound(offset: number, box: number, content: number): number {
  const slack = box - content;
  return Math.min(Math.max(offset, Math.min(0, slack)), Math.max(0, slack));
}

/**
 * The view after one wheel event: scaled by `factor` within the limits, with
 * the point of the drawing under the pointer still under it.
 *
 * `pointer` is in the box's own CSS pixels, measured from its top-left corner.
 */
export function zoomAbout(
  view: ZoomView,
  pointer: { readonly x: number; readonly y: number },
  factor: number,
  limits: { readonly minScale: number; readonly maxScale: number },
  box: ZoomBox,
): ZoomView {
  const scale = Math.min(Math.max(view.scale * factor, limits.minScale), limits.maxScale);
  const grow = scale / view.scale;
  return {
    scale,
    x: bound(pointer.x - (pointer.x - view.x) * grow, box.width, box.contentWidth * scale),
    y: bound(pointer.y - (pointer.y - view.y) * grow, box.height, box.contentHeight * scale),
  };
}

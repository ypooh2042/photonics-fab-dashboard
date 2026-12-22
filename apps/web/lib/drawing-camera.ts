/**
 * WHERE A ZOOMED LAYOUT DRAWING IS PAINTED, ONCE THE ZOOM IS DEEPER THAN A CSS
 * TRANSFORM CAN CARRY. `react-zoom-pan-pinch` places its content with
 * `translate(x, y) scale(s)`, and at the 100 nm ceiling lib/preview-zoom.ts
 * sets, `x` and `y` run to tens of millions of pixels. Blink keeps a CSS length
 * as a float32, whose step at 2.5e7 is 2 px and at 1e8 is 8 px.
 *
 * MEASURED ON THE HARNESS IN GPU RASTER, JobMaker window at 1440, an edge of a
 * grating at the ceiling (58,097x): with the library's transform the painted
 * edge sat 2.4 px from where the library's own state put it, and a 1 px drag
 * moved it in steps of 0 and 2. The overview's ceiling is 135,000x and its
 * translate about 1e8.
 *
 * SO THE DRAWING'S OWN ELEMENT IS NEVER SCALED PAST `CSS_SCALE_CAP`, and the
 * rest of the zoom goes into its viewBox. Up to the cap the element gets exactly
 * the library's transform, so every scale the old ceilings reached is painted as
 * it was. Past it the element stays at the cap, covering the box with room to
 * spare, and its viewBox shows the part of the drawing that the library's state
 * says is in view. Every number written is small: the translate is under
 * `CSS_SCALE_CAP` box widths, the viewBox's corner is within its own span of
 * zero, and the drawing is shifted there by an `origin` on a power-of-two grid,
 * which a float32 holds exactly. Blink composes those in double.
 *
 * MEASURED WITH THE CAMERA, same edge, twelve 1 px drags at each depth: within
 * 0.01 px of the library's state at every step at 1,000x and 10,000x, and at
 * the ceiling a constant half pixel off, every step alike, which is half a
 * nanometre there. The overview's and the exposure-layer dialog's ceilings read
 * the same half pixel. Where that half pixel comes from was not found.
 *
 * Pure, so a client component may import it and a test can hold it.
 */

import type { ZoomView } from "./preview-zoom";

/**
 * The deepest CSS scale the drawing's element is given.
 *
 * ABOVE EVERY CEILING THE OLD CODE HAD, so every view master could show is still
 * painted by the library's own transform and nothing else. At 1440 those were
 * 129 on a JobMaker single window, 300 on its overview and a flat 50 on
 * `LayoutGridPreview`; the overview's grows as its box narrows, to about 700 in
 * a 324px frame. At 1,000x the library's transform put an edge within 0.06px of
 * where it belongs, so the cap costs no precision below it.
 */
export const CSS_SCALE_CAP = 1024;

/** An SVG viewBox, in the drawing's own units. */
export interface ViewBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the drawing's `<svg>` is given for one view. */
export interface DrawingAim {
  /** The view this was aimed for, so the next frame can tell a pan from a zoom. */
  readonly view: ZoomView;
  readonly box: { readonly width: number; readonly height: number };
  readonly rest: ViewBox;
  /** The element's CSS `translate(x, y) scale(scale)`, from its top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  /** Its viewBox, counted from `origin`. */
  readonly viewBox: ViewBox;
  /** What the `<g>` holding the drawing subtracts from every coordinate: 0, 0 up to the cap. */
  readonly origin: { readonly x: number; readonly y: number };
}

const NO_SHIFT = { x: 0, y: 0 } as const;

/** The `meet` fit an `<svg>` gives its viewBox: one scale, and the letterbox it leaves on each side. */
function fit(box: { width: number; height: number }, rest: ViewBox) {
  const k = Math.min(box.width / rest.width, box.height / rest.height);
  return { k, padX: (box.width - rest.width * k) / 2, padY: (box.height - rest.height * k) / 2 };
}

export function sameViewBox(a: ViewBox, b: ViewBox): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** The element covers the box along one axis, so its own clip never shows. */
function covers(offset: number, scale: number, size: number): boolean {
  return offset <= 0 && offset + scale * size >= size;
}

/**
 * Where the drawing's `<svg>` goes for the library's view, given the last aim.
 *
 * A PAN PAST THE CAP MOVES THE ELEMENT AND KEEPS ITS PICTURE. When only `x` and
 * `y` changed and the element still covers the box, the viewBox and the origin
 * are the previous aim's own objects and only the translate moves, which the
 * compositor does without repainting. A zoom, a resize, or a drag long enough to
 * reach the element's edge re-aims it at the middle of its own range.
 */
export function aimDrawing(
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  rest: ViewBox,
  previous: DrawingAim | null,
): DrawingAim {
  if (view.scale <= CSS_SCALE_CAP) {
    return {
      view,
      box,
      rest,
      x: view.x,
      y: view.y,
      scale: view.scale,
      viewBox: rest,
      origin: NO_SHIFT,
    };
  }
  const cap = CSS_SCALE_CAP;
  const { k, padX, padY } = fit(box, rest);
  const perUnit = view.scale * k;
  // The element's translate that puts the viewBox corner (`cornerX`, `cornerY`)
  // where the library's own transform would have put that point of the drawing.
  const placeX = (cornerX: number) =>
    view.x + (view.scale - cap) * padX + perUnit * (cornerX - rest.x);
  const placeY = (cornerY: number) =>
    view.y + (view.scale - cap) * padY + perUnit * (cornerY - rest.y);

  const kept =
    previous !== null &&
    previous.scale === cap &&
    previous.view.scale === view.scale &&
    previous.box.width === box.width &&
    previous.box.height === box.height &&
    sameViewBox(previous.rest, rest);
  if (kept) {
    const x = placeX(previous.origin.x + previous.viewBox.x);
    const y = placeY(previous.origin.y + previous.viewBox.y);
    if (covers(x, cap, box.width) && covers(y, cap, box.height)) {
      return { ...previous, view, x, y };
    }
  }

  const x = (box.width - cap * box.width) / 2;
  const y = (box.height - cap * box.height) / 2;
  const cornerX = rest.x + (x - view.x - (view.scale - cap) * padX) / perUnit;
  const cornerY = rest.y + (y - view.y - (view.scale - cap) * padY) / perUnit;
  const width = (rest.width * cap) / view.scale;
  const height = (rest.height * cap) / view.scale;
  const grid = 2 ** Math.floor(Math.log2(Math.min(width, height)));
  const origin = { x: Math.round(cornerX / grid) * grid, y: Math.round(cornerY / grid) * grid };
  return {
    view,
    box,
    rest,
    x,
    y,
    scale: cap,
    viewBox: { x: cornerX - origin.x, y: cornerY - origin.y, width, height },
    origin,
  };
}

/** Where a pinned mark goes: the box pixel the library's view puts a point at, and the rest scale. */
export interface PinPlace {
  readonly x: number;
  readonly y: number;
  /** Box pixels per drawing unit at scale 1, which a mark multiplies to keep its rest size. */
  readonly k: number;
}

/**
 * Where the library's view puts drawing point `point`, in box pixels.
 *
 * THIS IS FOR MARKS THAT ARE NOT IN THE DRAWING. A label is pinned to a point of
 * the drawing and read at screen size, so it is drawn outside the zoomed
 * element at the pixel this returns, which is the same pixel `aimDrawing`
 * paints that point at. `components/ZoomedSvg.tsx` says why it is outside.
 */
export function pinAt(
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  rest: ViewBox,
  point: { readonly x: number; readonly y: number },
): PinPlace {
  const { k, padX, padY } = fit(box, rest);
  return {
    x: view.x + view.scale * (padX + (point.x - rest.x) * k),
    y: view.y + view.scale * (padY + (point.y - rest.y) * k),
    k,
  };
}

/**
 * The drawing point the library's view paints at box pixel `screen`: `pinAt`
 * turned round, which is what a pointer over the figure reads.
 */
export function pointAt(
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  rest: ViewBox,
  screen: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number; readonly k: number } {
  const { k, padX, padY } = fit(box, rest);
  return {
    x: rest.x + ((screen.x - view.x) / view.scale - padX) / k,
    y: rest.y + ((screen.y - view.y) / view.scale - padY) / k,
    k,
  };
}

/** One straight stroke, in box pixels. */
export interface Edge {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * How far past the box an edge is still drawn, so a stroke's end and its cap are
 * never inside the view.
 */
const EDGE_MARGIN_PX = 16;

/**
 * The edges of the rectangle between two pinned corners, `a` and `b`, as they
 * are drawn over a box.
 *
 * EACH EDGE IS CUT TO THE BOX, because a pinned outline is dashed in CSS pixels
 * and at the 100 nm ceiling a region is tens of millions of them. A dashed path
 * that long strokes solid, which is what `LayoutGridPreview`'s field-grid area
 * does from 10,000x, and a coordinate that large is past what a float32 places to
 * the pixel. An edge whose line is off the box is not drawn at all.
 *
 * A CUT EDGE STARTS A WHOLE NUMBER OF `dashPeriod`S FROM ITS CORNER, so its
 * dashes stay where they were on the drawing as it pans rather than sliding
 * along it with the cut.
 */
export function outlineEdges(
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  box: { readonly width: number; readonly height: number },
  dashPeriod: number,
): readonly Edge[] {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  const near = (at: number, size: number) => at >= -EDGE_MARGIN_PX && at <= size + EDGE_MARGIN_PX;
  const cut = (from: number, to: number, size: number) => {
    const low = -EDGE_MARGIN_PX;
    const high = size + EDGE_MARGIN_PX;
    if (to < low || from > high) return null;
    const start = from < low ? from + Math.floor((low - from) / dashPeriod) * dashPeriod : from;
    return { start, end: Math.min(to, high) };
  };
  const across = cut(left, right, box.width);
  const down = cut(top, bottom, box.height);
  return [
    ...(across === null
      ? []
      : [top, bottom]
          .filter((y) => near(y, box.height))
          .map((y) => ({ x1: across.start, y1: y, x2: across.end, y2: y }))),
    ...(down === null
      ? []
      : [left, right]
          .filter((x) => near(x, box.width))
          .map((x) => ({ x1: x, y1: down.start, x2: x, y2: down.end }))),
  ];
}

/**
 * The view that paints every point of the drawing at the pixel `view` painted it
 * at, once the rest viewBox moves from `from` to `to`.
 *
 * A REFRAME WOULD OTHERWISE MOVE THE DRAWING UNDER A ZOOMED READER, because the
 * library's state is in box pixels against the rest view and the same state
 * over a larger rest view shows a larger, shifted part of the drawing.
 */
export function heldView(
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  from: ViewBox,
  to: ViewBox,
): ZoomView {
  const scale = (view.scale * fit(box, from).k) / fit(box, to).k;
  const corner = pinAt(view, box, from, { x: to.x, y: to.y });
  const { padX, padY } = fit(box, to);
  return { scale, x: corner.x - scale * padX, y: corner.y - scale * padY };
}

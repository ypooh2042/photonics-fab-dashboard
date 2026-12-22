/**
 * Where the pointer is on a layout figure, in the layout's own micrometres.
 *
 * `이 윗줄에는 현재 커서 위치의 좌표를 표시해주는 기능을 넣어주면 좋겠어.` A
 * designer reads a mark's centre or a region's corner straight off the picture.
 *
 * The figure draws a layout with `svg_y = -y`, so the reading flips y back and a
 * point higher on screen reads larger, as the GDS has it.
 *
 * Pure, so a client component may import it and a test can hold it.
 */

import { pointAt, type ViewBox } from "./drawing-camera";
import type { ZoomView } from "./preview-zoom";

export interface CursorReading {
  readonly xUm: number;
  readonly yUm: number;
  /** How many decimals the figures earn at this zoom. `cursorDecimals` says how many. */
  readonly decimals: number;
}

/** More than this is finer than the 100 nm ceiling's pixel and reads as noise. */
const MAX_DECIMALS = 3;

/**
 * The fewest decimals at which a one-pixel move still turns the last digit,
 * which is the first step no wider than a pixel: whole micrometres across the
 * whole chip, and one more place each time the zoom makes a pixel ten times
 * finer.
 */
export function cursorDecimals(umPerPx: number): number {
  if (!Number.isFinite(umPerPx) || umPerPx <= 0) return 0;
  // The nudge keeps an exact power of ten, 0.1 µm a pixel, at one place rather
  // than two when the division lands a hair under it.
  const places = Math.ceil(-Math.log10(umPerPx) - 1e-9);
  return Math.min(MAX_DECIMALS, Math.max(0, places));
}

/** The layout point under box pixel `screen`, for a figure whose drawing units are micrometres. */
export function cursorReading(
  view: ZoomView,
  box: { readonly width: number; readonly height: number },
  rest: ViewBox,
  screen: { readonly x: number; readonly y: number },
): CursorReading {
  const point = pointAt(view, box, rest, screen);
  return { xUm: point.x, yUm: -point.y, decimals: cursorDecimals(1 / (point.k * view.scale)) };
}

/** The two figures as the line prints them, never as `-0`. */
export function cursorText(reading: CursorReading): { readonly x: string; readonly y: string } {
  const figure = (um: number) => {
    const text = um.toFixed(reading.decimals);
    return Number(text) === 0 ? text.replace("-", "") : text;
  };
  return { x: figure(reading.xUm), y: figure(reading.yUm) };
}

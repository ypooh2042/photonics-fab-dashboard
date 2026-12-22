import { describe, expect, it } from "vitest";

import { cursorDecimals, cursorReading, cursorText } from "./cursor-readout";
import { pinAt, type ViewBox } from "./drawing-camera";
import { deepestScale, type ZoomView } from "./preview-zoom";

/**
 * The pointer's place on a layout figure, in the layout's own micrometres.
 *
 * The figure is the exposure-layer dialog's: a 21 by 11.8 mm layout drawn with
 * `svg_y = -y`, letterboxed in a flat 420px box.
 */
const BOX = { width: 880, height: 420 } as const;
const REST: ViewBox = { x: -10500, y: -5905, width: 21000, height: 11810 };
const AT_REST: ZoomView = { scale: 1, x: 0, y: 0 };

/** Where the figure paints layout point (x, y) µm, which is the pixel a reader hovers to read it. */
function screenOf(view: ZoomView, xUm: number, yUm: number) {
  const at = pinAt(view, BOX, REST, { x: xUm, y: -yUm });
  return { x: at.x, y: at.y };
}

/** The view that holds layout point (x, y) µm at the middle of the box. */
function lookingAt(scale: number, xUm: number, yUm: number): ZoomView {
  const at = screenOf({ scale, x: 0, y: 0 }, xUm, yUm);
  return { scale, x: BOX.width / 2 - at.x, y: BOX.height / 2 - at.y };
}

const restUmPerPx = Math.max(REST.width / BOX.width, REST.height / BOX.height);

describe("the cursor's place on the layout", () => {
  it("reads a mark's centre at rest, with y up as the GDS has it", () => {
    const reading = cursorReading(AT_REST, BOX, REST, screenOf(AT_REST, -1000, -500));
    expect(reading.xUm).toBeCloseTo(-1000, 6);
    expect(reading.yUm).toBeCloseTo(-500, 6);
  });

  it("puts a point higher on screen at a larger y", () => {
    const upper = cursorReading(AT_REST, BOX, REST, { x: 440, y: 100 });
    const lower = cursorReading(AT_REST, BOX, REST, { x: 440, y: 300 });
    expect(upper.yUm).toBeGreaterThan(lower.yUm);
  });

  it("reads the same point at every zoom and pan down to the 100 nm ceiling", () => {
    const ceiling = deepestScale(restUmPerPx);
    for (const scale of [1, 7.3, 250, 4096, ceiling]) {
      const view = lookingAt(scale, 1200, 3400);
      const reading = cursorReading(view, BOX, REST, screenOf(view, -1000.25, -500.125));
      expect(reading.xUm).toBeCloseTo(-1000.25, 3);
      expect(reading.yUm).toBeCloseTo(-500.125, 3);
    }
  });

  it("whole micrometres across the whole chip, and more decimals as the zoom deepens", () => {
    expect(cursorReading(AT_REST, BOX, REST, { x: 10, y: 10 }).decimals).toBe(0);
    const decimalsAt = (scale: number) => cursorReading(lookingAt(scale, 0, 0), BOX, REST, { x: 10, y: 10 }).decimals;
    // One screen pixel is about 28 µm at rest, so 28x makes it 1 µm, 280x 0.1 µm.
    expect(decimalsAt(20)).toBe(0);
    expect(decimalsAt(40)).toBe(1);
    expect(decimalsAt(400)).toBe(2);
    expect(decimalsAt(deepestScale(restUmPerPx))).toBe(3);
  });
});

describe("how many decimals one screen pixel earns", () => {
  it("is the fewest at which a one-pixel move still turns the last digit", () => {
    expect(cursorDecimals(28)).toBe(0);
    expect(cursorDecimals(1)).toBe(0);
    expect(cursorDecimals(0.99)).toBe(1);
    expect(cursorDecimals(0.3)).toBe(1);
    expect(cursorDecimals(0.1)).toBe(1);
    expect(cursorDecimals(0.05)).toBe(2);
  });

  it("never more than three", () => {
    expect(cursorDecimals(0.0011)).toBe(3);
    expect(cursorDecimals(1e-6)).toBe(3);
  });
});

describe("the figures the line prints", () => {
  it("at the reading's decimals", () => {
    expect(cursorText({ xUm: -1000.4, yUm: 499.6, decimals: 0 })).toEqual({ x: "-1000", y: "500" });
    expect(cursorText({ xUm: 12.3456, yUm: -0.5, decimals: 2 })).toEqual({ x: "12.35", y: "-0.50" });
  });

  it("never as a negative zero", () => {
    expect(cursorText({ xUm: -0.2, yUm: -0.0004, decimals: 0 })).toEqual({ x: "0", y: "0" });
    expect(cursorText({ xUm: -0.0004, yUm: 0, decimals: 3 })).toEqual({ x: "0.000", y: "0.000" });
  });
});

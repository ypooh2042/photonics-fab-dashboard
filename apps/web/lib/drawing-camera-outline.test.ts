import { describe, expect, it } from "vitest";

import { heldView, outlineEdges, pinAt, type ViewBox } from "./drawing-camera";
import { deepestScale } from "./preview-zoom";

/**
 * A REGION OUTLINED IN SCREEN PIXELS OVER A LAYOUT FIGURE, AND THE VIEW A ZOOMED
 * READER KEEPS WHEN THAT OUTLINE GROWS THE FRAME.
 *
 * `그 내가 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽 레이아웃에 점선으로 테두리
 * 표현을 해주면 좋겠는데.` The box is the exposure-layer dialog's flat 420px frame
 * at 1440, in micrometres, which is where the pattern picker draws its layout.
 */

const BOX = { width: 880, height: 420 } as const;
const DASH_PERIOD = 10;
const length = (edge: { x1: number; y1: number; x2: number; y2: number }) =>
  Math.hypot(edge.x2 - edge.x1, edge.y2 - edge.y1);

describe("a pinned outline's edges", () => {
  it("run corner to corner when the box holds the whole rectangle", () => {
    const edges = outlineEdges({ x: 100, y: 300 }, { x: 500, y: 60 }, BOX, DASH_PERIOD);

    expect(edges).toHaveLength(4);
    expect(edges).toEqual(
      expect.arrayContaining([
        { x1: 100, y1: 60, x2: 500, y2: 60 },
        { x1: 100, y1: 300, x2: 500, y2: 300 },
        { x1: 100, y1: 60, x2: 100, y2: 300 },
        { x1: 500, y1: 60, x2: 500, y2: 300 },
      ]),
    );
  });

  /* At the 100 nm ceiling a region a few hundred micrometres across is tens of
     millions of pixels, and a dash every ten of them is millions of dashes, the
     count past which Skia stops dashing and draws solid. */
  it("stays about one box long at the deepest zoom, drawing only the edge in view", () => {
    const edges = outlineEdges({ x: 200, y: 4e7 }, { x: 5e7, y: -2e7 }, BOX, DASH_PERIOD);

    expect(edges).toHaveLength(1);
    const [left] = edges;
    expect([left.x1, left.x2]).toEqual([200, 200]);
    expect(Math.min(left.y1, left.y2)).toBeLessThanOrEqual(0);
    expect(Math.max(left.y1, left.y2)).toBeGreaterThanOrEqual(BOX.height);
    expect(length(left)).toBeLessThan(BOX.height + 4 * DASH_PERIOD + 100);
  });

  it("starts a cut edge a whole number of dashes from its corner, so the dashes pan with the drawing", () => {
    for (const pan of [0, 3, 7.25]) {
      const top = -2e7 + pan;
      const [left] = outlineEdges({ x: 200, y: 4e7 + pan }, { x: 5e7, y: top }, BOX, DASH_PERIOD);
      const dashes = (Math.min(left.y1, left.y2) - top) / DASH_PERIOD;

      expect(dashes - Math.round(dashes)).toBeCloseTo(0, 6);
    }
  });

  it("draws nothing while the view is wholly inside the region", () => {
    expect(outlineEdges({ x: -3e7, y: 4e7 }, { x: 5e7, y: -2e7 }, BOX, DASH_PERIOD)).toEqual([]);
  });
});

describe("a zoomed view held across a reframe", () => {
  const from: ViewBox = { x: -10500, y: -5905, width: 21000, height: 11810 };
  const to: ViewBox = { x: -14000, y: -9000, width: 30000, height: 16000 };
  const restUmPerPx = Math.max(from.width / BOX.width, from.height / BOX.height);
  const points = [
    { x: -10000, y: -5000 },
    { x: 0, y: 0 },
    { x: 9000.5, y: 4000.25 },
  ];

  for (const scale of [3, 1000, deepestScale(restUmPerPx)]) {
    it(`paints every point of the drawing where it was, at ${Math.round(scale)}x`, () => {
      const view = { scale, x: -scale * 200, y: -scale * 100 };
      const held = heldView(view, BOX, from, to);

      for (const point of points) {
        const before = pinAt(view, BOX, from, point);
        const after = pinAt(held, BOX, to, point);
        expect(after.x).toBeCloseTo(before.x, 3);
        expect(after.y).toBeCloseTo(before.y, 3);
      }
    });
  }
});

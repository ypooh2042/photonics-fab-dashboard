import { describe, expect, it } from "vitest";
import {
  deepestScale,
  scaleBar,
  wheelZoomFactor,
  zoomAbout,
  type ZoomBox,
  type ZoomView,
} from "./preview-zoom";

/**
 * The deep zoom, as a reader meets it: what the scale bar says, where the zoom
 * stops, and what a turn of the wheel does.
 *
 * `확대 50um 축척이 최대던데, 더 확대 가능하게 해주면 안돼? 100nm 축척까지도 갈
 * 수 있으면 좋겠는데.`
 *
 * The resting figures are the reader's own, read off the running pages at 1440:
 * the JobMaker preview draws a 57 mm window in 882.58 px and a 114 mm piece2
 * overview in 760 px, and the chip page's layer dialog draws the 21 by 11.81 mm
 * test layout letterboxed in an 880 by 420 box.
 */
const REST_UM_PER_PX = {
  window: 57_000 / 882.58,
  overview: 114_000 / 760,
  layerDialog: Math.max(21_000 / 880, 11_810 / 420),
};

const notch = { deltaY: -100, deltaMode: 0, ctrlKey: false };

function box(width: number, height: number): ZoomBox {
  return { width, height, contentWidth: width, contentHeight: height };
}

describe("the deepest zoom", () => {
  it("is where the scale bar reads 100 nm, on every figure", () => {
    for (const rest of Object.values(REST_UM_PER_PX)) {
      const bar = scaleBar(rest, deepestScale(rest))!;
      expect(bar.label).toBe("100 nm");
      expect(bar.px).toBeCloseTo(90, 6);
    }
  });

  it("is a length, so a wider frame is offered a deeper scale", () => {
    expect(deepestScale(REST_UM_PER_PX.overview)).toBeCloseTo(135_000, 0);
    expect(deepestScale(REST_UM_PER_PX.window)).toBeCloseTo(58_125, 0);
  });

  it("offers nothing before the box has been measured", () => {
    expect(deepestScale(Number.NaN)).toBe(1);
    expect(deepestScale(Number.POSITIVE_INFINITY)).toBe(1);
    expect(scaleBar(Number.NaN, 1)).toBeNull();
  });

  it("cannot be passed by turning further", () => {
    const rest = REST_UM_PER_PX.window;
    const top = deepestScale(rest);
    const at: ZoomView = { scale: top, x: -1e7, y: -6e6 };
    const next = zoomAbout(at, { x: 400, y: 200 }, wheelZoomFactor(notch), { minScale: 1, maxScale: top }, box(882.58, 480));
    expect(next).toEqual(at);
    expect(scaleBar(rest, next.scale)!.label).toBe("100 nm");
  });
});

describe("the scale bar on the way down", () => {
  /** Every label a reader passes, in order, turning one notch at a time from rest to the ceiling. */
  function labelsPassed(rest: number): string[] {
    const top = deepestScale(rest);
    const seen: string[] = [];
    let view: ZoomView = { scale: 1, x: 0, y: 0 };
    for (let i = 0; i < 200 && view.scale < top; i += 1) {
      view = zoomAbout(view, { x: 300, y: 200 }, wheelZoomFactor(notch), { minScale: 1, maxScale: top }, box(882.58, 480));
      const label = scaleBar(rest, view.scale)!.label;
      if (seen[seen.length - 1] !== label) seen.push(label);
    }
    return seen;
  }

  it("steps through 1 µm, 500 nm and 200 nm before it reads 100 nm", () => {
    for (const rest of Object.values(REST_UM_PER_PX)) {
      expect(labelsPassed(rest).slice(-4)).toEqual(["1 µm", "500 nm", "200 nm", "100 nm"]);
    }
  });

  it("writes millimetres, micrometres and nanometres as whole figures", () => {
    const rest = REST_UM_PER_PX.overview;
    for (const label of labelsPassed(rest)) expect(label).toMatch(/^(1|2|5|10|20|50|100|200|500) (mm|µm|nm)$/);
    expect(scaleBar(rest, 1)!.label).toBe("10 mm");
  });
});

describe("one turn of the wheel", () => {
  it("multiplies the scale by the same factor at any depth", () => {
    expect(wheelZoomFactor(notch)).toBeCloseTo(1.5, 12);
    expect(wheelZoomFactor({ ...notch, deltaY: 100 })).toBeCloseTo(1 / 1.5, 12);
  });

  /** Chrome merges the deltas of one frame and a touchpad splits a swipe into many; the end scale must not care. */
  it("ends on the same scale however the browser chopped the turn up", () => {
    const whole = wheelZoomFactor({ ...notch, deltaY: -240 });
    const chopped = Array.from({ length: 120 }, () => wheelZoomFactor({ ...notch, deltaY: -2 })).reduce((a, b) => a * b, 1);
    expect(chopped).toBeCloseTo(whole, 10);
  });

  it("follows a touchpad pinch exactly, which Chromium sends as ctrl+wheel of -100 ln(step)", () => {
    expect(wheelZoomFactor({ deltaY: -100 * Math.log(2), deltaMode: 0, ctrlKey: true })).toBeCloseTo(2, 12);
    expect(wheelZoomFactor({ deltaY: -100 * Math.log(0.8), deltaMode: 0, ctrlKey: true })).toBeCloseTo(0.8, 12);
  });

  it("takes a notch reported in lines as the same notch", () => {
    expect(wheelZoomFactor({ deltaY: -3, deltaMode: 1, ctrlKey: false })).toBeCloseTo(1.5, 12);
  });

  /** The owner's own reach: the old ceiling in ten notches, the 100 nm bar in about one turn of a wheel. */
  it("reaches the old 50x in ten notches and the 100 nm bar in under thirty-one", () => {
    const notchesTo = (top: number) => {
      let view: ZoomView = { scale: 1, x: 0, y: 0 };
      let n = 0;
      while (view.scale < top && n < 500) {
        view = zoomAbout(view, { x: 300, y: 200 }, wheelZoomFactor(notch), { minScale: 1, maxScale: top }, box(882.58, 480));
        n += 1;
      }
      return n;
    };
    expect(notchesTo(50)).toBe(10);
    for (const rest of Object.values(REST_UM_PER_PX)) {
      expect(notchesTo(deepestScale(rest))).toBeGreaterThanOrEqual(24);
      expect(notchesTo(deepestScale(rest))).toBeLessThanOrEqual(30);
    }
  });
});

describe("where a wheel turn zooms", () => {
  /** The drawing's own coordinate under a screen point, which is what a reader is pointing at. */
  const under = (view: ZoomView, at: { x: number; y: number }) => ({
    x: (at.x - view.x) / view.scale,
    y: (at.y - view.y) / view.scale,
  });

  it("keeps the point under the pointer under it, down to the ceiling", () => {
    const top = deepestScale(REST_UM_PER_PX.overview);
    const pointer = { x: 517, y: 233 };
    let view: ZoomView = { scale: 1, x: 0, y: 0 };
    const target = under(view, pointer);
    while (view.scale < top) {
      view = zoomAbout(view, pointer, wheelZoomFactor(notch), { minScale: 1, maxScale: top }, box(760, 480));
      expect(under(view, pointer).x).toBeCloseTo(target.x, 6);
      expect(under(view, pointer).y).toBeCloseTo(target.y, 6);
    }
    expect(view.scale).toBe(top);
  });

  it("never opens a gap at an edge the drawing could cover", () => {
    const zoomed: ZoomView = { scale: 4, x: -600, y: -400 };
    const out = zoomAbout(zoomed, { x: 10, y: 10 }, 1 / 3, { minScale: 1, maxScale: 100 }, box(760, 480));
    expect(out.scale).toBeCloseTo(4 / 3, 12);
    expect(out.x).toBeLessThanOrEqual(0);
    expect(out.x + 760 * out.scale).toBeGreaterThanOrEqual(760);
    expect(out.y).toBeLessThanOrEqual(0);
    expect(out.y + 480 * out.scale).toBeGreaterThanOrEqual(480);

    const rest = zoomAbout(zoomed, { x: 10, y: 10 }, 1 / 100, { minScale: 1, maxScale: 100 }, box(760, 480));
    expect(rest).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("keeps a drawing smaller than its box inside the box", () => {
    const out = zoomAbout({ scale: 1, x: 0, y: 0 }, { x: 0, y: 0 }, 1 / 4, { minScale: 0.1, maxScale: 50 }, box(880, 420));
    expect(out.scale).toBeCloseTo(0.25, 12);
    expect(out.x).toBeGreaterThanOrEqual(0);
    expect(out.x + 880 * out.scale).toBeLessThanOrEqual(880);
  });
});

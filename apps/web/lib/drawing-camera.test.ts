import { describe, expect, it } from "vitest";

import { CSS_SCALE_CAP, aimDrawing, pinAt, type DrawingAim, type ViewBox } from "./drawing-camera";
import { deepestScale, type ZoomView } from "./preview-zoom";

/**
 * The three boxes the owner reads, measured at 1440: a JobMaker single window
 * and its piece2 overview, both built at the drawing's own ratio, and the
 * exposure-layer dialog, which letterboxes a 21 by 11.8 mm layout in a flat
 * 420px box. Drawing units are millimetres in the first two and micrometres in
 * the third, as the figures draw them.
 */
const FIGURES = [
  {
    name: "a single window",
    box: { width: 882.58, height: 479.98 },
    rest: { x: 0, y: 0, width: 57, height: 30.998 },
  },
  {
    name: "the overview",
    box: { width: 760, height: 480 },
    rest: { x: -2, y: -1.5, width: 114, height: 72 },
  },
  {
    name: "the layer dialog",
    box: { width: 880, height: 420 },
    rest: { x: -10500, y: -5905, width: 21000, height: 11810 },
  },
] as const;

const UM_PER_UNIT = {
  "a single window": 1000,
  "the overview": 1000,
  "the layer dialog": 1,
} as const;

function fit(box: { width: number; height: number }, rest: ViewBox) {
  const k = Math.min(box.width / rest.width, box.height / rest.height);
  return { k, padX: (box.width - rest.width * k) / 2, padY: (box.height - rest.height * k) / 2 };
}

/** Where the library's own state puts drawing point `u`, in box pixels. */
function wanted(
  view: ZoomView,
  box: { width: number; height: number },
  rest: ViewBox,
  u: { x: number; y: number },
) {
  const { k, padX, padY } = fit(box, rest);
  return {
    x: view.x + view.scale * (padX + (u.x - rest.x) * k),
    y: view.y + view.scale * (padY + (u.y - rest.y) * k),
  };
}

/**
 * Where the browser paints `u` under an aim, with every number the aim writes
 * first rounded to float32, which is what Blink keeps for a CSS length, an SVG
 * number and a viewBox. Composition is then in double, as the property trees do.
 */
function painted(
  aim: DrawingAim,
  box: { width: number; height: number },
  u: { x: number; y: number },
) {
  const f = Math.fround;
  const viewBox = {
    x: f(aim.viewBox.x),
    y: f(aim.viewBox.y),
    width: f(aim.viewBox.width),
    height: f(aim.viewBox.height),
  };
  const { k, padX, padY } = fit(box, viewBox);
  const ux = u.x - f(aim.origin.x);
  const uy = u.y - f(aim.origin.y);
  return {
    x: f(aim.x) + f(aim.scale) * (padX + (ux - viewBox.x) * k),
    y: f(aim.y) + f(aim.scale) * (padY + (uy - viewBox.y) * k),
  };
}

function restUmPerPx(figure: (typeof FIGURES)[number]) {
  const { k } = fit(figure.box, figure.rest);
  return UM_PER_UNIT[figure.name] / k;
}

/** The view that puts drawing point `u` at the middle of the box at `scale`. */
function lookingAt(
  figure: (typeof FIGURES)[number],
  scale: number,
  u: { x: number; y: number },
): ZoomView {
  const at = wanted({ scale, x: 0, y: 0 }, figure.box, figure.rest, u);
  return { scale, x: figure.box.width / 2 - at.x, y: figure.box.height / 2 - at.y };
}

describe("where a zoomed layout drawing is painted", () => {
  it("is exactly where the library puts its content, up to the cap", () => {
    for (const figure of FIGURES) {
      for (const scale of [1, 1.5, 50, CSS_SCALE_CAP]) {
        const view = lookingAt(figure, scale, { x: figure.rest.x + 3, y: figure.rest.y + 2 });
        const aim = aimDrawing(view, figure.box, figure.rest, null);
        expect({ x: aim.x, y: aim.y, scale: aim.scale }).toEqual(view);
        expect(aim.viewBox).toEqual(figure.rest);
        expect(aim.origin).toEqual({ x: 0, y: 0 });
      }
    }
  });

  // A twentieth of a pixel, and not finer, because the element's translate at
  // the cap runs to half a million pixels, where a float32 steps by 0.03. The
  // library's own transform has that step at the cap too; over 400 views per
  // figure the worst seen here was 0.041.
  it("puts every point in view where the library's state says, to a twentieth of a pixel, down to the ceiling", () => {
    for (const figure of FIGURES) {
      const top = deepestScale(restUmPerPx(figure));
      // The far corner of the drawing is where the coordinates are largest.
      const corner = {
        x: figure.rest.x + figure.rest.width * 0.97,
        y: figure.rest.y + figure.rest.height * 0.96,
      };
      for (const scale of [CSS_SCALE_CAP * 1.01, 1000, 10000, top]) {
        const view = lookingAt(figure, scale, corner);
        const aim = aimDrawing(view, figure.box, figure.rest, null);
        const span = figure.box.width / (scale * fit(figure.box, figure.rest).k);
        for (const [dx, dy] of [
          [0, 0],
          [-0.45, -0.4],
          [0.45, 0.4],
        ]) {
          const u = { x: corner.x + dx * span, y: corner.y + dy * span };
          const want = wanted(view, figure.box, figure.rest, u);
          const got = painted(aim, figure.box, u);
          expect(Math.abs(got.x - want.x)).toBeLessThan(0.05);
          expect(Math.abs(got.y - want.y)).toBeLessThan(0.05);
        }
      }
    }
  });

  it("never scales the drawing's element past the cap, so its painted box stays a few hundred thousand pixels", () => {
    for (const figure of FIGURES) {
      const top = deepestScale(restUmPerPx(figure));
      const aim = aimDrawing(
        lookingAt(figure, top, { x: figure.rest.x + 1, y: figure.rest.y + 1 }),
        figure.box,
        figure.rest,
        null,
      );
      expect(aim.scale).toBe(CSS_SCALE_CAP);
      expect(Math.abs(aim.x)).toBeLessThanOrEqual(CSS_SCALE_CAP * figure.box.width);
      expect(Math.abs(aim.y)).toBeLessThanOrEqual(CSS_SCALE_CAP * figure.box.height);
    }
  });

  it("covers the whole box with the element it paints into", () => {
    for (const figure of FIGURES) {
      const aim = aimDrawing(
        lookingAt(figure, 5000, { x: figure.rest.x, y: figure.rest.y }),
        figure.box,
        figure.rest,
        null,
      );
      expect(aim.x).toBeLessThanOrEqual(0);
      expect(aim.x + aim.scale * figure.box.width).toBeGreaterThanOrEqual(figure.box.width);
      expect(aim.y).toBeLessThanOrEqual(0);
      expect(aim.y + aim.scale * figure.box.height).toBeGreaterThanOrEqual(figure.box.height);
    }
  });

  it("moves the element and keeps its picture when a reader drags past the cap", () => {
    const figure = FIGURES[0];
    const view = lookingAt(figure, 20000, { x: 28, y: 15 });
    const first = aimDrawing(view, figure.box, figure.rest, null);
    const dragged = aimDrawing(
      { ...view, x: view.x + 37, y: view.y - 12 },
      figure.box,
      figure.rest,
      first,
    );
    expect(dragged.viewBox).toBe(first.viewBox);
    expect(dragged.origin).toBe(first.origin);
    expect(dragged.x - first.x).toBeCloseTo(37, 6);
    expect(dragged.y - first.y).toBeCloseTo(-12, 6);
  });

  it("re-aims when the zoom changes", () => {
    const figure = FIGURES[0];
    const view = lookingAt(figure, 20000, { x: 28, y: 15 });
    const first = aimDrawing(view, figure.box, figure.rest, null);
    const zoomed = aimDrawing({ ...view, scale: view.scale * 1.5 }, figure.box, figure.rest, first);
    expect(zoomed.viewBox.width).toBeCloseTo(first.viewBox.width / 1.5, 12);
  });

  it("re-aims before a long drag carries the box off the element's edge", () => {
    const figure = FIGURES[0];
    const view = lookingAt(figure, 20000, { x: 28, y: 15 });
    const first = aimDrawing(view, figure.box, figure.rest, null);
    const far = { ...view, x: view.x + CSS_SCALE_CAP * figure.box.width };
    const moved = aimDrawing(far, figure.box, figure.rest, first);
    expect(moved.viewBox).not.toBe(first.viewBox);
    expect(moved.x).toBeLessThanOrEqual(0);
    expect(moved.x + moved.scale * figure.box.width).toBeGreaterThanOrEqual(figure.box.width);
    const u = { x: 28, y: 15 };
    const want = wanted(far, figure.box, figure.rest, u);
    expect(painted(moved, figure.box, u).x).toBeCloseTo(want.x, 1);
  });

  it("re-aims when the box is resized under it", () => {
    const figure = FIGURES[0];
    const view = lookingAt(figure, 20000, { x: 28, y: 15 });
    const first = aimDrawing(view, figure.box, figure.rest, null);
    const box = { width: 600, height: 326.4 };
    const resized = aimDrawing(view, box, figure.rest, first);
    // The library keeps its numbers through a resize, so what is in view now is
    // whatever sits under the resized box's middle.
    const { k, padX, padY } = fit(box, figure.rest);
    const u = {
      x: figure.rest.x + ((box.width / 2 - view.x) / view.scale - padX) / k,
      y: figure.rest.y + ((box.height / 2 - view.y) / view.scale - padY) / k,
    };
    const want = wanted(view, box, figure.rest, u);
    const got = painted(resized, box, u);
    expect(Math.abs(got.x - want.x)).toBeLessThan(0.01);
    expect(Math.abs(got.y - want.y)).toBeLessThan(0.01);
  });

  it("puts a pinned mark on the pixel where the drawing paints its point, from rest to the ceiling", () => {
    for (const figure of FIGURES) {
      const top = deepestScale(restUmPerPx(figure));
      const corner = {
        x: figure.rest.x + figure.rest.width * 0.31,
        y: figure.rest.y + figure.rest.height * 0.27,
      };
      for (const scale of [1, 37, CSS_SCALE_CAP, CSS_SCALE_CAP * 1.01, 10000, top]) {
        const view = lookingAt(figure, scale, corner);
        const aim = aimDrawing(view, figure.box, figure.rest, null);
        const span = figure.box.width / (scale * fit(figure.box, figure.rest).k);
        for (const [dx, dy] of [
          [0, 0],
          [-0.4, 0.3],
        ]) {
          const u = { x: corner.x + dx * span, y: corner.y + dy * span };
          const pin = pinAt(view, figure.box, figure.rest, u);
          const got = painted(aim, figure.box, u);
          expect(Math.abs(pin.x - got.x)).toBeLessThan(0.05);
          expect(Math.abs(pin.y - got.y)).toBeLessThan(0.05);
          expect(pin.k).toBeCloseTo(fit(figure.box, figure.rest).k, 12);
        }
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { extentMillimetres, extentRatio, patternBox, patternRegion, previewBox, regionCorners } from "./layout-extent";

const box = (xmin: number, ymin: number, xmax: number, ymax: number) => ({ xmin, ymin, xmax, ymax });
const on = (layer: number, datatype: number, bbox: ReturnType<typeof box>) => ({ layer, datatype, area_um2: 1, bbox });

/**
 * U+00A0 throughout the extent, which D204 put there: the two figures and the
 * `mm` that governs both are one fact and no part of it may end a line.
 */
const NB = "\u00a0";

describe("a layout's extent", () => {
  it("reads the four micrometre columns out in millimetres", () => {
    expect(extentMillimetres(box(-7400, -1987.5, 7400, 1987.5))).toBe(`14.800${NB}×${NB}3.975${NB}mm`);
  });

  it("measures from the box rather than from its distance to the origin", () => {
    expect(extentMillimetres(box(1000, 2000, 3000, 7000))).toBe(`2.000${NB}×${NB}5.000${NB}mm`);
  });
});

describe("a layout's shape", () => {
  it("is the ratio the preview has to be drawn at to be the layout", () => {
    expect(extentRatio(box(-7400, -1987.5, 7400, 1987.5))).toBeCloseTo(3.723, 3);
    expect(extentRatio(box(-2200, -7353.75, 2200, 7353.75))).toBeCloseTo(0.299, 3);
  });

  it("is 1 for a square layout, which is the one case the analyzer already drew right", () => {
    expect(extentRatio(box(0, 0, 40000, 40000))).toBe(1);
  });

  it("is null for a layout with no extent, so the stylesheet draws its own fallback", () => {
    expect(extentRatio(box(0, 0, 0, 0))).toBeNull();
    expect(extentRatio(box(0, 0, 14800, 0))).toBeNull();
  });
});

describe("the box a layout's thumbnail is framed on", () => {
  const pattern = box(-635, -500, 635, 500);

  it("reaches out to the marks, which the thumbnail draws", () => {
    const layout = { bbox: box(-900, -500, 900, 500), layers: [on(1, 0, pattern), on(99, 0, box(-900, -10, 900, 10))] };
    expect(previewBox(layout)).toEqual(box(-900, -500, 900, 500));
    expect(extentRatio(previewBox(layout))).toBeCloseTo(1.8, 3);
  });

  it("is the pattern's when a field block is larger than it", () => {
    const layout = { bbox: box(-635, -1000, 635, 1000), layers: [on(1, 0, pattern), on(100, 0, box(-500, -1000, 500, 1000))] };
    expect(previewBox(layout)).toEqual(pattern);
  });

  it("leaves the field blocks out on every datatype, as the analyzer does", () => {
    const layout = { bbox: box(-635, -1000, 635, 1000), layers: [on(1, 0, pattern), on(100, 1, box(-500, -1000, 500, 1000))] };
    expect(previewBox(layout)).toEqual(pattern);
  });

  it("is the whole layout's when only the field blocks carry anything", () => {
    const whole = box(-500, -1000, 500, 1000);
    const layout = { bbox: whole, layers: [on(100, 0, whole)] };
    expect(previewBox(layout)).toEqual(whole);
  });
});

describe("the box a layout's pattern size is read off", () => {
  const pattern = box(-635, -500, 635, 500);

  it("is the pattern's when a marker strip reaches wider than it", () => {
    const layout = { bbox: box(-900, -500, 900, 500), layers: [on(1, 0, pattern), on(99, 0, box(-900, -10, 900, 10))] };
    expect(patternBox(layout)).toEqual(pattern);
  });

  it("leaves the marks and the field blocks out on every datatype", () => {
    const layout = {
      bbox: box(-900, -1000, 900, 1000),
      layers: [on(1, 0, pattern), on(99, 1, box(-900, -10, 900, 10)), on(100, 2, box(-500, -1000, 500, 1000))],
    };
    expect(patternBox(layout)).toEqual(pattern);
  });

  it("is the union of every pattern layer", () => {
    const layout = {
      bbox: box(-900, -500, 900, 700),
      layers: [on(1, 0, pattern), on(2, 0, box(0, 0, 300, 700)), on(99, 0, box(-900, -10, 900, 10))],
    };
    expect(patternBox(layout)).toEqual(box(-635, -500, 635, 700));
  });

  it("is the whole layout's when only template layers carry anything", () => {
    const whole = box(-900, -1000, 900, 1000);
    const layout = { bbox: whole, layers: [on(99, 0, box(-900, -10, 900, 10)), on(100, 0, box(-500, -1000, 500, 1000))] };
    expect(patternBox(layout)).toEqual(whole);
  });
});

describe("the pattern region a designer copies into JobMaker", () => {
  const region = (layers: ReturnType<typeof on>[], bbox = box(0, 0, 0, 0)) => regionCorners(patternRegion({ bbox, layers }));

  it("snaps the box outward to the 1000 µm grid", () => {
    expect(region([on(1, 0, box(-4000, -3801, 4000, 3801))])).toBe("(-4000, -4000) ~ (4000, 4000)");
    expect(region([on(1, 0, box(120.5, 1999, 2001, 2999.9))])).toBe("(0, 1000) ~ (3000, 3000)");
  });

  it("keeps a corner that sits exactly on the grid where it is", () => {
    expect(region([on(1, 0, box(-7000, -7000, 7000, 7000))])).toBe("(-7000, -7000) ~ (7000, 7000)");
  });

  it("reads a corner through float noise as the nanometre it is", () => {
    expect(region([on(1, 0, box(-4000.0000000001, -0.0000000001, 4000.0000000001, 1999.9999999999))])).toBe(
      "(-4000, 0) ~ (4000, 2000)",
    );
  });

  it("moves a corner one nanometre past the grid into the next cell", () => {
    expect(region([on(1, 0, box(-4000.001, -1000, 4000.001, 1000))])).toBe("(-5000, -1000) ~ (5000, 1000)");
  });

  it("prints a corner at zero as 0 and never -0", () => {
    expect(region([on(1, 0, box(-0.4, -0.4, -0.2, -0.2))])).toBe("(-1000, -1000) ~ (0, 0)");
    expect(region([on(1, 0, box(0, 0, 0, 0))])).toBe("(0, 0) ~ (0, 0)");
  });

  it("includes the align marks and leaves the field blocks out", () => {
    expect(
      region([on(1, 0, box(-635, -500, 635, 500)), on(99, 0, box(-6200, -10, 6200, 10)), on(100, 0, box(-8000, -8000, 8000, 8000))]),
    ).toBe("(-7000, -1000) ~ (7000, 1000)");
  });

  it("is the whole layout's box, snapped, when only the field blocks are listed", () => {
    expect(region([on(100, 0, box(-7500, -7500, 7500, 7500))], box(-7500, -7500, 7500, 7500))).toBe(
      "(-8000, -8000) ~ (8000, 8000)",
    );
  });

  it("is the whole layout's box, snapped, when no layer is listed at all", () => {
    expect(region([], box(-10, -10, 10, 10))).toBe("(-1000, -1000) ~ (1000, 1000)");
  });
});

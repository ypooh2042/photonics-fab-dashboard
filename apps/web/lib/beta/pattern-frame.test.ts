import { describe, expect, it } from "vitest";
import { exposedBox, patternFrame, regionShortfalls } from "./pattern-frame";

/**
 * `불러올 패턴 영역을 지정할 수 있도록 해줘. 레이아웃 상 좌표 기준으로 불러오는
 * 건데, 왼쪽 아래 꼭짓점 좌표랑 오른쪽 위 꼭짓점 좌표 지정해서 불러오는거야. 근데
 * 반드시 내가 지정한 레이어의 패턴들을 포함할 수 있는 영역이어야 하고, 이 영역의
 * 크기가 곧 배치하는 패턴의 크기야.`
 *
 * The figures are written out rather than read off the module, so a case fails
 * when the box is computed from the wrong layers and not only when it is computed
 * differently.
 */

/** One measured layer, as the analyzer stores it in `layouts.layers_json`. */
function layer(
  id: readonly [number, number],
  xmin: number,
  ymin: number,
  xmax: number,
  ymax: number,
) {
  return { layer: id[0], datatype: id[1], area_um2: 1, bbox: { xmin, ymin, xmax, ymax } };
}

const PATTERN_ONE = layer([1, 0], -100, -50, 300, 150);
const PATTERN_TWO = layer([2, 0], 500, 400, 700, 600);
const MARKER = layer([99, 0], -2_000, -2_000, 2_000, 2_000);
const FIELD_BLOCK = layer([100, 0], -5_000, -5_000, 5_000, 5_000);
const LAYERS = [PATTERN_ONE, PATTERN_TWO, MARKER, FIELD_BLOCK];

describe("the box a pattern's chosen layers need", () => {
  it("is the one chosen layer's own box", () => {
    expect(exposedBox(LAYERS, [{ layer: 1, datatype: 0 }])).toEqual({
      xminUm: -100,
      yminUm: -50,
      xmaxUm: 300,
      ymaxUm: 150,
    });
  });

  it("is the union of every chosen layer", () => {
    expect(
      exposedBox(LAYERS, [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ]),
    ).toEqual({ xminUm: -100, yminUm: -50, xmaxUm: 700, ymaxUm: 600 });
  });

  /* Nothing ticked is every pattern layer, and the template's marker and field
     block are not pattern layers: the layers the preview draws are the
     layers the box holds. */
  it("is the pattern layers alone when the pick names none", () => {
    expect(exposedBox(LAYERS, null)).toEqual({ xminUm: -100, yminUm: -50, xmaxUm: 700, ymaxUm: 600 });
  });

  it("takes in the marker layer once the pick names it", () => {
    expect(
      exposedBox(LAYERS, [
        { layer: 1, datatype: 0 },
        { layer: 99, datatype: 0 },
      ]),
    ).toEqual({ xminUm: -2_000, yminUm: -2_000, xmaxUm: 2_000, ymaxUm: 2_000 });
  });

  it("is nothing when no chosen layer has been measured", () => {
    expect(exposedBox(LAYERS, [{ layer: 7, datatype: 0 }])).toBeNull();
    expect(exposedBox([], null)).toBeNull();
  });

  /* The analyzer multiplies database units by a float, so a stored edge can
     carry noise past the nanometre that a box typed back from the screen can
     never match. */
  it("lands on the nanometre", () => {
    expect(exposedBox([layer([1, 0], 0.1 + 0.2, 0, 12.345000000000001, 1)], null)).toEqual({
      xminUm: 0.3,
      yminUm: 0,
      xmaxUm: 12.345,
      ymaxUm: 1,
    });
  });
});

describe("a pattern's frame", () => {
  /* A pick saved before the region existed has none, and it is the chosen
     layers' own box. */
  it("is the chosen layers' box when the pick names no region", () => {
    expect(
      patternFrame({ layoutLayers: LAYERS, exposedLayers: [{ layer: 1, datatype: 0 }], region: null }),
    ).toEqual({
      region: { xminUm: -100, yminUm: -50, xmaxUm: 300, ymaxUm: 150 },
      centreXUm: 100,
      centreYUm: 50,
      widthUm: 400,
      heightUm: 200,
    });
  });

  /* `이 영역의 크기가 곧 배치하는 패턴의 크기야.` A region larger on one side
     moves the centre with it, which is what shifts the shapes inside the
     footprint. */
  it("is the region the pick names, its size and its centre", () => {
    expect(
      patternFrame({
        layoutLayers: LAYERS,
        exposedLayers: [{ layer: 1, datatype: 0 }],
        region: { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 },
      }),
    ).toEqual({
      region: { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 },
      centreXUm: 0,
      centreYUm: 250,
      widthUm: 600,
      heightUm: 600,
    });
  });

  it("is nothing for a pattern with no layout and no region", () => {
    expect(patternFrame({ layoutLayers: [], exposedLayers: null, region: null })).toBeNull();
  });

  it("is nothing for a box of no area", () => {
    expect(
      patternFrame({ layoutLayers: [layer([1, 0], 0, 0, 10, 0)], exposedLayers: null, region: null }),
    ).toBeNull();
  });
});

describe("whether a region holds the chosen layers", () => {
  const needed = { xminUm: -100, yminUm: -50, xmaxUm: 300, ymaxUm: 150 };

  it("holds them on an exact fit", () => {
    expect(regionShortfalls(needed, needed)).toEqual([]);
  });

  it("holds them with room on every side", () => {
    expect(regionShortfalls({ xminUm: -200, yminUm: -60, xmaxUm: 301, ymaxUm: 1_000 }, needed)).toEqual([]);
  });

  it("names the left edge and by how much", () => {
    expect(regionShortfalls({ ...needed, xminUm: -90 }, needed)).toEqual([{ edge: "left", shortUm: 10 }]);
  });

  it("names the right edge and by how much", () => {
    expect(regionShortfalls({ ...needed, xmaxUm: 299.5 }, needed)).toEqual([{ edge: "right", shortUm: 0.5 }]);
  });

  it("names the bottom edge and by how much", () => {
    expect(regionShortfalls({ ...needed, yminUm: 0 }, needed)).toEqual([{ edge: "bottom", shortUm: 50 }]);
  });

  it("names the top edge and by how much", () => {
    expect(regionShortfalls({ ...needed, ymaxUm: 150 - 0.1 }, needed)).toEqual([{ edge: "top", shortUm: 0.1 }]);
  });

  it("names every short edge at once", () => {
    expect(regionShortfalls({ xminUm: 0, yminUm: -50, xmaxUm: 300, ymaxUm: 100 }, needed)).toEqual([
      { edge: "left", shortUm: 100 },
      { edge: "top", shortUm: 50 },
    ]);
  });

  it("holds a pattern that writes nothing", () => {
    expect(regionShortfalls(needed, null)).toEqual([]);
  });
});

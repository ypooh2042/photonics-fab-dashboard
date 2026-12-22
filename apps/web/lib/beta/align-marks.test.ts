import { describe, expect, it } from "vitest";
import {
  MARK_LAYER,
  freshMarksDraft,
  markPolygons,
  markTemplate,
  marksExtent,
  marksVerdict,
  placedMarks,
  polygonsPath,
  type MarksDraft,
  type Polygon,
} from "./align-marks";

/**
 * 정렬 마크 추가: the geometry a designer's marks are drawn with, and what the
 * dialog's boxes may hold.
 *
 * THE EXPECTED POLYGONS ARE WRITTEN OUT, NOT COMPUTED. They are the lab's own
 * mark as klayout reads it off the template file the site used to hand every
 * designer: one 12-point cross and 676 L brackets at (-9000, 6000), which is
 * the mark a generator at 3000 / 5 with brackets has to reproduce exactly.
 * That file is not in this repository, so its geometry is here as numbers.
 */

/** A polygon read the way GDS reads one: no start vertex and no winding. */
function canonical(polygon: Polygon): string {
  const points = polygon.map(([x, y]) => `${x},${y}`);
  const variants = [points, [...points].reverse()].flatMap((ring) =>
    ring.map((_, start) => [...ring.slice(start), ...ring.slice(0, start)].join(" ")),
  );
  return variants.sort()[0];
}

function canonicalSet(polygons: readonly Polygon[]): string[] {
  return polygons.map(canonical).sort();
}

function centreOf(polygon: Polygon): [number, number] {
  const xs = polygon.map(([x]) => x);
  const ys = polygon.map(([, y]) => y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

const LAB_CROSS: Polygon = [
  [-2.5, -1500],
  [-2.5, -2.5],
  [-1500, -2.5],
  [-1500, 2.5],
  [-2.5, 2.5],
  [-2.5, 1500],
  [2.5, 1500],
  [2.5, 2.5],
  [1500, 2.5],
  [1500, -2.5],
  [2.5, -2.5],
  [2.5, -1500],
];

const LAB_SHAPE = { crossSizeUm: 3000, crossWidthUm: 5, brackets: true } as const;

describe("one mark at the lab's own size", () => {
  const template = markTemplate(LAB_SHAPE);

  it("is one 12-point cross and 676 brackets, 677 polygons as the template file draws it", () => {
    expect(template).toHaveLength(677);
    expect(canonicalSet(template)).toContain(canonical(LAB_CROSS));
    expect(template.filter((polygon) => polygon.length === 12)).toHaveLength(1);
    expect(template.filter((polygon) => polygon.length === 6)).toHaveLength(676);
  });

  it("draws the quadrant I and quadrant III brackets the template file draws, corner towards the centre", () => {
    const drawn = canonicalSet(template);

    expect(drawn).toContain(
      canonical([
        [202.5, 202.5],
        [202.5, 222.5],
        [207.5, 222.5],
        [207.5, 207.5],
        [222.5, 207.5],
        [222.5, 202.5],
      ]),
    );
    expect(drawn).toContain(
      canonical([
        [-1407.5, -1422.5],
        [-1407.5, -1407.5],
        [-1422.5, -1407.5],
        [-1422.5, -1402.5],
        [-1402.5, -1402.5],
        [-1402.5, -1422.5],
      ]),
    );
  });

  it("sits its brackets on the 100 µm grid at ±212.5 … ±1412.5 on both axes, all four quadrants filled", () => {
    const offsets = Array.from({ length: 13 }, (_, k) => 212.5 + 100 * k);
    const expected = offsets
      .flatMap((x) => offsets.map((y) => [x, y]))
      .flatMap(([x, y]) => [
        [x, y],
        [-x, y],
        [-x, -y],
        [x, -y],
      ])
      .map(([x, y]) => `${x},${y}`)
      .sort();
    const centres = template
      .filter((polygon) => polygon.length === 6)
      .map((polygon) => centreOf(polygon).join(","))
      .sort();

    expect(centres).toEqual(expected);
  });

  it("is the same mark wherever it is placed, shifted to its centre", () => {
    const placed = markPolygons({ ...LAB_SHAPE, centres: [{ xUm: -9000, yUm: 6000 }], clearExisting: true });

    expect(canonicalSet(placed)).toContain(
      canonical(LAB_CROSS.map(([x, y]) => [x - 9000, y + 6000] as const)),
    );
    expect(canonicalSet(placed)).toContain(
      canonical([
        [-8797.5, 6202.5],
        [-8797.5, 6222.5],
        [-8792.5, 6222.5],
        [-8792.5, 6207.5],
        [-8777.5, 6207.5],
        [-8777.5, 6202.5],
      ]),
    );
    expect(placed).toHaveLength(677);
  });
});

describe("the brackets follow the cross", () => {
  it("draws 3 per axis per quadrant at the 1000 µm floor, 36 in all", () => {
    const template = markTemplate({ crossSizeUm: 1000, crossWidthUm: 5, brackets: true });

    expect(template.filter((polygon) => polygon.length === 6)).toHaveLength(36);
  });

  it("draws a bracket only while its outer edge stays inside the cross's own extent", () => {
    // The 13th ring is centred at 1412.5 and its outer edge is 1422.5, so it is
    // drawn from a 2845 µm cross up and not below.
    const count = (crossSizeUm: number) =>
      markTemplate({ crossSizeUm, crossWidthUm: 5, brackets: true }).length - 1;

    expect(count(2845)).toBe(13 * 13 * 4);
    expect(count(2844)).toBe(12 * 12 * 4);
  });

  it("keeps every bracket 200 µm clear of an arm whatever the arm's width", () => {
    const width = 25;
    const brackets = markTemplate({ crossSizeUm: 3000, crossWidthUm: width, brackets: true }).filter(
      (polygon) => polygon.length === 6,
    );
    const clearance = (polygon: Polygon) =>
      Math.min(...polygon.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])) - width / 2;

    expect(Math.min(...brackets.map(clearance))).toBe(200);
    expect(brackets.map(centreOf)).toContainEqual([222.5, 222.5]);
  });

  it("is the cross alone with the brackets off", () => {
    expect(canonicalSet(markTemplate({ ...LAB_SHAPE, brackets: false }))).toEqual([canonical(LAB_CROSS)]);
  });
});

describe("where the marks reach", () => {
  it("is the box holding every cross whole", () => {
    expect(
      marksExtent({ crossSizeUm: 3000, centres: [{ xUm: 0, yUm: 0 }, { xUm: 10000, yUm: -5000 }] }),
    ).toEqual({ xminUm: -1500, yminUm: -6500, xmaxUm: 11500, ymaxUm: 1500 });
  });
});

describe("the drawing's path", () => {
  it("closes each polygon and flips y, which is the analyzer's own svg_y = -y", () => {
    expect(
      polygonsPath([
        [
          [0, 0],
          [1, 0],
          [1, 2],
        ],
        [
          [-3, -4],
          [-3, 5],
          [6, 5],
        ],
      ]),
    ).toBe("M0 0L1 0L1 -2ZM-3 4L-3 -5L6 -5Z");
  });
});

describe("the layer the marks go on", () => {
  it("is the requirement set's own align-marker layer", () => {
    expect(MARK_LAYER).toEqual({ layer: 99, datatype: 0 });
  });
});

function typed(change: Partial<Omit<MarksDraft, "rows">> & { rows?: Partial<MarksDraft["rows"]> }): MarksDraft {
  const fresh = freshMarksDraft();
  return { ...fresh, ...change, rows: { ...fresh.rows, ...change.rows } };
}

describe("what the dialog's boxes may hold", () => {
  it("opens on the owner's defaults with no mark placed", () => {
    const fresh = freshMarksDraft();

    expect(fresh.armUm).toBe("1500");
    expect(fresh.crossWidthUm).toBe("5");
    expect(fresh.brackets).toBe(true);
    expect(fresh.clearExisting).toBe(true);
    expect(marksVerdict(fresh)).toEqual({ kind: "too_few" });
  });

  it("takes two filled rows, in letter order, and leaves the empty ones undrawn", () => {
    const verdict = marksVerdict(
      typed({ rows: { R: { x: "9000", y: "-6000" }, P: { x: "-9000", y: "6000" } } }),
    );

    expect(verdict).toEqual({
      kind: "ready",
      marks: {
        centres: [
          { xUm: -9000, yUm: 6000 },
          { xUm: 9000, yUm: -6000 },
        ],
        crossSizeUm: 3000,
        crossWidthUm: 5,
        brackets: true,
        clearExisting: true,
      },
    });
  });

  it("refuses one filled row, which is fewer than two marks", () => {
    expect(marksVerdict(typed({ rows: { Q: { x: "0", y: "0" } } }))).toEqual({ kind: "too_few" });
  });

  it("names a row with only one of its two boxes filled", () => {
    expect(
      marksVerdict(typed({ rows: { P: { x: "0", y: "0" }, Q: { x: "100", y: "" }, R: { x: "5", y: "5" } } })),
    ).toEqual({ kind: "half_row", letter: "Q" });
  });

  it("reads the typed figure as the arm, as JobMaker does, so 1500 is a 3000 µm cross", () => {
    const two = { P: { x: "0", y: "0" }, Q: { x: "20000", y: "0" } };
    const verdict = marksVerdict(typed({ rows: two, armUm: "1500" }));

    const wider = marksVerdict(typed({ rows: two, armUm: "2000" }));

    expect(verdict.kind === "ready" && verdict.marks.crossSizeUm).toBe(3000);
    expect(wider.kind === "ready" && wider.marks.crossSizeUm).toBe(4000);
  });

  it("holds the arm to 500 at least and to 5000 at most", () => {
    const two = { P: { x: "0", y: "0" }, Q: { x: "20000", y: "0" } };

    expect(marksVerdict(typed({ rows: two, armUm: "499" })).kind).toBe("arm");
    expect(marksVerdict(typed({ rows: two, armUm: "500" })).kind).toBe("ready");
    expect(marksVerdict(typed({ rows: two, armUm: "5000" })).kind).toBe("ready");
    expect(marksVerdict(typed({ rows: two, armUm: "5001" })).kind).toBe("arm");
    expect(marksVerdict(typed({ rows: two, armUm: "" })).kind).toBe("arm");
  });

  it("holds the line width to 5 at least and under the cross's full extent", () => {
    const two = { P: { x: "0", y: "0" }, Q: { x: "20000", y: "0" } };

    expect(marksVerdict(typed({ rows: two, crossWidthUm: "4.9" })).kind).toBe("cross_width");
    expect(marksVerdict(typed({ rows: two, crossWidthUm: "5" })).kind).toBe("ready");
    expect(marksVerdict(typed({ rows: two, armUm: "500", crossWidthUm: "999.5" })).kind).toBe("ready");
    expect(marksVerdict(typed({ rows: two, armUm: "500", crossWidthUm: "1000" })).kind).toBe("cross_width");
  });

  it("refuses a centre past the reach of any wafer this lab writes", () => {
    expect(
      marksVerdict(typed({ rows: { P: { x: "0", y: "0" }, Q: { x: "100001", y: "0" } } })).kind,
    ).toBe("far");
  });
});

describe("what the preview draws while the boxes are being filled", () => {
  it("places every whole row and draws a shape only once its two figures are sound", () => {
    const placed = placedMarks(typed({ rows: { P: { x: "1", y: "2" }, S: { x: "3", y: "" } }, armUm: "25000" }));

    expect(placed.centres).toEqual([{ letter: "P", centre: { xUm: 1, yUm: 2 } }]);
    expect(placed.shape).toBeNull();
    expect(placedMarks(typed({ rows: { P: { x: "1", y: "2" } } })).shape).toEqual(LAB_SHAPE);
  });
});

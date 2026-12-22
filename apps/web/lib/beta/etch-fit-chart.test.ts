import { describe, expect, it } from "vitest";
import { typedChoice } from "./choice";
import { etchFitGroupsOf, type FitRecord } from "./etch-fit";
import { etchFitChartOf, HIT_RADIUS, LABEL_LINE, PLOT_HEIGHT, pointsNear, PLOT_WIDTHS, type EtchFitChart } from "./etch-fit-chart";
import { deriveEtch } from "./etch-measurement";

/** Where the graph of one fitted etch rate puts everything, worked out by hand. Every figure is invented. */

interface Spec {
  readonly t: number | null;
  readonly depth: number | null;
  readonly before?: number;
  readonly filmNm?: number;
  readonly choice?: boolean;
}

const FULL_ETCH = { filmNm: 100 } as const;
/** B equals A, so the mask was gone before the time was up. */
const cleared = (t: number, depth: number): Spec => ({ t, depth, before: depth });

function record(spec: Spec): FitRecord {
  const readings = {
    durationS: spec.t,
    beforeStripNm: spec.before ?? null,
    afterStripNm: spec.depth,
    maskStart: { nm: 300, from: "measured" as const },
    filmThickness: spec.filmNm === undefined ? null : { nm: spec.filmNm, from: "substrate" as const },
  };
  return {
    fitChoice: spec.choice ?? null,
    measurement: {
      position: 1,
      context: {
        chipSizeMm: null,
        substrate: null,
        recipe: typedChoice("recipe"),
        etchedFilm: null,
        mask: { kind: "resist", material: typedChoice("resist") },
      },
      readings,
      derivation: deriveEtch(readings),
    },
  };
}

const LABEL = ["100 nm/min", "delay 30 s"];

function chartOf(...specs: readonly Spec[]): EtchFitChart<FitRecord> | null {
  const [group] = etchFitGroupsOf(specs.map(record));
  return etchFitChartOf(group, LABEL);
}

function drawn(...specs: readonly Spec[]) {
  const chart = chartOf(...specs);
  if (chart === null) throw new Error("no graph");
  return chart;
}

/** The line and its label, of a group known to have a fit. */
function fittedOf(chart: EtchFitChart<unknown>) {
  if (chart.fitted === null) throw new Error("nothing fitted");
  return chart.fitted;
}

/** 100 nm/min after 30 s. */
const LINE: readonly Spec[] = [
  { t: 60, depth: 50 },
  { t: 120, depth: 150 },
  { t: 180, depth: 250 },
];

describe("the graph of a fitted etch rate", () => {
  it("runs both axes from 0 to a clean tick past the last point", () => {
    const chart = drawn(...LINE);
    expect(chart.xTicks.map((tick) => tick.value)).toEqual([0, 50, 100, 150, 200]);
    expect(chart.yTicks.map((tick) => tick.value)).toEqual([0, 50, 100, 150, 200, 250]);
    expect(chart.xTicks.map((tick) => tick.at)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(chart.yTicks.map((tick) => Math.round(tick.at))).toEqual([1, 0.8, 0.6, 0.4, 0.2, 0].map((share) => share * PLOT_HEIGHT));
  });

  it("places a point at its time and its depth", () => {
    expect(drawn(...LINE).points.map((point) => [point.x, point.y])).toEqual([
      [0.3, 0.8 * PLOT_HEIGHT],
      [0.6, 0.4 * PLOT_HEIGHT],
      [0.9, 0],
    ]);
  });

  it("starts the line at the dead time, on the time axis, and ends it at the last point of the fit", () => {
    const { from, to } = fittedOf(drawn(...LINE)).line;
    expect(from).toEqual({ x: 0.15, y: PLOT_HEIGHT });
    expect(to.x).toBeCloseTo(0.9);
    expect(to.y).toBeCloseTo(0);
  });

  it("goes through the origin when every record has one time, and ends at the fitted depth and not at a point", () => {
    // 190 and 210 at 2 min: 100 nm/min, so 200 nm at 120 s. Axes 0..150 s and 0..250 nm.
    const { from, to } = fittedOf(drawn({ t: 120, depth: 190 }, { t: 120, depth: 210 })).line;
    expect(from).toEqual({ x: 0, y: PLOT_HEIGHT });
    expect(to.x).toBeCloseTo(0.8);
    expect(to.y).toBeCloseTo(0.2 * PLOT_HEIGHT);
  });

  it("fills the points in the fit, hollows a full etch and a cleared mask, and never runs the line out to them", () => {
    const chart = drawn(...LINE, { t: 300, depth: 320, ...FULL_ETCH }, cleared(240, 260));
    const at = (inFit: boolean) =>
      chart.points
        .filter((point) => point.inFit === inFit)
        .map((point) => point.record.measurement.readings.durationS)
        .sort();
    expect(at(true)).toEqual([120, 180, 60]);
    expect(at(false)).toEqual([240, 300]);
    expect(chart.leftOut).toBe(2);
    expect(chart.xTicks.at(-1)?.value).toBe(300);
    expect(fittedOf(chart).line.to.x).toBeCloseTo(180 / 300);
  });

  it("draws a left-out point under the points of the fit", () => {
    const order = drawn({ t: 120, depth: 90 }, { t: 120, depth: 110, ...FULL_ETCH }, { t: 120, depth: 95 }).points;
    expect(order.map((point) => point.inFit)).toEqual([false, true, true]);
  });

  it("leaves out a record with no time or no depth, which has nowhere to stand", () => {
    const chart = drawn(...LINE, { t: null, depth: 100 }, { t: 100, depth: null, before: 200 });
    expect(chart.points).toHaveLength(3);
    expect(chart.leftOut).toBe(0);
  });

  it("keeps its points and axes with no line when nothing is fitted, so a record can be put back", () => {
    const chart = drawn({ t: 60, depth: 50, choice: false }, { t: 120, depth: 320, ...FULL_ETCH });
    expect(chart.fitted).toBeNull();
    expect(chart.points.map((point) => point.inFit)).toEqual([false, false]);
    expect(chart.xTicks.at(-1)!.value).toBeGreaterThanOrEqual(120);
    expect(chart.yTicks.at(-1)!.value).toBeGreaterThanOrEqual(320);
  });

  it("is not drawn for a group whose every record lacks a time or a depth", () => {
    expect(chartOf({ t: null, depth: 320 }, { t: 120, depth: null, before: 200 })).toBeNull();
  });

  it("fills a full etch a person put in and hollows a record a person took out", () => {
    const chart = drawn(...LINE, { t: 240, depth: 350, ...FULL_ETCH, choice: true }, { t: 200, depth: 90, choice: false });
    const inFit = new Map(chart.points.map((point) => [point.durationS, point.inFit]));
    expect(inFit.get(240)).toBe(true);
    expect(inFit.get(200)).toBe(false);
    expect(fittedOf(chart).line.to.x).toBeCloseTo(240 / chart.xTicks.at(-1)!.value);
  });

  it("still has axes when every depth is 0", () => {
    const chart = drawn({ t: 120, depth: 0 });
    expect(chart.yTicks[0]).toEqual({ value: 0, at: PLOT_HEIGHT });
    expect(chart.yTicks.length).toBeGreaterThan(1);
    expect(chart.points[0].y).toBe(PLOT_HEIGHT);
  });
});

describe("which marks a press reaches", () => {
  const at = (x: number, y: number) => ({ x, y });
  const pressed = at(0.5, 100);

  it("takes every mark whose centre is within the hit radius of the pressed one, itself included", () => {
    const near = at(0.5 + (HIT_RADIUS - 1) / 400, 100);
    const past = at(0.5 + (HIT_RADIUS + 1) / 400, 100);
    const above = at(0.5, 100 - HIT_RADIUS);
    expect(pointsNear([pressed, near, past, above], pressed, { width: 400, height: PLOT_HEIGHT })).toEqual([
      pressed,
      near,
      above,
    ]);
  });

  it("goes by the size the plot is drawn at", () => {
    const other = at(0.54, 100);
    const reached = (width: number) => pointsNear([pressed, other], pressed, { width, height: PLOT_HEIGHT }).length;
    expect(reached(250)).toBe(2);
    expect(reached(420)).toBe(1);
  });
});

/** The label's box at one plot width, at a wider character than 12px digits and Latin draw. */
function labelBox(chart: EtchFitChart<unknown>, lines: readonly string[], plotWidth: number) {
  const width = Math.max(...lines.map((line) => line.length)) * 7;
  const { label } = fittedOf(chart);
  const at = label.x * plotWidth + label.dx;
  const left = label.anchor === "start" ? at : at - width;
  const baseline = label.y + label.dy;
  return { left, right: left + width, top: baseline - 10, bottom: baseline + (lines.length - 1) * LABEL_LINE + 3 };
}

describe("the rate and the delay written beside the line", () => {
  const arrangements: Readonly<Record<string, readonly Spec[]>> = {
    "one time only": [{ t: 120, depth: 190 }, { t: 120, depth: 210 }],
    "one record": [{ t: 100, depth: 200 }],
    "a line to the far corner": [{ t: 100, depth: 80 }, { t: 200, depth: 200 }],
    "a full etch just past the end": [...LINE, { t: 200, depth: 255, ...FULL_ETCH }],
    "left-out points on both sides of the end": [
      ...LINE,
      { t: 200, depth: 250, ...FULL_ETCH },
      { t: 150, depth: 265, ...FULL_ETCH },
    ],
    "a long full etch": [...LINE, { t: 400, depth: 300, ...FULL_ETCH }],
  };

  it.each(Object.entries(arrangements))("covers no point and no line and stays on the drawing: %s", (_name, specs) => {
    const chart = drawn(...specs);
    const { from, to } = fittedOf(chart).line;
    for (const plotWidth of PLOT_WIDTHS) {
      const box = labelBox(chart, LABEL, plotWidth);
      const covered = chart.points.filter(({ x, y }) => {
        const px = x * plotWidth;
        return px > box.left - 4 && px < box.right + 4 && y > box.top - 4 && y < box.bottom + 4;
      });
      expect(covered, `at ${plotWidth}`).toEqual([]);
      expect(box.left, `at ${plotWidth}`).toBeGreaterThanOrEqual(0);
      expect(box.right, `at ${plotWidth}`).toBeLessThanOrEqual(plotWidth + 16);
      expect(box.top, `at ${plotWidth}`).toBeGreaterThanOrEqual(0);
      const crossed = Array.from({ length: 101 }, (_, step) => step / 100).filter((along) => {
        const px = (from.x + (to.x - from.x) * along) * plotWidth;
        const y = from.y + (to.y - from.y) * along;
        return px > box.left && px < box.right && y > box.top && y < box.bottom;
      });
      expect(crossed, `the line at ${plotWidth}`).toEqual([]);
    }
  });
});

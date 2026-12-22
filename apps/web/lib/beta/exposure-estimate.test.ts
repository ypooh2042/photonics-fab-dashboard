import { describe, expect, it } from "vitest";
import { estimateLayoutExposure } from "./exposure-estimate";
import { reserveExposure } from "./slot-fit";
import { requirementSet } from "./slot-requirements";
import type { LayoutLayer } from "./layout-analysis";

/**
 * THE FIGURES ARE WORKED THROUGH IN THE ASSERTIONS AND NOT TAKEN OFF THE CODE.
 * A unit slip of a power of ten is the one defect this feature could ship that
 * every other gate would pass, and it would cost the lab machine time: the
 * conversion in `estimateExposureTimeFromCharge` is `1e-8` from µm² µC/cm² to
 * µC, and nothing about a wrong exponent looks wrong on a page. So each case
 * below writes the charge, the write time and the overhead out as arithmetic a
 * reader can redo on paper.
 *
 * THE SAME LAYERS THE HARNESS FIXTURE DRAWS, so the number this file asserts and
 * the number a driven dialog shows are about one layout.
 * `.claude/skills/verify-fab-dashboard/fixtures/make-exposure-layer-gds.py`
 * writes 200, 800 and 100 lines of 0.5 µm over squares of 14.8, 14.8 and
 * 16.4 mm, plus four 3 mm marker squares and the template's 15 by 15 mm of
 * 1 mm field blocks.
 */

function layer(id: readonly [number, number], areaUm2: number, extentUm: number): LayoutLayer {
  const half = extentUm / 2;
  return {
    layer: id[0],
    datatype: id[1],
    area_um2: areaUm2,
    bbox: { xmin: -half, ymin: -half, xmax: half, ymax: half },
  };
}

const FINE = layer([1, 0], 1_480_000, 14_800);
const COARSE = layer([2, 0], 5_920_000, 14_800);
const OVERSIZE = layer([3, 0], 820_000, 16_400);
const MARKERS = layer([99, 0], 36_000_000, 21_000);
const FIELD_BLOCKS = layer([100, 0], 225_000_000, 15_000);

const PLAIN = [FINE, COARSE, OVERSIZE, MARKERS];
const MERGED = [...PLAIN, FIELD_BLOCKS];

describe("one layer at one dose", () => {
  const answer = estimateLayoutExposure({
    layers: PLAIN,
    chosen: [{ layer: 1, datatype: 0 }],
    doseUcCm2: 300,
    beamCurrentNa: 5,
  });

  it("prices the charge, not the area", () => {
    // 1,480,000 µm² × 300 µC/cm² × 1e-8 = 4.44 µC, over 5 nA = 0.005 µA,
    // is 888 s of writing. The overhead is 120 s of calibration plus 30 s for
    // the one Job, so the midpoint is 1038 s.
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    expect(answer.reservation.calculatedSeconds).toBeCloseTo(888 + 150, 6);
    // The band is +20% on the write time alone: 888 × 1.2 = 1065.6, plus the
    // same 150 s, and the reservation is the ceiling of that in minutes.
    expect(answer.reservation.maxSeconds).toBeCloseTo(1065.6 + 150, 6);
    expect(answer.reservation.reservedMinutes).toBe(21);
  });

  it("carries the measured figures the designer checks it against", () => {
    if (answer.kind !== "estimated") return;
    expect(answer.reservation.patternAreaUm2).toBe(1_480_000);
    expect(answer.reservation.patternLayerCount).toBe(1);
    expect(answer.reservation.dosesUcCm2).toEqual([300]);
  });
});

/**
 * The pair D130 was written about, read from this side.
 *
 * `ExposureReservation`'s own docblock records two chips off one layout, both
 * reading 7.400 mm² over two layers, that the window priced at 92 and 1442
 * minutes. 92 is this: both layers at 300 µC/cm² into a 5 nA window. The
 * calculator reaching the same figure for the same three inputs is what says it
 * is answering the question a designer is actually about to be charged for.
 */
it("agrees with the 92 minutes the booking gate recorded for these inputs", () => {
  const answer = estimateLayoutExposure({
    layers: PLAIN,
    chosen: [
      { layer: 1, datatype: 0 },
      { layer: 2, datatype: 0 },
    ],
    doseUcCm2: 300,
    beamCurrentNa: 5,
  });
  expect(answer.kind).toBe("estimated");
  if (answer.kind !== "estimated") return;
  // 7,400,000 × 300 × 1e-8 = 22.2 µC over 0.005 µA = 4440 s, overhead
  // 120 + 30 = 150 s, band 4440 × 1.2 + 150 = 5478 s, ceiling 92 minutes.
  expect(answer.reservation.patternAreaUm2).toBe(7_400_000);
  expect(answer.reservation.calculatedSeconds).toBeCloseTo(4590, 6);
  expect(answer.reservation.maxSeconds).toBeCloseTo(5478, 6);
  expect(answer.reservation.reservedMinutes).toBe(92);
});

describe("the layers the template draws", () => {
  it("leaves the markers and the field blocks out of a selection that names none", () => {
    const answer = estimateLayoutExposure({
      layers: MERGED,
      chosen: [],
      doseUcCm2: 300,
      beamCurrentNa: 5,
    });
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    // The three pattern layers and neither of the template's two: 1.480 +
    // 5.920 + 0.820 mm². Counting layer 100/0 would add 225 mm² and multiply
    // the answer by 28.
    expect(answer.reservation.patternAreaUm2).toBe(8_220_000);
    expect(answer.reservation.patternLayerCount).toBe(3);
    // 8,220,000 × 300 × 1e-8 = 24.66 µC over 0.005 µA = 4932 s, overhead
    // 120 + 30 = 150 s, band 4932 × 1.2 + 150 = 6068.4 s, ceiling 102.
    expect(answer.reservation.reservedMinutes).toBe(102);
  });

  it("refuses rather than pricing a selection of nothing but field blocks", () => {
    expect(
      estimateLayoutExposure({
        layers: MERGED,
        chosen: [{ layer: 100, datatype: 0 }],
        doseUcCm2: 300,
        beamCurrentNa: 5,
      }),
    ).toEqual({ kind: "no_exposed_layer" });
  });

  /**
   * THE OTHER TEMPLATE LAYER IS A PRICE NOW AND THIS CASE USED TO NAME BOTH.
   * `99/0 레이어는 마커 레이어인데, 노광 시간에 포함이 될 수도 안 될 수도
   * 있으니까 ... 노광 시간 계산식에도 넣어서 포함 여부도 정할 수 있도록하는거지.` So the
   * figure a designer reads moves when they tick the marker row, which is the
   * whole of what being able to tick it buys them.
   */
  it("prices a ticked marker layer rather than refusing it", () => {
    const answer = estimateLayoutExposure({
      layers: MERGED,
      chosen: [
        { layer: 1, datatype: 0 },
        { layer: 99, datatype: 0 },
      ],
      doseUcCm2: 300,
      beamCurrentNa: 5,
    });
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    // 1.480 mm² of pattern and the markers' 36.000, over two layers.
    expect(answer.reservation.patternAreaUm2).toBe(37_480_000);
    expect(answer.reservation.patternLayerCount).toBe(2);
  });

  it("refuses a selection the file draws nothing on", () => {
    expect(
      estimateLayoutExposure({
        layers: PLAIN,
        chosen: [{ layer: 42, datatype: 7 }],
        doseUcCm2: 300,
        beamCurrentNa: 5,
      }),
    ).toEqual({ kind: "no_exposed_layer" });
  });
});

describe("a dose there is no estimate without", () => {
  it.each([
    ["an empty box", null],
    ["a zero", 0],
    ["a negative", -300],
    ["an unreadable box", Number.NaN],
  ])("%s", (_name, doseUcCm2) => {
    expect(
      estimateLayoutExposure({ layers: PLAIN, chosen: [], doseUcCm2, beamCurrentNa: 5 }),
    ).toEqual({ kind: "dose_missing" });
  });
});

/**
 * THE ARM THE FIRST DRAFT OF THIS FILE DID NOT HAVE, and the one place a wrong
 * answer here is not a wrong number but a wrong kind of thing.
 *
 * Every other bad input makes the estimate large or small. A current of nought
 * makes it `Infinity`, because `estimateExposureTimeFromCharge` divides by it,
 * and `Infinity` survives the ceiling and the `Math.max(1, …)` that follow:
 * `reservedMinutes` comes out `Infinity` and `withUnit` renders it as the string
 * `Infinity`. So the assertion below is on the kind rather than on a figure,
 * because the figure it replaces is the defect.
 *
 * SWEPT OVER THE SAME FOUR SHAPES AS THE DOSE, which is what "symmetric" has to
 * mean here: the two boxes hold the same kind of value, fail on the same four
 * states, and either a reader can learn one rule or there are two.
 */
describe("a beam current there is no estimate without", () => {
  it.each([
    ["an empty box", null],
    ["a zero", 0],
    ["a negative", -5],
    ["an unreadable box", Number.NaN],
  ])("%s", (_name, beamCurrentNa) => {
    expect(
      estimateLayoutExposure({ layers: PLAIN, chosen: [], doseUcCm2: 300, beamCurrentNa }),
    ).toEqual({ kind: "current_missing" });
  });

  it("would have divided by it, and this is the figure the refusal replaces", () => {
    // The guard is the only thing between the page and this, so the arithmetic
    // it refuses is asserted rather than described: `reserveExposure` at nought
    // is what `estimateLayoutExposure` would have returned without the arm.
    const divided = reserveExposure({
      layers: PLAIN,
      set: requirementSet("kanc_ebeam_v1"),
      exposures: [{ doseUcCm2: 300, layers: null }],
      beamCurrentNa: 0,
    });
    expect(divided.reservedMinutes).toBe(Number.POSITIVE_INFINITY);
    expect(String(divided.reservedMinutes)).toBe("Infinity");
  });

  // Asked before the dose, so a dialog whose boxes are both empty names the
  // first one a designer can act on rather than whichever guard ran first by
  // accident.
  it("is asked before the dose when neither is there", () => {
    expect(
      estimateLayoutExposure({ layers: PLAIN, chosen: [], doseUcCm2: null, beamCurrentNa: null }),
    ).toEqual({ kind: "current_missing" });
  });
});

/**
 * THE PIN. Not that the two numbers are equal today, but that there is one
 * number: this asserts the calculator's answer against `reserveExposure`'s own
 * over the same inputs, so a change to the formula, to the overhead, to the PEC
 * band or to the charge conversion moves both or fails here.
 *
 * Swept over the six currents the column runs at, because the current is the one
 * input this surface supplies that the booking path refuses to take from a
 * designer, and a conversion that is wrong only at one current is a conversion
 * nobody would find by looking at one reading.
 */
describe("one formula, read twice", () => {
  const set = requirementSet("kanc_ebeam_v1");
  it.each([0.5, 1, 2, 5, 10, 20])("at %s nA", (beamCurrentNa) => {
    const chosen = [
      { layer: 1, datatype: 0 },
      { layer: 3, datatype: 0 },
    ];
    const answer = estimateLayoutExposure({ layers: MERGED, chosen, doseUcCm2: 1200, beamCurrentNa });
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    expect(answer.reservation).toEqual(
      reserveExposure({
        layers: MERGED,
        set,
        exposures: [{ doseUcCm2: 1200, layers: chosen }],
        beamCurrentNa,
      }),
    );
  });

  it("asks for every pattern layer the way a dose that names no layer does", () => {
    expect(
      estimateLayoutExposure({ layers: MERGED, chosen: [], doseUcCm2: 1200, beamCurrentNa: 20 }),
    ).toEqual({
      kind: "estimated",
      reservation: reserveExposure({
        layers: MERGED,
        set,
        exposures: [{ doseUcCm2: 1200, layers: null }],
        beamCurrentNa: 20,
      }),
    });
  });
});

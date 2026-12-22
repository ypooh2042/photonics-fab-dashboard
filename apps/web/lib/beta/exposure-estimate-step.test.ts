import { describe, expect, it } from "vitest";
import { holdWarnings } from "./bookings";
import { estimateStepExposure } from "./exposure-estimate";
import type { FlowStep } from "./flows";
import type { LayoutLayer } from "./layout-analysis";
import type { Slot } from "./slots";

/**
 * The flow editor's 예상 노광 시간 box against the booking gate, for one e-beam
 * step's own parameters.
 *
 * The figures are the harness fixture's layers, the same ones
 * exposure-estimate.test.ts works through on paper.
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
const LAYERS = [FINE, COARSE, OVERSIZE, MARKERS];

const TWO_DOSES = {
  exposures: [
    { doseUcCm2: 1200, layers: [{ layer: 1, datatype: 0 }] },
    { doseUcCm2: 300, layers: [{ layer: 2, datatype: 0 }] },
  ],
  beamCurrentNa: 5,
};

/**
 * What the booking gate would reserve for this step in a window at `currentNa`.
 *
 * `holdWarnings` is the exported door to bookings.ts's own `priceExposure`: a
 * hold of one minute is always outgrown, and the warning carries the minutes
 * the gate computed. The casts stand in for rows the gate reads two fields of.
 */
function bookingMinutes(plannedParams: Record<string, unknown>, currentNa: number): number {
  const slot = { beamCurrentNa: currentNa, requirementSet: "kanc_ebeam_v1" } as unknown as Slot;
  const step = {
    id: 1,
    stepType: "ebeam_litho",
    commissionId: null,
    plannedParams,
  } as unknown as FlowStep;
  const [warning] = holdWarnings({
    reservedMinutes: 1,
    subject: { kind: "step", stepId: step.id },
    slot,
    steps: [step],
    layers: LAYERS,
  });
  if (warning?.kind !== "hold_outgrown") throw new Error("the booking gate priced nothing");
  return warning.estimatedMinutes;
}

describe("the step's estimate is the booking gate's figure", () => {
  it("gives the same minutes as a booking at the step's own current", () => {
    for (const current of [1, 5, 20]) {
      const params = { ...TWO_DOSES, beamCurrentNa: current };
      expect(estimateStepExposure({ layers: LAYERS, plannedParams: params })?.reservedMinutes).toBe(
        bookingMinutes(params, current),
      );
    }
  });

  it("totals every dose group, with one calibration and one setup per dose", () => {
    // 1,480,000 µm² × 1200 + 5,920,000 µm² × 300 = 3,552,000,000 µm² µC/cm²,
    // × 1e-8 = 35.52 µC, over 0.005 µA = 7104 s of writing. The +20% band is
    // 8524.8 s, plus 120 s of calibration and 30 s for each of the two Jobs,
    // so 8704.8 s, which is 145.08 minutes and reserves 146.
    const reservation = estimateStepExposure({ layers: LAYERS, plannedParams: TWO_DOSES });
    expect(reservation?.maxSeconds).toBeCloseTo(8524.8 + 180, 6);
    expect(reservation?.reservedMinutes).toBe(146);
  });

  it("moves when the current, a dose or a layer moves", () => {
    const base = estimateStepExposure({
      layers: LAYERS,
      plannedParams: TWO_DOSES,
    })?.reservedMinutes;
    const faster = estimateStepExposure({
      layers: LAYERS,
      plannedParams: { ...TWO_DOSES, beamCurrentNa: 20 },
    })?.reservedMinutes;
    const cooler = estimateStepExposure({
      layers: LAYERS,
      plannedParams: {
        ...TWO_DOSES,
        exposures: [
          TWO_DOSES.exposures[0],
          { doseUcCm2: 150, layers: [{ layer: 2, datatype: 0 }] },
        ],
      },
    })?.reservedMinutes;
    const fewer = estimateStepExposure({
      layers: LAYERS,
      plannedParams: { ...TWO_DOSES, exposures: [TWO_DOSES.exposures[0]] },
    })?.reservedMinutes;
    expect(faster).toBeLessThan(base!);
    expect(cooler).toBeLessThan(base!);
    expect(fewer).toBeLessThan(base!);
  });
});

describe("no figure until every input is there", () => {
  it.each([
    ["no layout", [], TWO_DOSES],
    ["no current", LAYERS, { exposures: TWO_DOSES.exposures }],
    ["a zero current", LAYERS, { ...TWO_DOSES, beamCurrentNa: 0 }],
    ["no dose group", LAYERS, { beamCurrentNa: 5 }],
    ["an empty dose list", LAYERS, { exposures: [], beamCurrentNa: 5 }],
    [
      "one group with no dose",
      LAYERS,
      {
        exposures: [TWO_DOSES.exposures[0], { layers: [{ layer: 2, datatype: 0 }] }],
        beamCurrentNa: 5,
      },
    ],
    [
      "only a layer the requirement set does not count",
      LAYERS,
      { exposures: [{ doseUcCm2: 300, layers: [{ layer: 7, datatype: 0 }] }], beamCurrentNa: 5 },
    ],
  ] as const)("%s", (_, layers, plannedParams) => {
    expect(estimateStepExposure({ layers, plannedParams })).toBeNull();
  });
});

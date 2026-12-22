import { describe, expect, it } from "vitest";
import {
  estimateExposureTime,
  estimateExposureTimeFromCharge,
} from "./fcfs.js";

describe("estimateExposureTime", () => {
  it("computes calculated/min/max time from a -10%/+20% dose band, plus default overhead", () => {
    // area 1 cm^2 = 1e8 um^2, dose 240 uC/cm^2, current 2000nA=2uA, 1 layer
    const result = estimateExposureTime({
      areaUm2: 1e8,
      doseUcCm2: 240,
      currentNa: 2000,
      layerCount: 1,
    });
    expect(result.doseUcCm2).toBe(240);
    expect(result.doseMinUcCm2).toBe(216);
    expect(result.doseMaxUcCm2).toBe(288);
    // base write time = area_cm2 * dose / current_uA = 1*240/2=120s, 1*216/2=108s, 1*288/2=144s
    // default overhead = 120s calibration + 30s * 1 layer = 150s
    expect(result.timeCalculatedSeconds).toBeCloseTo(120 + 150);
    expect(result.timeMinSeconds).toBeCloseTo(108 + 150);
    expect(result.timeMaxSeconds).toBeCloseTo(144 + 150);
  });

  it("adds 30s per exposure layer on top of the fixed calibration overhead", () => {
    const oneLayer = estimateExposureTime({ areaUm2: 0, doseUcCm2: 240, currentNa: 2000, layerCount: 1 });
    const threeLayers = estimateExposureTime({ areaUm2: 0, doseUcCm2: 240, currentNa: 2000, layerCount: 3 });
    // area=0 isolates the overhead term entirely
    expect(oneLayer.timeCalculatedSeconds).toBeCloseTo(120 + 30 * 1);
    expect(threeLayers.timeCalculatedSeconds).toBeCloseTo(120 + 30 * 3);
  });

  it("does not scale the fixed overhead by the PEC dose band", () => {
    const result = estimateExposureTime({ areaUm2: 0, doseUcCm2: 240, currentNa: 2000, layerCount: 2 });
    const overhead = 120 + 30 * 2;
    // area=0 -> base write time is 0 for calculated/min/max alike, so all three should equal the overhead exactly
    expect(result.timeCalculatedSeconds).toBeCloseTo(overhead);
    expect(result.timeMinSeconds).toBeCloseTo(overhead);
    expect(result.timeMaxSeconds).toBeCloseTo(overhead);
  });

  it("supports custom calibration/per-layer overhead overrides", () => {
    const result = estimateExposureTime({
      areaUm2: 0,
      doseUcCm2: 240,
      currentNa: 2000,
      layerCount: 2,
      calibrationSeconds: 60,
      perLayerSeconds: 10,
    });
    expect(result.timeCalculatedSeconds).toBeCloseTo(60 + 10 * 2);
  });

  it("prices the dearer dose above the cheaper one at the same area", () => {
    const cheap = estimateExposureTime({ areaUm2: 1e8, doseUcCm2: 200, currentNa: 2000, layerCount: 1 });
    const dear = estimateExposureTime({ areaUm2: 1e8, doseUcCm2: 400, currentNa: 2000, layerCount: 1 });
    expect(dear.timeCalculatedSeconds - cheap.timeCalculatedSeconds).toBeCloseTo(100);
  });

  it("answers the charge form exactly, for the one-dose case the two share", () => {
    const fromArea = estimateExposureTime({ areaUm2: 1e8, doseUcCm2: 240, currentNa: 2000, layerCount: 2 });
    const fromCharge = estimateExposureTimeFromCharge({
      areaDoseUm2UcCm2: 1e8 * 240,
      currentNa: 2000,
      layerCount: 2,
    });
    expect(fromArea.timeCalculatedSeconds).toBe(fromCharge.timeCalculatedSeconds);
    expect(fromArea.timeMinSeconds).toBe(fromCharge.timeMinSeconds);
    expect(fromArea.timeMaxSeconds).toBe(fromCharge.timeMaxSeconds);
  });

  it("prices one dose over a summed area the same as that area in one piece", () => {
    // Two layers of half a cm^2 each at 240 carry the charge of one cm^2 at 240,
    // which is 120s at 2uA. The layer count is the only thing that separates
    // them, at 30s each, which is what the overhead term is for.
    const summed = estimateExposureTime({ areaUm2: 0.5e8 + 0.5e8, doseUcCm2: 240, currentNa: 2000, layerCount: 2 });
    expect(summed.timeCalculatedSeconds).toBeCloseTo(120 + 120 + 30 * 2);
  });
});

describe("estimateExposureTimeFromCharge", () => {
  it("sums two doses over their own areas rather than averaging either", () => {
    // Half a cm^2 at 240 is 120 uC and half a cm^2 at 1200 is 600 uC, so 720 uC
    // over 2 uA is 360 s of writing, plus 120 s of calibration and 30 s for each
    // of the two layers.
    const result = estimateExposureTimeFromCharge({
      areaDoseUm2UcCm2: 0.5e8 * 240 + 0.5e8 * 1200,
      currentNa: 2000,
      layerCount: 2,
    });
    expect(result.timeCalculatedSeconds).toBeCloseTo(360 + 120 + 30 * 2);
    // The whole area at the cheaper dose is 60 s of writing, so the two-dose
    // figure cannot be reached by folding both groups into one dose.
    const flattened = estimateExposureTime({ areaUm2: 1e8, doseUcCm2: 240, currentNa: 2000, layerCount: 2 });
    expect(flattened.timeCalculatedSeconds).toBeCloseTo(120 + 120 + 30 * 2);
  });

  it("bands the summed charge by -10/+20 per cent and leaves the overhead alone", () => {
    const result = estimateExposureTimeFromCharge({
      areaDoseUm2UcCm2: 1e8 * 240,
      currentNa: 2000,
      layerCount: 1,
    });
    const overhead = 120 + 30;
    expect(result.timeCalculatedSeconds).toBeCloseTo(120 + overhead);
    expect(result.timeMinSeconds).toBeCloseTo(108 + overhead);
    expect(result.timeMaxSeconds).toBeCloseTo(144 + overhead);
  });
});

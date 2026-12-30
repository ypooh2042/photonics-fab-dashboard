import { describe, expect, it } from "vitest";
import { job, layer, loadingOf, placed, stepPattern } from "./loading-fixture";
import { coverageOf, type RequestedExposure } from "./unplaced-exposures";

/** Which requests the saved Batches leave out. A wrong `placed` here is a chip that comes back unexposed. */

const WAVEGUIDES = { layer: 1, datatype: 0 };
const GRATINGS = { layer: 2, datatype: 0 };
const all = stepPattern("a", 11);
const waveguides = stepPattern("a", 11, { exposedLayers: [WAVEGUIDES] });
const gratings = stepPattern("b", 11, { exposedLayers: [GRATINGS], line: 2 } as never);

const asked = (groups: RequestedExposure["groups"], layoutLayers = [layer(1, 100), layer(2, 100)]): RequestedExposure => ({
  stepId: 11,
  layoutLayers,
  groups,
});
const TWO_DOSES = asked([
  { doseUcCm2: 350, layers: [WAVEGUIDES] },
  { doseUcCm2: 240, layers: [GRATINGS] },
]);

describe("a requested exposure", () => {
  it("is absent where no Batch places its step", () => {
    const other = stepPattern("a", 12);
    const loading = loadingOf({ patterns: [other, all], jobs: [job("Job1", "B", [placed(other, 0, 0)])] });
    expect(coverageOf(TWO_DOSES, [loading])).toEqual({ kind: "absent" });
    expect(coverageOf(TWO_DOSES, [])).toEqual({ kind: "absent" });
  });

  it("is half placed where one dose of two is, and says which half is missing", () => {
    const loading = loadingOf({ patterns: [waveguides], jobs: [job("Job1", "B", [placed(waveguides, 0, 0)])] });
    expect(coverageOf(TWO_DOSES, [loading])).toEqual({
      kind: "partial",
      missing: [{ doseUcCm2: 240, layers: [GRATINGS] }],
    });
  });

  it("is placed where its halves are in two Batches of the slot", () => {
    const first = loadingOf({ patterns: [waveguides], jobs: [job("Job1", "B", [placed(waveguides, 0, 0)])] });
    const second = loadingOf({
      patterns: [gratings],
      jobs: [job("Job1", "B", [placed(gratings, 0, 0)], { doseUcCm2: 240 })],
    });
    expect(coverageOf(TWO_DOSES, [first, second])).toEqual({ kind: "placed" });
  });

  it("asks for every layer where its dose names none", () => {
    const whole = asked([{ doseUcCm2: 350, layers: null }]);
    const some = loadingOf({ patterns: [waveguides], jobs: [job("Job1", "B", [placed(waveguides, 0, 0)])] });
    const every = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)])] });
    expect(coverageOf(whole, [some])).toEqual({
      kind: "partial",
      missing: [{ doseUcCm2: 350, layers: [expect.objectContaining(GRATINGS)] }],
    });
    expect(coverageOf(whole, [every])).toEqual({ kind: "placed" });
  });

  it("is placed where the 담당자 moved its dose", () => {
    const one = asked([{ doseUcCm2: 350, layers: [WAVEGUIDES] }]);
    const loading = loadingOf({
      patterns: [waveguides],
      jobs: [job("Job1", "B", [placed(waveguides, 0, 0)], { doseUcCm2: 360 })],
    });
    expect(coverageOf(one, [loading])).toEqual({ kind: "placed" });
  });

  it("counts a dose test's second dose on one layer as a request of its own", () => {
    const test = asked([
      { doseUcCm2: 300, layers: [WAVEGUIDES] },
      { doseUcCm2: 400, layers: [WAVEGUIDES] },
    ]);
    const once = (doseUcCm2: number) =>
      loadingOf({ patterns: [waveguides], jobs: [job("Job1", "B", [placed(waveguides, 0, 0)], { doseUcCm2 })] });
    expect(coverageOf(test, [once(300)])).toEqual({
      kind: "partial",
      missing: [{ doseUcCm2: 400, layers: [WAVEGUIDES] }],
    });
    expect(coverageOf(test, [once(390)])).toEqual({
      kind: "partial",
      missing: [{ doseUcCm2: 300, layers: [WAVEGUIDES] }],
    });
    expect(coverageOf(test, [once(300), once(400)])).toEqual({ kind: "placed" });
  });

  it("does not take one array placed twice at one dose for two doses", () => {
    const test = asked([
      { doseUcCm2: 300, layers: [WAVEGUIDES] },
      { doseUcCm2: 400, layers: [WAVEGUIDES] },
    ]);
    const twice = loadingOf({
      patterns: [waveguides],
      jobs: [job("Job1", "B", [placed(waveguides, 0, 0), placed(waveguides, 5_000, 0)], { doseUcCm2: 300 })],
    });
    expect(coverageOf(test, [twice])).toMatchObject({ kind: "partial", missing: [{ doseUcCm2: 400 }] });
  });

  it("still tells two doses apart where the layout's layers are not known", () => {
    const blind = asked(
      [
        { doseUcCm2: 300, layers: null },
        { doseUcCm2: 400, layers: null },
      ],
      [],
    );
    const loading = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)], { doseUcCm2: 300 })] });
    expect(coverageOf(blind, [loading])).toEqual({
      kind: "partial",
      missing: [{ doseUcCm2: 400, layers: null }],
    });
  });

  it("is placed by any placement where no dose is written yet", () => {
    const loading = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)])] });
    expect(coverageOf(asked([]), [loading])).toEqual({ kind: "placed" });
  });
});

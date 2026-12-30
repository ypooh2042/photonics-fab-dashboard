import { describe, expect, it } from "vitest";
import { job, layer, loadingOf, placed, stepPattern } from "./loading-fixture";
import { findingsOf, type RequestedExposure } from "./unplaced-exposures";

/** What the saved Batches leave open of a request. No finding is the claim that it is placed, and a wrong one is a chip that comes back unexposed. */

const WAVEGUIDES = { layer: 1, datatype: 0 };
const GRATINGS = { layer: 2, datatype: 0 };
const FIELD_BLOCKS = { layer: 100, datatype: 0 };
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
/** One layer asked for once at each dose. */
const waveguidesAt = (...doses: readonly number[]) => asked(doses.map((doseUcCm2) => ({ doseUcCm2, layers: [WAVEGUIDES] })));
/** A Batch whose one Job places the waveguides so many times. */
const once = (doseUcCm2: number, places = 1) =>
  loadingOf({
    patterns: [waveguides],
    jobs: [job("Job1", "B", Array.from({ length: places }, (_, at) => placed(waveguides, at * 5_000, 0)), { doseUcCm2 })],
  });
const missing = (...doses: readonly number[]) => ({
  kind: "missing",
  doses: doses.map((doseUcCm2) => ({ doseUcCm2, layers: [WAVEGUIDES] })),
});
const whose = (...doses: readonly number[]) => ({ ...missing(...doses), kind: "unsure", doubt: "whose" });

describe("a requested exposure", () => {
  it("is absent where no Batch places its step", () => {
    const other = stepPattern("a", 12);
    const loading = loadingOf({ patterns: [other, all], jobs: [job("Job1", "B", [placed(other, 0, 0)])] });
    expect(findingsOf(TWO_DOSES, [loading], null)).toEqual([{ kind: "absent" }]);
    expect(findingsOf(TWO_DOSES, [], null)).toEqual([{ kind: "absent" }]);
  });

  it("is half placed where one dose of two is, and says which half is missing", () => {
    expect(findingsOf(TWO_DOSES, [once(350)], null)).toEqual([
      { kind: "missing", doses: [{ doseUcCm2: 240, layers: [GRATINGS] }] },
    ]);
  });

  it("is placed where its halves are in two Batches of the slot", () => {
    const second = loadingOf({
      patterns: [gratings],
      jobs: [job("Job1", "B", [placed(gratings, 0, 0)], { doseUcCm2: 240 })],
    });
    expect(findingsOf(TWO_DOSES, [once(350), second], null)).toEqual([]);
  });

  it("asks for every layer where its dose names none", () => {
    const whole = asked([{ doseUcCm2: 350, layers: null }]);
    const every = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)])] });
    expect(findingsOf(whole, [once(350)], null)).toEqual([
      { kind: "missing", doses: [{ doseUcCm2: 350, layers: [GRATINGS] }] },
    ]);
    expect(findingsOf(whole, [every], null)).toEqual([]);
  });

  it("is placed where the 담당자 moved the dose of the only one there is", () => {
    expect(findingsOf(waveguidesAt(350), [once(360)], null)).toEqual([]);
  });

  it("is not placed by a pattern that writes only other layers", () => {
    expect(findingsOf(asked([{ doseUcCm2: 350, layers: [GRATINGS] }]), [once(350)], null)).toMatchObject([{ kind: "missing" }]);
  });
});

describe("one layer asked for several times", () => {
  it("takes one Job for one of them", () => {
    expect(findingsOf(waveguidesAt(300, 400), [once(300)], null)).toEqual([missing(400)]);
    expect(findingsOf(waveguidesAt(300, 300, 300), [once(300)], null)).toEqual([missing(300, 300)]);
    expect(findingsOf(waveguidesAt(300, 400), [once(300), once(400)], null)).toEqual([]);
    expect(findingsOf(waveguidesAt(300, 300), [once(300), once(300)], null)).toEqual([]);
  });

  it("does not guess which of them a Job at another dose is", () => {
    expect(findingsOf(waveguidesAt(300, 400), [once(390)], null)).toEqual([whose(300, 400)]);
    expect(findingsOf(waveguidesAt(260, 270), [once(260), once(260)], null)).toEqual([whose(270)]);
  });

  it("knows how many of two alike a Job at another dose leaves", () => {
    expect(findingsOf(waveguidesAt(300, 300), [once(290)], null)).toEqual([missing(300), whose(300)]);
  });

  it("takes an array in one Job for one dose, and does not know it from two of that dose", () => {
    expect(findingsOf(waveguidesAt(300, 400), [once(300, 2)], null)).toEqual([missing(400)]);
    expect(findingsOf(waveguidesAt(300, 300), [once(300, 2)], null)).toEqual([whose(300)]);
  });
});

describe("a request that cannot be compared", () => {
  it("is not called placed where the layout's layers are not known, and its missing dose is still missed", () => {
    const blind = asked(
      [
        { doseUcCm2: 300, layers: null },
        { doseUcCm2: 400, layers: null },
      ],
      [],
    );
    const loading = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)], { doseUcCm2: 300 })] });
    expect(findingsOf(blind, [loading], null)).toEqual([
      { kind: "missing", doses: [{ doseUcCm2: 400, layers: null }] },
      { kind: "unsure", doubt: "unmeasured", doses: [{ doseUcCm2: 300, layers: null }] },
    ]);
  });

  it("is not called placed where it names no dose", () => {
    expect(findingsOf(asked([]), [once(350)], null)).toEqual([{ kind: "unsure", doubt: "no_dose", doses: [] }]);
  });

  it("is not called placed where the file holds nothing this slot writes", () => {
    const blocks = asked([{ doseUcCm2: 350, layers: null }], [layer(100, 100)]);
    const loading = loadingOf({ patterns: [all], jobs: [job("Job1", "B", [placed(all, 0, 0)])] });
    expect(findingsOf(blocks, [loading], "kanc_ebeam_v1")).toMatchObject([{ kind: "unsure", doubt: "no_layer" }]);
  });
});

describe("a layer a request names and nothing will write", () => {
  it("is told apart by whether the file lacks it or the rules leave it out", () => {
    const step = asked(
      [{ doseUcCm2: 350, layers: [WAVEGUIDES, GRATINGS, FIELD_BLOCKS] }],
      [layer(1, 100), layer(100, 100)],
    );
    expect(findingsOf(step, [once(350)], "kanc_ebeam_v1")).toEqual([
      { kind: "not_in_file", doses: [{ doseUcCm2: 350, layers: [GRATINGS] }] },
      { kind: "never_written", doses: [{ doseUcCm2: 350, layers: [FIELD_BLOCKS] }] },
    ]);
    expect(findingsOf(step, [], "kanc_ebeam_v1").map((finding) => finding.kind)).toEqual([
      "absent",
      "not_in_file",
      "never_written",
    ]);
  });

  it("counts a layer the file declares and draws nothing on as one it lacks", () => {
    const empty = { ...layer(2, 100), area_um2: 0 };
    const step = asked([{ doseUcCm2: 350, layers: [GRATINGS] }], [layer(1, 100), empty]);
    expect(findingsOf(step, [once(350)], null)).toMatchObject([{ kind: "not_in_file" }]);
  });
});

import { describe, expect, it } from "vitest";
import { job, layer, layerAcross, loadingOf, placed, seatedChip, SQUARE, stepPattern, WIDENED } from "./loading-fixture";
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

describe("a placing that lands on nothing", () => {
  /* Window B is 50 mm by 18 mm, the chip 20 mm wide and the waveguides 4 mm by 2 mm. */
  const at = (x: number, y: number, over: { doseUcCm2?: number; name?: string } = {}) =>
    job(over.name ?? "Job1", "B", [placed(waveguides, x, y)], { doseUcCm2: over.doseUcCm2 ?? 300 });
  const read = (jobs: ReturnType<typeof at>[], chips: ReturnType<typeof seatedChip>[] = [], ...doses: readonly number[]) =>
    findingsOf(waveguidesAt(...(doses.length === 0 ? [300] : doses)), [loadingOf({ patterns: [waveguides], jobs, chips })], null);
  const off = (doubt: "off_window" | "off_chip", ...doses: readonly number[]) => [
    { ...missing(...(doses.length === 0 ? [300] : doses)), kind: "unsure", doubt },
  ];
  const chip = seatedChip("시험칩", "B");

  it("does not answer its request, off the window or off every chip in it", () => {
    for (const [x, y] of [[42_000, 0], [27_000, 0], [-27_000, 0], [0, 10_000], [0, -10_000]]) {
      expect(read([at(x, y)]), `${x}, ${y}`).toEqual(off("off_window"));
    }
    expect(read([at(20_000, 0)], [chip])).toEqual(off("off_chip"));
    // Its dose was moved as well, and there is still nothing else the Job could be for.
    expect(read([at(20_000, 0, { doseUcCm2: 310 })], [chip])).toEqual(off("off_chip"));
    expect(read([at(12_000, 0)], [chip])).toEqual(off("off_chip"));
  });

  it("answers it where any of it is on the window and on a chip, and where no chip is written down", () => {
    expect(read([at(26_999, 0)])).toEqual([]);
    expect(read([at(11_999, 0)], [chip])).toEqual([]);
    expect(read([at(20_000, 0)])).toEqual([]);
    // A chip in another window says nothing of this one.
    expect(read([at(20_000, 0)], [seatedChip("다른 칩", "A")])).toEqual([]);
    expect(read([at(20_000, 0)], [chip, seatedChip("둘째 칩", "B", { widthUm: 8_000, centerXUm: 20_000 })])).toEqual([]);
  });

  it("is no matter where another placing of the request is on the chip, in its Job or another, at its dose or a moved one", () => {
    const both = job("Job1", "B", [placed(waveguides, 42_000, 0), placed(waveguides, 0, 0)], { doseUcCm2: 300 });
    expect(read([both], [chip])).toEqual([]);
    expect(read([at(42_000, 0), at(0, 0, { name: "Job2" })], [chip])).toEqual([]);
    expect(read([at(42_000, 0), at(0, 0, { name: "Job2", doseUcCm2: 310 })], [chip])).toEqual([]);
  });

  it("leaves open only the request it would have answered, and is not a second placing of the one that is placed", () => {
    expect(read([at(0, 0), at(42_000, 0, { name: "Job2", doseUcCm2: 400 })], [chip], 300, 400)).toEqual(off("off_window", 400));
    expect(read([at(42_000, 0, { doseUcCm2: 400 })], [chip], 300, 400)).toEqual([missing(300), ...off("off_window", 400)]);
    const both = job("Job1", "B", [placed(waveguides, 42_000, 0), placed(waveguides, 0, 0)], { doseUcCm2: 300 });
    expect(read([both], [chip], 300, 300)).toEqual(off("off_window"));
    expect(read([both], [chip], 300, 400)).toEqual([missing(400)]);
  });
});

describe("a placing whose region holds more than its layers, or less", () => {
  const chip = seatedChip("시험칩", "B", { widthUm: 22_000 });
  type Over = Parameters<typeof stepPattern>[2];
  /** One Job of one placing, read against a request for these layers. */
  const read = (over: Over, x: number, y: number, layers: RequestedExposure["groups"][number]["layers"] = [WAVEGUIDES]) => {
    const pattern = stepPattern("a", 11, over);
    const jobs = [job("Job1", "B", [placed(pattern, x, y)], { doseUcCm2: 300 })];
    return findingsOf(
      asked([{ doseUcCm2: 300, layers }], [...pattern.layoutLayers]),
      [loadingOf({ patterns: [pattern], chips: [chip], jobs })],
      null,
    );
  };
  const off = (doubt: "off_window" | "off_chip", ...layers: readonly (typeof WAVEGUIDES)[]) => [
    { kind: "unsure", doubt, doses: [{ doseUcCm2: 300, layers: layers.length === 0 ? [WAVEGUIDES] : layers }] },
  ];

  it("is off where only its empty margin touches the window or the chip, as it is without the margin", () => {
    for (const region of [null, WIDENED]) {
      expect(read({ layoutLayers: [SQUARE], region }, 0, 17_000)).toEqual(off("off_window"));
      expect(read({ layoutLayers: [SQUARE], region }, 20_000, 0)).toEqual(off("off_chip"));
    }
  });

  it("is placed in the middle with a margin round it, and where some of the layer is on, but not by an edge", () => {
    const wide = { layoutLayers: [SQUARE], region: WIDENED };
    for (const [x, y] of [[0, 0], [18_399, 0], [-18_399, 0], [0, 16_399], [0, -16_399]]) {
      expect(read(wide, x, y), `${x}, ${y}`).toEqual([]);
    }
    expect(read(wide, 18_400, 0)).toEqual(off("off_chip"));
    expect(read(wide, 0, -16_400)).toEqual(off("off_window"));
  });

  it("follows a layer that lies to one side of its region the way the drawing does", () => {
    const left = {
      layoutLayers: [layerAcross(1, [0, 2_000], [0, 1_000])],
      region: { xminUm: 0, yminUm: 0, xmaxUm: 20_000, ymaxUm: 12_000 },
    };
    expect(read(left, 0, 0)).toEqual([]);
    expect(read(left, 12_000, 0)).toEqual([]);
    expect(read(left, -12_000, 0)).toEqual(off("off_chip"));
    expect(read(left, 0, 10_000)).toEqual([]);
    expect(read(left, 0, -10_000)).toEqual(off("off_window"));
  });

  it("is judged by the part of the layer it loads", () => {
    const part = { layoutLayers: [SQUARE], region: { ...WIDENED, xminUm: -7_400, xmaxUm: -5_000 } };
    expect(read(part, -12_500, 0)).toEqual(off("off_chip"));
    expect(read(part, -12_000, 0)).toMatchObject([{ kind: "unsure", doubt: "region" }]);
    // None of the layer is loaded, so there is only the rectangle to go by.
    const none = { layoutLayers: [SQUARE], region: { ...WIDENED, xminUm: 8_000 } };
    expect(read(none, 0, 0)).toMatchObject([{ kind: "unsure", doubt: "region" }]);
    expect(read(none, 13_000, 0)).toEqual(off("off_chip"));
  });

  it("is off only for the request whose layer misses, where another layer of it lands", () => {
    const apart = {
      layoutLayers: [layerAcross(1, [-9_000, -7_000], [-500, 500]), layerAcross(2, [7_000, 9_000], [-500, 500])],
    };
    expect(read(apart, 10_000, 0, [WAVEGUIDES])).toEqual([]);
    expect(read(apart, 10_000, 0, [GRATINGS])).toEqual(off("off_chip", GRATINGS));
    expect(read(apart, 10_000, 0, null)).toEqual(off("off_chip", GRATINGS));
  });

  it("is judged by its rectangle where nobody has measured the file, and not at all where it has none", () => {
    expect(read({ layoutLayers: [], region: WIDENED }, 0, 17_000)).toMatchObject([{ doubt: "unmeasured" }]);
    expect(read({ layoutLayers: [], region: WIDENED }, 0, 18_000)).toMatchObject([{ doubt: "off_window" }]);
    expect(read({ layoutLayers: [], region: null }, 0, 18_000)).toMatchObject([{ doubt: "unmeasured" }]);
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

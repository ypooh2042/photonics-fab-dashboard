import { describe, expect, it } from "vitest";
import type { LayerExtent } from "./exposure-layer-pick";
import { recommendLoadings, type WantedExposure } from "./recommended-loading";

/**
 * Invented steps and layouts throughout, because this repository is public. The
 * window heights are the machine's and are written out, so a case cannot agree
 * with a table that has two of them swapped.
 */

const layer = (n: number, xmin: number, ymin: number, xmax: number, ymax: number): LayerExtent => ({
  layer: n,
  datatype: 0,
  bbox: { xmin, ymin, xmax, ymax },
});

/** 2 mm by 1 mm on the layout's own centre. */
const CENTRED = [layer(1, -1000, -500, 1000, 500)];

const only = (n: number) => [{ layer: n, datatype: 0 }];

let nextStep = 1;
function step(change: Partial<WantedExposure> = {}): WantedExposure {
  const stepId = nextStep++;
  return {
    stepId,
    chipId: stepId,
    chipName: `chip ${stepId}`,
    sizeMm: { widthMm: 22, heightMm: 22 },
    thicknessUm: 525,
    layoutLayers: CENTRED,
    groups: [{ doseUcCm2: 200, layers: null }],
    alignment: { kind: "plain" },
    currentNa: 10,
    ...change,
  };
}

/** A floor nobody would mistake for the machine's, so a case can see it was asked with the Job's own pair. */
const floor = (currentNa: number, doseUcCm2: number) => currentNa * 1000 + doseUcCm2;

const plan = (...wanted: readonly WantedExposure[]) => recommendLoadings(wanted, floor);

const seatsOf = (...wanted: readonly WantedExposure[]) =>
  plan(...wanted).loadings.map((loading) =>
    loading.chips.map((chip) => `${chip.window.letter} ${chip.centerXUm / 1000}`),
  );

const MARKS = {
  kind: "aligned",
  marks: { P: { xUm: -9000, yUm: 6000 }, Q: { xUm: 9000, yUm: 6000 } },
} as const;

describe("which window a chip goes in", () => {
  it.each([
    [22, "piece2", 18_000],
    [20, "piece2", 18_000],
    [32, "piece2", 28_000],
    [10, "piece1", 8_000],
    // A chip as tall as a window falls through it, so 18 mm rests over 8 mm.
    [18, "piece1", 8_000],
  ])("a %i mm chip rests over the largest window smaller than it", (heightMm, cassette, heightUm) => {
    const [loading] = plan(step({ sizeMm: { widthMm: heightMm, heightMm } })).loadings;
    expect(loading.cassetteType).toBe(cassette);
    expect(loading.chips[0].window.heightUm).toBe(heightUm);
  });

  it("leaves a chip smaller than every window out and says so", () => {
    const { loadings, leftOut } = plan(step({ sizeMm: { widthMm: 8, heightMm: 8 } }));
    expect(loadings).toEqual([]);
    expect(leftOut.map((one) => one.reason)).toEqual(["chip_too_small"]);
  });
});

describe("where the chips sit", () => {
  it("puts a chip alone in its window on the centre", () => {
    expect(seatsOf(step())).toEqual([["D 0"]]);
  });

  it("puts two chips left and right of the centre line, touching it", () => {
    expect(seatsOf(step(), step())).toEqual([["D -11", "D 11"]]);
  });

  it("fills D, then B, then starts another Batch", () => {
    expect(seatsOf(step(), step(), step(), step(), step())).toEqual([
      ["B -11", "B 11", "D -11", "D 11"],
      ["D 0"],
    ]);
  });

  it("keeps aligned chips to B, whatever order they were asked in", () => {
    const aligned = [step({ alignment: MARKS }), step({ alignment: MARKS })];
    const { loadings } = plan(step(), step(), aligned[0], aligned[1]);
    expect(loadings).toHaveLength(1);
    expect(
      loadings[0].chips.filter((chip) => chip.window.letter === "B").map((chip) => chip.stepId),
    ).toEqual(aligned.map((one) => one.stepId));
  });

  it("gives a third aligned chip another Batch", () => {
    const three = [1, 2, 3].map(() => step({ alignment: MARKS }));
    expect(seatsOf(...three)).toEqual([["B -11", "B 11"], ["B 0"]]);
  });

  it("puts one 32 mm chip in the 28 mm window, because two do not fit across it", () => {
    const big = { sizeMm: { widthMm: 32, heightMm: 32 } };
    expect(seatsOf(step(big), step(big))).toEqual([["A 0"], ["A 0"]]);
  });

  it("never seats one chip twice in a Batch", () => {
    expect(seatsOf(step({ chipId: 900 }), step({ chipId: 900 }))).toEqual([["D 0"], ["D 0"]]);
  });
});

describe("where the patterns go on a chip", () => {
  const spots = (wanted: WantedExposure) =>
    plan(wanted).loadings[0].jobs.map((job) => [
      job.doseUcCm2,
      ...job.placements.map((one) => [one.centerXUm, one.centerYUm]),
    ]);

  it("centres one dose on the chip", () => {
    expect(spots(step())).toEqual([[200, [0, 0]]]);
  });

  it("sets doses of one layer edge to edge, the run centred", () => {
    const groups = [180, 200, 220].map((doseUcCm2) => ({ doseUcCm2, layers: only(1) }));
    expect(spots(step({ groups }))).toEqual([
      [180, [-2000, 0]],
      [200, [0, 0]],
      [220, [2000, 0]],
    ]);
  });

  it("wraps a run wider than the chip into rows, each centred", () => {
    // 8 mm wide, so a 22 mm chip holds two across and the third starts a row.
    const groups = [180, 200, 220].map((doseUcCm2) => ({ doseUcCm2, layers: only(1) }));
    const wide = [layer(1, -4000, -2000, 4000, 2000)];
    expect(spots(step({ groups, layoutLayers: wide }))).toEqual([
      [180, [-4000, 2000]],
      [200, [4000, 2000]],
      [220, [0, -2000]],
    ]);
  });

  it("keeps two layers at two doses where the layout drew them", () => {
    const layoutLayers = [layer(1, -1000, -500, 1000, 500), layer(2, 200, 100, 600, 300)];
    const groups = [
      { doseUcCm2: 200, layers: only(1) },
      { doseUcCm2: 240, layers: only(2) },
    ];
    expect(spots(step({ layoutLayers, groups }))).toEqual([
      [200, [0, 0]],
      [240, [400, 200]],
    ]);
  });

  it("repeats the whole drawing when both of its layers are dosed twice", () => {
    const layoutLayers = [layer(1, -1000, -500, 1000, 500), layer(2, 200, 100, 600, 300)];
    const groups = [
      { doseUcCm2: 200, layers: only(1) },
      { doseUcCm2: 240, layers: only(2) },
      { doseUcCm2: 210, layers: only(1) },
      { doseUcCm2: 250, layers: only(2) },
    ];
    expect(spots(step({ layoutLayers, groups }))).toEqual([
      [200, [-1000, 0]],
      [240, [-600, 200]],
      // The second copy of each layer goes with the second copy of the other.
      [210, [1000, 0]],
      [250, [1400, 200]],
    ]);
  });

  it("centres a plain drawing whose layout starts at its corner", () => {
    expect(spots(step({ layoutLayers: [layer(1, 0, 0, 8000, 6000)] }))).toEqual([[200, [0, 0]]]);
  });

  it("keeps an aligned drawing off the chip's centre by as much as the layout does", () => {
    const wanted = step({ alignment: MARKS, layoutLayers: [layer(1, 1000, 500, 3000, 1500)] });
    expect(spots(wanted)).toEqual([[200, [2000, 1000]]]);
  });

  it("adds the chip's own centre to all of it", () => {
    const [loading] = plan(step(), step()).loadings;
    expect(loading.jobs[0].placements.map((one) => one.centerXUm)).toEqual([-11_000, 11_000]);
  });

  it("says when a drawing reaches past what the window opens of the chip", () => {
    const tall = [layer(1, -1000, -9500, 1000, 9500)];
    expect(plan(step({ layoutLayers: tall })).cautions.map((one) => one.reason)).toEqual([
      "patterns_past_chip",
    ]);
    const exact = [layer(1, -11_000, -9000, 11_000, 9000)];
    expect(plan(step({ layoutLayers: exact })).cautions).toEqual([]);
  });
});

describe("how the Jobs are cut", () => {
  it("shares one Job between plain chips of one window and dose", () => {
    const [loading] = plan(step(), step()).loadings;
    expect(loading.jobs).toHaveLength(1);
    expect(loading.jobs[0].placements).toHaveLength(2);
  });

  it("starts another Job for another window, dose or current", () => {
    const jobs = (...wanted: readonly WantedExposure[]) => plan(...wanted).loadings[0].jobs.length;
    expect(jobs(step(), step({ groups: [{ doseUcCm2: 210, layers: null }] }))).toBe(2);
    expect(jobs(step(), step({ currentNa: 20 }))).toBe(2);
    expect(jobs(step(), step(), step())).toBe(2);
  });

  it("gives each aligned chip its own Job, with its marks from the window's centre", () => {
    const [loading] = plan(step({ alignment: MARKS }), step({ alignment: MARKS })).loadings;
    expect(loading.jobs.map((job) => [job.markers?.p, job.markers?.q])).toEqual([
      [
        { xUm: -20_000, yUm: 6000 },
        { xUm: -2000, yUm: 6000 },
      ],
      [
        { xUm: 2000, yUm: 6000 },
        { xUm: 20_000, yUm: 6000 },
      ],
    ]);
    expect(loading.jobs.map((job) => [job.markers?.r, job.markers?.s])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it("puts no marks on a plain Job", () => {
    expect(plan(step()).loadings[0].jobs[0].markers).toBeNull();
  });

  it("asks the scan step floor for the Job's own current and dose", () => {
    expect(plan(step({ currentNa: 20 })).loadings[0].jobs[0].scanStep).toBe(20_200);
  });
});

describe("chips of different substrate thickness", () => {
  const thick = () => step({ thicknessUm: 725 });

  it("puts them in different windows", () => {
    expect(seatsOf(step(), thick(), step(), thick())).toEqual([
      ["B -11", "B 11", "D -11", "D 11"],
    ]);
  });

  it("pairs two of one thickness where that keeps the other in the same Batch", () => {
    const aligned = () => step({ alignment: MARKS });
    expect(seatsOf(aligned(), step())).toEqual([["B 0", "D 0"]]);
    expect(seatsOf(aligned(), step(), thick())).toEqual([["B -11", "B 11", "D 0"]]);
  });

  it("starts another Batch when both windows hold the other thickness", () => {
    expect(seatsOf(step(), step(), step(), thick())).toHaveLength(2);
  });

  it("calls a few micrometres of film the same thickness", () => {
    expect(seatsOf(step(), step(), step({ thicknessUm: 528 }))).toEqual(seatsOf(step(), step(), step()));
  });

  it("seats a chip nobody measured alone, and says why", () => {
    const { loadings, cautions } = plan(step({ thicknessUm: null }), step(), step(), step());
    expect(loadings).toHaveLength(2);
    expect(cautions.map((one) => one.reason)).toEqual(["thickness_unknown"]);
    expect(plan(step({ thicknessUm: null })).cautions).toEqual([]);
  });
});

describe("what a step has to say first", () => {
  it.each([
    ["no_layout", { layoutLayers: [] }],
    ["no_dose", { groups: [] }],
    ["no_current", { currentNa: null }],
    ["no_layer", { groups: [{ doseUcCm2: 200, layers: only(7) }] }],
    ["no_marks", { alignment: { kind: "aligned", marks: {} } }],
    [
      "no_marks",
      { alignment: { kind: "aligned", marks: { R: { xUm: 0, yUm: 1 }, S: { xUm: 1, yUm: 1 } } } },
    ],
    ["aligned_window", { alignment: MARKS, sizeMm: { widthMm: 32, heightMm: 32 } }],
  ] as const)("leaves a step out with %s", (reason, change) => {
    const { loadings, leftOut } = plan(step(change));
    expect(loadings).toEqual([]);
    expect(leftOut.map((one) => one.reason)).toEqual([reason]);
  });

  it("names every gap of one step, and still arranges the others", () => {
    const { loadings, leftOut } = plan(step({ groups: [], currentNa: null }), step());
    expect(leftOut.map((one) => one.reason)).toEqual(["no_dose", "no_current"]);
    expect(loadings).toHaveLength(1);
  });

  it("asks for a look at an aligned layer written at several doses", () => {
    const groups = [180, 200].map((doseUcCm2) => ({ doseUcCm2, layers: only(1) }));
    expect(plan(step({ alignment: MARKS, groups })).cautions.map((one) => one.reason)).toEqual([
      "aligned_copies",
    ]);
  });
});

import { describe, expect, it } from "vitest";
import {
  batchJobs,
  estimateBatchExposure,
  jobPatterns,
  type BatchJobInput,
  type JobPattern,
} from "./batch-exposure";
import { defaultWindowOf, requireWindow, windowsOf, type CassetteType } from "./cassette";
import type { JobId, Loading, PlacementId } from "./ebeam-jobs";
import { chipIdSchema, type FlowStepId } from "./flows";
import type { LayoutLayer } from "./layout-analysis";
import { PER_JOB_SECONDS, reserveExposure } from "./slot-fit";
import { requirementSet } from "./slot-requirements";
import { TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * WHAT THE JOB BUILDER CLAIMS THE BATCH WILL COST.
 *
 * `노광은 Batch 단위로 되는거고`, and the owner runs this column. The figure
 * `f01793c` shipped was a Job's own total whose overhead grew with the GDS layer
 * count of the patterns inside it, and the correction is that it grows with the
 * JOB count instead: `Job 안에 여러 패턴이 있는 경우에 레이어가 많아져서 시간이
 * 늘어나는게 아니라 여러 Job이 있는 경우에 그 사이사이에 cal 시간이 들어가서
 * 시간이 늘어나는거임`.
 *
 * SO THE TWO INVARIANTS THIS FILE EXISTS FOR ARE BOTH ABOUT WHAT MOVES THE
 * OVERHEAD, and neither is visible in a screenshot. A Job that gains a pattern
 * must not move it at all. A Batch that gains a Job must move it by exactly one
 * `PER_JOB_SECONDS`. Everything else here is the arithmetic those two stand on.
 *
 * THE FIGURES ARE WORKED THROUGH IN THE ASSERTIONS, which is
 * exposure-estimate.test.ts's rule and its reason: the `1e-8` that turns
 * µm² µC/cm² into µC is the one slip every other gate would pass, and a wrong
 * exponent costs the lab machine time rather than looking wrong on a page.
 *
 * THE SAME LAYERS THAT FILE AND THE HARNESS FIXTURE USE, so a figure asserted
 * here and a figure read off a driven page are about one layout:
 * `make-exposure-layer-gds.py` writes 200, 800 and 100 lines of 0.5 µm over
 * squares of 14.8, 14.8 and 16.4 mm, plus four 3 mm marker squares.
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

/** 8.220 mm² of pattern over three layers, with the markers the template draws beside them. */
const PLAIN = [FINE, COARSE, OVERSIZE, MARKERS];
const PATTERN_AREA = 8_220_000;

/**
 * A pick that writes nothing, which is the field blocks and no longer the
 * markers. A Job narrowed to the marker layer writes it now:
 * `99/0 레이어는 마커 레이어인데, 노광 시간에 포함이 될 수도 안 될 수도
 * 있으니까, 고를 수 있게 하고`. The field blocks are the one layer no pick can
 * reach, so the four refusal cases below are stated with them.
 */
const WRITES_NOTHING = {
  layers: [...PLAIN, FIELD_BLOCKS],
  chosen: [{ layer: 100, datatype: 0 }],
} as const;

const CURRENT = 5;
const DOSE = 350;

/** The 2 minutes every Batch pays once, whatever it holds. */
const CALIBRATION = 120;

/** Seconds of writing, worked through rather than asked of the code under test. */
function writeSeconds(areaUm2: number, doseUcCm2: number, currentNa: number): number {
  return (areaUm2 * doseUcCm2 * 1e-8) / (currentNa / 1000);
}

/** One Job of a Batch, at this file's own current and dose unless told otherwise. */
function job(
  key: number,
  patterns: readonly JobPattern[],
  parts: Partial<BatchJobInput> = {},
): BatchJobInput {
  return { key, patterns, doseUcCm2: DOSE, beamCurrentNa: CURRENT, ...parts };
}

function priced(jobs: readonly BatchJobInput[]) {
  return estimateBatchExposure({ jobs });
}

/** The answer's reservation, or a failure naming the arm that came back instead. */
function reservationOf(jobs: readonly BatchJobInput[]) {
  const answer = priced(jobs);
  if (answer.kind !== "estimated") throw new Error(`refused with ${answer.kind}`);
  return answer.reservation;
}

describe("what moves the overhead", () => {
  /**
   * THE DEFECT THIS WHOLE UNIT IS A CORRECTION OF. A Job writing one layer and a
   * Job writing three are two charges and ONE setup. Priced the shipped way the
   * overheads are 150 s and 210 s, which is a figure a minute out on a page where
   * nothing says which minute.
   */
  it("charges one Job the same overhead however many layers its patterns write", () => {
    const narrow = reservationOf([job(1, [{ layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] }])]);
    const wide = reservationOf([job(1, [{ layers: PLAIN, chosen: null }])]);
    const overhead = CALIBRATION + PER_JOB_SECONDS;
    expect(narrow.calculatedSeconds - writeSeconds(1_480_000, DOSE, CURRENT)).toBeCloseTo(
      overhead,
      6,
    );
    expect(wide.calculatedSeconds - writeSeconds(PATTERN_AREA, DOSE, CURRENT)).toBeCloseTo(
      overhead,
      6,
    );
    expect(narrow.patternLayerCount).toBe(1);
    expect(wide.patternLayerCount).toBe(3);
  });

  /**
   * THE SAME INVARIANT ONE LEVEL OUT. Two chips off one layout in one Job is the
   * case the owner's rehearsal is full of. The beam writes the file twice, so the
   * charge doubles, and it sits down once.
   */
  it("charges one Job the same overhead however many patterns it holds", () => {
    const once = reservationOf([job(1, [{ layers: PLAIN, chosen: null }])]);
    const twice = reservationOf([
      job(1, [
        { layers: PLAIN, chosen: null },
        { layers: PLAIN, chosen: null },
      ]),
    ]);
    expect(twice.calculatedSeconds - once.calculatedSeconds).toBeCloseTo(
      writeSeconds(PATTERN_AREA, DOSE, CURRENT),
      6,
    );
    expect(twice.chargedJobCount).toBe(1);
    expect(twice.patternAreaUm2).toBe(PATTERN_AREA * 2);
    expect(twice.patternLayerCount).toBe(6);
  });

  /**
   * THE OTHER HALF, AND THE ONE THE OWNER NAMED. `여러 Job이 있는 경우에 그
   * 사이사이에 cal 시간이 들어가서`. Splitting one Job's two patterns across two
   * Jobs writes exactly as much and costs exactly one more setup.
   */
  it("charges exactly one more setup when the same patterns are split across two Jobs", () => {
    const together = reservationOf([
      job(1, [
        { layers: PLAIN, chosen: null },
        { layers: PLAIN, chosen: null },
      ]),
    ]);
    const apart = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }]),
    ]);
    expect(apart.calculatedSeconds - together.calculatedSeconds).toBeCloseTo(PER_JOB_SECONDS, 6);
    expect(apart.chargedJobCount).toBe(2);
    expect(together.chargedJobCount).toBe(1);
    // Both write the same file twice, so neither the area nor the written layers move.
    expect(apart.patternAreaUm2).toBe(together.patternAreaUm2);
    expect(apart.patternLayerCount).toBe(together.patternLayerCount);
  });

  it("grows the overhead by one setup per Job and the fixed calibration never twice", () => {
    for (const count of [1, 2, 3, 4]) {
      const jobs = Array.from({ length: count }, (_unused, index) =>
        job(index + 1, [{ layers: PLAIN, chosen: null }]),
      );
      const reservation = reservationOf(jobs);
      const written = writeSeconds(PATTERN_AREA, DOSE, CURRENT) * count;
      expect(reservation.calculatedSeconds - written).toBeCloseTo(
        CALIBRATION + PER_JOB_SECONDS * count,
        6,
      );
    }
  });
});

describe("the sum over Jobs", () => {
  /**
   * WHY THE SUM CANNOT BE TAKEN OVER THE CHARGE. `ebeam_jobs` carries a current
   * per row, and time is charge over current, so a Batch holding 5 nA and 2 nA
   * has no single current to divide by. Totalling the charge and dividing once
   * is the shape a reader of `estimateExposureTimeFromCharge` would reach for,
   * and it is wrong in whichever direction the heavier Job's current points.
   */
  it("divides each Job's charge by that Job's own current", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }], { beamCurrentNa: 2, doseUcCm2: 240 }),
    ]);
    const fast = writeSeconds(PATTERN_AREA, DOSE, 5);
    const slow = writeSeconds(PATTERN_AREA, 240, 2);
    expect(fast).toBeCloseTo(5_754, 6);
    expect(slow).toBeCloseTo(9_864, 6);
    expect(reservation.calculatedSeconds).toBeCloseTo(
      fast + slow + CALIBRATION + PER_JOB_SECONDS * 2,
      6,
    );

    // The figure a single division would give, which this must not be: both
    // charges over the mean of the two currents is neither Job's time.
    const charge = PATTERN_AREA * DOSE * 1e-8 + PATTERN_AREA * 240 * 1e-8;
    const oneDivision = charge / (3.5 / 1000);
    expect(reservation.calculatedSeconds - (CALIBRATION + PER_JOB_SECONDS * 2)).not.toBeCloseTo(
      oneDivision,
      0,
    );
  });

  /**
   * THE BAND IS ON THE WRITING AND NOT ON THE OVERHEAD, summed the same way. PEC
   * moves a dose by -10/+20 per cent and a calibration does not scale with one,
   * so the overhead is the same number in all three figures.
   */
  it("applies the dose band to every Job's writing and to no part of the overhead", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }], { beamCurrentNa: 2 }),
    ]);
    const written = writeSeconds(PATTERN_AREA, DOSE, 5) + writeSeconds(PATTERN_AREA, DOSE, 2);
    const overhead = CALIBRATION + PER_JOB_SECONDS * 2;
    expect(reservation.calculatedSeconds).toBeCloseTo(written + overhead, 6);
    expect(reservation.maxSeconds).toBeCloseTo(written * 1.2 + overhead, 6);
    expect(reservation.maxSeconds - reservation.calculatedSeconds).toBeCloseTo(written * 0.2, 6);
  });

  it("reports the minutes a window would have to hold, ceiled", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }]),
    ]);
    // 2 × 5754 s of writing plus 120 + 60 of overhead is 11,688 s, and the top of
    // the band is 2 × 5754 × 1.2 + 180 = 13,989.6 s.
    expect(reservation.calculatedSeconds).toBeCloseTo(11_688, 6);
    expect(reservation.maxSeconds).toBeCloseTo(13_989.6, 6);
    expect(reservation.calculatedMinutes).toBe(195);
    expect(reservation.reservedMinutes).toBe(234);
  });

  it("totals the measured figures across every Job", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] }]),
      job(2, [
        { layers: PLAIN, chosen: null },
        { layers: PLAIN, chosen: [{ layer: 2, datatype: 0 }] },
      ]),
    ]);
    expect(reservation.patternsWritten).toBe(3);
    expect(reservation.patternLayerCount).toBe(1 + 3 + 1);
    expect(reservation.patternAreaUm2).toBe(1_480_000 + PATTERN_AREA + 5_920_000);
  });

  it("leaves the markers and the field blocks out of a pick that names none", () => {
    const reservation = reservationOf([job(1, [{ layers: [...PLAIN, FIELD_BLOCKS], chosen: null }])]);
    // Counting layer 100/0 would add 225 mm² and multiply the answer by 28.
    expect(reservation.patternAreaUm2).toBe(PATTERN_AREA);
    expect(reservation.patternLayerCount).toBe(3);
  });

  /**
   * THE REHEARSAL PRICES A NAMED MARKER AND REFUSES A NAMED FIELD BLOCK, which
   * is the split the owner asked for arriving on the surface the person at the
   * machine reads. The pick is theirs -- `노광을 안 할 수도 있는거니까 시간
   * 모자라서` -- so whether the markers are written on the day is a figure this
   * Batch's minutes have to carry.
   */
  it("prices a pick that names the markers and refuses one that names the field blocks", () => {
    const withMarkers = reservationOf([
      job(1, [
        {
          layers: [...PLAIN, FIELD_BLOCKS],
          chosen: [
            { layer: 1, datatype: 0 },
            { layer: 99, datatype: 0 },
          ],
        },
      ]),
    ]);
    expect(withMarkers.patternAreaUm2).toBe(1_480_000 + 36_000_000);
    expect(withMarkers.patternLayerCount).toBe(2);

    // The field-block pick is not a Batch with a small figure, it is a Batch with
    // no figure, which is what `no_exposed_layer` says one level up.
    expect(priced([job(1, [WRITES_NOTHING])])).toEqual({ kind: "no_exposed_layer" });
  });

  /**
   * An empty pick is a row only a hand edit writes -- `set_pattern` normalises an
   * emptied tick list to null -- and it has to read as every layer, because that
   * is what the pattern preview's `figureLayerKeys` draws for the same row.
   */
  it("reads an empty layer pick as every layer the layout draws", () => {
    expect(priced([job(1, [{ layers: PLAIN, chosen: [] }])])).toEqual(
      priced([job(1, [{ layers: PLAIN, chosen: null }])]),
    );
  });
});

describe("a Job the beam never sits down to", () => {
  /**
   * THE QUESTION THE BATCH UNIT ASKS THAT A JOB'S FIGURE NEVER DID. One of four
   * Jobs holding nothing does not refuse the Batch, because the other three
   * expose fine. What it also must not do is cost a setup: there is nothing to
   * write, so the column does not stop there.
   */
  it("neither refuses the Batch nor costs it a setup", () => {
    const withEmpty = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, []),
      job(3, [{ layers: PLAIN, chosen: null }]),
    ]);
    const without = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(3, [{ layers: PLAIN, chosen: null }]),
    ]);
    expect(withEmpty.chargedJobCount).toBe(2);
    expect(withEmpty.calculatedSeconds).toBeCloseTo(without.calculatedSeconds, 6);
    expect(withEmpty.maxSeconds).toBeCloseTo(without.maxSeconds, 6);
  });

  /** A Job whose every pattern is narrowed to the field blocks writes nothing either. */
  it("does not count a Job whose patterns all resolve to no layer", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [WRITES_NOTHING]),
    ]);
    expect(reservation.chargedJobCount).toBe(1);
    expect(reservation.calculatedSeconds).toBeCloseTo(
      writeSeconds(PATTERN_AREA, DOSE, CURRENT) + CALIBRATION + PER_JOB_SECONDS,
      6,
    );
  });

  it("still lists the Job, so a reader can see which one is empty", () => {
    const reservation = reservationOf([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, []),
    ]);
    expect(reservation.jobs).toHaveLength(2);
    expect(reservation.jobs[1].writeCalculatedSeconds).toBe(0);
    expect(reservation.jobs[1].patternsWritten).toBe(0);
  });
});

describe("each Job's share", () => {
  /**
   * THE SHARE CARRIES NO OVERHEAD AT ALL, which is what stops the line under the
   * Batch figure reading as a second total. A reader who adds the shares up is
   * short of the Batch's own figure by exactly the overhead, and the dictionary
   * says so in words beside them.
   */
  it("is the write time alone, so the shares fall short of the Batch by the overhead", () => {
    const answer = priced([
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }], { beamCurrentNa: 2 }),
    ]);
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    const shares = answer.reservation.jobs;
    expect(shares[0].writeCalculatedSeconds).toBeCloseTo(writeSeconds(PATTERN_AREA, DOSE, 5), 6);
    expect(shares[1].writeCalculatedSeconds).toBeCloseTo(writeSeconds(PATTERN_AREA, DOSE, 2), 6);
    const summed = shares.reduce((total, share) => total + share.writeCalculatedSeconds, 0);
    expect(answer.reservation.calculatedSeconds - summed).toBeCloseTo(
      CALIBRATION + PER_JOB_SECONDS * 2,
      6,
    );
  });

  it("comes back keyed by the Job the caller named, in that order", () => {
    const answer = priced([
      job(7, [{ layers: PLAIN, chosen: null }]),
      job(3, []),
      job(5, [WRITES_NOTHING]),
    ]);
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    expect(answer.shares.map((share) => [share.key, share.kind])).toEqual([
      [7, "written"],
      [3, "no_pattern"],
      [5, "no_exposed_layer"],
    ]);
  });

  it("gives the written share the same figures the Batch counted it with", () => {
    const answer = priced([
      job(1, [{ layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] }]),
      job(2, [{ layers: PLAIN, chosen: null }]),
    ]);
    expect(answer.kind).toBe("estimated");
    if (answer.kind !== "estimated") return;
    const first = answer.shares[0];
    if (first.kind !== "written") throw new Error("the one-layer Job stopped writing");
    expect(first.write).toEqual(answer.reservation.jobs[0]);
    expect(first.write.patternAreaUm2).toBe(1_480_000);
    expect(first.write.patternLayerCount).toBe(1);
    // 1.480 mm² at 350 µC/cm² over 5 nA is 1036.0 s, which is 18 whole minutes.
    expect(first.write.writeCalculatedSeconds).toBeCloseTo(1_036, 6);
    expect(first.write.writeCalculatedMinutes).toBe(18);
    expect(first.write.writeMaxMinutes).toBe(21);
  });
});

describe("the refusals", () => {
  /**
   * THE ONE A CALCULATOR IS TEMPTED TO ANSWER WITH A FIGURE. A Batch nobody has
   * dragged a pattern into is the state every Batch is born in, and the
   * arithmetic over nothing written answers two minutes: the write time is
   * nothing and the fixed calibration is not. `2 분` for a Batch that writes
   * nothing is the wrong answer that looks right.
   */
  it("refuses a Batch with no Job at all", () => {
    expect(priced([])).toEqual({ kind: "no_pattern" });
  });

  it("refuses a Batch whose every Job holds no pattern", () => {
    expect(priced([job(1, []), job(2, [])])).toEqual({ kind: "no_pattern" });
  });

  it("refuses a Batch whose patterns write nothing at all", () => {
    expect(priced([job(1, [WRITES_NOTHING]), job(2, [WRITES_NOTHING])])).toEqual({
      kind: "no_exposed_layer",
    });
  });

  it("asks for a pattern rather than a layer when a Job holds neither", () => {
    expect(priced([job(1, []), job(2, [WRITES_NOTHING])])).toEqual({ kind: "no_exposed_layer" });
  });

  /**
   * Unreachable from this page -- both columns carry a `CHECK (… > 0)` -- and in
   * the union because `number` cannot say "positive and finite". Dividing a
   * charge by nought reports Infinity for every second, and `Math.ceil(Infinity
   * / 60)` is Infinity, which a surface that trusted the figure would print as
   * the minutes. One such Job refuses the whole Batch, because the Batch's figure
   * is one number and there is no honest version of it with an Infinity in the
   * sum.
   */
  it("refuses the whole Batch for one Job that could only divide to Infinity", () => {
    const good = job(1, [{ layers: PLAIN, chosen: null }]);
    const patterns: readonly JobPattern[] = [{ layers: PLAIN, chosen: null }];
    expect(priced([good, job(2, patterns, { beamCurrentNa: 0 })])).toEqual({
      kind: "current_missing",
    });
    expect(priced([good, job(2, patterns, { beamCurrentNa: null })])).toEqual({
      kind: "current_missing",
    });
    expect(priced([good, job(2, patterns, { doseUcCm2: 0 })])).toEqual({ kind: "dose_missing" });
    expect(priced([good, job(2, patterns, { doseUcCm2: Number.NaN })])).toEqual({
      kind: "dose_missing",
    });
    // The current is read before the dose, which is `priceExposure`'s order.
    expect(priced([job(1, patterns, { beamCurrentNa: 0, doseUcCm2: 0 })])).toEqual({
      kind: "current_missing",
    });
  });
});

/**
 * A STEP IS PRICED AS THE JOBS IT BECOMES: `노광 도즈가 다른 레이어는 다른 Job으로
 * 취급해야 하는데 (Job 1개당 dose 1개 원칙이기 때문임.)`. So the flow page, a
 * booking and the Batch somebody builds from the step say one figure.
 */
describe("a step against the Batch of its doses", () => {
  const LAYER_1 = [{ layer: 1, datatype: 0 }];
  const LAYER_2 = [{ layer: 2, datatype: 0 }];

  it.each([
    ["one dose over one layer", [{ doseUcCm2: DOSE, layers: LAYER_1 }]],
    ["one dose over every layer", [{ doseUcCm2: DOSE, layers: null }]],
    [
      "one layer at six doses",
      [140, 160, 180, 200, 220, 240].map((doseUcCm2) => ({ doseUcCm2, layers: LAYER_1 })),
    ],
    [
      "two doses, one of them over several layers",
      [
        { doseUcCm2: 1200, layers: LAYER_1 },
        { doseUcCm2: DOSE, layers: null },
      ],
    ],
    [
      "one dose named twice",
      [
        { doseUcCm2: DOSE, layers: LAYER_1 },
        { doseUcCm2: DOSE, layers: LAYER_2 },
      ],
    ],
  ])("says the same minutes for %s", (_, exposures) => {
    const step = reserveExposure({
      layers: PLAIN,
      set: requirementSet("kanc_ebeam_v1"),
      exposures,
      beamCurrentNa: CURRENT,
    });
    const doses = [...new Set(exposures.map((group) => group.doseUcCm2))];
    const batch = reservationOf(
      doses.map((doseUcCm2, index) => ({
        key: index + 1,
        beamCurrentNa: CURRENT,
        doseUcCm2,
        patterns: exposures
          .filter((group) => group.doseUcCm2 === doseUcCm2)
          .map((group) => ({ layers: PLAIN, chosen: group.layers })),
      })),
    );
    expect(step.calculatedSeconds).toBeCloseTo(batch.calculatedSeconds, 6);
    expect(step.maxSeconds).toBeCloseTo(batch.maxSeconds, 6);
    expect(step.reservedMinutes).toBe(batch.reservedMinutes);
    expect(step.patternAreaUm2).toBe(batch.patternAreaUm2);
  });
});

/**
 * WHICH PLACEMENTS THE MACHINE WILL ACTUALLY SHOOT.
 *
 * The loadings are built by hand because none of this touches the database, and
 * the builders are loading-preview.test.ts's own: that file resolves the same
 * placement-to-pattern question for the figure, and the two have to drop the same
 * rows or the popup and the minutes would describe different exposures.
 */
describe("the patterns a Job's placements resolve to", () => {
  const CASSETTE: CassetteType = "piece1";

  function loadingOf(parts: Partial<Loading>): Loading {
    return {
      id: 1 as Loading["id"],
      name: "Batch1",
      cassetteType: CASSETTE,
      slotId: null,
      flowStepId: null,
      mine: true,
      windows: windowsOf(CASSETTE),
      defaultWindow: defaultWindowOf(CASSETTE),
      chips: [],
      jobs: [],
      patterns: [],
      candidates: [],
      uploads: [],
      unanalyzedUploads: [],
      unresolvedPlacementCount: 0,
      ...parts,
    };
  }

  function jobOf(
    id: number,
    placements: Loading["jobs"][number]["placements"],
  ): Loading["jobs"][number] {
    return {
      id: id as JobId,
      name: `Job${id}`,
      currentNa: CURRENT,
      doseUcCm2: DOSE,
      scanStep: 8,
      minScanStep: 8,
      window: requireWindow(CASSETTE, "B"),
      placements,
      markers: TWO_MARKERS,
    };
  }

  function placementOf(
    id: number,
    stepId: number | null,
  ): Loading["jobs"][number]["placements"][number] {
    return {
      id: id as PlacementId,
      pattern: stepId === null ? null : { kind: "step", stepId: stepId as FlowStepId },
      letter: stepId === null ? null : "a",
      centerXUm: 0,
      centerYUm: 0,
      chipMarks: null,
    };
  }

  type StepPattern = Extract<Loading["patterns"][number], { kind: "step" }>;

  function patternOf(stepId: number, parts: Partial<StepPattern> = {}): StepPattern {
    return {
      kind: "step",
      stepId: stepId as FlowStepId,
      chipId: chipIdSchema.parse(1),
      chipName: "칩",
      position: 1,
      layoutId: null,
      layoutName: null,
      layoutLayers: PLAIN,
      patternSvgFileId: null,
      exposedLayers: null,
      region: null,
      letter: "a",
      ...parts,
    };
  }

  /**
   * A pattern loaded straight from one of this person's own uploads, which is
   * what an own-flow Batch's list holds.
   *
   * THE SAME LAYERS AND THE SAME NARROWING, which is the whole claim this file
   * has about the two sources: the dose and the beam current are the Job's, so a
   * pattern contributes its layer table and nothing else and an upload is priced
   * exactly as a step is.
   */
  function uploadOf(layoutId: number, parts: Partial<LayoutPattern> = {}): LayoutPattern {
    return {
      kind: "layout",
      layoutId: layoutId as LayoutPattern["layoutId"],
      layoutName: "one.gds",
      gdsByteSize: 1024,
      layoutLayers: PLAIN,
      patternSvgFileId: null,
      exposedLayers: null,
      region: null,
      letter: "a",
      ...parts,
    };
  }

  type LayoutPattern = Extract<Loading["patterns"][number], { kind: "layout" }>;

  function uploadPlacementOf(
    id: number,
    layoutId: number,
  ): Loading["jobs"][number]["placements"][number] {
    return {
      id: id as PlacementId,
      pattern: { kind: "layout", layoutId: layoutId as LayoutPattern["layoutId"] },
      letter: "a",
      centerXUm: 0,
      centerYUm: 0,
      chipMarks: null,
    };
  }

  /**
   * IN PLACEMENT ORDER AND NOT IN THE PATTERN LIST'S, which is why the two lists
   * here run opposite ways. Written the same way round, an implementation that
   * walked `loading.patterns` would pass and the docblock's claim would be
   * unpinned. Nothing about the price depends on the order -- it is a sum -- but
   * a reader reads the patterns against the placements.
   */
  it("takes each placement's pattern in placement order", () => {
    const one = jobOf(1, [placementOf(1, 11), placementOf(2, 10)]);
    const loading = loadingOf({
      jobs: [one],
      patterns: [
        patternOf(10, { exposedLayers: [{ layer: 1, datatype: 0 }] }),
        patternOf(11, { exposedLayers: null }),
      ],
    });
    expect(jobPatterns(loading, one)).toEqual([
      { layers: PLAIN, chosen: null },
      { layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] },
    ]);
  });

  /**
   * `노광을 안 할 수도 있는거니까 시간 모자라서.` A pattern taken out of the list
   * is one the machine will not shoot, and the placement row stays so a reader is
   * told their arrangement has a hole in it. Minutes that counted it would be
   * minutes for an exposure nobody is going to make.
   */
  it("drops a placement whose pattern is no longer in the list", () => {
    const one = jobOf(1, [placementOf(1, 10), placementOf(2, 11)]);
    const loading = loadingOf({ jobs: [one], patterns: [patternOf(10)] });
    expect(jobPatterns(loading, one)).toHaveLength(1);
    const reservation = reservationOf(batchJobs(loading));
    expect(reservation.patternsWritten).toBe(1);
    expect(reservation.patternAreaUm2).toBe(PATTERN_AREA);
  });

  /* `마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까 조심해!` A
     placement's chip marks sit on its row and are drawn, never shot, so the
     minutes are the minutes of the same placement without them. */
  it("prices a placement with chip marks as it prices the same placement without", () => {
    const plain = jobOf(1, [placementOf(1, 10)]);
    const marked = jobOf(1, [{ ...placementOf(1, 10), chipMarks: TWO_MARKERS }]);
    const priced = (job: Loading["jobs"][number]) =>
      reservationOf(batchJobs(loadingOf({ jobs: [job], patterns: [patternOf(10)] })));

    expect(priced(marked)).toEqual(priced(plain));
    expect(priced(marked).patternsWritten).toBe(1);
  });

  /** A source that was deleted, which `Placement.pattern` holds as null and the list cannot hold at all. */
  it("drops a placement whose source is gone", () => {
    const one = jobOf(1, [placementOf(1, null)]);
    expect(jobPatterns(loadingOf({ jobs: [one] }), one)).toEqual([]);
  });

  /**
   * AN UPLOAD IS PRICED EXACTLY AS A STEP IS, because the dose and the beam
   * current are the Job's and a pattern contributes its layer table and its
   * narrowing and nothing else. That is why a layout with no flow step behind it
   * can be priced at all.
   */
  it("prices a pattern loaded from an upload the same way", () => {
    const asUpload = loadingOf({
      jobs: [jobOf(1, [uploadPlacementOf(1, 7)])],
      patterns: [uploadOf(7, { exposedLayers: [{ layer: 1, datatype: 0 }] })],
    });
    const asStep = loadingOf({
      jobs: [jobOf(1, [placementOf(1, 7)])],
      patterns: [patternOf(7, { exposedLayers: [{ layer: 1, datatype: 0 }] })],
    });

    expect(jobPatterns(asUpload, asUpload.jobs[0])).toEqual([
      { layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] },
    ]);
    expect(reservationOf(batchJobs(asUpload))).toEqual(reservationOf(batchJobs(asStep)));
  });

  /**
   * THE TWO ID SPACES OVERLAP AND THE JOIN IS WHERE THAT WOULD BITE. Step 7 and
   * layout 7 are two patterns; a join on a bare id would price one of them twice
   * and the other never, and the total would come out right by luck on a Batch
   * where both write the same layers.
   */
  it("tells a step from an upload of the same number", () => {
    const one = jobOf(1, [uploadPlacementOf(1, 7), placementOf(2, 7)]);
    const loading = loadingOf({
      jobs: [one],
      patterns: [
        uploadOf(7, { exposedLayers: [{ layer: 1, datatype: 0 }] }),
        patternOf(7, { exposedLayers: null }),
      ],
    });
    expect(jobPatterns(loading, one)).toEqual([
      { layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] },
      { layers: PLAIN, chosen: null },
    ]);
  });

  it("leaves a Batch whose every pattern left the list with no figure to give", () => {
    const one = jobOf(1, [placementOf(1, 10)]);
    expect(estimateBatchExposure({ jobs: batchJobs(loadingOf({ jobs: [one], patterns: [] })) })).toEqual(
      { kind: "no_pattern" },
    );
  });

  /** The Batch's Jobs come out keyed by their own ids, which is how the card finds the radio's one. */
  it("reads a loading's Jobs in order, each with its own current and dose", () => {
    const loading = loadingOf({
      jobs: [
        jobOf(4, [placementOf(1, 10)]),
        { ...jobOf(9, [placementOf(2, 10)]), currentNa: 2, doseUcCm2: 240 },
      ],
      patterns: [patternOf(10)],
    });
    expect(batchJobs(loading).map((entry) => [entry.key, entry.beamCurrentNa, entry.doseUcCm2])).toEqual([
      [4, CURRENT, DOSE],
      [9, 2, 240],
    ]);
  });
});

import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { BatchExposureHeadline } from "@/app/(beta)/loadings/BatchExposure";
import {
  estimateBatchExposure,
  type BatchExposureEstimate,
  type BatchJobInput,
  type JobPattern,
} from "./batch-exposure";
import { PER_JOB_SECONDS, reserveExposedJobs } from "./slot-fit";
import { requirementSet } from "./slot-requirements";
import { translate, type DictKey } from "@/lib/i18n";
import { unbroken, withUnit } from "./fact-run";
import type { LayoutLayer } from "./layout-analysis";

/**
 * THE MINUTES ON THE BUILDER'S PAGE AGAINST THE MINUTES THE ARITHMETIC CHARGES,
 * read off a rendered document rather than off the component's source.
 *
 * batch-exposure.test.ts pins the answer to `reserveExposedJobs`'. What it cannot
 * see is the step between an answer and a reader, and that is where this
 * feature's serious defects live. `calculatedSeconds` is 11,688 where
 * `calculatedMinutes` is 195, so printing the wrong member of a correct
 * reservation is a page wrong by a factor of sixty that looks entirely
 * plausible.
 *
 * THE BREAKDOWN THIS FILE USED TO ASSERT IS GONE AND THE DELETION IS THE OWNER'S.
 * `Job 쪽에 뜨는 노광 관련 잡다한 정보들 없애달라니깐.` The Batch's four inputs and
 * the selected Job's write time were asserted here against `reserveExposedJobs`
 * too; what is left is the one figure the page still prints, checked the same
 * way. The arithmetic behind the deleted figures is unchanged and
 * batch-exposure.test.ts still holds every one of them.
 *
 * SO THE REFUSAL ARM MOVED UP WITH IT. The sentence was the block's and the row
 * said `계산 불가 (아래 참고)`; with no block, the row's one value cell is the
 * sentence, which is what the arm assertions below are now about.
 *
 * THE SAME LAYERS exposure-estimate-render.test.tsx AND THE HARNESS FIXTURE USE,
 * so one layout stands behind the figure asserted here, the figure asserted
 * there, and the figure a driven page shows.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function cellsOf(doc: Document): readonly string[] {
  return [...doc.querySelectorAll("dl.slot-facts > dd")].map((cell) => cell.textContent ?? "");
}

/**
 * The figure the top band prints, which is the Batch's answer and the whole of
 * what the band carries.
 */
function headlineOf(answer: BatchExposureEstimate): string {
  return cellsOf(documentOf(<BatchExposureHeadline answer={answer} />))[0] ?? "";
}

/** The reason the row carries in place of a figure, which is the same cell. */
function sentenceOf(answer: BatchExposureEstimate): string {
  return headlineOf(answer);
}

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
const THE_SET = requirementSet("kanc_ebeam_v1");
const DOSE = 350;
const CURRENT = 5;

function job(
  key: number,
  patterns: readonly JobPattern[],
  parts: Partial<BatchJobInput> = {},
): BatchJobInput {
  return { key, patterns, doseUcCm2: DOSE, beamCurrentNa: CURRENT, ...parts };
}

function answerFor(jobs: readonly BatchJobInput[]): BatchExposureEstimate {
  return estimateBatchExposure({ jobs });
}

/** The same Batch priced by a direct call, so the markup is checked against the arithmetic and not against a number. */
function chargedFor(jobs: readonly BatchJobInput[]) {
  return reserveExposedJobs({
    jobs: jobs.map((entry) => ({
      beamCurrentNa: entry.beamCurrentNa ?? 0,
      patterns: entry.patterns.map((pattern) => ({
        layers: pattern.layers,
        set: THE_SET,
        exposures: [{ doseUcCm2: entry.doseUcCm2 ?? 0, layers: pattern.chosen }],
      })),
    })),
  });
}

/** The headline fact, spelt as the band spells it, so a swap of its two figures fails here. */
function headline(calculated: number, max: number): string {
  return `${withUnit(String(calculated), "분")} ${unbroken(`(PEC 고려 최대 ${withUnit(String(max), "분")})`)}`;
}

describe("the minutes the top band prints", () => {
  it.each([
    ["one Job writing every layer", [job(1, [{ layers: PLAIN, chosen: null }])]],
    [
      "one Job holding the same layout twice",
      [
        job(1, [
          { layers: PLAIN, chosen: null },
          { layers: PLAIN, chosen: null },
        ]),
      ],
    ],
    [
      "two Jobs at two currents",
      [
        job(1, [{ layers: PLAIN, chosen: null }]),
        job(2, [{ layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] }], { beamCurrentNa: 2 }),
      ],
    ],
    [
      "four Jobs, one of them empty",
      [
        job(1, [{ layers: PLAIN, chosen: null }]),
        job(2, [{ layers: PLAIN, chosen: null }]),
        job(3, []),
        job(4, [{ layers: PLAIN, chosen: [{ layer: 2, datatype: 0 }] }]),
      ],
    ],
  ])("%s", (_name, jobs) => {
    const charged = chargedFor(jobs);
    expect(headlineOf(answerFor(jobs))).toBe(
      headline(charged.calculatedMinutes, charged.reservedMinutes),
    );
  });

  /**
   * ONE ROW AND NOTHING ELSE, WHICH IS THE INSTRUCTION THIS UNIT CARRIES. The
   * band is the only place on the page a figure about exposure is printed now, so
   * a second value appearing beside it is the clutter coming back rather than an
   * arithmetic fault.
   */
  it("prints one value and no breakdown beside it", () => {
    const answer = answerFor([job(1, [{ layers: PLAIN, chosen: null }])]);
    const doc = documentOf(<BatchExposureHeadline answer={answer} />);
    expect(cellsOf(doc)).toHaveLength(1);
    expect(doc.querySelectorAll("dl.slot-facts")).toHaveLength(1);
    expect(doc.querySelectorAll("dl.slot-facts > dt")).toHaveLength(1);
  });

  /**
   * THE DEFECT THE ARITHMETIC WAS CORRECTED FOR, ASSERTED AT THE SURFACE. A Job
   * that gains a pattern must move the printed minutes by its writing alone, and
   * a Batch that gains a Job must move them by one `PER_JOB_SECONDS` more than
   * its writing. Both are invisible in a screenshot and both are what the owner
   * corrected.
   */
  it("prints no more overhead for a Job that gained a pattern", () => {
    const oneJobs = [job(1, [{ layers: PLAIN, chosen: null }])];
    const twoJobs = [
      job(1, [
        { layers: PLAIN, chosen: null },
        { layers: PLAIN, chosen: null },
      ]),
    ];
    const one = chargedFor(oneJobs);
    const two = chargedFor(twoJobs);
    // 8.220 mm² × 350 µC/cm² × 1e-8 = 28.77 µC over 0.005 µA is 5754 s of
    // writing, and the second pattern adds that and nothing else.
    expect(two.calculatedSeconds - one.calculatedSeconds).toBeCloseTo(5_754, 6);
    expect(one.calculatedSeconds).toBeCloseTo(5_754 + 120 + PER_JOB_SECONDS, 6);
    expect(headlineOf(answerFor(twoJobs))).toBe(
      headline(two.calculatedMinutes, two.reservedMinutes),
    );
  });

  it("prints exactly one more setup for a Batch that gained a Job", () => {
    const together = chargedFor([
      job(1, [
        { layers: PLAIN, chosen: null },
        { layers: PLAIN, chosen: null },
      ]),
    ]);
    const jobs = [
      job(1, [{ layers: PLAIN, chosen: null }]),
      job(2, [{ layers: PLAIN, chosen: null }]),
    ];
    const apart = chargedFor(jobs);
    expect(apart.calculatedSeconds - together.calculatedSeconds).toBeCloseTo(PER_JOB_SECONDS, 6);
    expect(headlineOf(answerFor(jobs))).toBe(
      headline(apart.calculatedMinutes, apart.reservedMinutes),
    );
  });

  /** The member that would be wrong by a factor of sixty, named so an edit fails here. */
  it("prints whole minutes and never the seconds behind them", () => {
    const answer = answerFor([job(1, [{ layers: PLAIN, chosen: null }])]);
    if (answer.kind !== "estimated") throw new Error("the one-Job case stopped estimating");
    const printed = headlineOf(answer);
    expect(printed).toContain(String(answer.reservation.calculatedMinutes));
    expect(printed).not.toContain(String(answer.reservation.calculatedSeconds));
    expect(printed).not.toContain(String(Math.round(answer.reservation.maxSeconds)));
  });

  /**
   * The current is each Job's here and the slot's at the booking gate, which is
   * the division this surface has to admit to. A sweep says the figure reaches
   * the markup at every setting the column runs at rather than at the one
   * somebody looked at.
   */
  it.each([0.5, 1, 2, 5, 10, 20])("prices a two-Job Batch whose second Job runs at %s nA", (nA) => {
    const jobs = [
      job(1, [{ layers: PLAIN, chosen: [{ layer: 1, datatype: 0 }] }]),
      job(2, [{ layers: PLAIN, chosen: [{ layer: 2, datatype: 0 }] }], { beamCurrentNa: nA }),
    ];
    const charged = chargedFor(jobs);
    expect(headlineOf(answerFor(jobs))).toBe(
      headline(charged.calculatedMinutes, charged.reservedMinutes),
    );
  });
});

/**
 * Each refusal keeps the row and its value IS the reason. An arm that fell
 * through to the figure would render a `dd` reading `undefined`, and the
 * placeholder that used to stand there said `계산 불가 (아래 참고)` about a block
 * this unit deleted, which is a reader sent to an empty place.
 */
describe("the sentences a refusal draws", () => {
  const ARMS = ["current_missing", "dose_missing", "no_pattern", "no_exposed_layer"] as const;

  /**
   * The arm-to-sentence table spelt a second time, so the band's value is checked
   * against the dictionary rather than against whatever the component reached
   * for. A component's own table cannot catch two arms wired to one key.
   */
  const REFUSAL_KEY: Readonly<Record<(typeof ARMS)[number], DictKey>> = {
    current_missing: "betaLoadingJobExposureNoCurrent",
    dose_missing: "betaLoadingJobExposureNoDose",
    no_pattern: "betaLoadingBatchExposureNoPattern",
    no_exposed_layer: "betaLoadingBatchExposureNoLayer",
  };

  it("has a different sentence per arm and none of them is empty", () => {
    const sentences = ARMS.map((kind) => sentenceOf({ kind }));
    for (const sentence of sentences) expect(sentence.length).toBeGreaterThan(0);
    expect(new Set(sentences).size).toBe(ARMS.length);
  });

  /**
   * THE ROW IS THERE WHATEVER THE ANSWER IS, AND IT IS THE SAME ROW. A band one
   * line tall on one Batch and absent on the next is a page that jumps as the
   * select moves, so a refusal keeps the heading, keeps the one value cell, and
   * spends it on the reason rather than on a placeholder in front of one.
   */
  it.each(ARMS)("keeps the band's row for %s and spends its value on the reason", (kind) => {
    const doc = documentOf(<BatchExposureHeadline answer={{ kind }} />);
    expect(doc.querySelector("dl.slot-facts")?.getAttribute("data-exposure-answer")).toBe(kind);
    expect(cellsOf(doc)).toHaveLength(1);
    expect(cellsOf(doc)[0]).toBe(translate(REFUSAL_KEY[kind], "ko"));
  });

  /**
   * THE POINTER IS WHAT THIS UNIT TOOK OUT. Nothing below the band holds a
   * reason any more, so nothing in the band may send a reader down to one.
   */
  it.each(ARMS)("sends the reader nowhere else for %s", (kind) => {
    expect(sentenceOf({ kind })).not.toContain("아래 참고");
  });

  /** A probe for the Batch's answer must find the row and only the row. */
  it("carries the answer attribute once", () => {
    const doc = documentOf(<BatchExposureHeadline answer={{ kind: "no_pattern" }} />);
    expect(doc.querySelectorAll("[data-exposure-answer]")).toHaveLength(1);
  });

  /**
   * THE ONE A CALCULATOR IS TEMPTED TO ANSWER WITH `2 분`. A Batch nobody has
   * dragged a pattern into is the state every Batch is born in, and the
   * arithmetic over nothing written answers the bare calibration.
   */
  it("asks for a pattern rather than pricing a Batch that holds none", () => {
    expect(sentenceOf(answerFor([]))).toBe(sentenceOf({ kind: "no_pattern" }));
    expect(sentenceOf(answerFor([job(1, [])]))).toBe(sentenceOf({ kind: "no_pattern" }));
  });

  /**
   * NARROWED TO THE FIELD BLOCKS AND NOT TO THE MARKERS, WHICH THIS CASE NAMED
   * UNTIL THE OWNER SPLIT THE TWO. A pick that names the marker layer writes it,
   * so it is a price and not a refusal now; the field blocks are the one layer
   * no pick can reach, which is what a Batch narrowed to nothing has to be made
   * of.
   */
  it("says the layers write nothing for patterns narrowed to the field blocks", () => {
    expect(
      sentenceOf(
        answerFor([
          job(1, [{ layers: [...PLAIN, FIELD_BLOCKS], chosen: [{ layer: 100, datatype: 0 }] }]),
        ]),
      ),
    ).toBe(sentenceOf({ kind: "no_exposed_layer" }));
  });

  /** The Batch's two sentences name the Batch, so a reader knows the whole Batch is empty and not one Job. */
  it("names the Batch in the sentence a Batch with no pattern gets", () => {
    expect(sentenceOf({ kind: "no_pattern" })).toContain("Batch");
    expect(sentenceOf({ kind: "no_exposed_layer" })).toContain("Batch");
  });
});

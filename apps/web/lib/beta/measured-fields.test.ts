import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { listedChoice, typedChoice } from "./choice";
import { NBSP } from "./fact-run";
import { labelled } from "./flow-fields";
import {
  coatRowsOf,
  keepsMeasurement,
  measuredBoxesOf,
  offeredMeasurement,
  rowThicknesses,
  rowsTakingTyping,
  thicknessesFrom,
} from "./measured-fields";
import { STEP_TYPES } from "./step-registry";

const ko = (key: Parameters<typeof translate>[0]) => translate(key, "ko");
const keysOf = (stepType: Parameters<typeof measuredBoxesOf>[0], planned = {}) =>
  measuredBoxesOf(stepType, planned).map((box) => box.key);
const labelsOf = (stepType: Parameters<typeof measuredBoxesOf>[0]) =>
  measuredBoxesOf(stepType, {}).map((box) => ko(box.label));

const ZEP = listedChoice(7);
const PRIMER = listedChoice(9);

describe("the boxes each process measures", () => {
  it("asks an etch for the step height before and after the strip, and nothing else", () => {
    expect(keysOf("etch")).toEqual(["stepHeightBeforeStripNm", "stepHeightAfterStripNm"]);
    expect(labelsOf("etch")).toEqual(["strip 전 단차 (nm)", "strip 후 단차 (식각 깊이) (nm)"]);
    expect(keysOf("etch", { maskType: "hardmask", hardBake: "yes" })).toEqual([
      "stepHeightBeforeStripNm",
      "stepHeightAfterStripNm",
    ]);
  });

  it("asks a deposition and a CVD for 두께 and a polish for 표면조도", () => {
    expect(keysOf("cvd")).toEqual(["thicknessNm"]);
    expect(labelsOf("cvd")).toEqual(["두께 (nm)"]);
    expect(keysOf("metal_deposition")).toEqual(["thicknessNm"]);
    expect(labelsOf("metal_deposition")).toEqual(["두께 (nm)"]);
    expect(keysOf("cmp")).toEqual(["roughnessNm"]);
    expect(labelsOf("cmp")).toEqual(["표면조도 (nm)"]);
  });

  it("gives chip prep, e-beam, clean, dicing and a custom step no measured box", () => {
    for (const stepType of ["chip_prep", "ebeam_litho", "cleaning", "dicing", "custom"] as const) {
      expect(keysOf(stepType)).toEqual([]);
    }
  });

  it("keeps a photolithography's figures, gated by its own PEB answer", () => {
    expect(keysOf("photolitho")).toEqual(["exposureMjCm2", "developS"]);
    expect(keysOf("photolitho", { peb: "yes" })).toEqual(["exposureMjCm2", "pebC", "pebS", "developS"]);
  });

  it("draws a coat's thicknesses as rows, not as boxes", () => {
    expect(keysOf("resist_coating", { dehydrationBake: "yes", rfAshing: "yes" })).toEqual([]);
  });

  it("puts each label's unit behind the figure where a line prints it", () => {
    const line = (stepType: Parameters<typeof measuredBoxesOf>[0], at: number) =>
      labelled(ko(measuredBoxesOf(stepType, {})[at].label), "180").replaceAll(NBSP, " ");
    expect(line("etch", 0)).toBe("strip 전 단차 180 nm");
    expect(line("etch", 1)).toBe("strip 후 단차 (식각 깊이) 180 nm");
    expect(line("cmp", 0)).toBe("표면조도 180 nm");
  });

  it("names a plan field for the placeholder only where the plan has the same figure", () => {
    const planned = Object.fromEntries(
      STEP_TYPES.map((stepType) => [
        stepType,
        measuredBoxesOf(stepType, { peb: "yes" }).flatMap((box) =>
          box.plannedFrom === undefined ? [] : [box.plannedFrom],
        ),
      ]),
    );
    expect(planned.cvd).toEqual(["thicknessNm"]);
    expect(planned.photolitho).toEqual(["exposureMjCm2", "pebC", "pebS", "developS"]);
    expect(planned.etch).toEqual([]);
    expect(planned.metal_deposition).toEqual([]);
    expect(planned.cmp).toEqual([]);
  });
});

describe("a coat's measured rows", () => {
  const plan = {
    stages: [
      { resist: PRIMER, rpm: 3000 },
      { resist: ZEP, rpm: 4000, thicknessNm: 300 },
      { resist: typedChoice("ma-N 2403") },
    ],
  };

  it("are one per stage naming a resist, carrying the stage's number and planned speed", () => {
    expect(coatRowsOf(plan)).toEqual([
      { stage: 1, resist: PRIMER, rpm: 3000, targetNm: undefined },
      { stage: 2, resist: ZEP, rpm: 4000, targetNm: 300 },
      { stage: 3, resist: typedChoice("ma-N 2403"), rpm: undefined, targetNm: undefined },
    ]);
    expect(coatRowsOf({})).toEqual([]);
  });

  it("store each figure as its own resist, speed and thickness, with no speed when the stage has none", () => {
    expect(thicknessesFrom(coatRowsOf(plan), [undefined, 310, 520])).toEqual([
      { resist: ZEP, rpm: 4000, thicknessNm: 310 },
      { resist: typedChoice("ma-N 2403"), thicknessNm: 520 },
    ]);
  });

  it("read a stored figure back onto the stage that spun that resist at that speed", () => {
    const points = [{ resist: ZEP, rpm: 4000, thicknessNm: 310 }];
    expect(rowThicknesses(coatRowsOf(plan), points)).toEqual([undefined, 310, undefined]);
    const respun = { stages: [{ resist: ZEP, rpm: 3000, thicknessNm: 300 }] };
    expect(rowThicknesses(coatRowsOf(respun), points)).toEqual([undefined]);
  });

  it("fill two stages of the same resist at the same speed in order", () => {
    const twice = { stages: [{ resist: ZEP, rpm: 4000 }, { resist: ZEP, rpm: 4000 }] };
    const points = [
      { resist: ZEP, rpm: 4000, thicknessNm: 300 },
      { resist: ZEP, rpm: 4000, thicknessNm: 610 },
    ];
    expect(rowThicknesses(coatRowsOf(twice), points)).toEqual([300, 610]);
  });

  /**
   * A point names no stage, so with the first of two such stages empty a figure
   * typed into the second would read back onto the first mid-keystroke. The
   * second waits instead.
   */
  it("take typing on a repeated stage only once the stage before it holds a figure", () => {
    const twice = { stages: [{ resist: ZEP, rpm: 4000 }, { resist: ZEP, rpm: 3000 }, { resist: ZEP, rpm: 4000 }] };
    const rows = coatRowsOf(twice);
    expect(rowsTakingTyping(rows, [undefined, undefined, undefined])).toEqual([true, true, false]);
    expect(rowsTakingTyping(rows, [300, undefined, undefined])).toEqual([true, true, true]);
  });
});

describe("what a save of the measured boxes stores", () => {
  it("drops a figure the step type does not measure", () => {
    expect(
      offeredMeasurement("etch", {}, { stepHeightAfterStripNm: 180, durationS: 195 }),
    ).toEqual({ stepHeightAfterStripNm: 180 });
    expect(offeredMeasurement("photolitho", {}, { pebC: 110, exposureMjCm2: 90 })).toEqual({
      exposureMjCm2: 90,
    });
  });

  it("drops a coat figure whose stage the plan no longer has, and stores nothing for none", () => {
    const actual = {
      resistThicknesses: [
        { resist: ZEP, rpm: 4000, thicknessNm: 310 },
        { resist: ZEP, rpm: 6000, thicknessNm: 250 },
      ],
    };
    expect(offeredMeasurement("resist_coating", { stages: [{ resist: ZEP, rpm: 4000 }] }, actual)).toEqual({
      resistThicknesses: [{ resist: ZEP, rpm: 4000, thicknessNm: 310 }],
    });
    expect(offeredMeasurement("resist_coating", { stages: [{ resist: ZEP, rpm: 5000 }] }, actual)).toEqual({});
  });
});

describe("whether a new measurement keeps the stored one", () => {
  const twice = { stages: [{ resist: ZEP, rpm: 4000 }, { resist: ZEP, rpm: 4000 }] };
  const coats = (...nm: number[]) => ({
    resistThicknesses: nm.map((thicknessNm) => ({ resist: ZEP, rpm: 4000, thicknessNm })),
  });

  it("lets figures be added to it and none be changed or dropped", () => {
    const stored = { stepHeightBeforeStripNm: 640 };
    const after = { stepHeightAfterStripNm: 410 };
    expect(keepsMeasurement("etch", {}, stored, { ...stored, ...after })).toBe(true);
    expect(keepsMeasurement("etch", {}, stored, after)).toBe(false);
    expect(keepsMeasurement("etch", {}, stored, { stepHeightBeforeStripNm: 600, ...after })).toBe(false);
    expect(keepsMeasurement("etch", {}, null, after)).toBe(true);
  });

  it("reads a coat by its rows, so a second coat may join the first and not replace it", () => {
    expect(keepsMeasurement("resist_coating", twice, coats(390), coats(390, 395))).toBe(true);
    expect(keepsMeasurement("resist_coating", twice, coats(390), coats(395))).toBe(false);
    expect(keepsMeasurement("resist_coating", twice, null, coats(395))).toBe(true);
  });
});

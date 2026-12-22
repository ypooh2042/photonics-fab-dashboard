import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { COMMISSION_BODY } from "./commissions";
import {
  MAX_PATTERNINGS,
  RECOMMENDED_FLOW,
  recipeAnswersSchema,
  recommendedFlow,
  recommendedWrites,
  type RecipeAnswers,
} from "./recommended-flow";
import { STEP_REGISTRY, STEP_TYPES, type StepType } from "./step-registry";

/**
 * The recommended flow against the owner's own list, position by position.
 *
 * Two halves, and the second is the one that catches the failure a screenshot
 * cannot. The first holds the generated step types against the eleven the owner
 * wrote out. The second holds the names those types render as against the eleven
 * he typed, so renaming a step type's dictionary entry fails here instead of
 * leaving a recipe that says something the lab does not call that step.
 */

function answers(patternings: number, metal: boolean): RecipeAnswers {
  return { patternings, metal };
}

/**
 * 기본 flow는 칩 준비 -> 표면 세정 -> 레지스트 도포 -> 전자빔리소그래피 -> 식각
 * -> 표면 세정 -> 화학기상증착 -> 표면세정 -> 화학기상증착 -> 칩 다이싱 ->
 * 표면세정.
 *
 * Transcribed from the owner's item and nowhere else, which is the point of
 * writing it out again here rather than importing RECOMMENDED_FLOW: a test that
 * read the table it is checking would pass on any table.
 */
const OWNERS_BASE_FLOW: readonly StepType[] = [
  "chip_prep",
  "cleaning",
  "resist_coating",
  "ebeam_litho",
  "etch",
  "cleaning",
  "cvd",
  "cleaning",
  "cvd",
  "dicing",
  "cleaning",
];

/**
 * The same eleven as the surface draws them.
 *
 * The owner wrote 화학기상증착 and the dictionary says 화학기상증착(CVD), which
 * is the registry's name and therefore the right one: his shorthand is the same
 * step. Every other name here is his, character for character, 표면세정 written
 * with the space the dictionary gives it.
 */
const OWNERS_BASE_NAMES: readonly string[] = [
  "칩 준비",
  "표면 세정",
  "레지스트 도포",
  "전자빔리소그래피",
  "식각",
  "표면 세정",
  "화학기상증착(CVD)",
  "표면 세정",
  "화학기상증착(CVD)",
  "칩 다이싱",
  "표면 세정",
];

function koreanNames(flow: readonly StepType[]): readonly string[] {
  return flow.map((stepType) => translate(STEP_REGISTRY[stepType].label, "ko"));
}

const PATTERNING_CYCLE: readonly StepType[] = ["resist_coating", "ebeam_litho", "etch", "cleaning"];
const METAL_BLOCK: readonly StepType[] = [
  "cleaning",
  "resist_coating",
  "photolitho",
  "metal_deposition",
  "cleaning",
];

describe("the standard flow", () => {
  it("is the owner's eleven steps, in his order", () => {
    expect(recommendedFlow(answers(1, false))).toEqual(OWNERS_BASE_FLOW);
  });

  it("renders as the eleven names he wrote", () => {
    expect(koreanNames(recommendedFlow(answers(1, false)))).toEqual(OWNERS_BASE_NAMES);
  });

  it("cleans four times and deposits two films", () => {
    const flow = recommendedFlow(answers(1, false));
    expect(flow.filter((stepType) => stepType === "cleaning")).toHaveLength(4);
    expect(flow.filter((stepType) => stepType === "cvd")).toHaveLength(2);
    expect(flow.filter((stepType) => stepType === "ebeam_litho")).toHaveLength(1);
  });
});

describe("the two expansions", () => {
  it("repeats the patterning cycle in place, once per exposure", () => {
    for (const patternings of [1, 2, 3, MAX_PATTERNINGS]) {
      const flow = recommendedFlow(answers(patternings, false));
      const cycles = Array.from({ length: patternings }, () => PATTERNING_CYCLE).flat();
      expect(flow).toEqual([
        "chip_prep",
        "cleaning",
        ...cycles,
        "cvd",
        "cleaning",
        "cvd",
        "dicing",
        "cleaning",
      ]);
    }
  });

  it("counts one exposure per patterning and leaves the rest of the flow alone", () => {
    const base = recommendedFlow(answers(1, false));
    for (const patternings of [2, 3, 7]) {
      const flow = recommendedFlow(answers(patternings, false));
      expect(flow.filter((stepType) => stepType === "ebeam_litho")).toHaveLength(patternings);
      expect(flow).toHaveLength(base.length + PATTERNING_CYCLE.length * (patternings - 1));
      expect(flow.filter((stepType) => stepType === "cvd")).toHaveLength(2);
    }
  });

  it("puts the metal block after the last film and before the dicing", () => {
    const flow = recommendedFlow(answers(1, true));
    expect(flow).toEqual([
      "chip_prep",
      "cleaning",
      ...PATTERNING_CYCLE,
      "cvd",
      "cleaning",
      "cvd",
      ...METAL_BLOCK,
      "dicing",
      "cleaning",
    ]);
    expect(flow.lastIndexOf("cvd")).toBeLessThan(flow.indexOf("metal_deposition"));
    expect(flow.indexOf("metal_deposition")).toBeLessThan(flow.indexOf("dicing"));
  });

  it("adds nothing for metal when the answer is no", () => {
    const flow = recommendedFlow(answers(3, false));
    expect(flow).not.toContain("metal_deposition");
    expect(flow).not.toContain("photolitho");
  });

  it("expands both at once without either moving the other", () => {
    const flow = recommendedFlow(answers(3, true));
    const cycles = Array.from({ length: 3 }, () => PATTERNING_CYCLE).flat();
    expect(flow).toEqual([
      "chip_prep",
      "cleaning",
      ...cycles,
      "cvd",
      "cleaning",
      "cvd",
      ...METAL_BLOCK,
      "dicing",
      "cleaning",
    ]);
  });
});

describe("the table itself", () => {
  it("names only step types the registry has", () => {
    for (const segment of RECOMMENDED_FLOW) {
      for (const stepType of segment.steps) {
        expect(STEP_TYPES).toContain(stepType);
        expect(STEP_REGISTRY[stepType].label).toBeTruthy();
      }
    }
  });

  it("gives every named step type a name in both languages", () => {
    for (const stepType of new Set(recommendedFlow(answers(MAX_PATTERNINGS, true)))) {
      expect(translate(STEP_REGISTRY[stepType].label, "ko").trim()).not.toBe("");
      expect(translate(STEP_REGISTRY[stepType].label, "en").trim()).not.toBe("");
    }
  });

  it("marks as a body only a segment that starts with the commission body", () => {
    const bodies = RECOMMENDED_FLOW.filter((segment) => segment.body === true);
    expect(bodies).toHaveLength(1);
    for (const segment of bodies) {
      expect(segment.steps.slice(0, COMMISSION_BODY.length)).toEqual([...COMMISSION_BODY]);
    }
  });
});

describe("what gets written", () => {
  it("makes one commission per cycle on a commissioned chip", () => {
    const writes = recommendedWrites(answers(2, false), true);
    expect(writes.filter((write) => write.kind === "commission")).toHaveLength(2);
    expect(writes.map((write) => (write.kind === "commission" ? "의뢰" : write.stepType))).toEqual([
      "chip_prep",
      "cleaning",
      "의뢰",
      "cleaning",
      "의뢰",
      "cleaning",
      "cvd",
      "cleaning",
      "cvd",
      "dicing",
      "cleaning",
    ]);
  });

  it("makes no commission on a self-run chip, and the same flow", () => {
    const writes = recommendedWrites(answers(2, true), false);
    expect(writes.filter((write) => write.kind === "commission")).toHaveLength(0);
    expect(writes.map((write) => (write.kind === "commission" ? null : write.stepType))).toEqual([
      ...recommendedFlow(answers(2, true)),
    ]);
  });

  it("writes the same flow either way, once a body is expanded", () => {
    for (const patternings of [1, 2, 4]) {
      for (const metal of [false, true]) {
        const expanded = recommendedWrites(answers(patternings, metal), true).flatMap((write) =>
          write.kind === "commission" ? [...COMMISSION_BODY] : [write.stepType],
        );
        expect(expanded).toEqual([...recommendedFlow(answers(patternings, metal))]);
      }
    }
  });

  it("leaves the metal block's coat loose, because a photolithography is not an exposure", () => {
    const writes = recommendedWrites(answers(1, true), true);
    const afterBody = writes.slice(writes.findIndex((write) => write.kind === "commission") + 1);
    expect(afterBody.filter((write) => write.kind === "commission")).toHaveLength(0);
    expect(afterBody.map((write) => (write.kind === "step" ? write.stepType : null))).toContain(
      "resist_coating",
    );
  });
});

describe("the answers a designer may give", () => {
  it("takes one exposure and no metal", () => {
    expect(recipeAnswersSchema.parse({ patternings: 1, metal: false })).toEqual(answers(1, false));
  });

  it("refuses none, a fraction, and more than the cap", () => {
    for (const patternings of [0, -1, 1.5, MAX_PATTERNINGS + 1]) {
      expect(
        recipeAnswersSchema.safeParse({ patternings, metal: false }).success,
      ).toBe(false);
    }
  });

  it("refuses a missing metal answer rather than guessing one", () => {
    expect(recipeAnswersSchema.safeParse({ patternings: 1 }).success).toBe(false);
  });

  /**
   * Whether an exposure is aligned is each e-beam step's own answer, so the
   * generator asks nothing about it and an old client's answer is not kept.
   */
  it("asks nothing about the kind of exposure", () => {
    expect(recipeAnswersSchema.parse({ patternings: 1, metal: false, exposureKind: "aligned" })).toEqual(
      answers(1, false),
    );
  });
});

/**
 * The one fact the two halves of this module share and neither states.
 *
 * recommendedFlow expands a commission write back into COMMISSION_BODY to count
 * it, flows.ts sizes the write by that count, and the line a designer reads
 * before pressing comes from the same place. All three are right only while a
 * commission write is exactly the body's three rows and nothing else, which is a
 * property of the table rather than of any of them. A segment marked as a body
 * with a step in front of the three would break the count in three places at
 * once and the tests above would all still pass.
 */
describe("a commission write is exactly the body", () => {
  it("costs the same rows whether the chip commissions it or not", () => {
    for (const patternings of [1, 2, 5, MAX_PATTERNINGS]) {
      for (const metal of [false, true]) {
        const loose = recommendedWrites(answers(patternings, metal), false);
        const grouped = recommendedWrites(answers(patternings, metal), true);
        const rows = grouped.reduce(
          (count, write) => count + (write.kind === "commission" ? COMMISSION_BODY.length : 1),
          0,
        );
        expect(rows).toBe(loose.length);
        expect(rows).toBe(recommendedFlow(answers(patternings, metal)).length);
      }
    }
  });

  it("takes the three steps out of the segment it was made from, and leaves the rest", () => {
    const segment = RECOMMENDED_FLOW.find((held) => held.body === true);
    const grouped = recommendedWrites(answers(1, false), true);
    const after = grouped.slice(grouped.findIndex((write) => write.kind === "commission") + 1);
    expect(after.slice(0, (segment?.steps.length ?? 0) - COMMISSION_BODY.length)).toEqual(
      segment?.steps.slice(COMMISSION_BODY.length).map((stepType) => ({ kind: "step", stepType })),
    );
  });
});

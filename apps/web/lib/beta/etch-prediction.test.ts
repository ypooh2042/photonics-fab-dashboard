import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice, type Choice } from "./choice";
import {
  etchMaskFor,
  hardBakeStandardForEtch,
  seededHardBake,
  seededHardBakeForEtch,
  etchRateOf,
  etchRecipeForStep,
  fixedEtchConditions,
  maskOutlookFor,
  maskSeedForEtch,
  seededMaskThickness,
  selectivityFor,
  type MaskingStep,
} from "./etch-prediction";
import { predictedDepthNm, predictionRateOf } from "./etch-fit";
import type { CatalogDetails, StepType } from "./step-registry";

/** The depth and the verdict as the pane computes them from a recipe with no fit beside it. */
function depthFromRecipe(details: CatalogDetails, durationS: unknown): number | null {
  return predictedDepthNm(predictionRateOf(details, null), durationS);
}

function outlookFromRecipe(
  depthNm: number | null,
  details: CatalogDetails,
  mask: Parameters<typeof maskOutlookFor>[2],
): ReturnType<typeof maskOutlookFor> {
  return maskOutlookFor(depthNm, mask === null ? null : selectivityFor(details, mask.material), mask);
}

/**
 * The arithmetic a designer is told their chip survives on.
 *
 * Every figure in this file is invented. The one measured fact it encodes about
 * the lab is structural rather than numeric: its etch recipe's selectivity is
 * below 1, meaning the resist goes faster than the film it masks, so a
 * selectivity under 1 is the ordinary case here and not an edge.
 */

/** The translator a page would pass, printing the dictionary key so a label swap is visible in the assertion. */
const t = (key: string) => key;

/**
 * A coat of one film, which is one stage.
 *
 * The resist and the target thickness are one stage's two facts now, which is
 * what the move did to this helper: a coat used to name one resist beside a
 * step-level thickness, and pairing a resist from one film with a thickness from
 * another is the one thing maskSeedForEtch must never do.
 */
function coat(
  position: number,
  stage: Record<string, unknown>,
  // Widened, because listedChoice infers the literal id and a default of
  // listedChoice(1) would narrow every caller's resist to Choice<1>.
  resist: Choice | undefined = listedChoice(1),
): MaskingStep {
  return {
    position,
    stepType: "resist_coating",
    params: { stages: [{ ...(resist === undefined ? {} : { resist }), ...stage }] },
  };
}

/** A coat of several films, bottom to top, each stage exactly as given. */
function coats(position: number, stages: readonly Record<string, unknown>[]): MaskingStep {
  return { position, stepType: "resist_coating", params: { stages } };
}

function step(position: number, stepType: StepType): MaskingStep {
  return { position, stepType, params: {} };
}

describe("the depth a recipe reaches", () => {
  /**
   * The owner's own arithmetic, 식각 레시피에 기록되어 있는 식각률을 기반으로
   * 식각 깊이가 어떻게 되는지 계산하여. 120 nm/min for 30 s is half a minute of
   * it, so 60 nm, which is a figure checkable by eye.
   */
  it("is the recipe's rate times the time in minutes", () => {
    expect(depthFromRecipe({ etchRateNmPerMin: 120 }, 30)).toBe(60);
    expect(depthFromRecipe({ etchRateNmPerMin: 120 }, 60)).toBe(120);
    expect(depthFromRecipe({ etchRateNmPerMin: 50 }, 90)).toBe(75);
  });

  /** Per minute and not per second, which is the one way this formula can be wrong by a factor of sixty. */
  it("divides by sixty, so a rate per minute is not read as a rate per second", () => {
    expect(depthFromRecipe({ etchRateNmPerMin: 60 }, 1)).toBe(1);
    expect(depthFromRecipe({ etchRateNmPerMin: 60 }, 1)).not.toBe(60);
  });

  it("has no answer for a recipe that states no rate, which is a sentence rather than a zero", () => {
    expect(depthFromRecipe({}, 30)).toBeNull();
    expect(depthFromRecipe({ etchRateNmPerMin: 0 }, 30)).toBeNull();
    expect(depthFromRecipe({ etchRateNmPerMin: "120" }, 30)).toBeNull();
  });

  it("has no answer for a step nobody has typed a time into", () => {
    expect(depthFromRecipe({ etchRateNmPerMin: 120 }, undefined)).toBeNull();
    expect(depthFromRecipe({ etchRateNmPerMin: 120 }, 0)).toBeNull();
    expect(depthFromRecipe({ etchRateNmPerMin: 120 }, "30")).toBeNull();
  });

  it("reads the rate back on its own, because the pane prints it beside the depth", () => {
    expect(etchRateOf({ etchRateNmPerMin: 120 })).toBe(120);
    expect(etchRateOf({})).toBeNull();
  });
});

describe("the selectivity against one resist", () => {
  const recipe: CatalogDetails = {
    selectivities: [
      { resist: { kind: "listed", optionId: 1 }, ratio: 0.5 },
      { resist: { kind: "typed", text: "SU-8 3005" }, ratio: 3 },
      { resist: { kind: "listed", optionId: 9 } },
    ],
  };

  it("is the row's ratio for a resist the recipe names", () => {
    expect(selectivityFor(recipe, listedChoice(1))).toBe(0.5);
    expect(selectivityFor(recipe, typedChoice("SU-8 3005"))).toBe(3);
  });

  /**
   * The state that makes the owner's 선택비 정보가 없습니다 sentence reachable,
   * which is the whole reason the list is added to one resist at a time rather
   * than listing every resist with a blank box.
   */
  it("is null for a resist the recipe names no row for", () => {
    expect(selectivityFor(recipe, listedChoice(5))).toBeNull();
    expect(selectivityFor(recipe, typedChoice("AZ5214"))).toBeNull();
    expect(selectivityFor({}, listedChoice(1))).toBeNull();
  });

  /** A named resist with no measured figure is the same answer, because the page can work out nothing either way. */
  it("is null for a row the manager named and has not measured", () => {
    expect(selectivityFor(recipe, listedChoice(9))).toBeNull();
  });
});

describe("what the etch's resist boxes open at", () => {
  it("is the nearest coating step above it", () => {
    const flow = [
      coat(1, { thicknessNm: 300 }, listedChoice(1)),
      step(2, "ebeam_litho"),
      step(3, "etch"),
      step(4, "cleaning"),
      coat(5, { thicknessNm: 500 }, listedChoice(7)),
      step(6, "etch"),
    ];
    expect(maskSeedForEtch(flow, 3)).toEqual({
      material: listedChoice(1),
      thicknessNm: 300,
    });
    expect(maskSeedForEtch(flow, 6)).toEqual({
      material: listedChoice(7),
      thicknessNm: 500,
    });
  });

  /** A coating below the etch coats whatever comes after it, so it cannot be this etch's mask. */
  it("ignores a coating step below the etch", () => {
    expect(
      maskSeedForEtch([step(1, "etch"), coat(2, { thicknessNm: 300 })], 1),
    ).toBeNull();
  });

  /** One answer for every way the question has no answer, because the page says the same thing in each. */
  it("is null when no stage above it names both a material and a thickness", () => {
    expect(
      maskSeedForEtch([step(1, "cleaning"), step(2, "etch")], 2),
    ).toBeNull();
    expect(maskSeedForEtch([coats(1, []), step(2, "etch")], 2)).toBeNull();
    // A stage with a thickness and no material. Spelled out rather than passing
    // `undefined` to `coat`, which would take its default: a default parameter
    // fires on an explicit undefined too, and this case asserts the opposite of
    // what that would have tested.
    expect(
      maskSeedForEtch([coats(1, [{ thicknessNm: 300 }]), step(2, "etch")], 2),
    ).toBeNull();
    expect(maskSeedForEtch([coat(1, {}), step(2, "etch")], 2)).toBeNull();
    expect(
      maskSeedForEtch([coat(1, { thicknessNm: 0 }), step(2, "etch")], 2),
    ).toBeNull();
    expect(
      maskSeedForEtch([coat(1, { thicknessNm: "300" }), step(2, "etch")], 2),
    ).toBeNull();
    // The parameter the old shape held it under. A step that still carries one
    // has not been migrated, and reading it would be this module answering off a
    // key no form writes.
    const legacy: MaskingStep = {
      position: 1,
      stepType: "resist_coating",
      params: { thicknessNm: 300, resist: listedChoice(1) },
    };
    expect(maskSeedForEtch([legacy, step(2, "etch")], 2)).toBeNull();
  });

  /**
   * THE DECISION THE STAGE LIST FORCED, and the direction of its error.
   *
   * The last stage naming both is the mask: the coat is spun bottom to top and
   * the plasma meets the top film first, which is also the film whose
   * selectivity maskOutlookFor looks up. Reading the thickness off one film and
   * the ratio off another is the attribution selectivityFor refuses to make.
   */
  it("takes the topmost film and does not add the thicknesses below it", () => {
    const bilayer = coats(1, [
      { resist: listedChoice(1), thicknessNm: 200 },
      { resist: listedChoice(7), thicknessNm: 300 },
    ]);
    expect(maskSeedForEtch([bilayer, step(2, "etch")], 2)).toEqual({
      material: listedChoice(7),
      thicknessNm: 300,
    });
    // Not the sum, which would report a mask thicker than the top film against
    // the top film's own ratio and so could tell a designer their chip survives
    // an etch that ate through it.
    expect(
      maskSeedForEtch([bilayer, step(2, "etch")], 2)?.thicknessNm,
    ).not.toBe(500);
  });

  /**
   * A protectant stage falls out rather than being filtered, which is the whole
   * reason this walk needs no catalog row. 기타 보호제는 별도로 목표 두께가 없고:
   * its card draws no target-thickness box, so it carries none to find.
   */
  it("steps over a stage with no target thickness, whichever side of the resist it is on", () => {
    const primed = coats(1, [
      { resist: listedChoice(41) },
      { resist: listedChoice(1), thicknessNm: 300 },
    ]);
    expect(maskSeedForEtch([primed, step(2, "etch")], 2)).toEqual({
      material: listedChoice(1),
      thicknessNm: 300,
    });
    const topCoated = coats(1, [
      { resist: listedChoice(1), thicknessNm: 300 },
      { resist: listedChoice(42) },
    ]);
    expect(maskSeedForEtch([topCoated, step(2, "etch")], 2)).toEqual({
      material: listedChoice(1),
      thicknessNm: 300,
    });
  });

  /** A resist the designer typed masks the chip exactly as a published one does, which is resistInForce's rule. */
  it("carries a typed resist through", () => {
    expect(
      maskSeedForEtch(
        [coat(1, { thicknessNm: 300 }, typedChoice("AZ5214")), step(2, "etch")],
        2,
      ),
    ).toEqual({ material: typedChoice("AZ5214"), thicknessNm: 300 });
  });

  /** Positions arrive in whatever order a caller holds them, so the walk sorts rather than trusting the array. */
  it("finds the nearest coat however the steps are ordered in the list", () => {
    const shuffled = [
      coat(5, { thicknessNm: 500 }),
      coat(1, { thicknessNm: 300 }),
      step(6, "etch"),
    ];
    expect(maskSeedForEtch(shuffled, 6)?.thicknessNm).toBe(500);
  });

  /** 실측: the thickness the coat measured for that resist at that stage's speed, where it has one. */
  it("seeds the coat's measured thickness over its target", () => {
    const measured: MaskingStep = {
      ...coats(1, [
        { resist: listedChoice(1), rpm: 3000, thicknessNm: 200 },
        { resist: listedChoice(7), rpm: 4000, thicknessNm: 300 },
      ]),
      actual: {
        resistThicknesses: [
          { resist: listedChoice(1), rpm: 3000, thicknessNm: 210 },
          { resist: listedChoice(7), rpm: 4000, thicknessNm: 318 },
        ],
      },
    };
    expect(maskSeedForEtch([measured, step(2, "etch")], 2)).toEqual({
      material: listedChoice(7),
      thicknessNm: 318,
    });
    const elsewhere: MaskingStep = {
      ...measured,
      actual: { resistThicknesses: [{ resist: listedChoice(7), rpm: 6000, thicknessNm: 250 }] },
    };
    expect(maskSeedForEtch([elsewhere, step(2, "etch")], 2)?.thicknessNm).toBe(300);
    const onlyMeasured: MaskingStep = {
      ...coats(1, [{ resist: listedChoice(7), rpm: 4000 }]),
      actual: { resistThicknesses: [{ resist: listedChoice(7), rpm: 4000, thicknessNm: 305 }] },
    };
    expect(maskSeedForEtch([onlyMeasured, step(2, "etch")], 2)?.thicknessNm).toBe(305);
  });
});

describe("whether the mask survives", () => {
  const mask = {
    kind: "resist",
    material: listedChoice(1),
    thicknessNm: 300,
  } as const;

  /**
   * THE DIRECTION, WHICH IS THE ONE THING IN THIS MODULE WORTH A TEST OF ITS
   * OWN. Selectivity is the film's rate over the mask's, so below 1 the resist
   * goes faster and MORE of it is consumed than the depth etched. This lab's
   * one measured recipe is below 1.
   *
   * 100 nm etched at a selectivity of 0.5 consumes 200 nm of resist, which is
   * past a 300 nm mask's half-way mark and still survives. Multiplying instead
   * of dividing would answer 50 nm, so this case fails with the two swapped and
   * so does the one under it: the pair is what pins the direction, because a
   * single case could be passed by either operation on some other figures.
   */
  it("consumes more resist than the depth etched when the selectivity is below one", () => {
    const outlook = outlookFromRecipe(100, { selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 0.5 }] }, mask);
    expect(outlook).toEqual({ kind: "survives", consumedNm: 200, targetNm: 300 });
  });

  /**
   * The same figures with the mask too thin to take it, which is the warning the
   * owner asked for. 200 nm consumed against a 150 nm coat.
   */
  it("fails when the consumed resist passes the thickness the step records", () => {
    const outlook = outlookFromRecipe(
      100,
      {
        selectivities: [
          { resist: { kind: "listed", optionId: 1 }, ratio: 0.5 },
        ],
      },
      { kind: "resist", material: listedChoice(1), thicknessNm: 150 },
    );
    expect(outlook).toEqual({ kind: "fails", consumedNm: 200, targetNm: 150 });
  });

  /** Inverting the arithmetic would turn this into a mask surviving with room to spare, which is the outcome that costs a chip. */
  it("would not report this etch as survivable if the ratio were multiplied in", () => {
    const outlook = outlookFromRecipe(
      100,
      {
        selectivities: [
          { resist: { kind: "listed", optionId: 1 }, ratio: 0.5 },
        ],
      },
      { kind: "resist", material: listedChoice(1), thicknessNm: 60 },
    );
    expect(outlook.kind).toBe("fails");
    // 100 × 0.5 is 50, which is inside a 60 nm mask. The real figure is 200.
    expect(outlook.kind === "fails" ? outlook.consumedNm : null).toBe(200);
  });

  /** A selectivity above one is a mask tougher than the film, which consumes less than the depth. */
  it("consumes less resist than the depth etched when the selectivity is above one", () => {
    expect(
      outlookFromRecipe(100, { selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 4 }] }, mask),
    ).toEqual({ kind: "survives", consumedNm: 25, targetNm: 300 });
  });

  /** Exactly consumed is a mask with nothing left, so it warns rather than passing. */
  it("fails when the consumed resist reaches the target exactly", () => {
    expect(
      outlookFromRecipe(
        300,
        { selectivities: [{ resist: { kind: "listed", optionId: 1 }, ratio: 1 }] },
        mask,
      ).kind,
    ).toBe("fails");
  });

  it("says the recipe names no selectivity for that resist, naming the resist it looked for", () => {
    expect(outlookFromRecipe(100, {}, mask)).toEqual({
      kind: "unknownSelectivity",
      material: listedChoice(1),
    });
    expect(
      outlookFromRecipe(100, { selectivities: [{ resist: { kind: "listed", optionId: 7 }, ratio: 2 }] }, mask).kind,
    ).toBe("unknownSelectivity");
  });

  it("says the mask is unknown when either of the step's two mask boxes is empty", () => {
    expect(outlookFromRecipe(100, { selectivities: [] }, null)).toEqual({
      kind: "unknownMask",
    });
  });

  /**
   * The order of the unknowns. Without a depth nothing downstream can be
   * computed, so that is the answer whatever else is also missing, and the pane
   * stays quiet because the depth reading above it already says why.
   */
  it("answers that there is no depth before anything else, however much else is missing", () => {
    expect(outlookFromRecipe(null, {}, null)).toEqual({ kind: "noDepth" });
    expect(outlookFromRecipe(null, {}, mask)).toEqual({ kind: "noDepth" });
  });
});

/**
 * WHICH PAIR OF BOXES THE MASK IS READ FROM, which is all the mask type decides
 * now. 레지스트를 골랐을 경우, "레지스트" 콤보박스와 "레지스트 두께 (nm)"
 * 입력란이 나오고 … 하드마스크를 골랐을 경우, "하드마스크 물질" 콤보박스와
 * "하드마스크 두께 (nm)" 입력란이 나옴. The failure this guards is reading one
 * answer's thickness against the other answer's material, which is what a single
 * shared thickness key would have made possible.
 */
describe("which pair of boxes the mask is read from", () => {
  const resistBox = { resist: listedChoice(1) };
  const filmBox = { film: listedChoice(31) };

  it("reads the resist and its thickness when the step says a resist is over it", () => {
    expect(
      etchMaskFor({ maskType: "resist", resistThicknessNm: 300 }, resistBox),
    ).toEqual({ kind: "resist", material: listedChoice(1), thicknessNm: 300 });
  });

  /**
   * A row that says nothing is masked by a resist, which is the owner's rule
   * read through the one function that answers it: 마스크 타입은 "선택 안 함"
   * 옵션이 없음. 기본은 레지스트. Two of the three etch steps the lab holds say
   * `resist` and the third says nothing, measured read-only on 2026-11-24, so
   * this is the arm that third row opens on.
   */
  it("reads the resist arm for a step whose stored row answers nothing", () => {
    expect(
      etchMaskFor({ durationS: 170, resistThicknessNm: 300 }, resistBox),
    ).toEqual({
      kind: "resist",
      material: listedChoice(1),
      thicknessNm: 300,
    });
  });

  it("reads the film and its thickness when the step says a hard mask is over it", () => {
    expect(
      etchMaskFor({ maskType: "hardmask", hardMaskThicknessNm: 580 }, filmBox),
    ).toEqual({
      kind: "hardmask",
      material: listedChoice(31),
      thicknessNm: 580,
    });
  });

  /**
   * THE OTHER ANSWER'S BOXES ARE NOT CONSULTED, which is the whole reason the
   * two thicknesses are two keys. A designer who filled in 레지스트 두께 300 and
   * then switched to 하드마스크 is masked by a film nobody has measured, and a
   * card reporting 300 nm of oxide would be this page inventing the one figure
   * it exists to protect.
   */
  it("ignores the other answer's material and thickness entirely", () => {
    const both = { resist: listedChoice(1), film: listedChoice(31) };
    const filled = { resistThicknessNm: 300, hardMaskThicknessNm: 580 };
    expect(etchMaskFor({ ...filled, maskType: "resist" }, both)).toEqual({
      kind: "resist",
      material: listedChoice(1),
      thicknessNm: 300,
    });
    expect(etchMaskFor({ ...filled, maskType: "hardmask" }, both)).toEqual({
      kind: "hardmask",
      material: listedChoice(31),
      thicknessNm: 580,
    });
    // The crossed readings, which are the two mistakes a shared key would make.
    expect(
      etchMaskFor({ resistThicknessNm: 300, maskType: "hardmask" }, both),
    ).toBeNull();
    expect(
      etchMaskFor({ hardMaskThicknessNm: 580, maskType: "resist" }, both),
    ).toBeNull();
  });

  /**
   * One answer for every way a pair is incomplete, because what the designer has
   * to do about it is the same thing: fill in the pair the step is asking for.
   */
  it("answers nothing until both boxes of the chosen pair are filled in", () => {
    for (const params of [
      { maskType: "resist" },
      { maskType: "resist", resistThicknessNm: 0 },
      { maskType: "resist", resistThicknessNm: "300" },
    ]) {
      expect(etchMaskFor(params, resistBox), JSON.stringify(params)).toBeNull();
    }
    expect(
      etchMaskFor({ maskType: "resist", resistThicknessNm: 300 }, {}),
    ).toBeNull();
    expect(
      etchMaskFor({ maskType: "hardmask", hardMaskThicknessNm: 580 }, {}),
    ).toBeNull();
    expect(etchMaskFor({ maskType: "hardmask" }, filmBox)).toBeNull();
  });

  /** A resist the designer typed masks the chip exactly as a published one does, which is resistInForce's rule. */
  it("carries a typed material through", () => {
    expect(
      etchMaskFor(
        { maskType: "resist", resistThicknessNm: 300 },
        { resist: typedChoice("AZ5214") },
      ),
    ).toEqual({
      kind: "resist",
      material: typedChoice("AZ5214"),
      thicknessNm: 300,
    });
  });
});

/**
 * THE HARD MASK HAS A VERDICT NOW, which is what its own thickness box bought.
 * 하드마스크를 골랐을 경우 … "하드마스크 두께 (nm)" 입력란이 나옴. This block used
 * to assert a `consumesHardMask` reading that reported the consumed figure and
 * called no verdict, because nothing on this surface recorded how thick the film
 * was. The arithmetic is the resist's, and `kind` is left only for the words.
 */
describe("what an etch takes off a hard mask", () => {
  const oxide = {
    kind: "hardmask",
    material: listedChoice(31),
    thicknessNm: 580,
  } as const;
  const recipe = {
    selectivities: [{ resist: { kind: "listed" as const, optionId: 31 }, ratio: 0.5 }],
  };

  /** 500 nm etched at 0.5 consumes 1000 nm of a 580 nm film, so it does not survive. */
  it("calls the same verdict it calls for a resist", () => {
    expect(outlookFromRecipe(500, recipe, oxide)).toEqual({
      kind: "fails",
      consumedNm: 1_000,
      targetNm: 580,
    });
    expect(outlookFromRecipe(200, recipe, oxide)).toEqual({
      kind: "survives",
      consumedNm: 400,
      targetNm: 580,
    });
  });

  /** The same lookup and the same division as a resist mask, because a ratio is a fact about the pair and not about what the mask is made of. */
  it("divides by the selectivity the recipe states against that film", () => {
    expect(
      outlookFromRecipe(
        100,
        { selectivities: [{ resist: { kind: "listed", optionId: 31 }, ratio: 4 }] },
        oxide,
      ),
    ).toEqual({ kind: "survives", consumedNm: 25, targetNm: 580 });
  });

  it("says the recipe names no selectivity for that film, naming the film it looked for", () => {
    expect(outlookFromRecipe(100, {}, oxide)).toEqual({
      kind: "unknownSelectivity",
      material: listedChoice(31),
    });
  });

  it("answers that there is no depth first, as it does for a resist mask", () => {
    expect(outlookFromRecipe(null, recipe, oxide)).toEqual({ kind: "noDepth" });
  });
});

/**
 * 이전 단계에서 도포한 레지스트가 있고(보호제는 아님), 목표 두께가 적혀 있으면
 * 해당 값을 기본으로 입력받지만, 아닌 경우엔 빈칸으로 생성.
 *
 * The seed is read by `maskSeedForEtch` above, whose own block holds the walk.
 * What is here is the rule for putting it in the box.
 */
describe("the mask thickness box's own default", () => {
  const seed = { material: listedChoice(1), thicknessNm: 300 } as const;
  const resistBox = { resist: listedChoice(1) };

  it("opens the resist thickness box at the coat's own target", () => {
    expect(
      seededMaskThickness("etch", { durationS: 170 }, resistBox, seed),
    ).toEqual({
      durationS: 170,
      resistThicknessNm: 300,
    });
  });

  /** A figure already in the box is the designer's and stays, which is the difference between a default and a forced box. */
  it("never replaces a figure the step already holds", () => {
    const held = { resistThicknessNm: 1_100 };
    expect(seededMaskThickness("etch", held, resistBox, seed)).toBe(held);
  });

  /**
   * THE SEED IS ATTRIBUTED OR IT IS NOT USED, which is `selectivityFor`'s own
   * rule one box earlier. 300 nm of ZEP520A is not a default for a film nobody
   * coated, so a designer who has changed the resist on this step gets the empty
   * box 아닌 경우엔 빈칸으로 생성 asks for.
   */
  it("fills nothing when the step's own resist is not the coat's", () => {
    const params = { durationS: 170 };
    expect(
      seededMaskThickness("etch", params, { resist: listedChoice(7) }, seed),
    ).toBe(params);
    expect(
      seededMaskThickness(
        "etch",
        params,
        { resist: typedChoice("ZEP520A") },
        seed,
      ),
    ).toBe(params);
    expect(seededMaskThickness("etch", params, {}, seed)).toBe(params);
  });

  /** Nothing to copy, the other answer, and every other step type, each leaving the bag exactly as it was. */
  it("fills nothing with no coat above, on a hard mask, or on another step type", () => {
    const params = { durationS: 170 };
    expect(seededMaskThickness("etch", params, resistBox, null)).toBe(params);
    expect(
      seededMaskThickness("etch", { maskType: "hardmask" }, resistBox, seed),
    ).toEqual({
      maskType: "hardmask",
    });
    expect(seededMaskThickness("cvd", params, resistBox, seed)).toBe(params);
  });
});

/**
 * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로 뜨게
 * 하면 좋겠는데. The figures below are made up; this lab's resists and its own
 * measured conditions stay out of a public repository's tests.
 */
describe("the standard hard bake an etch opens its boxes with", () => {
  const baked = [
    { id: 1, details: { hardBake: "yes", hardBakeC: 120, hardBakeS: 600 } },
  ];
  const resistBox = { resist: listedChoice(1) };
  const onResist = { maskType: "resist" } as const;

  it("reads it off the resist this step's own box names", () => {
    expect(hardBakeStandardForEtch("etch", baked, onResist, resistBox)).toEqual(
      {
        hardBake: "yes",
        hardBakeC: 120,
        hardBakeS: 600,
      },
    );
  });

  /**
   * THE THICKNESS BOX IS NOT CONSULTED, which is why this takes the bags rather
   * than the resolved mask. A bake standard is a fact about the resist alone,
   * and every freshly added etch step is in exactly this state: the resist is
   * named, the thickness is not.
   */
  it("reads it with the thickness box still empty", () => {
    expect(
      hardBakeStandardForEtch("etch", baked, { durationS: 170 }, resistBox),
    ).toEqual({
      hardBake: "yes",
      hardBakeC: 120,
      hardBakeS: 600,
    });
  });

  /** Nothing published a standard for a name somebody typed into the free box, and no entry resolves an id the lab withdrew. */
  it("answers nothing for a typed resist and for one the list no longer offers", () => {
    expect(
      hardBakeStandardForEtch("etch", baked, onResist, {
        resist: typedChoice("AZ5214"),
      }),
    ).toBeNull();
    expect(
      hardBakeStandardForEtch("etch", baked, onResist, {
        resist: listedChoice(9),
      }),
    ).toBeNull();
    expect(hardBakeStandardForEtch("etch", baked, onResist, {})).toBeNull();
  });

  /** Nothing bakes a deposited oxide, and the gate draws no bake box on that answer either. */
  it("answers nothing for a hard mask and for every other step type", () => {
    expect(
      hardBakeStandardForEtch(
        "etch",
        baked,
        { maskType: "hardmask" },
        resistBox,
      ),
    ).toBeNull();
    expect(
      hardBakeStandardForEtch("resist_coating", baked, onResist, resistBox),
    ).toBeNull();
  });

  /**
   * A DEFAULT AND NOT A FORCED BOX, which is the whole of 디폴트로 뜨게. The
   * manager's figure opens the box and the designer types over it, so a figure
   * already on the step is theirs and nothing here replaces it.
   */
  it("fills an empty box and never replaces a figure the step already holds", () => {
    // AND NEVER REPLACES AN ANSWER EITHER, which is what the presence test
    // bought over the old `typeof !== "number"`: a step the designer has just
    // set to 아니오 keeps it against a resist that publishes 예.
    expect(
      seededHardBake({ hardBake: "no" }, { hardBake: "yes", hardBakeC: 120 }),
    ).toEqual({ hardBake: "no", hardBakeC: 120 });
    expect(seededHardBake({ durationS: 170 }, { hardBakeC: 120, hardBakeS: 600 })).toEqual({
      durationS: 170,
      hardBakeC: 120,
      hardBakeS: 600,
    });
    expect(seededHardBake({ hardBakeC: 160 }, { hardBakeC: 120, hardBakeS: 600 })).toEqual({
      hardBakeC: 160,
      hardBakeS: 600,
    });
    expect(seededHardBake({ hardBakeC: 160, hardBakeS: 900 }, { hardBakeC: 120 })).toEqual({
      hardBakeC: 160,
      hardBakeS: 900,
    });
  });

  /** Nothing to copy leaves the bag exactly as it was, which is also what makes the box openable empty. */
  it("leaves the parameters alone when there is no standard", () => {
    const params = { durationS: 170 };
    expect(seededHardBake(params, null)).toBe(params);
    expect(seededHardBake({ hardBakeC: 160 }, { hardBakeC: 120 })).toEqual({ hardBakeC: 160 });
  });

  /**
   * A designer who wants the standard back answers the question again, and the
   * answer they came FROM is not part of it.
   *
   * Measured before this function existed: the pane resolved the mask one
   * keystroke behind, so 선택 안 함 → 레지스트 filled the boxes and
   * 하드마스크 → 레지스트 left them empty, because a hardmask answer naming no
   * film is no mask at all. Each case below is the bag `setParam` hands over,
   * once per answer somebody could be coming from.
   */
  describe("answering 레지스트 again", () => {
    const answered = (previous: Record<string, unknown>) => ({ ...previous, maskType: "resist" });
    const from = [{}, { maskType: "hardmask" }, { maskType: "resist" }];

    it("fills the empty boxes whichever answer the step held before", () => {
      for (const previous of from) {
        expect(
          seededHardBakeForEtch(answered(previous), "etch", baked, resistBox),
        ).toEqual({
          maskType: "resist",
          hardBake: "yes",
          hardBakeC: 120,
          hardBakeS: 600,
        });
      }
    });

    it("keeps the figure the designer typed, whichever answer they came from", () => {
      for (const previous of from) {
        expect(
          seededHardBakeForEtch(
            { ...answered(previous), hardBakeC: 200 },
            "etch",
            baked,
            resistBox,
          ),
        ).toEqual({
          maskType: "resist",
          hardBake: "yes",
          hardBakeC: 200,
          hardBakeS: 600,
        });
      }
    });

    /**
     * 안 함 AND AN ENTRY THAT SAYS NOTHING ARE TWO CASES NOW, which is what the
     * step's own 하드 베이크 여부 box bought. 예를 들어서 ZEP520A는 하드베이크를
     * 안하고 is a designation, so it reaches the step as 아니오 and the two
     * figures stay off the form; an entry nobody designated copies nothing and
     * leaves the question on 선택 안 함.
     */
    it("copies 아니오 for a resist designated unbaked and nothing for one nobody designated", () => {
      for (const previous of from) {
        expect(
          seededHardBakeForEtch(
            answered(previous),
            "etch",
            [{ id: 1, details: { hardBake: "no", hardBakeC: 120, hardBakeS: 600 } }],
            resistBox,
          ),
        ).toEqual({ maskType: "resist", hardBake: "no" });
        expect(
          seededHardBakeForEtch(answered(previous), "etch", [{ id: 1, details: {} }], resistBox),
        ).toEqual({ maskType: "resist" });
      }
    });

    /**
     * ONLY ON 레지스트, which is now one answer rather than one of three.
     * 하드마스크 draws no bake box, so a figure seeded under it would be an oven
     * bake on a step with nowhere to show it. A bag that answers nothing reads as
     * 레지스트 and is seeded, because 기본은 레지스트 means the form is drawing
     * those boxes.
     */
    it("leaves the bag alone for 하드마스크 and seeds a bag that answers nothing", () => {
      expect(
        seededHardBakeForEtch(
          { maskType: "hardmask" },
          "etch",
          baked,
          resistBox,
        ),
      ).toEqual({
        maskType: "hardmask",
      });
      for (const params of [{}, { maskType: "nonsense" }]) {
        expect(seededHardBakeForEtch(params, "etch", baked, resistBox)).toEqual(
          {
            ...params,
            hardBake: "yes",
            hardBakeC: 120,
            hardBakeS: 600,
          },
        );
      }
    });
  });
});

describe("the conditions a recipe fixes", () => {
  it("names every one of them, with the value for the ones the recipe states", () => {
    expect(
      fixedEtchConditions(
        { rfPowerW: 100, icpPowerW: 500, pressureMtorr: 8, gases: [{ gas: "SF6", flowSccm: 20 }] },
        t as never,
      ),
    ).toEqual([
      { key: "rfPowerW", label: "betaCatalogFieldRfPowerW", said: "100" },
      { key: "icpPowerW", label: "betaCatalogFieldIcpPowerW", said: "500" },
      { key: "pressureMtorr", label: "betaCatalogFieldPressureMtorr", said: "8" },
      { key: "gases", label: "betaCatalogFieldEtchGases", said: "SF6 20 betaCatalogSccm" },
    ]);
  });

  /**
   * THE HALF THE OWNER'S SENTENCE NEEDS. A reading that left out the conditions
   * a recipe is silent about would tell a designer their recipe fixes one thing
   * when it fixes three, and an empty box in its place would tell them it was
   * theirs to fill in.
   */
  it("says so for every condition the recipe states no value for, rather than leaving the row out", () => {
    expect(fixedEtchConditions({ rfPowerW: 100 }, t as never)).toEqual([
      { key: "rfPowerW", label: "betaCatalogFieldRfPowerW", said: "100" },
      { key: "icpPowerW", label: "betaCatalogFieldIcpPowerW", said: null },
      { key: "pressureMtorr", label: "betaCatalogFieldPressureMtorr", said: null },
      { key: "gases", label: "betaCatalogFieldEtchGases", said: null },
    ]);
    expect(fixedEtchConditions({}, t as never).every((condition) => condition.said === null)).toBe(true);
  });

  /** A stored value of the wrong type is the absence of one rather than a figure printed as itself. */
  it("treats an unreadable stored value as no value", () => {
    expect(fixedEtchConditions({ rfPowerW: "100", gases: "SF6" }, t as never)).toEqual([
      { key: "rfPowerW", label: "betaCatalogFieldRfPowerW", said: null },
      { key: "icpPowerW", label: "betaCatalogFieldIcpPowerW", said: null },
      { key: "pressureMtorr", label: "betaCatalogFieldPressureMtorr", said: null },
      { key: "gases", label: "betaCatalogFieldEtchGases", said: null },
    ]);
  });

  /**
   * The three facts a designer picks a recipe between are deliberately not
   * conditions. Two of them feed the depth and the mask check, which the pane
   * shows as predictions rather than as settings.
   */
  it("leaves out what the recipe etches, its rate and its selectivities", () => {
    const keys = fixedEtchConditions(
      { etches: "SiO2", etchRateNmPerMin: 120, selectivities: [] },
      t as never,
    ).map((condition) => condition.key);
    expect(keys).not.toContain("etches");
    expect(keys).not.toContain("etchRateNmPerMin");
    expect(keys).not.toContain("selectivities");
  });
});

describe("the recipe a step names", () => {
  const recipes = [{ id: 3, details: { etchRateNmPerMin: 120 } }];

  /** The entry and not its `details`, because the card's heading is built out of the name: [식각 레시피 이름] 조건. */
  it("is the chosen entry, name and fields together", () => {
    expect(etchRecipeForStep("etch", recipes, 3)).toBe(recipes[0]);
  });

  it("is null for a step nobody has picked a recipe for", () => {
    expect(etchRecipeForStep("etch", recipes, undefined)).toBeNull();
  });

  /** No other step type draws on this catalog, so asking here is what stops a recipe being read onto a step that records no such thing. */
  it("is null for every step type but an etch", () => {
    expect(etchRecipeForStep("cvd", recipes, 3)).toBeNull();
    expect(etchRecipeForStep("cleaning", recipes, 3)).toBeNull();
  });

  /**
   * Null and not an empty bag. The reading names every condition the recipe is
   * silent about, so an unresolved entry would print four 적혀 있지 않음 rows
   * about a recipe that in fact states all four.
   */
  it("is null for a chosen id the offered list does not carry, rather than a recipe that fixes nothing", () => {
    expect(etchRecipeForStep("etch", recipes, 99)).toBeNull();
  });
});

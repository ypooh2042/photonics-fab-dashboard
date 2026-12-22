import { describe, expect, it } from "vitest";
import { translate, type DictKey } from "../i18n";
import { listedChoice, typedChoice } from "./choice";
import { defaultedParams, fieldsOf, stageFieldsOf } from "./flow-fields";
import { recipeAnswerOf } from "./recipe-ownership";
import {
  owedBoxesOf,
  owedSays,
  readStageMaterials,
  type OwedBox,
  type StepDebtFacts,
} from "./step-debt";
import { stepLocks } from "./step-locks";
import {
  STEP_REGISTRY,
  STEP_TYPES,
  catalogLabelFor,
  pickedCatalogsOf,
  recipeChoiceCatalogOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogDetails,
  type StepType,
} from "./step-registry";

/**
 * The judge's own suite, and what it has to hold is the thing the surface got
 * wrong rather than the shape of the record it returns.
 *
 * `/steps/<type>` published a required list read off the schemas and the
 * editing form read none of it, so every test here is written as a step a
 * designer could have typed and the boxes that step is still asking for. The
 * one exception is the last describe, which is a gate on the declaration rather
 * than on this function.
 */

const NO_DETAILS = new Map<number, CatalogDetails>();

function owed(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  extra: Partial<Omit<StepDebtFacts, "stepType" | "params">> = {},
): readonly OwedBox[] {
  return owedBoxesOf({
    stepType,
    params,
    materials: extra.materials ?? {},
    locks: extra.locks ?? {},
    detailsByOption: extra.detailsByOption ?? NO_DETAILS,
  });
}

/** What a box reads as in these expectations: its key, how hard, and which stage or group it is in. */
function said(boxes: readonly OwedBox[]): readonly string[] {
  return boxes.map((box) =>
    box.place.kind === "step"
      ? `${box.key}/${box.need}`
      : `${box.key}/${box.need}@${box.place.kind}${box.place.at}`,
  );
}

describe("what a step is still asking for", () => {
  it("asks a fresh step of every type for something, except the two that record nothing to ask about", () => {
    const silent = STEP_TYPES.filter((type) => owed(type, {}).length === 0);
    // A dicing draws no parameter box at all and carries its request as an
    // attachment on another table, so there is nothing here to be owed. A
    // cleaning, a coat, a polish and a deposition each owe their stage list
    // rather than the figures inside it, because an empty list has no stage to
    // ask about.
    expect(silent).toEqual(["dicing"]);
  });

  it("owes a dicing nothing whatever is thrown at it", () => {
    expect(owed("dicing", {})).toEqual([]);
    expect(owed("dicing", { durationS: 10 })).toEqual([]);
  });

  it("stops asking for a box the designer has answered", () => {
    expect(said(owed("cvd", {}))).toEqual(["thicknessNm/required", "film/required"]);
    expect(said(owed("cvd", { thicknessNm: 220 }, { materials: { film: listedChoice(4) } }))).toEqual(
      [],
    );
  });

  it("reads a typed answer as an answer, because a name the designer wrote is a name", () => {
    expect(said(owed("cvd", { thicknessNm: 220 }, { materials: { film: typedChoice("SiNx") } }))).toEqual(
      [],
    );
  });

  it("reads an emptied list as nothing written, which is what it is on the wire", () => {
    expect(said(owed("cleaning", { stages: [] }))).toEqual(["stages/required"]);
  });
});

describe("the boxes something other than the designer decides", () => {
  it("does not owe a shut box whose decider has settled on a figure", () => {
    const locks = stepLocks({
      stepType: "cvd",
      commissionedChip: false,
      fixedChipSizeMm: null,
      fixedThicknessNm: 220,
      listedSubstrateUm: null,
      slotBeamCurrentNa: null,
    });
    expect(said(owed("cvd", {}, { locks, materials: { film: listedChoice(4) } }))).toEqual([]);
  });

  /**
   * THE WHOLE OF WHY `ParamLocks` HOLDS `null` RATHER THAN DROPPING THE KEY. A
   * commissioned chip's prep step is shut from the moment the designer says the
   * facility runs their e-beam, whether or not a slot has been named, so the
   * empty box belongs to the facility and not to the designer. Measured by
   * `.claude/run/u156-required-fields.md` §6.1(c): a rule that reads the figure
   * rather than the membership reports three live steps and five boxes nobody
   * could ever fill.
   */
  it("does not owe a shut box whose decider has not settled on one yet", () => {
    const facts = {
      commissionedChip: true,
      fixedChipSizeMm: null,
      fixedThicknessNm: null,
      listedSubstrateUm: null,
      slotBeamCurrentNa: null,
    } as const;
    expect(
      said(owed("chip_prep", {}, { locks: stepLocks({ stepType: "chip_prep", ...facts }) })),
    ).toEqual(["substrateThicknessUm/required", "substrate/required"]);
    expect(
      said(
        owed(
          "ebeam_litho",
          { exposures: [{ doseUcCm2: 240 }], developS: 120 },
          {
            locks: stepLocks({ stepType: "ebeam_litho", ...facts }),
            materials: { resist: listedChoice(1), developer: listedChoice(7) },
          },
        ),
      ),
    ).toEqual([]);
  });

  it("owes the same box on a chip the lab runs itself, which is the pair of facts one value could not hold", () => {
    expect(said(owed("chip_prep", {}, { materials: { substrate: listedChoice(13) } }))).toEqual([
      "chipWidthMm/required",
      "chipHeightMm/required",
      "substrateThicknessUm/required",
    ]);
  });
});

describe("the boxes a step is not currently asking for", () => {
  /**
   * Measured on the live rows: one of the three stored etch steps says nothing
   * about its mask type, and `maskTypeOf` reads that row as 레지스트. So the
   * resist arm is what that row owes, and reading the gate off the stored bag
   * instead of the defaulted one would show it neither arm and call it complete.
   */
  it("reads a silent gate as the answer silence stands for, and asks for that arm's boxes", () => {
    expect(said(owed("etch", {}))).toEqual([
      "hardBake/expected",
      "resistThicknessNm/required",
      "durationS/required",
      "resist/required",
      "etch_chemistry/required",
    ]);
    expect(said(owed("etch", {})).includes("hardMaskThicknessNm/required")).toBe(false);
  });

  it("asks for the other arm once the designer picks it, and for neither arm's opposite", () => {
    const boxes = said(owed("etch", { maskType: "hardmask" }));
    expect(boxes).toContain("hardMaskThicknessNm/required");
    expect(boxes).not.toContain("resistThicknessNm/required");
    expect(boxes).not.toContain("resist/required");
    expect(boxes).not.toContain("hardBake/expected");
  });

  it("never owes the box a default has already filled", () => {
    expect(said(owed("etch", {}))).not.toContain("maskType/required");
    expect(said(owed("resist_coating", { stages: [] }))).toEqual(["stages/required"]);
  });

  /**
   * `recipe-ownership.ts` records this as its own defect from the other end: a
   * photolithography saying 아니오 to the PEB is never asked for the two bake
   * figures, so owing them would make that step unfinishable.
   */
  it("does not owe the figures behind a gate the designer has closed", () => {
    const answered = {
      peb: "no",
      exposureMjCm2: 90,
      developS: 60,
    };
    const materials = { resist: listedChoice(1), developer: listedChoice(7) };
    // Nothing at all, and the recipe box is why there is nothing rather than
    // one thing: this step is 직접입력, so the box that would have held somebody
    // else's procedure is answered by the figures beside it being written.
    expect(said(owed("photolitho", answered, { materials }))).toEqual([]);
    expect(said(owed("photolitho", { ...answered, peb: "yes" }, { materials }))).toEqual([
      "pebC/expected",
      "pebS/expected",
    ]);
  });

  it("does not owe a hard bake's figures until somebody says there is one", () => {
    expect(said(owed("etch", { hardBake: "no" }))).not.toContain("hardBakeC/expected");
    expect(said(owed("etch", { hardBake: "yes" }))).toContain("hardBakeC/expected");
  });

  it("does not owe a liftoff solvent on a plain deposition", () => {
    expect(said(owed("metal_deposition", { kind: "plain" }))).not.toContain(
      "cleaning_chemistry/required",
    );
    expect(said(owed("metal_deposition", { kind: "liftoff" }))).toContain(
      "cleaning_chemistry/required",
    );
  });
});

describe("the boxes inside a stage", () => {
  it("says which stage is missing the figure, because a card holds up to eight", () => {
    const stages = [
      { cleaning_chemistry: listedChoice(2), temperatureC: 90, durationMin: 10 },
      { cleaning_chemistry: listedChoice(3), durationMin: 5 },
      {},
    ];
    expect(said(owed("cleaning", { stages }))).toEqual([
      "cleaning_chemistry/required@stage2",
      "durationMin/expected@stage2",
    ]);
  });

  /**
   * AN AMBIENT RINSE OWES NO TEMPERATURE, which is the owner's own correction.
   *
   * 아세톤-IPA-DI는 레시피에서 딱히 온도를 지정하지 않았기 때문에 굳이 입력하지
   * 않아도 되는 거걸랑. The stages here are the lab's own published recipe, read
   * from the live catalog: three solvent baths, five minutes each, ultrasonic,
   * and no temperature on any of them. The acid clean and the NMP clean carry 90
   * and 85 because those baths are heated.
   *
   * Driven on the page before this was written. Picking 아세톤-IPA-DI on a
   * cleaning step read `3 칸 미입력` and named 온도 (°C) once per stage, and the
   * pane it sends the designer to offers no temperature box to fill, so the
   * accusation had no remedy on that surface. Picking the heated recipe beside it
   * drew no badge at all, because a recipe's stages reach the step as published.
   */
  it("owes no temperature for a bath the recipe never heated", () => {
    const ambient = [
      { cleaning_chemistry: listedChoice(1), durationMin: 5, ultrasonic: true },
      { cleaning_chemistry: listedChoice(2), durationMin: 5, ultrasonic: true },
      { cleaning_chemistry: listedChoice(3), durationMin: 5, ultrasonic: true },
    ];
    expect(said(owed("cleaning", { stages: ambient }))).toEqual([]);
    // The timer is still owed, which is the half of the old rule that was right:
    // all three of the lab's recipes set one and a bath with no time cannot be run.
    const timeless = [{ cleaning_chemistry: listedChoice(1), ultrasonic: true }];
    expect(said(owed("cleaning", { stages: timeless }))).toEqual(["durationMin/expected@stage0"]);
  });

  it("reads an answer no reader can use as nobody having answered", () => {
    const stages = [{ cleaning_chemistry: { kind: "typed", text: "   " }, temperatureC: 20, durationMin: 1 }];
    expect(said(owed("cleaning", { stages }))).toEqual(["cleaning_chemistry/required@stage0"]);
  });

  /**
   * 기타 보호제는 … 별도로 목표 두께가 없고, 실제 패턴이 현상되지 않으므로. Both
   * halves of this are live: measured over the stored rows, two of the four
   * coating steps coat a resist and then a protectant, so a judge that asked
   * the card once for the step owed both of them a thickness their own second
   * stage does not draw.
   */
  it("does not owe a target thickness on a stage that puts down something no pattern develops in", () => {
    const details = new Map<number, CatalogDetails>([
      [1, { coatClass: "resist" }],
      [2, { coatClass: "protectant" }],
    ]);
    const spin = { rpm: 3000, durationS: 40, softBakeC: 150, softBakeS: 60 };
    const stages = [
      { resist: listedChoice(1), ...spin },
      { resist: listedChoice(2), ...spin },
    ];
    expect(said(owed("resist_coating", { stages }, { detailsByOption: details }))).toEqual([
      "thicknessNm/expected@stage0",
    ]);
  });

  /**
   * D322, which is what the id being absent rather than unclassified costs. The
   * two callers fill `detailsByOption` from opposite ends and only the holding
   * page's can hold a withdrawn entry, so the rail reads a protectant the lab
   * has taken off the list as an entry it cannot resolve. A box whose presence
   * that entry's class decides is then a box the judge cannot say any card
   * draws, so it is nobody's debt, and the rail and the holding page read the
   * same flow and answer the same count.
   */
  it("owes no thickness on a stage whose entry the bag can no longer resolve", () => {
    const spin = { rpm: 3000, durationS: 40, softBakeC: 150, softBakeS: 60 };
    const stages = [
      { resist: listedChoice(1), ...spin },
      { resist: listedChoice(2), ...spin },
    ];
    const withdrawn = new Map<number, CatalogDetails>([[1, { coatClass: "resist" }]]);
    expect(said(owed("resist_coating", { stages }, { detailsByOption: withdrawn }))).toEqual([
      "thicknessNm/expected@stage0",
    ]);
  });

  /**
   * The other half of the same rule, because dropping one box is only right if
   * nothing else goes with it. A stage card that draws the same boxes whatever
   * it is made of keeps asking for every one of them, so a solution the lab
   * withdrew does not silence the figures beside it.
   */
  it("still owes a stage's figures when the card draws them whatever the stage is made of", () => {
    const stages = [{ cleaning_chemistry: listedChoice(9) }];
    expect(said(owed("cleaning", { stages }, { detailsByOption: NO_DETAILS }))).toEqual([
      "durationMin/expected@stage0",
    ]);
  });

  /**
   * A name the designer typed is an answer and not an unreadable one, which is
   * the arm that separates D322's fix from a judge that stops counting whenever
   * the lab has published nothing. 기타(직접입력) is offered on every stage
   * material box, `resistClassOf` reads an unclassified entry as a resist, and
   * the card draws the full set for one.
   */
  it("reads a name the designer typed as a resist, thickness and all", () => {
    const spin = { rpm: 3000, durationS: 40, softBakeC: 150, softBakeS: 60 };
    const stages = [{ resist: typedChoice("AR-P 6200"), ...spin }];
    expect(said(owed("resist_coating", { stages }, { detailsByOption: NO_DETAILS }))).toEqual([
      "thicknessNm/expected@stage0",
    ]);
  });

  /**
   * THE GATE ON THE DECLARATION THE JUDGE READS. `turnsOnTheMaterial` names one
   * key, `COATING_THICKNESS_KEY`, because that is the one box any stage card on
   * this surface draws only for some materials. Held here against the field
   * table itself over every step type and every variant, so a second such box
   * fails this test rather than quietly staying owed on a stage nobody can read.
   */
  it("drops exactly the boxes the field table draws only for some materials", () => {
    const classes: readonly CatalogDetails[] = [
      {},
      { coatClass: "resist" },
      { coatClass: "protectant" },
    ];
    const withheld = new Set<string>();
    for (const type of STEP_TYPES) {
      for (const variant of [null, "ebeam", "sputter"]) {
        const whatever = stageFieldsOf(type, variant).map((field) => field.key);
        for (const catalogKey of stageMaterialsOf(type)) {
          for (const details of classes) {
            const drawn = stageFieldsOf(type, variant, { [catalogKey]: details }).map(
              (field) => field.key,
            );
            for (const key of whatever) if (!drawn.includes(key)) withheld.add(key);
          }
        }
      }
    }
    expect([...withheld]).toEqual(["thicknessNm"]);
  });

  /**
   * D313, and the answer is that the rail was right. A coating recipe publishes
   * the eight pre-treatment conditions and a stage sequence, and the one box its
   * sequence need not carry is the target thickness, so a designer who picks a
   * recipe that fills all eight still owes that one. Measured on the running app
   * at unit 181a: the rail row read `1 레지스트 도포 · 1 칸 미입력 · 도포 표준 A
   * · 예 · 180 · 300 · 예 · 100 · 50 · 500 · 60 · ZEP520A 4000 45 180 90` and
   * the same flow's holding page named the box, `목표 두께 (nm) (단계 1)`.
   */
  it("owes a seeded coat the one box its recipe's sequence need not publish", () => {
    const seeded = {
      dehydrationBake: "yes",
      dehydrationBakeC: 180,
      dehydrationBakeS: 300,
      rfAshing: "yes",
      rfAshingW: 100,
      rfAshingO2Sccm: 50,
      rfAshingMtorr: 500,
      rfAshingS: 60,
      stages: [{ resist: listedChoice(1), rpm: 4000, durationS: 45, softBakeC: 180, softBakeS: 90 }],
    };
    const details = new Map<number, CatalogDetails>([[1, { coatClass: "resist" }]]);
    expect(said(owed("resist_coating", seeded, { detailsByOption: details }))).toEqual([
      "thicknessNm/expected@stage0",
    ]);
  });

  it("asks only the boxes the recipe's own machine has, which is what a variant is for", () => {
    const stages = [{ metal: listedChoice(28) }];
    const base = { kind: "liftoff", stages };
    expect(said(owed("metal_deposition", { ...base, method: "ebeam" }))).toContain(
      "rateAPerS/expected@stage0",
    );
    const sputter = said(owed("metal_deposition", { ...base, method: "sputter" }));
    expect(sputter).toContain("powerW/expected@stage0");
    expect(sputter).not.toContain("rateAPerS/expected@stage0");
  });

  it("asks for the machine itself before any of the figures it would choose", () => {
    const boxes = said(owed("metal_deposition", { kind: "liftoff", stages: [{ metal: listedChoice(28) }] }));
    expect(boxes).toContain("method/required");
    expect(boxes.some((box) => box.endsWith("@stage0") && box !== "metal/required@stage0")).toBe(false);
  });
});

describe("the boxes inside an exposure group", () => {
  it("says which group is missing its dose", () => {
    const params = {
      beamCurrentNa: 20,
      developS: 120,
      exposures: [{ doseUcCm2: 240 }, {}],
    };
    const materials = { resist: listedChoice(1), developer: listedChoice(7) };
    expect(said(owed("ebeam_litho", params, { materials }))).toEqual([
      "doseUcCm2/required@exposure1",
    ]);
  });
});

/**
 * An aligned exposure owes its marks until two of the four are filled, and a
 * plain one is never asked for any. Any two: nothing here prefers P and Q.
 */
describe("the marks an aligned exposure owes", () => {
  const whole = {
    beamCurrentNa: 20,
    developS: 120,
    exposures: [{ doseUcCm2: 240 }],
  };
  const materials = { resist: listedChoice(1), developer: listedChoice(7) };

  it("asks a plain step for no marks, the default included", () => {
    expect(said(owed("ebeam_litho", whole, { materials }))).toEqual([]);
    expect(said(owed("ebeam_litho", { ...whole, alignment: "plain" }, { materials }))).toEqual([]);
  });

  it("owes them while fewer than two are filled", () => {
    const none = { ...whole, alignment: "aligned" };
    const one = { ...none, alignMarks: { R: { xUm: 3000, yUm: -2000 } } };
    const half = { ...none, alignMarks: { P: { xUm: 1 }, Q: { xUm: 2, yUm: 3 } } };
    for (const params of [none, one, half]) {
      expect(said(owed("ebeam_litho", params, { materials }))).toEqual(["alignMarks/required"]);
    }
  });

  it("stops owing them at two, whichever two", () => {
    const two = {
      ...whole,
      alignment: "aligned",
      alignMarks: { Q: { xUm: 2500, yUm: 1000 }, S: { xUm: -2500, yUm: -1000 } },
    };
    expect(said(owed("ebeam_litho", two, { materials }))).toEqual([]);
  });
});

describe("the boxes a flow may leave blank", () => {
  /**
   * `.claude/run/u156-required-fields.md` §3 lists seven, and they are held by
   * name rather than by count for the reason flow-fields.test.ts holds its own:
   * one box moving to `expected` while another arrives as `optional` leaves the
   * count where it was.
   */
  it("never owes one of the seven, however empty the step is", () => {
    const blank = [
      "ultrasonic",
      "ratioText",
      "accelRpmPerS",
      "roughnessRaNm",
      "exposedLayers",
      "quantities",
      "layers",
    ];
    for (const type of STEP_TYPES) {
      const stages = [{}, {}];
      const boxes = said(owed(type, { stages, exposures: [{}] }));
      for (const key of blank) {
        expect(boxes.filter((box) => box.startsWith(`${key}/`)), `${type} ${key}`).toEqual([]);
      }
    }
  });
});

describe("the catalog boxes, whose verdict is derived rather than declared", () => {
  /**
   * A catalog box is not a `RenderField`, so there is no field to carry
   * `FieldNeed` and the judge derives the verdict: a step names a catalog
   * because it is made of what that catalog holds. §2 of the investigation
   * marks all of them 필수 or gated, with no third answer. Named here per step
   * type so a twelfth catalog that is genuinely optional fails this test rather
   * than quietly becoming required.
   */
  it("calls every catalog a step names required, bar the recipe box", () => {
    const asked: Record<string, readonly string[]> = {};
    for (const type of STEP_TYPES) {
      const recipeBox = recipeChoiceCatalogOf(type);
      asked[type] = [
        ...pickedCatalogsOf(type).filter((key) => key !== recipeBox),
        ...stageMaterialsOf(type),
      ];
    }
    expect(asked).toEqual({
      chip_prep: ["substrate"],
      cleaning: ["cleaning_chemistry"],
      resist_coating: ["resist"],
      ebeam_litho: ["resist", "developer"],
      etch: ["resist", "film", "etch_chemistry"],
      cvd: ["film"],
      photolitho: ["resist", "developer"],
      metal_deposition: ["cleaning_chemistry", "metal"],
      cmp: ["slurry", "polish_pad"],
      dicing: [],
      custom: [],
    });
  });

  it("names a catalog box the way the form's own label does", () => {
    const box = owed("cvd", { thicknessNm: 1 }).at(0);
    expect(box?.key).toBe("film");
    expect(box?.label).toBe(catalogLabelFor("cvd", "film"));
  });

  /**
   * 선택 안 함 on a recipe box is not a figure anybody types; it is the state of
   * the boxes that recipe would have filled. Owing it as well would count one
   * debt twice and would promote a step missing only its develop time to the
   * recipe box's own weight, which §6.2 of the investigation measured as the one
   * row the conservative count leaves out and the wider one takes in.
   */
  it("owes something on exactly the steps whose recipe box still reads 선택 안 함", () => {
    const unanswered: StepType[] = [];
    for (const type of STEP_TYPES) {
      if (recipeChoiceCatalogOf(type) === null) continue;
      const answer = recipeAnswerOf(type, {}, defaultedParams(type, {}));
      if (answer === "unanswered") unanswered.push(type);
      expect(owed(type, {}).length > 0, type).toBe(answer === "unanswered");
    }
    expect(unanswered).toEqual([
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "photolitho",
      "metal_deposition",
      "cmp",
    ]);
  });
});

/**
 * The gate on the declaration rather than on the judge, and it is what
 * `requiredParamsOf` used to be.
 *
 * That function read each parameter's own schema and `/steps/<type>`
 * published the answer, which is how the surface came to have two voices: the
 * schema calls an etch's mask type optional and the owner's own sentence makes
 * it the first thing a designer answers. The read is worth keeping and the
 * publication was not, so it lives here as one direction of an invariant. A
 * schema that accepts nothing for a key is something that refuses, which is
 * exactly `FieldNeed`'s own definition of `required`; the other direction does
 * not hold and must not, because `required` also covers a booking's refusal and
 * the owner's own sentence.
 *
 * The cast is the one `catalogsOf` documents: indexing STEP_REGISTRY by a
 * StepType value answers a union of object schemas whose `.shape` has no shared
 * signature. It is here rather than in step-registry.ts because nothing in the
 * app reads a schema this way any more.
 */
describe("every box a schema demands is declared required", () => {
  it("holds for all eleven step types", () => {
    const demanded: Record<string, readonly string[]> = {};
    for (const type of STEP_TYPES) {
      const { shape } = STEP_REGISTRY[type].params as unknown as {
        readonly shape: Readonly<Record<string, { safeParse(value: unknown): { success: boolean } }>>;
      };
      demanded[type] = Object.entries(shape)
        .filter(([, field]) => !field.safeParse(undefined).success)
        .map(([key]) => key);
      for (const key of demanded[type]) {
        const field = fieldsOf(type).find((one) => one.key === key);
        expect(field?.need, `${type}.${key}`).toBe("required");
      }
    }
    // The whole table rather than the count, because that is what the retired
    // `requiredParamsOf` tests held per type and it is the list the invariant
    // above is only as strong as. Ten of the eleven demand something and a
    // dicing demands nothing at all. 하드 베이크 온도와 시간 지정 가능: 지정
    // 가능 is something a designer may do, so an etch nobody baked parses and
    // its time is the only thing its schema insists on.
    expect(demanded).toEqual({
      chip_prep: ["chipWidthMm", "chipHeightMm", "substrateThicknessUm"],
      cleaning: ["stages"],
      resist_coating: ["stages"],
      ebeam_litho: ["exposures", "beamCurrentNa"],
      etch: ["durationS"],
      cvd: ["thicknessNm"],
      photolitho: ["exposureMjCm2"],
      metal_deposition: ["stages"],
      cmp: ["stages"],
      dicing: [],
      custom: ["name"],
    });
  });

  it("holds for the boxes inside a stage and inside an exposure group", () => {
    for (const type of STEP_TYPES) {
      for (const variant of [null, "ebeam", "sputter"]) {
        for (const field of stageFieldsOf(type, variant)) {
          expect(["required", "expected", "optional"]).toContain(field.need);
        }
      }
    }
    // A stage's own material is the one key every stage schema on this surface
    // refuses a stage without, and the judge owes it as required without a
    // field to read, which the derived-verdict test above holds by name.
    expect(stageMaterialsOf("cmp")).toEqual(["slurry", "polish_pad"]);
  });
});

/**
 * D324. The card that DRAWS a stage's boxes and the judge that counts the empty
 * ones used to resolve a stage's material in two places off two sources, so the
 * two could and did disagree about what one stage was made of. Measured on the
 * chip page before the fix: the dialog over a stage naming a 기타 보호제 the lab
 * had withdrawn held seven controls where the same dialog over a stage naming a
 * LISTED protectant held six, and the rail owed that step nothing in both
 * cases. `readStageMaterials` is the one reader both now go through.
 */
describe("what a stage is made of, as far as one screen can tell", () => {
  const stage = { resist: listedChoice(2), rpm: 2000, durationS: 30, softBakeC: 100, softBakeS: 60 };

  /** The boxes a card would draw for this stage, given what the screen reading it can resolve. */
  function drawn(detailsByOption: ReadonlyMap<number, CatalogDetails>): readonly string[] {
    const made = readStageMaterials("resist_coating", stage, detailsByOption).details;
    return stageFieldsOf("resist_coating", null, made).map((field) => field.key);
  }

  it("resolves a stage's material out of the map it is given, whether or not the lab still offers it", () => {
    const withdrawn = new Map<number, CatalogDetails>([[2, { coatClass: "protectant" }]]);
    expect(readStageMaterials("resist_coating", stage, withdrawn).details).toEqual({
      resist: { coatClass: "protectant" },
    });
    expect(drawn(withdrawn)).not.toContain("thicknessNm");
  });

  it("draws the full set for a material this screen cannot resolve, which is where the card parts from the judge", () => {
    expect(drawn(NO_DETAILS)).toContain("thicknessNm");
    expect(said(owed("resist_coating", { stages: [stage] }, { detailsByOption: NO_DETAILS }))).toEqual(
      [],
    );
  });

  it("tells the three answers apart, because only the middle one says what the stage is made of", () => {
    const details = new Map<number, CatalogDetails>([[2, { coatClass: "protectant" }]]);
    const read = (held: Readonly<Record<string, unknown>>) =>
      readStageMaterials("resist_coating", held, details).answers.map(
        ([catalogKey, answer]) => `${catalogKey}/${answer.kind}`,
      );
    expect(read({})).toEqual(["resist/unanswered"]);
    expect(read({ resist: listedChoice(2) })).toEqual(["resist/read"]);
    expect(read({ resist: listedChoice(99) })).toEqual(["resist/unreadable"]);
    // A name the designer typed is an answer about which the lab has published
    // nothing, which is a reading and not a failure to read.
    expect(read({ resist: typedChoice("AR-P 6200") })).toEqual(["resist/read"]);
  });

  /**
   * THE INVARIANT THE TWO READERS EXIST TO KEEP, swept over every step type that
   * records stages and every way one material can read. A box nobody draws
   * cannot be a box somebody failed to fill, so a stage box the judge owes has
   * to be one the card would have drawn for that same stage.
   */
  it("owes no stage box the card would not draw", () => {
    const maps: readonly ReadonlyMap<number, CatalogDetails>[] = [
      NO_DETAILS,
      new Map([[7, {}]]),
      new Map([[7, { coatClass: "resist" }]]),
      new Map([[7, { coatClass: "protectant" }]]),
    ];
    const wrong: string[] = [];
    for (const stepType of STEP_TYPES) {
      const catalogs = stageMaterialsOf(stepType);
      if (catalogs.length === 0) continue;
      for (const held of [{}, Object.fromEntries(catalogs.map((key) => [key, listedChoice(7)]))]) {
        for (const detailsByOption of maps) {
          const params = { stages: [held] };
          const made = readStageMaterials(stepType, held, detailsByOption).details;
          const boxes = stageFieldsOf(stepType, stageVariantOf(stepType, params), made);
          for (const box of owed(stepType, params, { detailsByOption })) {
            if (box.place.kind !== "stage") continue;
            if (catalogs.includes(box.key as (typeof catalogs)[number])) continue;
            if (!boxes.some((field) => field.key === box.key)) wrong.push(`${stepType}/${box.key}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});

/**
 * D323. The rail prints how many boxes a step is short of and the pane and the
 * holding page print which, and the two screens that print the names have to
 * print the same ones: a manager ringing a designer about `목표 두께 (단계 2)`
 * is ringing about a box the designer can find under that name.
 */
describe("naming one owed box", () => {
  const t = (key: DictKey) => translate(key, "ko");

  it("says the box's own caption, which is the caption the control carries", () => {
    const [box] = owed("cvd", {});
    expect(owedSays(box, t)).toBe(translate("betaFlowFieldThicknessNm", "ko"));
  });

  it("numbers a stage's box and a dose's box, and leaves the step's own without an address", () => {
    // The timer and not the temperature, because an ambient bath owes no
    // temperature since the owner moved that box to `optional`. The address is
    // what this case is about and the timer carries one just as well.
    const stages = [{ cleaning_chemistry: listedChoice(1) }, { cleaning_chemistry: listedChoice(1) }];
    const inStages = owed("cleaning", { stages }).map((box) => owedSays(box, t));
    expect(inStages).toContain(`${translate("betaFlowFieldCleaningDurationMin", "ko")} (단계 2)`);
    const inGroups = owed("ebeam_litho", { exposures: [{}, {}] }).map((box) => owedSays(box, t));
    expect(inGroups).toContain(`${translate("betaFlowFieldDoseUcCm2", "ko")} (도즈 2)`);
    // The step's own box is its caption and nothing else, parentheses in the
    // caption's own unit and all: there is one of each, so the caption is
    // already the whole address.
    expect(owedSays(owed("cvd", {})[0], t)).toBe(translate("betaFlowFieldThicknessNm", "ko"));
  });
});

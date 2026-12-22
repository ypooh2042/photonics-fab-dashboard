import { describe, expect, it } from "vitest";
import {
  detailFieldsOf,
  detailsWriteSchema,
  recipeSeedOf,
  recipeStagesForStep,
  recipeVariantForStep,
} from "./catalog-details";
import { listedChoice, typedChoice } from "./choice";
import {
  editDropsRecipeChoice,
  recipeAnswerOf,
  recipeOwnershipOf,
  unnamedRecipeAnswerOf,
  type RecipeSlot,
} from "./recipe-ownership";
import {
  CATALOG_KEYS,
  DEHYDRATION_KEYS,
  EXPOSURE_DOSE_KEY,
  LITHO_DEVELOP_KEY,
  PHOTO_DOSE_KEY,
  PEB_KEYS,
  RECIPE_STAGES_KEY,
  RF_ASHING_KEYS,
  STEP_TYPES,
  paramKeysOf,
  pickedCatalogsOf,
  recipeChoiceCatalogOf,
  stageMaterialsOf,
  stageVariantKeyOf,
  type CatalogDetails,
  type CatalogKey,
  type StepType,
} from "./step-registry";

/** A slot naming a step parameter, which is how every figure box on the pane addresses itself. */
function param(key: string): RecipeSlot {
  return { kind: "param", key };
}

describe("what a recipe owns", () => {
  /**
   * The owned set of each of the six processes, written out, because this is the
   * answer the owner's rule turns on and no derivation reads as a review of it.
   *
   * 레시피 파라미터가 바뀌면 자동으로 레시피가 직접입력으로 변경되도록, said once
   * per process. What counts as 레시피 파라미터 is exactly what a pick copies
   * down, so each list below should be readable against that recipe catalog's
   * own field table and against nothing else.
   */
  it("owns the stage list of each of the four stage recipes", () => {
    for (const stepType of ["cleaning", "cmp"] as const) {
      expect(recipeOwnershipOf(stepType)?.owns, stepType).toEqual([param(RECIPE_STAGES_KEY)]);
      expect(recipeOwnershipOf(stepType)?.seedsOnly, stepType).toEqual([]);
    }
    // 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터, so a
    // coating recipe owns eight slots besides its sequence, and the sequence is
    // last because the chip meets the eight before the first coat. Both answers
    // are owned as well as the six figures, which is the photo recipe's PEB trio
    // one process along: the gate reads the answer, so a recipe that published
    // only figures would be publishing numbers into boxes the pane never draws.
    expect(recipeOwnershipOf("resist_coating")?.owns).toEqual([
      param(DEHYDRATION_KEYS.answer),
      param(DEHYDRATION_KEYS.temperature),
      param(DEHYDRATION_KEYS.duration),
      param(RF_ASHING_KEYS.answer),
      param(RF_ASHING_KEYS.power),
      param(RF_ASHING_KEYS.oxygen),
      param(RF_ASHING_KEYS.pressure),
      param(RF_ASHING_KEYS.duration),
      param(RECIPE_STAGES_KEY),
    ]);
    expect(recipeOwnershipOf("resist_coating")?.seedsOnly).toEqual([]);
    // 증착 레시피 단에서 증착 방식을 지정해야 함, so a deposition's method is the
    // one thing a stage recipe owns besides its sequence. `kind` is not here:
    // 리프트오프 여부 is the step's own question and no recipe publishes it, so
    // answering it says nothing about whose recipe this is.
    expect(recipeOwnershipOf("metal_deposition")?.owns).toEqual([
      param("method"),
      param(RECIPE_STAGES_KEY),
    ]);
    expect(recipeOwnershipOf("metal_deposition")?.seedsOnly).toEqual([]);
    expect(paramKeysOf("metal_deposition")).toContain("kind");
  });

  /**
   * THE OWNER'S ONE EXCEPTION, pinned as the difference between seeding and
   * owning rather than as a step type's name.
   *
   * 전자빔에서 도즈의 경우는 여러 도즈를 지정할 수 있게 되어 있으므로, 도즈를
   * 바꾸는 것은 직접입력으로 바뀌지 않음. The recipe publishes a dose and the step
   * holds a list of them, so the dose is seeded without being owned. Both halves
   * are asserted: that it IS something the recipe publishes, so a change that
   * quietly stopped publishing it would fail here too, and that it is NOT
   * something an edit can contradict.
   */
  it("seeds the e-beam dose without owning it, and owns the three boxes beside it", () => {
    const ownership = recipeOwnershipOf("ebeam_litho");
    expect(ownership?.catalogKey).toBe("ebeam_recipe");
    expect(ownership?.owns).toEqual([
      { kind: "material", catalogKey: "resist" },
      { kind: "material", catalogKey: "developer" },
      param(LITHO_DEVELOP_KEY),
    ]);
    expect(ownership?.seedsOnly).toEqual([EXPOSURE_DOSE_KEY]);
    // The structural fact the split falls out of, rather than a name test: the
    // step has no box for a dose, because it has a list of them.
    expect(paramKeysOf("ebeam_litho")).not.toContain(EXPOSURE_DOSE_KEY);
    expect(paramKeysOf("ebeam_litho")).toContain("exposures");
  });

  /**
   * Where the two lithography types come apart, which is the one place they do.
   *
   * 포토리소그래피의 경우 단일 dose만 선택되므로: one flood of light is one dose,
   * so the photolithography step has a box for it and typing over that box is
   * typing over the recipe. The owner wrote no exception on the 포토 line and
   * this is what that absence has to mean.
   */
  it("owns the photolithography exposure, which is the e-beam dose's opposite", () => {
    const ownership = recipeOwnershipOf("photolitho");
    expect(ownership?.owns).toContainEqual(param(PHOTO_DOSE_KEY));
    expect(ownership?.seedsOnly).toEqual([]);
    expect(editDropsRecipeChoice("photolitho", param(PHOTO_DOSE_KEY))).toBe(true);
    expect(editDropsRecipeChoice("ebeam_litho", param("exposures"))).toBe(false);
  });

  /** The bake a photolithography recipe publishes, all three keys of it, because the gate reads the answer and the step draws the pair. */
  it("owns all three post-exposure bake keys of a photolithography recipe", () => {
    const owns = recipeOwnershipOf("photolitho")?.owns ?? [];
    for (const key of [PEB_KEYS.answer, PEB_KEYS.temperature, PEB_KEYS.duration]) {
      expect(owns, key).toContainEqual(param(key));
    }
  });

  /** Nothing for the five step types that pick no such recipe. An etch picks a recipe and is deliberately not one of them, which `recipeChoiceCatalogOf` is where the argument lives. */
  it("answers nothing for a step type with no recipe box", () => {
    for (const stepType of ["chip_prep", "etch", "cvd", "dicing", "custom"] as const) {
      expect(recipeOwnershipOf(stepType), stepType).toBeNull();
    }
  });

  /**
   * The structural claim, which is what catches the seventh process.
   *
   * A step type that declares a recipe gets the rule by declaring it, so this
   * walks every type rather than the six. Two things have to hold for the rule
   * to mean anything on a type nobody has thought about yet: every slot it owns
   * has to be a box that step actually has, or the flip would watch a box that
   * is not there, and the recipe's own box must never be one of them, or picking
   * a recipe would clear the pick one line later.
   */
  it("owns only slots the step type has, and never the recipe box itself", () => {
    for (const stepType of STEP_TYPES) {
      const ownership = recipeOwnershipOf(stepType);
      if (ownership === null) {
        expect(recipeChoiceCatalogOf(stepType), stepType).toBeNull();
        continue;
      }
      const paramKeys = paramKeysOf(stepType);
      const catalogs = pickedCatalogsOf(stepType);
      for (const slot of ownership.owns) {
        if (slot.kind === "param") expect(paramKeys, `${stepType} ${slot.key}`).toContain(slot.key);
        else expect(catalogs, `${stepType} ${slot.catalogKey}`).toContain(slot.catalogKey);
      }
      expect(
        editDropsRecipeChoice(stepType, { kind: "material", catalogKey: ownership.catalogKey }),
        stepType,
      ).toBe(false);
      expect(ownership.owns.length, stepType).toBeGreaterThan(0);
    }
  });
});

describe("the flip rule", () => {
  /**
   * The rule itself, as the owner's two lines and one answer.
   *
   * 레시피 선택 후 파라미터가 바뀌면 자동으로 레시피가 직접입력으로 변경되도록,
   * and "선택 안 함" 상태에서 단계를 입력하기 시작하면 자동으로 "직접입력"으로
   * 바뀜. The predicate takes no current choice on purpose, which is what makes
   * them one rule: what the box held before the edit does not change whether the
   * edit was the designer's own.
   */
  it("drops the recipe name for an edit to a value the recipe owns, in all six processes", () => {
    expect(editDropsRecipeChoice("cleaning", param(RECIPE_STAGES_KEY))).toBe(true);
    expect(editDropsRecipeChoice("resist_coating", param(RECIPE_STAGES_KEY))).toBe(true);
    expect(editDropsRecipeChoice("cmp", param(RECIPE_STAGES_KEY))).toBe(true);
    expect(editDropsRecipeChoice("metal_deposition", param(RECIPE_STAGES_KEY))).toBe(true);
    expect(editDropsRecipeChoice("metal_deposition", param("method"))).toBe(true);
    expect(editDropsRecipeChoice("ebeam_litho", param(LITHO_DEVELOP_KEY))).toBe(true);
    expect(editDropsRecipeChoice("photolitho", param(LITHO_DEVELOP_KEY))).toBe(true);
    expect(
      editDropsRecipeChoice("ebeam_litho", { kind: "material", catalogKey: "resist" }),
    ).toBe(true);
  });

  /**
   * The eight the coat gets, which is the falsehood this unit removes.
   *
   * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터. Every
   * one of these answered `false` while the eight boxes were the designer's
   * alone, so a designer could retype a condition of the published procedure and
   * the step went on naming it. All eight and not the two questions: a setpoint
   * is as much the recipe's as the answer above it, and the owner's sentence
   * names the 옵션 rather than the 여부.
   */
  it("drops the recipe name for each of the coat's eight pre-treatment boxes", () => {
    for (const key of [
      DEHYDRATION_KEYS.answer,
      DEHYDRATION_KEYS.temperature,
      DEHYDRATION_KEYS.duration,
      RF_ASHING_KEYS.answer,
      RF_ASHING_KEYS.power,
      RF_ASHING_KEYS.oxygen,
      RF_ASHING_KEYS.pressure,
      RF_ASHING_KEYS.duration,
    ]) {
      expect(editDropsRecipeChoice("resist_coating", param(key)), key).toBe(true);
    }
  });

  /**
   * THE DOSE AND THE DEVELOP TIME ON ONE STEP, which is the whole of the
   * exception: the two boxes sit on the same e-beam pane and only one of them
   * flips. A rule that read the step type rather than the slot could not tell
   * them apart, and this pair is what would catch it.
   */
  it("leaves the recipe named for a dose and drops it for the develop time beside it", () => {
    expect(editDropsRecipeChoice("ebeam_litho", param("exposures"))).toBe(false);
    expect(editDropsRecipeChoice("ebeam_litho", param(LITHO_DEVELOP_KEY))).toBe(true);
  });

  /** Every box nobody's recipe fills in leaves the name alone. A deposition's 리프트오프 여부 and an exposure's layer list are the designer's own questions. */
  it("leaves the recipe named for an edit to a value no recipe publishes", () => {
    expect(editDropsRecipeChoice("metal_deposition", param("kind"))).toBe(false);
    expect(editDropsRecipeChoice("ebeam_litho", param("beamCurrentNa"))).toBe(false);
    expect(editDropsRecipeChoice("photolitho", param("exposedLayers"))).toBe(false);
    expect(
      editDropsRecipeChoice("metal_deposition", { kind: "material", catalogKey: "cleaning_chemistry" }),
    ).toBe(false);
  });

  /** A step type with no recipe box has nothing to drop, which is what keeps the rule off an etch and a custom step. */
  it("drops nothing on a step type that picks no such recipe", () => {
    expect(editDropsRecipeChoice("etch", param("durationS"))).toBe(false);
    expect(editDropsRecipeChoice("custom", param("quantities"))).toBe(false);
    expect(editDropsRecipeChoice("etch", { kind: "material", catalogKey: "etch_chemistry" })).toBe(
      false,
    );
  });
});

describe("where a recipe box stands", () => {
  /** A recipe the step names is the box saying whose procedure this is, whatever else the step holds. */
  it("reads a named recipe as named", () => {
    expect(
      recipeAnswerOf("cleaning", { cleaning_recipe: listedChoice(31) }, { stages: [{}] }),
    ).toBe("named");
    expect(recipeAnswerOf("cleaning", { cleaning_recipe: listedChoice(31) }, {})).toBe("named");
  });

  /**
   * AND THE EMPTY OPTION UNDER IT READS WHAT THE STEP WOULD SAY WITHOUT THAT
   * NAME, which is the one question the reader above cannot answer.
   *
   * It answers `named` the moment a recipe is in the bag, so the box's own
   * reading says nothing about what picking its empty option leads to. Those two
   * were one reader, and 선택 안 함은 아무것도 복사하지 않고 아무것도 지우지
   * 않는다 is what made the difference visible: the values stay, so the pick
   * lands on 직접입력 and the option that produced it had been calling itself
   * 선택 안 함. recipe-choice-render.test.tsx holds it at the option.
   */
  it("reads the empty option over a named recipe as what dropping the name leaves", () => {
    const stages = { stages: [{ durationMin: 5 }] };
    expect(unnamedRecipeAnswerOf("cleaning", { cleaning_recipe: listedChoice(31) }, stages)).toBe(
      "own",
    );
    expect(unnamedRecipeAnswerOf("cleaning", {}, stages)).toBe("own");
    expect(unnamedRecipeAnswerOf("cleaning", { cleaning_recipe: listedChoice(31) }, {})).toBe(
      "unanswered",
    );
    expect(unnamedRecipeAnswerOf("custom", {}, {})).toBe("none");
  });

  /** The same `every` the box's reader holds to, because one box of seven is a started procedure whichever reader is asked. */
  it("keeps 704f7c7's floor at the empty option too", () => {
    expect(unnamedRecipeAnswerOf("photolitho", {}, { peb: "no" })).toBe("unanswered");
    expect(unnamedRecipeAnswerOf("photolitho", { resist: listedChoice(4) }, {})).toBe("unanswered");
    expect(
      unnamedRecipeAnswerOf(
        "photolitho",
        { resist: listedChoice(4), developer: listedChoice(6) },
        { peb: "no", developS: 60, exposureMjCm2: 120 },
      ),
    ).toBe("own");
  });

  /**
   * 직접입력, which is the state this unit created and the reason 선택 안 함 and
   * it can no longer be the same answer.
   *
   * The second case is a row the lab already holds, measured read-only against
   * the live database: an e-beam step naming a resist, a developer and a develop
   * time with no recipe named at all. It read 선택 안 함 before this unit, which
   * is what #156 would have called 미입력 on a step somebody had filled in by
   * hand.
   */
  it("reads an unnamed recipe over values the designer wrote as 직접입력", () => {
    expect(recipeAnswerOf("cleaning", {}, { stages: [{ durationMin: 5 }] })).toBe("own");
    expect(
      recipeAnswerOf(
        "ebeam_litho",
        { resist: listedChoice(1), developer: listedChoice(7) },
        { exposures: [{ doseUcCm2: 240 }], developS: 120 },
      ),
    ).toBe("own");
  });

  /** 선택 안 함, which is the state that is not finished: nothing named and nothing written. */
  it("reads an empty step as unanswered", () => {
    expect(recipeAnswerOf("cleaning", {}, {})).toBe("unanswered");
    expect(recipeAnswerOf("resist_coating", {}, {})).toBe("unanswered");
    expect(recipeAnswerOf("photolitho", {}, {})).toBe("unanswered");
  });

  /**
   * ONE BOX OF SEVEN IS NOT A PROCEDURE, which is the defect verification drove
   * and the regression for it. `peb` is one of the seven slots the photo recipe
   * owns and it is also the step's first question, so the owner's own order of
   * work (PEB 여부를 먼저 선택하고) reached a step reading 직접입력 with every
   * box the recipe fills still blank. `레시피가 있는 공정의 경우 -> "선택 안 함"
   * 이면 안됨` makes this reader #156's, so a started procedure has to read as
   * not finished.
   */
  it("reads a photolitho holding only its gate answer as unanswered", () => {
    expect(recipeAnswerOf("photolitho", {}, { peb: "no" })).toBe("unanswered");
    expect(recipeAnswerOf("photolitho", {}, { peb: "yes" })).toBe("unanswered");
  });

  /** The same for one material of several, on both lithographies. A resist alone names no developer, no develop time and no dose. */
  it("reads a lithography holding only one of its materials as unanswered", () => {
    expect(recipeAnswerOf("photolitho", { resist: listedChoice(4) }, {})).toBe("unanswered");
    expect(recipeAnswerOf("photolitho", { developer: listedChoice(6) }, {})).toBe("unanswered");
    expect(recipeAnswerOf("ebeam_litho", { resist: listedChoice(4) }, {})).toBe("unanswered");
  });

  /** And for the deposition's method, which is a recipe-level decision and still not the stages it leaves unwritten. */
  it("reads a deposition holding only its method as unanswered", () => {
    expect(recipeAnswerOf("metal_deposition", {}, { method: "sputter" })).toBe("unanswered");
  });

  /**
   * THE GATES DECIDE WHICH SLOTS COUNT, so `every` does not over-ask. A
   * photolitho saying 아니오 to the PEB is never asked for the two bake figures,
   * and requiring them would make that step unfinishable; saying 예 asks for
   * them and then they count.
   */
  it("counts only the owned slots the step is still asking for", () => {
    const filled = {
      peb: "no",
      developS: 60,
      exposureMjCm2: 120,
    } as const;
    const materials = { resist: listedChoice(4), developer: listedChoice(6) };
    expect(recipeAnswerOf("photolitho", materials, filled)).toBe("own");
    expect(recipeAnswerOf("photolitho", materials, { ...filled, peb: "yes" })).toBe("unanswered");
    expect(
      recipeAnswerOf("photolitho", materials, { ...filled, peb: "yes", pebC: 110, pebS: 90 }),
    ).toBe("own");
  });

  /**
   * The same reader on the coat's two gates, which is where it has to hold
   * twice over rather than once.
   *
   * The two questions are independent, so a coat may be asked for two figures,
   * four, six or none, and the pane hands this reader a bag `defaultedParams`
   * has already answered both questions on. 기본은 "아니오" is why the first case
   * is a finished procedure with no figure in it at all: nothing is withheld
   * from a designer who has answered, and the two 아니오 answers ARE answers.
   */
  it("counts the coat's figures only on the question that opened them", () => {
    const coat = { stages: [{ rpm: 4_000 }], dehydrationBake: "no", rfAshing: "no" } as const;
    expect(recipeAnswerOf("resist_coating", {}, coat)).toBe("own");
    expect(recipeAnswerOf("resist_coating", {}, { ...coat, dehydrationBake: "yes" })).toBe(
      "unanswered",
    );
    expect(
      recipeAnswerOf("resist_coating", {}, {
        ...coat,
        dehydrationBake: "yes",
        dehydrationBakeC: 180,
        dehydrationBakeS: 300,
      }),
    ).toBe("own");
    // The ashing's four, which is the half a reader written for one gate would
    // have missed: answering 예 here asks for four figures and the bake's two
    // stay off the form.
    expect(recipeAnswerOf("resist_coating", {}, { ...coat, rfAshing: "yes" })).toBe("unanswered");
    expect(
      recipeAnswerOf("resist_coating", {}, {
        ...coat,
        rfAshing: "yes",
        rfAshingW: 100,
        rfAshingO2Sccm: 50,
        rfAshingMtorr: 300,
        rfAshingS: 60,
      }),
    ).toBe("own");
  });

  /**
   * An emptied list is nothing written, which `wireOf` already holds on the way
   * out and this reader has to agree with.
   *
   * A designer who deletes every stage is back to a step nobody has laid out, so
   * the box reads 선택 안 함 again and #156 will call it 미입력. A stored
   * 직접입력 token could not say this, which is why the reading is derived.
   */
  it("reads a step whose only owned value is an emptied list as unanswered", () => {
    expect(recipeAnswerOf("cleaning", {}, { stages: [] })).toBe("unanswered");
    expect(recipeAnswerOf("cmp", {}, { stages: [] })).toBe("unanswered");
  });

  /**
   * THE E-BEAM DOSE DOES NOT MAKE A STEP 직접입력 EITHER, which is the exception
   * read from the other end and is the half a second mechanism would have got
   * wrong. A step holding doses and nothing else has answered nothing about
   * whose recipe it follows, and the owner's own exception says a dose is not
   * that claim.
   */
  it("does not read a dose alone as the designer having written the recipe", () => {
    expect(recipeAnswerOf("ebeam_litho", {}, { exposures: [{ doseUcCm2: 240 }] })).toBe(
      "unanswered",
    );
    /* THE CONTRAST THE DOSE IS AGAINST IS A FINISHED STEP, NOT ONE OWNED BOX.
       This line asserted `own` for a develop time alone while the reader asked
       `some`, and it is the assertion that tightening to `every` turned over: a
       develop time with no resist and no developer is as unfinished as a dose
       alone, so the dose's exception has to be shown against a step that has
       actually answered. The dose is still absent from that step and still
       changes nothing, which is the exception. */
    expect(
      recipeAnswerOf(
        "ebeam_litho",
        { resist: listedChoice(4), developer: listedChoice(6) },
        { developS: 120 },
      ),
    ).toBe("own");
    expect(
      recipeAnswerOf(
        "ebeam_litho",
        { resist: listedChoice(4), developer: listedChoice(6) },
        { developS: 120, exposures: [{ doseUcCm2: 240 }] },
      ),
    ).toBe("own");
    expect(recipeAnswerOf("ebeam_litho", {}, { developS: 120 })).toBe("unanswered");
  });

  /** A typed answer the box no longer offers still reads as an answer, because a row on disk is history and a step keeps naming what it named. */
  it("reads a stored typed recipe as named", () => {
    expect(recipeAnswerOf("resist_coating", { coating_recipe: typedChoice("my own") }, {})).toBe(
      "named",
    );
  });

  /** Nothing to say about a step type with no recipe box, which is what leaves every material box reading 선택 안 함. */
  it("answers none for a step type with no recipe box", () => {
    expect(recipeAnswerOf("etch", { etch_chemistry: listedChoice(12) }, { durationS: 170 })).toBe(
      "none",
    );
    expect(recipeAnswerOf("custom", {}, {})).toBe("none");
  });
});

/**
 * WHAT A RECIPE OWNS, A PICK HAS TO FILL IN, which is the half of the rule that
 * was missing and is the one thing neither side's own tests could see.
 *
 * `recipeOwnershipOf` says an edit to one of these slots contradicts the named
 * recipe. That is only true if picking the recipe put the recipe's value there:
 * otherwise the step shows a figure nobody published, under the name of a
 * procedure that says something else, and the designer who corrects it to agree
 * with the recipe is the one who drops the recipe's name. Measured on the
 * running app before this: a coating step named a recipe publishing 예, 180 °C
 * and 300 s and stored `dehydrationBake: "no"`.
 *
 * Swept over every step type with a recipe box rather than written per process,
 * because the hole was a reader keyed on a table that answered for two of the
 * six and the next process would fall into it the same way.
 */
describe("the tie between what a recipe owns and what its pick copies", () => {
  /**
   * A recipe filling in every box its catalog publishes, built off the field
   * table so a field added to a recipe cannot escape the sweep.
   *
   * The figures are chosen to clear every bound in the six catalogs at once,
   * which is what lets one generator stand in for six hand-written fixtures. A
   * pick is one of its own answers and the first is the one that opens the boxes
   * under it, 예 on both of the coat's questions and on the photolithography
   * bake, which is also what makes the result publishable: the write schemas
   * refuse 아니오 carrying figures.
   *
   * A STAGE IS THE ONE VALUE THE CATALOG'S OWN TABLE CANNOT DESCRIBE, because
   * its boxes are the step's rather than the catalog's: `recipeStages` is one
   * field here and four different stage schemas there. What every one of them
   * demands is an answer per `stageMaterials` and nothing else, so one stage
   * naming those and no figures is a valid stage for all four.
   */
  function publishing(stepType: StepType, catalogKey: CatalogKey): CatalogDetails {
    const details: Record<string, unknown> = {};
    for (const field of detailFieldsOf(catalogKey)) {
      if (field.kind === "pick") details[field.key] = field.picks[0]?.value;
      else if (field.kind === "choice") details[field.key] = listedChoice(1);
      else if (field.kind === "integer") details[field.key] = 60;
      else if (field.kind === "decimal") details[field.key] = 100;
      else if (field.kind === "recipeStages") {
        details[field.key] = [
          Object.fromEntries(stageMaterialsOf(stepType).map((key) => [key, listedChoice(1)])),
        ];
      }
    }
    return details as CatalogDetails;
  }

  /** Every catalog this generator could name an entry out of, so no seeded id is one the lab does not offer. */
  const offered = Object.fromEntries(CATALOG_KEYS.map((key) => [key, [{ id: 1 }]]));

  it("fills in every slot the recipe owns, in all six processes", () => {
    const seen: string[] = [];
    for (const stepType of STEP_TYPES) {
      const ownership = recipeOwnershipOf(stepType);
      if (ownership === null) continue;
      const details = publishing(stepType, ownership.catalogKey);
      // The fixture is a recipe a manager could actually publish, which is what
      // keeps the sweep from proving something about a row no form can produce.
      expect(
        detailsWriteSchema(ownership.catalogKey).safeParse(details).success,
        ownership.catalogKey,
      ).toBe(true);
      const recipes = [{ id: 1, details }];
      const seed = recipeSeedOf(stepType, recipes, 1, offered);
      const stages = recipeStagesForStep(stepType, recipes, 1);
      const variant = recipeVariantForStep(stepType, recipes, 1);
      for (const slot of ownership.owns) {
        seen.push(`${stepType}.${slot.kind === "param" ? slot.key : slot.catalogKey}`);
        if (slot.kind === "material") {
          expect(seed?.materials[slot.catalogKey], `${stepType} ${slot.catalogKey}`).toBeDefined();
          continue;
        }
        // The two slots another reader of the same pick copies, which
        // `recipeSeedOf` skips so that one value has one writer. The pick still
        // has to deliver them, so they are asserted through the reader that owns
        // them rather than excused.
        if (slot.key === RECIPE_STAGES_KEY) {
          expect(stages?.length, `${stepType} ${slot.key}`).toBeGreaterThan(0);
          expect(seed?.params[slot.key], `${stepType} ${slot.key}`).toBeUndefined();
          continue;
        }
        if (slot.key === stageVariantKeyOf(stepType)) {
          expect(variant?.value, `${stepType} ${slot.key}`).toBeDefined();
          expect(seed?.params[slot.key], `${stepType} ${slot.key}`).toBeUndefined();
          continue;
        }
        expect(seed?.params[slot.key], `${stepType} ${slot.key}`).toBeDefined();
      }
    }
    // The sweep covered the slots it is about, so a walk that found nothing
    // cannot pass it. The coat's eight are the ones this unit added and the ones
    // the sweep exists for.
    expect(seen).toEqual([
      "cleaning.stages",
      `resist_coating.${DEHYDRATION_KEYS.answer}`,
      `resist_coating.${DEHYDRATION_KEYS.temperature}`,
      `resist_coating.${DEHYDRATION_KEYS.duration}`,
      `resist_coating.${RF_ASHING_KEYS.answer}`,
      `resist_coating.${RF_ASHING_KEYS.power}`,
      `resist_coating.${RF_ASHING_KEYS.oxygen}`,
      `resist_coating.${RF_ASHING_KEYS.pressure}`,
      `resist_coating.${RF_ASHING_KEYS.duration}`,
      "resist_coating.stages",
      "ebeam_litho.resist",
      "ebeam_litho.developer",
      `ebeam_litho.${LITHO_DEVELOP_KEY}`,
      "photolitho.resist",
      "photolitho.developer",
      `photolitho.${LITHO_DEVELOP_KEY}`,
      `photolitho.${PHOTO_DOSE_KEY}`,
      `photolitho.${PEB_KEYS.answer}`,
      `photolitho.${PEB_KEYS.temperature}`,
      `photolitho.${PEB_KEYS.duration}`,
      "metal_deposition.method",
      "metal_deposition.stages",
      "cmp.stages",
    ]);
  });

  /**
   * And nothing the recipe does not publish, which is the other direction and
   * what keeps a pick from blanking a designer's work.
   *
   * 기본값 is a value the box opens with and not an instruction to clear the
   * boxes the manager left empty, which is `recipeSeedOf`'s own rule. A recipe
   * with nothing in it therefore reads as empty bags rather than as eight
   * undefineds, and the coating step the designer already filled in keeps every
   * figure. 안 적혀 있다 and 아니오 are different answers.
   */
  it("copies nothing out of a recipe the manager has not filled in", () => {
    for (const stepType of STEP_TYPES) {
      const ownership = recipeOwnershipOf(stepType);
      if (ownership === null) continue;
      const seed = recipeSeedOf(stepType, [{ id: 1, details: {} }], 1, offered);
      expect(seed, stepType).toEqual({ params: {}, materials: {} });
    }
  });
});

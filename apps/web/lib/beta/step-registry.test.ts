import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import { detailFieldsOf } from "./catalog-details";
import { stageFieldsOf } from "./flow-fields";
import { recipeAnswerOf } from "./recipe-ownership";
import {
  CATALOG_KEYS,
  CATALOG_LABELS,
  CATALOG_ROLES,
  EXPOSURE_DOSE_KEY,
  LITHO_DEVELOP_KEY,
  PEB_KEYS,
  PHOTO_DOSE_KEY,
  catalogKeysOfRole,
  customQuantitiesOf,
  customQuantitiesSchema,
  DEPOSITION_METHODS,
  MAX_LIST_ENTRIES,
  quantityProblemOf,
  PLANNED_STEP_PARAMS,
  STEP_REGISTRY,
  STEP_TYPES,
  STORED_STEP_PARAMS,
  allCatalogsOf,
  catalogLabelFor,
  catalogsOf,
  exposureOfStep,
  labelFor,
  lithoRecipeCatalogOf,
  pickedCatalogsOf,
  readSpinCurveText,
  RESIST_CLASSES,
  RESIST_EXPOSURES,
  RESIST_EXPOSURE_KEYS,
  RESIST_TONES,
  isProtectant,
  offersBlankChoice,
  offersTypedChoice,
  recipeCatalogOf,
  recipeChoiceCatalogOf,
  recipeShapeOf,
  resistClassOf,
  resistExposuresOf,
  resistToneOf,
  spinCurveSchema,
  stageChoicesOf,
  stageMaterialsOf,
  stageVariantKeyOf,
  stageVariantOf,
  stepTypeOfRecipe,
  stepTypeOfRecipeChoice,
  stepTypesUsing,
  writeSpinCurveText,
  type CatalogOption,
} from "./step-registry";

/**
 * What the compiler already owns is deliberately not tested here.
 * Readonly<Record<StepType, StepTypeSpec>> makes a missing or extra step type a
 * tsc failure, and DictKey makes a label that names no dictionary entry one too,
 * so a test walking those keys would restate the type and catch nothing.
 *
 * These three claims are the ones tsc cannot make:
 *
 *   1. A dictionary entry exists in both languages and neither is blank. tsc
 *      proves the key resolves, not that somebody filled in the English.
 *   2. Every catalog is reachable from some step type. An orphan catalog is a
 *      list the admin can fill and no designer will ever be offered, and it is
 *      invisible to the compiler because the registry points the other way.
 *   3. Each parameter schema accepts the step it describes and refuses a field
 *      it does not. That is behavior, and the type alone says nothing about it.
 */

function option(overrides: Partial<CatalogOption> = {}): CatalogOption {
  return {
    id: 1 as CatalogOption["id"],
    catalogKey: "cleaning_chemistry",
    label: "피라냐",
    labelEn: null,
    details: {},
    pairedResistIds: [],
    spinCurve: null,
    imageFileId: null,
    retiredAt: null,
    createdAt: "2026-11-17 00:00:00",
    ...overrides,
  };
}

describe("the step type list", () => {
  /**
   * The one thing about the list the compiler does not own. `satisfies` makes a
   * type with no registry entry a tsc failure, but adding a twelfth type AND its
   * entry compiles fine, and the eleven are a settled product decision: resist
   * strip folded into cleaning, liftoff into metal deposition, anneal into
   * custom, and no measurement step because each person tracks their own
   * measurements outside the process. This is the guard on that decision.
   */
  it("is the eleven types the owner settled, with no measurement step", () => {
    expect([...STEP_TYPES]).toEqual([
      "chip_prep",
      "cleaning",
      "resist_coating",
      "ebeam_litho",
      "etch",
      "cvd",
      "photolitho",
      "metal_deposition",
      "cmp",
      "dicing",
      "custom",
    ]);
  });

  it("names a step type and a catalog in both languages, with nothing left blank", () => {
    const keys = [
      ...STEP_TYPES.flatMap((type) => [
        STEP_REGISTRY[type].label,
        STEP_REGISTRY[type].help,
        STEP_REGISTRY[type].about,
      ]),
      ...CATALOG_KEYS.map((key) => CATALOG_LABELS[key]),
    ];

    for (const key of keys) {
      expect(dictionary[key].ko.trim(), `${key} in Korean`).not.toBe("");
      expect(dictionary[key].en.trim(), `${key} in English`).not.toBe("");
    }
  });

  /**
   * KEYED ON THE ROLE AND NO LONGER ON EVERY KEY, which the unit catalog is the
   * reason for and is a narrowing of the claim rather than an exemption.
   *
   * The rule it holds is still the one it was written for: a process vocabulary
   * no step type names is a list an admin fills in that no designer can ever
   * reach. Every recipe and every material has to be named by a box on some
   * step, and all thirteen of them are.
   *
   * A unit is reached the other way and `stepTypesUsing` could not see it. No
   * step picks a unit out of a box, because a unit is not a thing one kind of
   * step is made of: the custom step's own parameter list records the symbol a
   * designer wrote beside a figure, and nothing in `catalogs` describes that.
   * Asserting a step type for it would therefore have forced a box onto some
   * step to satisfy a test, which is the tail wagging the dog. What keeps the
   * list reachable instead is flow-fields.test.ts, which holds the custom step's
   * parameter card against this catalog.
   */
  it("leaves no process vocabulary orphaned, so every list an admin can fill reaches a designer", () => {
    for (const key of CATALOG_KEYS) {
      if (CATALOG_ROLES[key] === "unit") continue;
      expect(stepTypesUsing(key), `${key} is named by no step type`).not.toEqual([]);
    }
    expect(catalogKeysOfRole("unit").map((key) => [...stepTypesUsing(key)])).toEqual([[]]);
  });

  it("shares one catalog between the step types that name the same material", () => {
    // The owner's foldings, read back off the registry rather than restated.
    // The etch is the fourth and the newest: 여기에서 레지스트와 레지스트 두께를
    // 입력함, so a resist is a material an etch names as well as a material a
    // coat spins and an exposure writes in. One consequence is worth reading off
    // this line, because nothing else states it: a resist an etch step names is
    // a resist the lab cannot delete.
    expect(stepTypesUsing("resist")).toEqual([
      "resist_coating",
      "ebeam_litho",
      "etch",
      "photolitho",
    ]);
    expect(stepTypesUsing("cleaning_chemistry")).toEqual(["cleaning", "metal_deposition"]);
    // The metal catalog reaches the deposition through its stages now rather
    // than through the `stacked` member that is gone, which is what
    // allCatalogsOf has to see for this answer to stay true.
    expect(stepTypesUsing("metal")).toEqual(["metal_deposition"]);
    expect(stepTypesUsing("deposition_recipe")).toEqual(["metal_deposition"]);
  });

  it("gives dicing and a custom step no catalog, because neither names a stocked material", () => {
    expect(STEP_REGISTRY.dicing.catalogs).toEqual([]);
    expect(STEP_REGISTRY.custom.catalogs).toEqual([]);
  });

  /**
   * Which of the thirteen catalogs is a recipe, which is the one fact about a
   * catalog nothing can derive and the one the admin tabs are built on.
   *
   * The table is the truth and these hold its derivable half honest. A catalog
   * some step type picks as its recipe has to be marked a recipe, so a fifth
   * stage recipe added without a role is a failure here rather than a section
   * that quietly lands on the materials tab.
   */
  it("marks every recipe a step type picks as a recipe", () => {
    for (const stepType of STEP_TYPES) {
      const catalog = recipeCatalogOf(stepType);
      if (catalog === null) continue;
      expect(CATALOG_ROLES[catalog], catalog).toBe("recipe");
    }
  });

  /**
   * The one the derived reader cannot see. An etch step has no stages, so no
   * `recipe.catalog` names `etch_chemistry` and `stepTypeOfRecipe` answers null
   * for it. It is a recipe anyway: its label reads 식각 레시피 and it carries an
   * etch rate, a selectivity per resist, two powers, a pressure and a gas list.
   */
  it("marks the etch recipe a recipe although no step type names it as one", () => {
    expect(stepTypeOfRecipe("etch_chemistry")).toBeNull();
    expect(CATALOG_LABELS.etch_chemistry).toBe("betaCatalogEtchRecipe");
    expect(CATALOG_ROLES.etch_chemistry).toBe("recipe");
  });

  /**
   * Nothing is lost and nothing is shown twice, which is the claim the two
   * admin tabs rest on: a catalog on neither tab is a vocabulary the lab cannot
   * see, and one on both is two places to add the same entry.
   */
  it("splits the fourteen catalogs between the three roles with none lost and none doubled", () => {
    const recipes = catalogKeysOfRole("recipe");
    const materials = catalogKeysOfRole("material");
    const units = catalogKeysOfRole("unit");
    expect([...recipes]).toEqual([
      "cleaning_recipe",
      "coating_recipe",
      // Neither is named by any step type's `recipe.catalog`, because an
      // exposure records no stages, so both sit here for the reason
      // `etch_chemistry` below does: a set of conditions somebody composes out
      // of other entries is a recipe whether or not it is a sequence.
      "ebeam_recipe",
      "photo_recipe",
      "etch_chemistry",
      "deposition_recipe",
      "polish_recipe",
    ]);
    expect([...materials]).toEqual([
      "substrate",
      "cleaning_chemistry",
      "resist",
      "developer",
      "film",
      "metal",
      "slurry",
      "polish_pad",
    ]);
    // One member, which is the role being a kind of catalog rather than a count:
    // a second unit vocabulary is not a thing the lab could have.
    expect([...units]).toEqual(["unit"]);
    expect([...recipes, ...materials, ...units].sort()).toEqual([...CATALOG_KEYS].sort());
  });

  /** Each role's list keeps CATALOG_KEYS' order, so no tab holds an order of its own to go stale. */
  it("reads each role back in the order CATALOG_KEYS states", () => {
    for (const role of ["recipe", "material", "unit"] as const) {
      const keys = catalogKeysOfRole(role);
      const positions = keys.map((key) => CATALOG_KEYS.indexOf(key));
      expect(positions, role).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  /**
   * A recipe catalog and the step type it belongs to, in both directions.
   *
   * The inverse is derived rather than written down twice, and what has to hold
   * is that one recipe belongs to one step type: the admin page that publishes a
   * recipe holds a catalog key and no step type, and it uses this to ask what to
   * call a stage's own material box. Two step types naming one recipe catalog
   * would make that question have two answers.
   */
  it("gives each recipe catalog exactly one step type, in both directions", () => {
    for (const stepType of STEP_TYPES) {
      const catalog = recipeCatalogOf(stepType);
      if (catalog === null) continue;
      expect(stepTypeOfRecipe(catalog)).toBe(stepType);
      // A recipe is a box the step picks once, so the picker has to draw it.
      expect(pickedCatalogsOf(stepType)).toContain(catalog);
    }
    expect(stepTypeOfRecipe("cleaning_recipe")).toBe("cleaning");
    expect(stepTypeOfRecipe("cleaning_chemistry")).toBeNull();
  });

  /**
   * The reference question has to see a stage's materials, which is the whole
   * reason the recipe shape lives on the spec rather than in the field table.
   * With the narrow reader /steps/cleaning listed the recipes and not the
   * solutions a stage picks from, and the admin page stopped saying that the
   * cleaning step uses the cleaning solutions.
   */
  it("counts a stage's materials among the catalogs a step draws on", () => {
    expect([...allCatalogsOf("cleaning")]).toEqual(["cleaning_recipe", "cleaning_chemistry"]);
    expect([...stageMaterialsOf("cleaning")]).toEqual(["cleaning_chemistry"]);
    expect([...stageMaterialsOf("custom")]).toEqual([]);
    expect(recipeShapeOf("custom")).toBeNull();
    // The deposition is the one type that names a catalog once per step AND a
    // different one once per stage, which is what the `stacked` member used to
    // say and what this member says instead.
    expect([...allCatalogsOf("metal_deposition")]).toEqual([
      "cleaning_chemistry",
      "deposition_recipe",
      "metal",
    ]);
    // The polish is the one type whose single STAGE names two catalogs, which is
    // what `stageMaterials` being a list was for: 1개 연마 단계에는 1가지
    // 슬러리/패드 조합이 대응되어야 함. The order is what the control renders
    // them in.
    expect([...stageMaterialsOf("cmp")]).toEqual(["slurry", "polish_pad"]);
    expect([...allCatalogsOf("cmp")]).toEqual(["polish_recipe", "slurry", "polish_pad"]);
    expect(recipeCatalogOf("cmp")).toBe("polish_recipe");
    expect(stepTypeOfRecipe("polish_recipe")).toBe("cmp");
    // Both of a stage's materials name the polish step as a user of them, which
    // is what /steps/cmp loops and what the admin page's "where is this
    // used" reads. A pad named by nothing would be a vocabulary with no step.
    expect([...stepTypesUsing("polish_pad")]).toEqual(["cmp"]);
    expect([...stepTypesUsing("slurry")]).toEqual(["cmp"]);
  });

  /**
   * Which boxes offer 기타(직접입력), which is every box that picks a material
   * and no box that picks one of the six recipes.
   *
   * THIS ASSERTION USED TO READ THE OTHER WAY ROUND ON ONE CATALOG, naming
   * `cleaning_recipe` as the single exception and every other catalog as the
   * rule. It was right while 선택 안 함 and 기타(직접입력) were the same
   * behaviour everywhere: 세정 레시피에 선택 안함/기타(직접입력) 이 기능이
   * 겹치네. They stopped being the same the moment the owner asked for
   * 레시피가 있는 공정의 경우 -> "선택 안 함" 이면 안됨. 골라야 함, because a
   * recipe box's empty answer now reads 직접입력 once the designer has written
   * the values, and a free name is a question only a material box asks.
   *
   * Written against the role rather than against a list of six keys, so a
   * seventh process declaring a recipe is covered by the rule rather than by a
   * list somebody has to remember to extend. `etch_chemistry` is a recipe and
   * still offers the free name, which is the one case worth asserting by name:
   * its conditions are not boxes a designer types, so no edit of theirs can
   * contradict it and it has no 직접입력 state to have.
   */
  it("offers 기타(직접입력) on every material box and on no recipe box", () => {
    for (const catalogKey of CATALOG_KEYS) {
      expect(offersTypedChoice(catalogKey), catalogKey).toBe(
        stepTypeOfRecipeChoice(catalogKey) === null,
      );
    }
    for (const catalogKey of [
      "cleaning_recipe",
      "coating_recipe",
      "ebeam_recipe",
      "photo_recipe",
      "deposition_recipe",
      "polish_recipe",
    ] as const) {
      expect(offersTypedChoice(catalogKey), catalogKey).toBe(false);
    }
    expect(offersTypedChoice("etch_chemistry")).toBe(true);
    expect(offersTypedChoice("resist")).toBe(true);
    expect(offersTypedChoice("cleaning_chemistry")).toBe(true);
  });

  /**
   * Which boxes offer 선택 안 함, which is every box but the substrate's.
   *
   * 기판에 "선택 안함" 옵션은 없어야 함, and the reason is that 기판 없는 칩은
   * 없다 rather than anything about forms: a chip is a piece of something from
   * the moment it exists. Every other catalog names something a designer decides
   * while planning the step that names it, so a box of theirs standing empty is
   * a flow half written and not a false statement.
   *
   * THE SIX RECIPE BOXES ARE ASSERTED TO KEEP IT, which is the one answer here
   * that could be got wrong by reaching for the rule next door. A recipe box's
   * empty option is how 직접입력 is reached at all: `absentReads` renames it and
   * `offersTypedChoice` is false there precisely because that option already
   * answers the question. Withholding it would leave those six boxes with no way
   * to say the designer wrote the values themselves.
   */
  it("offers 선택 안 함 on every box but the substrate's", () => {
    for (const catalogKey of CATALOG_KEYS) {
      expect(offersBlankChoice(catalogKey), catalogKey).toBe(catalogKey !== "substrate");
    }
    for (const catalogKey of CATALOG_KEYS) {
      if (stepTypeOfRecipeChoice(catalogKey) === null) continue;
      expect(offersBlankChoice(catalogKey), catalogKey).toBe(true);
    }
  });

  /**
   * One reader over the two ways a step names a recipe, which is what the flip
   * rule needs and what neither existing reader could answer.
   *
   * `recipeCatalogOf` answers for the four types with a stage list and
   * `lithoRecipeCatalogOf` for the two exposures, and the owner's rule about a
   * recipe box is one rule over all six. The six are asserted by name because
   * they are the six processes he wrote the rule under, and the five that answer
   * null are asserted too: an etch names a recipe through `catalogs` the way an
   * exposure does, so a reader keyed on the mechanism rather than on what the
   * recipe fills in would wrongly take it in.
   */
  it("names the recipe box of each of the six processes and of no other step type", () => {
    expect(recipeChoiceCatalogOf("cleaning")).toBe("cleaning_recipe");
    expect(recipeChoiceCatalogOf("resist_coating")).toBe("coating_recipe");
    expect(recipeChoiceCatalogOf("ebeam_litho")).toBe("ebeam_recipe");
    expect(recipeChoiceCatalogOf("photolitho")).toBe("photo_recipe");
    expect(recipeChoiceCatalogOf("metal_deposition")).toBe("deposition_recipe");
    expect(recipeChoiceCatalogOf("cmp")).toBe("polish_recipe");
    for (const stepType of ["chip_prep", "etch", "cvd", "dicing", "custom"] as const) {
      expect(recipeChoiceCatalogOf(stepType), stepType).toBeNull();
    }
    expect(STEP_TYPES.filter((type) => recipeChoiceCatalogOf(type) !== null)).toHaveLength(6);
  });

  /**
   * The key the registry hands the stage card, against the parameters its step
   * type records.
   *
   * tsc cannot make this claim, because annotating the key as a `keyof
   * StepParams<T>` where the registry itself reads it makes the registry's own
   * inferred type depend on itself and tsc answers that with an implicit any.
   * So the literal is held here, for every step type rather than for the one
   * that has a variant today: a key pointing at nothing would leave the card
   * drawing no figure box on every stage with nothing anywhere saying why.
   */
  it("hands the card a variant key the step type actually records", () => {
    for (const stepType of STEP_TYPES) {
      const key = stageVariantKeyOf(stepType);
      if (key === null) continue;
      expect(Object.keys(STEP_REGISTRY[stepType].params.shape), stepType).toContain(key);
    }
    expect(stageVariantKeyOf("metal_deposition")).toBe("method");
    expect(stageVariantKeyOf("cleaning")).toBeNull();
    expect(stageVariantKeyOf("custom")).toBeNull();
  });

  /**
   * One reader over two bags, which is the whole of what one key in two homes
   * buys: the manager answers 증착 방식 on the recipe and the pick copies it
   * onto the step under the same name.
   */
  it("reads the variant out of a recipe's details and out of a step's parameters alike", () => {
    expect(stageVariantOf("metal_deposition", { method: "sputter" })).toBe("sputter");
    expect(stageVariantOf("metal_deposition", { stages: [], method: "ebeam" })).toBe("ebeam");
    expect(stageVariantOf("metal_deposition", {})).toBeNull();
    // A stored value that is not a string cannot be branched on, and a JSON
    // column promises nothing about what is in it.
    expect(stageVariantOf("metal_deposition", { method: 3 })).toBeNull();
    // A step type with no variant answers null whatever the bag holds, which is
    // what keeps the reader off a key that means something else.
    expect(stageVariantOf("cleaning", { method: "sputter" })).toBeNull();
  });

  /**
   * The one walk three readers share: the write guard, the id resolver and the
   * page that names the boxes. Each of those was a hand-written reach into one
   * parameter before, and three copies of a shape assumption is how the fourth
   * reader gets it wrong.
   */
  it("reads every answer a step's stages name, with the catalog each belongs to", () => {
    const piranha = { kind: "listed", optionId: 3 };
    expect(
      stageChoicesOf("cleaning", { stages: [{ cleaning_chemistry: piranha }, { durationMin: 3 }] }),
    ).toEqual([
      { catalogKey: "cleaning_chemistry", value: piranha },
      { catalogKey: "cleaning_chemistry", value: undefined },
    ]);
    // The second step type whose stages name a material, read through the same
    // walk with nothing per type anywhere. That it answers the coating catalog
    // rather than the cleaning one is the whole of what makes the walk shared.
    const film = { kind: "listed", optionId: 42 };
    expect(stageChoicesOf("resist_coating", { stages: [{ resist: film }, { rpm: 3000 }] })).toEqual([
      { catalogKey: "resist", value: film },
      { catalogKey: "resist", value: undefined },
    ]);
    // Nothing for a step type with no stages at all.
    expect(stageChoicesOf("etch", { stages: [{ resist: film }] })).toEqual([]);
    expect(stageChoicesOf("cleaning", {})).toEqual([]);
    expect(stageChoicesOf("cleaning", { stages: "piranha" })).toEqual([]);
  });
});

/**
 * What an entry in the one coating vocabulary is, and which way it develops.
 *
 * THE UNSET CLASS IS THE CASE WORTH THE TESTS. Every resist row the lab holds
 * has none, because the field is new, so what an absent class means is not an
 * edge: it is the state the whole catalog is in on the day this ships, and it
 * decides whether an exposure step has any resist to offer and whether a coating
 * stage has a target-thickness box.
 */
describe("whether an entry is a resist or one of the other things a coat puts down", () => {
  it("reads an entry nobody has classified as a resist, which is what keeps every box filled", () => {
    expect(resistClassOf({})).toBe("resist");
    expect(isProtectant({})).toBe(false);
  });

  it("reads a protectant as one only when somebody said so", () => {
    expect(resistClassOf({ coatClass: "protectant" })).toBe("protectant");
    expect(isProtectant({ coatClass: "protectant" })).toBe(true);
    expect(isProtectant({ coatClass: "resist" })).toBe(false);
  });

  /**
   * A value nobody published is read as a resist rather than throwing, which is
   * every stored reader's rule on this surface: a row on disk is history and a
   * class a later version writes must not be a page that fails for every reader.
   */
  it("reads an answer that is on no list as a resist", () => {
    expect(resistClassOf({ coatClass: "primer" })).toBe("resist");
    expect(resistClassOf({ coatClass: 3 })).toBe("resist");
    expect(resistClassOf({ coatClass: null })).toBe("resist");
  });

  it("answers a tone only for one of the two named answers", () => {
    expect(resistToneOf({ tone: "positive" })).toBe("positive");
    expect(resistToneOf({ tone: "negative" })).toBe("negative");
    expect(resistToneOf({})).toBeNull();
    expect(resistToneOf({ tone: "image reversal" })).toBeNull();
  });

  /**
   * THE SILENT STATE IS THE ONE THE CATALOG IS IN, which is the class's reason
   * read one field along: every resist row the lab holds carries neither tick,
   * so what neither tick means is what decides whether either lithography step
   * has a resist to offer at all.
   */
  it("answers null for an entry nobody has ticked, which is what keeps both boxes filled", () => {
    expect(resistExposuresOf({})).toBeNull();
    expect(resistExposuresOf({ coatClass: "resist", tone: "positive" })).toBeNull();
  });

  it("answers each tick on its own, and both for an entry that carries both", () => {
    expect(resistExposuresOf({ ebeamResist: true })).toEqual(["ebeam"]);
    expect(resistExposuresOf({ photoResist: true })).toEqual(["photo"]);
    // 둘 다 속하는 경우도 있으니까: the case the pair of ticks exists for, and
    // the one a closed list of named answers could not have stated.
    expect(resistExposuresOf({ ebeamResist: true, photoResist: true })).toEqual(["ebeam", "photo"]);
  });

  /**
   * Unticking both says no more than never having ticked, so it is not a third
   * state. The alternative is a resist that has quietly fallen out of every box
   * on the surface, which is the state needsResistExposureNotice exists to
   * report and could not report if this answered an empty list.
   */
  it("reads anything but a tick as unticked, and neither tick as silence", () => {
    expect(resistExposuresOf({ ebeamResist: false, photoResist: false })).toBeNull();
    expect(resistExposuresOf({ ebeamResist: "yes" })).toBeNull();
    expect(resistExposuresOf({ ebeamResist: 1, photoResist: true })).toEqual(["photo"]);
  });

  /**
   * THE TWO TYPES THAT WRITE A PATTERN AND NO OTHER, which is the invariant the
   * narrowing rests on. A third type answering an exposure would narrow a box
   * that is not about exposing; one of these two answering null would leave its
   * box offering every resist the lab has.
   */
  it("says what each lithography writes with, and nothing for every other step", () => {
    expect(exposureOfStep("ebeam_litho")).toBe("ebeam");
    expect(exposureOfStep("photolitho")).toBe("photo");
    for (const stepType of STEP_TYPES) {
      if (stepType === "ebeam_litho" || stepType === "photolitho") continue;
      expect(exposureOfStep(stepType), stepType).toBeNull();
    }
  });

  /**
   * WHICH BOX IS CALLED 레지스트, which used to be held against `exposureOfStep`
   * and no longer can be. The etch names the resist masking it now,
   * 여기에서 레지스트와 레지스트 두께를 입력함, so three boxes carry the short
   * name and only two of them expose anything.
   *
   * The invariant the short name actually states is about the OFFER rather than
   * about exposing: a box that names this catalog in a step's own `catalogs` is
   * narrowed to the resists by `resistsForStep`, so the long name would promise
   * an answer the select does not carry. The coating step reaches the same
   * catalog through its stages and keeps the long name, because that card offers
   * both: 레지스트와 기타 보호제만이 관리됨, and a coat is where a protectant is
   * spun.
   */
  it("calls the resist box 레지스트 exactly where a step's own catalogs name it", () => {
    for (const stepType of STEP_TYPES) {
      expect(
        catalogLabelFor(stepType, "resist") === "betaCatalogResistOnly",
        stepType,
      ).toBe(catalogsOf(stepType).includes("resist"));
    }
  });

  /** The box the manager ticks and the reader have to name one key each, which is what RESIST_EXPOSURE_KEYS is for. */
  it("draws a tick for each exposure, under the key the reader reads", () => {
    for (const exposure of RESIST_EXPOSURES) {
      const field = detailFieldsOf("resist").find((entry) => entry.key === RESIST_EXPOSURE_KEYS[exposure]);
      expect(field?.kind, exposure).toBe("flag");
    }
  });

  /** Both lists are offered as a `pick`, so the boxes and the readers have to agree on the same two answers each. */
  it("offers exactly the answers the field table draws", () => {
    for (const [key, answers] of [
      ["coatClass", RESIST_CLASSES],
      ["tone", RESIST_TONES],
    ] as const) {
      const field = detailFieldsOf("resist").find((entry) => entry.key === key);
      expect(field?.kind, key).toBe("pick");
      expect(field !== undefined && field.kind === "pick" ? field.picks.map((p) => p.value) : [], key).toEqual([
        ...answers,
      ]);
    }
  });
});

/**
 * What a step's own schema refuses, which is one of the three things that make a
 * box 필수 and used to be the only one this surface said out loud.
 *
 * `requiredParamsOf` read it and `/steps/<type>` published the answer, and
 * both are gone: the verdict is `FieldNeed` on the field now and
 * lib/beta/step-debt.ts applies it. What is left here is the half that is a fact
 * about these schemas rather than about that page, which is that the refusal is
 * real. step-debt.test.ts holds the other half, that every key refused this way
 * is declared `required`.
 */
describe("which parameters a complete step has to carry", () => {
  it("refuses a step missing a required parameter and takes one missing an optional", () => {
    const complete: Record<string, unknown> = {
      exposures: [{ doseUcCm2: 300 }],
      beamCurrentNa: 1.2,
      developS: 60,
    };
    const without = (key: string) =>
      Object.fromEntries(Object.entries(complete).filter(([name]) => name !== key));

    for (const key of ["exposures", "beamCurrentNa"]) {
      expect(STEP_REGISTRY.ebeam_litho.params.safeParse(without(key)).success, `without ${key}`).toBe(
        false,
      );
    }
    // 현상 시간 is a figure nothing refuses and nobody can develop without,
    // which is the pair `FieldNeed.expected` exists for and the pair this
    // schema read could not tell apart from 선택.
    expect(STEP_REGISTRY.ebeam_litho.params.safeParse(without("developS")).success).toBe(true);
  });

  /**
   * A dicing takes the empty object, which is right for a flow being laid out:
   * "a dicing goes here" is the whole of what somebody has. The blade speed is
   * the facility's and the memo is `flow_steps.note`'s. Written down so
   * narrowing it later is a decision somebody makes rather than a schema
   * drifting.
   */
  it("takes a dicing with nothing in it at all", () => {
    expect(STEP_REGISTRY.dicing.params.safeParse({}).success).toBe(true);
    // A polish with no slurry and pad in it is not a polish, which is the same
    // answer the other three recipe types give.
    expect(STEP_REGISTRY.cmp.params.safeParse({}).success).toBe(false);
    expect(STEP_REGISTRY.resist_coating.params.safeParse({}).success).toBe(false);
  });
});

/**
 * The doses an e-beam step writes, which is the owner's own shape: 전자빔리소그래피
 * 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어 지정해주는 식으로.
 *
 * Four rules, and each is checked here against the schema the server parses
 * with, because the card can only ever be a second opinion about them.
 */
describe("an exposure step's doses and the layers each one writes", () => {
  const write = (exposures: unknown) =>
    STEP_REGISTRY.ebeam_litho.params.safeParse({ exposures, beamCurrentNa: 20 }).success;

  it("takes several doses, each naming its own layers", () => {
    expect(
      write([
        { doseUcCm2: 6_000, layers: [{ layer: 1, datatype: 0 }] },
        { doseUcCm2: 300, layers: [{ layer: 2, datatype: 0 }] },
      ]),
    ).toBe(true);
  });

  it("demands a group, because a step with no dose is not an exposure", () => {
    expect(write([])).toBe(false);
    expect(STEP_REGISTRY.ebeam_litho.params.safeParse({ beamCurrentNa: 20 }).success).toBe(false);
    // A draft is a different question: a flow is laid out long before it is
    // costed, so the planned guard takes the step with no exposure at all.
    expect(PLANNED_STEP_PARAMS.ebeam_litho.safeParse({ beamCurrentNa: 20 }).success).toBe(true);
    // What it does not relax is the list's own rules, which is every other
    // assertion in this block.
    expect(PLANNED_STEP_PARAMS.ebeam_litho.safeParse({ exposures: [] }).success).toBe(false);
  });

  it("caps the groups where every other list on this surface is capped", () => {
    const groups = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        doseUcCm2: 100 + index,
        layers: [{ layer: index, datatype: 0 }],
      }));
    expect(write(groups(MAX_LIST_ENTRIES))).toBe(true);
    expect(write(groups(MAX_LIST_ENTRIES + 1))).toBe(false);
  });

  /** 똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록: a dose test writes one pattern at a run of doses in one session. */
  it("takes one layer named by several doses", () => {
    const layers = [{ layer: 1, datatype: 0 }];
    expect(
      write([
        { doseUcCm2: 300, layers },
        { doseUcCm2: 600, layers },
        { doseUcCm2: 900, layers },
      ]),
    ).toBe(true);
  });

  /**
   * AN OMITTED LAYER LIST IS EVERY PATTERN LAYER, whatever the other doses name,
   * so any number of doses may leave it off. A layout with one pattern layer is
   * dose-tested without opening a layer list at all.
   */
  it("takes any number of doses that state no layers", () => {
    expect(write([{ doseUcCm2: 300 }])).toBe(true);
    expect(write([{ doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] }, { doseUcCm2: 600 }])).toBe(
      true,
    );
    expect(write([{ doseUcCm2: 300 }, { doseUcCm2: 600 }])).toBe(true);
    // An empty list is not the same answer as no list, for the reason the layer
    // card gives: it would price an exposure of nothing.
    expect(write([{ doseUcCm2: 300, layers: [] }])).toBe(false);
  });

  it("demands a dose on every group and keeps the e-beam's own bound on it", () => {
    expect(write([{ layers: [{ layer: 1, datatype: 0 }] }])).toBe(false);
    expect(write([{ doseUcCm2: 0 }])).toBe(false);
    expect(write([{ doseUcCm2: 10_000 }])).toBe(true);
    expect(write([{ doseUcCm2: 10_001 }])).toBe(false);
  });

  it("refuses a key a group does not carry, so a per-layer dose cannot come back by accident", () => {
    expect(write([{ doseUcCm2: 300, layers: [{ layer: 1, datatype: 0, doseUcCm2: 600 }] }])).toBe(false);
    expect(write([{ doseUcCm2: 300, beamCurrentNa: 20 }])).toBe(false);
  });

  /**
   * The stored side, which states the shape and none of the bounds. A row on
   * disk is history and a narrowed bound must not turn it into a page that
   * throws. Every read below also says 일반 노광, because a row that names no
   * alignment is a plain exposure.
   */
  it("reads back a stored group whose dose a bound would now refuse", () => {
    const row = { exposures: [{ doseUcCm2: 99_999, layers: [{ layer: 1, datatype: 0 }] }] };
    expect(STORED_STEP_PARAMS.ebeam_litho.parse(row)).toEqual({ ...row, alignment: "plain" });
  });

  it("drops a stored group with no legible dose, because no save could fill its box", () => {
    expect(
      STORED_STEP_PARAMS.ebeam_litho.parse({
        exposures: [{ layers: [{ layer: 1, datatype: 0 }] }, { doseUcCm2: 300 }],
      }),
    ).toEqual({ exposures: [{ doseUcCm2: 300 }], alignment: "plain" });
  });

  it("drops a stored layer that names only half of itself, and keeps the group", () => {
    expect(
      STORED_STEP_PARAMS.ebeam_litho.parse({
        exposures: [{ doseUcCm2: 300, layers: [{ layer: 1 }, { layer: 2, datatype: 0 }] }],
      }),
    ).toEqual({
      exposures: [{ doseUcCm2: 300, layers: [{ layer: 2, datatype: 0 }] }],
      alignment: "plain",
    });
  });

  it("drops the one-dose keys a row written before this shape still carries", () => {
    expect(
      STORED_STEP_PARAMS.ebeam_litho.parse({
        doseUcCm2: 240,
        beamCurrentNa: 20,
        exposedLayers: [{ layer: 1, datatype: 0 }],
        developS: 120,
      }),
    ).toEqual({ beamCurrentNa: 20, developS: 120, alignment: "plain" });
  });
});

describe("step parameters", () => {
  it("takes the fields a step of that type records", () => {
    const stage = { cleaning_chemistry: { kind: "listed", optionId: 3 }, durationMin: 10, temperatureC: 120 };
    expect(STEP_REGISTRY.cleaning.params.parse({ stages: [stage] })).toEqual({ stages: [stage] });
  });

  it("refuses a field the step type does not describe, rather than storing it", () => {
    expect(STEP_REGISTRY.cleaning.params.safeParse({ stages: [], spinRpm: 3000 }).success).toBe(false);
    // The step's own time and temperature went inside its stages, so the two
    // keys a clean used to carry are now keys it refuses.
    expect(STEP_REGISTRY.cleaning.params.safeParse({ durationMin: 10, temperatureC: 90 }).success).toBe(
      false,
    );
  });

  it("requires the fields without which the step says nothing", () => {
    expect(STEP_REGISTRY.cleaning.params.safeParse({}).success).toBe(false);
    // A custom step is its name and nothing else is required: the figures are
    // the designer's to add, and 어닐링 with no numbers is a real record.
    expect(STEP_REGISTRY.custom.params.safeParse({}).success).toBe(false);
    expect(STEP_REGISTRY.custom.params.safeParse({ name: "어닐링" }).success).toBe(true);
    // The two it used to record are keys it now refuses, which is the owner's
    // 기타 공정은 아예 이런거 없애고 read back off the schema.
    expect(STEP_REGISTRY.custom.params.safeParse({ name: "어닐링", temperatureC: 400 }).success).toBe(
      false,
    );
    expect(STEP_REGISTRY.custom.params.safeParse({ name: "어닐링", note: "x" }).success).toBe(false);
  });

  it("refuses a duration or a thickness that is zero or negative", () => {
    expect(
      STEP_REGISTRY.cleaning.params.safeParse({
        stages: [{ cleaning_chemistry: { kind: "listed", optionId: 3 }, durationMin: 0 }],
      }).success,
    ).toBe(false);
    expect(STEP_REGISTRY.cvd.params.safeParse({ thicknessNm: -10 }).success).toBe(false);
  });
});

describe("an etch step's 식각 대상 막", () => {
  const sin = { kind: "listed", optionId: 11 };

  it("is optional, so an etch step saved without one is valid", () => {
    expect(STEP_REGISTRY.etch.params.safeParse({ durationS: 170 }).success).toBe(true);
  });

  it("is a listed or typed choice, read back as written", () => {
    const listed = { durationS: 170, targetFilm: sin };
    const typed = { durationS: 170, targetFilm: { kind: "typed", text: "LN" } };
    expect(STEP_REGISTRY.etch.params.parse(listed)).toEqual(listed);
    expect(STEP_REGISTRY.etch.params.parse(typed)).toEqual(typed);
    expect(STORED_STEP_PARAMS.etch.parse(listed)).toEqual(listed);
    expect(STEP_REGISTRY.etch.params.safeParse({ durationS: 170, targetFilm: 11 }).success).toBe(false);
  });

  it("reads an unusable stored answer as unanswered rather than throwing", () => {
    expect(STORED_STEP_PARAMS.etch.parse({ durationS: 170, targetFilm: "SiN" })).toEqual({ durationS: 170 });
  });
});

/**
 * A clean is a sequence, and the shape has to be able to say the sequence the
 * lab actually runs: a piranha, a rinse and an SC-1 are three bottles with
 * three sets of figures. One time, one temperature and one solution could say
 * the first of those and call it the clean.
 */
describe("a surface cleaning's stages", () => {
  const piranha = { kind: "listed" as const, optionId: 3 };
  const rinse = { kind: "typed" as const, text: "DI 린스" };

  it("records a soak then a rinse inside one clean, each with its own bottle and figures", () => {
    const stages = [
      { cleaning_chemistry: piranha, ratioText: "황산(98%):과산화수소수(30%)=3:1", temperatureC: 90, durationMin: 10 },
      { cleaning_chemistry: rinse, durationMin: 3, ultrasonic: true },
    ];
    expect(STEP_REGISTRY.cleaning.params.parse({ stages })).toEqual({ stages });
  });

  /**
   * The one field without which a stage is not a stage, at the owner's word:
   * 1개 세정 단계에는 1개 세정 용액만이 대응됨. Every figure is optional because
   * the manager publishes the sequence and fills the figures in as the lab
   * measures them, and the same schema is what a recipe publishes.
   */
  it("requires a solution per stage and nothing else", () => {
    expect(STEP_REGISTRY.cleaning.params.safeParse({ stages: [{ cleaning_chemistry: piranha }] }).success).toBe(
      true,
    );
    expect(STEP_REGISTRY.cleaning.params.safeParse({ stages: [{ durationMin: 10 }] }).success).toBe(false);
  });

  it("refuses a clean with no stage in it, and a ninth stage", () => {
    expect(STEP_REGISTRY.cleaning.params.safeParse({ stages: [] }).success).toBe(false);
    const stage = { cleaning_chemistry: piranha };
    expect(
      STEP_REGISTRY.cleaning.params.safeParse({ stages: Array.from({ length: 8 }, () => stage) }).success,
    ).toBe(true);
    expect(
      STEP_REGISTRY.cleaning.params.safeParse({ stages: Array.from({ length: 9 }, () => stage) }).success,
    ).toBe(false);
  });

  /**
   * The ratio is text and not two numbers, at the owner's word: 구성비율에
   * 관해서 구체적인 수치를 적는 게 아니라 텍스트로 적어는게 좋을것같음. A
   * piranha is a volume ratio of two things that each carry their own
   * concentration, and the lab writes that as one line.
   */
  it("takes a mixing ratio as the line the lab writes rather than as figures", () => {
    const ratioText = "황산(98%):과산화수소수(30%)=3:1";
    expect(
      STEP_REGISTRY.cleaning.params.parse({ stages: [{ cleaning_chemistry: piranha, ratioText }] }),
    ).toEqual({ stages: [{ cleaning_chemistry: piranha, ratioText }] });
    expect(
      STEP_REGISTRY.cleaning.params.safeParse({ stages: [{ cleaning_chemistry: piranha, ratioText: 3 }] })
        .success,
    ).toBe(false);
  });

  /**
   * A tick is absent or true and never false, which is the control's rule and
   * the schema's tolerance. The row a hand edit wrote carrying `false` still
   * reads, because a stored row is history.
   */
  it("reads a stored tick either way and lets the stage carry none", () => {
    for (const ultrasonic of [true, false]) {
      expect(
        STEP_REGISTRY.cleaning.params.safeParse({ stages: [{ cleaning_chemistry: piranha, ultrasonic }] })
          .success,
      ).toBe(true);
    }
    expect(
      STEP_REGISTRY.cleaning.params.safeParse({
        stages: [{ cleaning_chemistry: piranha, ultrasonic: "yes" }],
      }).success,
    ).toBe(false);
  });

  /**
   * A stage with no readable solution is dropped on read, which is the answer a
   * metal layer with no metal gets and for the same reason: only the write path
   * makes one and it demands a solution, so carrying it would put a card on the
   * form that no save could accept. 0033 therefore declines to build one.
   */
  it("drops a stored stage whose solution it cannot read rather than failing the reader", () => {
    for (const stages of [[{}], [{ durationMin: 10 }], [{ cleaning_chemistry: null }], [{ cleaning_chemistry: "NMP" }]]) {
      expect(STORED_STEP_PARAMS.cleaning.parse({ stages })).toEqual({ stages: [] });
    }
    expect(
      STORED_STEP_PARAMS.cleaning.parse({ stages: [{ cleaning_chemistry: piranha }, { durationMin: 1 }] }),
    ).toEqual({ stages: [{ cleaning_chemistry: piranha }] });
  });
});

/**
 * A coat is a sequence of coats, each with its own material, its own spin, its
 * own bake and its own target.
 *
 * THE DEFECT THE SHAPE EXISTS TO MAKE UNSAYABLE is the one the owner named:
 * 여러 번 도포하는데 소프트 베이크 온도가 1개만 대응되는 이상한 형태임. The
 * figures used to sit outside the list, so two coats had one bake and one
 * target thickness, which is why the test that matters here is that a stage
 * carries its own.
 */
describe("a resist coating's stages", () => {
  // Ids invented for this file. A stage's material is a listed choice and the
  // schema cares about nothing else, so naming the lab's own rows here would be
  // the catalog in a public test for no gain.
  const prime = { kind: "listed", optionId: 41 } as const;
  const film = { kind: "listed", optionId: 42 } as const;

  it("gives each coat its own material, its own bake and its own target", () => {
    const stages = [
      { resist: prime, rpm: 3000, durationS: 20, accelRpmPerS: 1_000, softBakeC: 150, softBakeS: 60 },
      {
        resist: film,
        rpm: 5_000,
        durationS: 45,
        accelRpmPerS: 2_000,
        softBakeC: 180,
        softBakeS: 90,
        thicknessNm: 300,
      },
    ];
    expect(STEP_REGISTRY.resist_coating.params.parse({ stages })).toEqual({ stages });
  });

  it("records an ordinary single-coat step as one stage", () => {
    expect(
      STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ resist: film, rpm: 3000 }] }).success,
    ).toBe(true);
  });

  it("refuses a coating with no stage, which is not a coating", () => {
    expect(STEP_REGISTRY.resist_coating.params.safeParse({ stages: [] }).success).toBe(false);
    expect(STEP_REGISTRY.resist_coating.params.safeParse({}).success).toBe(false);
  });

  it("keeps the order the designer typed, because the prime goes down first", () => {
    const parsed = STEP_REGISTRY.resist_coating.params.parse({
      stages: [
        { resist: prime, rpm: 3000 },
        { resist: film, rpm: 5_000 },
      ],
    });
    expect(parsed.stages.map((stage) => stage.rpm)).toEqual([3000, 5_000]);
  });

  /**
   * Only the material is required, including the speed, which is the rule every
   * stage list on this surface keeps: a manager publishes the sequence and fills
   * the figures in as the lab measures them, and these stages are copied onto a
   * step, so anything the recipe accepts the step has to accept. The alternative
   * is a designer who has just picked a resist being told the step cannot save.
   */
  it("takes a stage that names its material and no figure at all", () => {
    expect(STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ resist: film }] }).success).toBe(
      true,
    );
  });

  it("refuses a stage that names no material, because a coat of nothing is not a coat", () => {
    expect(STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ rpm: 3000 }] }).success).toBe(
      false,
    );
  });

  /**
   * The spin time the shape this replaced carried, which this one carries too.
   *
   * 스핀 속도(rpm)와 가속도(rpm/s), 소프트 베이크 온도와 시간 is the owner's own
   * list of what a stage records and a spin duration is not on it, so an earlier
   * draft refused this. The lab's own one filled coating row records a duration
   * beside its rpm, and the sentence was about a change of structure rather than
   * an audit of fields, so the figure stays. 0034 carries it across.
   */
  it("takes the spin duration the old spin stages carried", () => {
    expect(
      STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ resist: film, rpm: 3000, durationS: 30 }] })
        .success,
    ).toBe(true);
    // The bound is the spin stage's own, because it is the same quantity about
    // the same machine.
    expect(
      STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ resist: film, durationS: 900 }] }).success,
    ).toBe(false);
  });

  /**
   * The schema keeps `thicknessNm` for every stage although only a resist's draws
   * a box for it, which is the one place the bound and the box part company.
   * Whether a material is a resist is a column in step_catalog_options and a
   * schema over a parameter bag cannot read one, so the card is what withholds
   * the box and this is what lets a row written before a manager reclassified an
   * entry still parse.
   */
  it("accepts a target thickness on any stage, because the card and not the schema withholds the box", () => {
    expect(
      STEP_REGISTRY.resist_coating.params.safeParse({ stages: [{ resist: prime, thicknessNm: 300 }] })
        .success,
    ).toBe(true);
  });
});

/**
 * A deposition is a sequence too, and the shape has to be able to say the stack
 * the lab actually runs: a thin Ti adhesion layer at a slow rate and then the Au
 * that carries the current at a fast one. One rate outside the list could say
 * the first of those and call it the deposition, which is 여러 번 증착하는데
 * 증착 속도 1개만 대응되는 이상한 형태임.
 */
describe("a metal deposition's stages", () => {
  const titanium = { kind: "listed" as const, optionId: 7 };
  const gold = { kind: "typed" as const, text: "Au" };

  it("records an adhesion layer then the metal over it, each with its own rate", () => {
    const stages = [
      { metal: titanium, rateAPerS: 0.5, thicknessNm: 10 },
      { metal: gold, rateAPerS: 5, thicknessNm: 100 },
    ];
    expect(STEP_REGISTRY.metal_deposition.params.parse({ stages })).toEqual({ stages });
  });

  /**
   * One schema holding both methods' figures, which is the line a coating
   * stage's `thicknessNm` already draws and this is the wider case: the method
   * is a fact about the recipe, so a schema over one stage's bag cannot read it
   * and the card is what withholds the boxes.
   */
  it("takes either method's figures on any stage, because the card and not the schema withholds the boxes", () => {
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({
        stages: [{ metal: titanium, powerW: 150, pressureMtorr: 5, argonSccm: 20, thicknessNm: 80 }],
      }).success,
    ).toBe(true);
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: titanium, rateAPerS: 2 }] })
        .success,
    ).toBe(true);
    // Both at once as well, which is the state a stage reaches by having its
    // method switched: the figures stay on the row because one select must not
    // destroy up to eight stages' worth of them.
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({
        stages: [{ metal: titanium, rateAPerS: 2, powerW: 150 }],
      }).success,
    ).toBe(true);
  });

  /**
   * 금속 증착에 증착 시간 파라미터는 제외. 목표 두께만(어차피 증착 과정에서
   * quartz 진동자가 두께를 잼). The write side refuses the key and the read side
   * drops it, which is STORED_STEP_PARAMS' rule for a key a later version does
   * not know, so a row still carrying one opens rather than throws.
   */
  it("records no deposition time, and a stored one is dropped on read", () => {
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({
        stages: [{ metal: gold, durationS: 600, thicknessNm: 80 }],
      }).success,
    ).toBe(false);
    expect(
      STORED_STEP_PARAMS.metal_deposition.parse({
        stages: [{ metal: gold, durationS: 600, thicknessNm: 80 }],
      }),
    ).toEqual({ stages: [{ metal: gold, thicknessNm: 80 }] });
    expect(
      ["ebeam", "sputter"].flatMap((variant) =>
        stageFieldsOf("metal_deposition", variant).map((field) => field.key),
      ),
    ).not.toContain("durationS");
  });

  it("requires a metal per stage and nothing else", () => {
    expect(STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold }] }).success).toBe(
      true,
    );
    expect(STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ rateAPerS: 2 }] }).success).toBe(
      false,
    );
  });

  it("refuses a deposition with no stage in it, and a ninth stage", () => {
    expect(STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [] }).success).toBe(false);
    const stage = { metal: gold };
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({
        stages: Array.from({ length: MAX_LIST_ENTRIES }, () => stage),
      }).success,
    ).toBe(true);
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({
        stages: Array.from({ length: MAX_LIST_ENTRIES + 1 }, () => stage),
      }).success,
    ).toBe(false);
  });

  it("refuses a sputter at no power and a deposition at no rate, because neither is a figure", () => {
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold, powerW: 0 }] }).success,
    ).toBe(false);
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold, rateAPerS: 0 }] }).success,
    ).toBe(false);
    // An argon flow of zero is a thing a sheet can state, which is why that one
    // is nonnegative and these two are not.
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold, argonSccm: 0 }] }).success,
    ).toBe(true);
  });

  /**
   * The owner's sputter list does not name a rate and his evaporation list is
   * rate-only, so an earlier reading of it would have retired the key. It is
   * the one figure an evaporation has, and no live or backup row records one
   * either way, which 0035 measured; the lesson 0034 learned about a spin
   * duration is why the key is checked against the data rather than against the
   * sentence.
   */
  it("keeps the rate the step-level field carried, at the same bound", () => {
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold, rateAPerS: 1_000 }] })
        .success,
    ).toBe(true);
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold, rateAPerS: 1_001 }] })
        .success,
    ).toBe(false);
  });

  /**
   * One recipe is one method, and the two named answers are the whole of what a
   * recipe or a step may say. 전자빔 증착/스퍼터 중 고르게 함.
   */
  it("takes either method on the step and refuses a third", () => {
    for (const method of DEPOSITION_METHODS) {
      expect(
        STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold }], method }).success,
        method,
      ).toBe(true);
    }
    expect(
      STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold }], method: "thermal" })
        .success,
    ).toBe(false);
    // Absent, which is the third state: nobody has said which machine ran it.
    expect(STEP_REGISTRY.metal_deposition.params.safeParse({ stages: [{ metal: gold }] }).success).toBe(
      true,
    );
  });
});

/**
 * A polish is a sequence too, and the only one whose stage names two materials:
 * 1개 연마 단계에는 1가지 슬러리/패드 조합이 대응되어야 함. The shape has to be
 * able to say the two-pass polish the lab runs, which is a stock removal through
 * a coarse pad and then a buff through a fine one with the same slurry, and
 * three figures with one slurry beside them on the step could only say the
 * first of those and call it the polish.
 */
describe("a chemical mechanical polish's stages", () => {
  const slurry = { kind: "listed" as const, optionId: 11 };
  const coarse = { kind: "listed" as const, optionId: 12 };
  const fine = { kind: "typed" as const, text: "10um pad" };

  it("records a stock removal then a buff, each with its own pad and its own figures", () => {
    const stages = [
      { slurry, polish_pad: coarse, durationS: 180, removedNm: 800 },
      { slurry, polish_pad: fine, durationS: 60, roughnessRaNm: 0.3 },
    ];
    expect(STEP_REGISTRY.cmp.params.parse({ stages })).toEqual({ stages });
  });

  /**
   * BOTH HALVES OF THE PAIR, which is the one place this schema is stricter than
   * the other three stage schemas and is the whole of the owner's 조합. Half a
   * combination identifies no stage: what reaches a target roughness is the pad,
   * and what removes the stock is the slurry, so a figure measured against one
   * of them alone is a figure about nothing.
   *
   * It is a HOLD and not a refusal on screen, which step-edit.test.ts asserts
   * through `storableEdit`: nothing is posted while a box is empty, so the
   * designer never sees this verdict as an error.
   */
  it("requires both the slurry and the pad on every stage", () => {
    expect(STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse }] }).success).toBe(
      true,
    );
    expect(STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry }] }).success).toBe(false);
    expect(STEP_REGISTRY.cmp.params.safeParse({ stages: [{ polish_pad: coarse }] }).success).toBe(false);
    expect(STEP_REGISTRY.cmp.params.safeParse({ stages: [{ durationS: 120 }] }).success).toBe(false);
  });

  /**
   * HIS THREE FIGURES AND NO OTHERS, in his own order, and every one of them
   * optional. He says it of two himself: "목표 제거 두께" (필수입력 항목아님) and
   * "목표 거칠기" (필수입력 아님). The time joins them because these stages are
   * copied onto a step the moment a designer picks the recipe.
   */
  it("leaves every figure optional and refuses a figure the owner did not name", () => {
    expect(
      STEP_REGISTRY.cmp.params.safeParse({
        stages: [{ slurry, polish_pad: coarse, durationS: 120, removedNm: 500, roughnessRaNm: 0.3 }],
      }).success,
    ).toBe(true);
    // A down force is a real dial on a real tool and no stored row records one,
    // so there is no box for it and the schema refuses the key rather than
    // storing a figure nothing can show.
    expect(
      STEP_REGISTRY.cmp.params.safeParse({
        stages: [{ slurry, polish_pad: coarse, downForceN: 20 }],
      }).success,
    ).toBe(false);
  });

  it("refuses a polish with no stage in it, and a ninth stage", () => {
    expect(STEP_REGISTRY.cmp.params.safeParse({ stages: [] }).success).toBe(false);
    const stage = { slurry, polish_pad: coarse };
    expect(
      STEP_REGISTRY.cmp.params.safeParse({
        stages: Array.from({ length: MAX_LIST_ENTRIES }, () => stage),
      }).success,
    ).toBe(true);
    expect(
      STEP_REGISTRY.cmp.params.safeParse({
        stages: Array.from({ length: MAX_LIST_ENTRIES + 1 }, () => stage),
      }).success,
    ).toBe(false);
  });

  /**
   * A polish at no time is not a polish and a removal of nothing is not a
   * removal, but a target roughness of zero is a sheet saying the surface is as
   * smooth as the measurement resolves, which is the step field's own reading
   * and is unchanged.
   */
  it("refuses a time and a removal of zero and takes a roughness of zero", () => {
    expect(
      STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse, durationS: 0 }] })
        .success,
    ).toBe(false);
    expect(
      STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse, removedNm: 0 }] })
        .success,
    ).toBe(false);
    expect(
      STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse, roughnessRaNm: 0 }] })
        .success,
    ).toBe(true);
  });

  /**
   * The two figures the shared five-digit box can show, which is the bound
   * depositionStageSchema's thicknessNm already measured for the same box. The
   * step's own fields took 1 mm and 100 µm and no row anywhere carries either,
   * which 0036 measured, so nothing on disk is narrowed by this.
   */
  it("holds the two targets to what the five-digit box can show", () => {
    for (const key of ["removedNm", "roughnessRaNm"] as const) {
      expect(
        STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse, [key]: 10_000 }] })
          .success,
        key,
      ).toBe(true);
      expect(
        STEP_REGISTRY.cmp.params.safeParse({ stages: [{ slurry, polish_pad: coarse, [key]: 10_001 }] })
          .success,
        key,
      ).toBe(false);
    }
  });

  /**
   * A STAGE IS DROPPED WHEN EITHER HALF CANNOT BE READ, which follows from the
   * write side demanding both: only the write path makes a stage, so a row
   * holding half a pair is a row nothing wrote through this surface and carrying
   * it would put a card on the form that no save could accept.
   */
  it("drops a stored stage missing either half and keeps one holding both", () => {
    const read = (stages: unknown) => STORED_STEP_PARAMS.cmp.parse({ stages }).stages;
    expect(read([{ slurry, polish_pad: coarse, durationS: 120 }])).toEqual([
      { slurry, polish_pad: coarse, durationS: 120 },
    ]);
    expect(read([{ slurry, durationS: 120 }])).toEqual([]);
    expect(read([{ polish_pad: coarse, durationS: 120 }])).toEqual([]);
    expect(read([{ durationS: 120 }])).toEqual([]);
    // The one that matters for a page nobody has migrated: the surviving stage
    // is still read rather than the whole list being refused.
    expect(read([{ slurry }, { slurry, polish_pad: fine }])).toEqual([{ slurry, polish_pad: fine }]);
  });
});

/**
 * The three schemas per step type and the two claims tsc cannot make about
 * them. The `satisfies` on each record proves the output types agree; it cannot
 * see a key left out of one of them, and it says nothing about what each one
 * accepts at run time.
 */
describe("the draft and the stored schema against the complete one", () => {
  it("describes exactly the same fields in all three", () => {
    for (const stepType of STEP_TYPES) {
      const complete = Object.keys(STEP_REGISTRY[stepType].params.shape).sort();
      expect(Object.keys(PLANNED_STEP_PARAMS[stepType].shape).sort()).toEqual(complete);
      expect(Object.keys(STORED_STEP_PARAMS[stepType].shape).sort()).toEqual(complete);
    }
  });

  it("lets a draft leave every field blank, which is how a step starts", () => {
    for (const stepType of STEP_TYPES) {
      expect(PLANNED_STEP_PARAMS[stepType].safeParse({}).success).toBe(true);
    }
  });

  it("holds the bounds on a draft, so a mistyped order of magnitude is refused on the way in", () => {
    const stage = (durationMin: number) => ({
      stages: [{ cleaning_chemistry: { kind: "listed", optionId: 3 }, durationMin }],
    });
    expect(PLANNED_STEP_PARAMS.cleaning.safeParse(stage(10)).success).toBe(true);
    expect(PLANNED_STEP_PARAMS.cleaning.safeParse(stage(999_999)).success).toBe(false);
    expect(PLANNED_STEP_PARAMS.resist_coating.safeParse({ stages: [{ rpm: 99_999, durationS: 5 }] }).success).toBe(
      false,
    );
  });

  it("refuses a field the step type does not describe on a draft too", () => {
    expect(PLANNED_STEP_PARAMS.cleaning.safeParse({ stages: [], dose: 240 }).success).toBe(false);
  });

  /**
   * The one the stored schema exists for. Every value here is outside the bound
   * the complete schema states and inside the shape, which is what a row
   * written before somebody narrowed that bound looks like. The page has to
   * render it rather than throw for every reader.
   *
   * THREE VALUES ARE INSIDE THEIR BOUND AND HAVE TO BE. The photolitho row
   * carries `peb: "no"` and the coating row carries both of its pre-treatment
   * answers, because those are the keys this record answers for a row that is
   * silent rather than reading off it, so a row without them is not the row that
   * comes back and this assertion would be about the defaults instead of about
   * the bounds. The test under the next one is where those answers are held.
   */
  it("reads back a row whose value a narrowed bound would now refuse", () => {
    /**
     * PARTIAL, AND DICING IS THE ONE TYPE MISSING. A dicing records nothing at
     * all now, so it has no value to put outside a bound and nothing this test
     * can say about it. The assertion below names it rather than letting the
     * map go quietly short, so a type that stops being swept is a failure and
     * not a gap.
     */
    const beyond: Partial<Record<(typeof STEP_TYPES)[number], Record<string, unknown>>> = {
      chip_prep: { chipWidthMm: 9_000, chipHeightMm: 9_000 },
      cleaning: {
        stages: [
          { cleaning_chemistry: { kind: "listed", optionId: 3 }, durationMin: 999_999, temperatureC: 9_000 },
        ],
      },
      resist_coating: {
        stages: [
          {
            resist: { kind: "listed", optionId: 1 },
            rpm: 99_999,
            durationS: 9_000,
            accelRpmPerS: 999_999,
            softBakeC: 9_000,
            softBakeS: 999_999,
            thicknessNm: 9_000_000,
          },
        ],
        dehydrationBake: "yes",
        dehydrationBakeC: 9_000,
        dehydrationBakeS: 999_999,
        rfAshing: "yes",
        rfAshingW: 9_000,
        rfAshingO2Sccm: 9_000,
        rfAshingMtorr: 99_000,
        rfAshingS: 999_999,
      },
      ebeam_litho: {
        exposures: [{ doseUcCm2: 9_000_000, layers: [{ layer: 900, datatype: 900 }] }],
        beamCurrentNa: 9_000,
        developS: 999_999,
        alignment: "plain",
      },
      etch: { hardBake: "yes", hardBakeC: 9_000, hardBakeS: 999_999, durationS: 999_999 },
      cvd: { thicknessNm: 9e9 },
      photolitho: { exposureMjCm2: 9e9, peb: "no", pebC: 9_000, pebS: 999_999, developS: 999_999 },
      metal_deposition: {
        stages: [
          {
            metal: { kind: "listed", optionId: 3 },
            rateAPerS: 99_999,
            powerW: 99_999,
            pressureMtorr: 999_999,
            argonSccm: 999_999,
            thicknessNm: 9e9,
          },
        ],
      },
      cmp: {
        stages: [
          {
            slurry: { kind: "listed", optionId: 7 },
            polish_pad: { kind: "listed", optionId: 8 },
            durationS: 999_999,
            removedNm: 9e9,
            roughnessRaNm: 9e9,
          },
        ],
      },
      // The name past its cap and a parameter whose figure no bound could
      // refuse, because the designer chose the quantity: what the write guard
      // holds here is the name's length and the list's own length, not a range.
      custom: {
        name: "a".repeat(400),
        quantities: [{ name: "b".repeat(400), value: 9e9, unit: "K/min" }],
      },
    };

    expect(STEP_TYPES.filter((stepType) => beyond[stepType] === undefined)).toEqual(["dicing"]);
    for (const stepType of STEP_TYPES) {
      const row = beyond[stepType];
      if (row === undefined) continue;
      expect(PLANNED_STEP_PARAMS[stepType].safeParse(row).success).toBe(false);
      expect(STORED_STEP_PARAMS[stepType].parse(row)).toEqual(row);
    }
  });

  it("still refuses a stored value of the wrong type, because shape is not a bound", () => {
    expect(
      STORED_STEP_PARAMS.cleaning.safeParse({
        stages: [{ cleaning_chemistry: { kind: "listed", optionId: 3 }, durationMin: "ten minutes" }],
      }).success,
    ).toBe(false);
    expect(STORED_STEP_PARAMS.cleaning.safeParse({ stages: 10 }).success).toBe(false);
    expect(STORED_STEP_PARAMS.resist_coating.safeParse({ stages: 3_000 }).success).toBe(false);
    // A number where a named answer belongs is the wrong shape. An unlisted
    // string is the right shape and the wrong value, which is the next case.
    expect(STORED_STEP_PARAMS.metal_deposition.safeParse({ kind: 3 }).success).toBe(false);
    expect(STORED_STEP_PARAMS.metal_deposition.safeParse({ stages: 2 }).success).toBe(false);
  });

  /**
   * The memo box the owner asked for twice. 이 스텝 메모란이 있는데 왜 메모란이
   * 또 있지? 그럴 필요가 없을것같아 on a chip prep, and 메모를 굳이 적을 필요가?
   * 이 스텝 메모 란으로 충분 on a dicing.
   *
   * Both halves are the claim worth holding. A write that names it is refused,
   * so nothing on this surface can put one back; a row that already carries one
   * still reads, with the key dropped, so no reader throws and no migration had
   * to run. `flow_steps.note` is the column that answers the question now and
   * this record never spoke for it.
   */
  it("drops a memo a chip prep or a dicing stored, and refuses one written now", () => {
    expect(PLANNED_STEP_PARAMS.chip_prep.safeParse({ chipWidthMm: 10, note: "x" }).success).toBe(false);
    expect(PLANNED_STEP_PARAMS.dicing.safeParse({ note: "x" }).success).toBe(false);
    expect(STORED_STEP_PARAMS.chip_prep.parse({ chipWidthMm: 10, note: "x" })).toEqual({
      chipWidthMm: 10,
    });
    expect(STORED_STEP_PARAMS.dicing.parse({ note: "x" })).toEqual({});
  });

  /**
   * The half a reviewer found. `kind` was the one field in this record that
   * kept a bound from the write schema, so a third deposition kind added later
   * would turn every row carrying it into a page that throws for every reader,
   * with no migration having run. That is the one outcome this record exists to
   * rule out, and `custom.name` widening from 80 characters to a bare string is
   * the precedent.
   */
  it("drops a named answer it does not know rather than failing the reader", () => {
    expect(STORED_STEP_PARAMS.metal_deposition.parse({ kind: "sputtered" })).toEqual({
      kind: undefined,
    });
    expect(STORED_STEP_PARAMS.metal_deposition.parse({ kind: "liftoff" })).toEqual({ kind: "liftoff" });
    // The machine widens the same way the liftoff answer does, and for the same
    // reason: a third method added later must not turn every row carrying it
    // into a page that throws.
    expect(STORED_STEP_PARAMS.metal_deposition.parse({ method: "thermal" })).toEqual({
      method: undefined,
    });
    expect(STORED_STEP_PARAMS.metal_deposition.parse({ method: "sputter" })).toEqual({
      method: "sputter",
    });
  });

  /**
   * The PEB answer, which is the one key in this record that does not widen to
   * silence, because the question has none. PEB 여부 예/아니오 2가지 선택지만.
   * 기본은 아니오.
   *
   * THE ROW `addStep` WRITES IS `{}` AND IT IS THE CASE THIS EXISTS FOR. The lab
   * holds one photolitho row and it already stores `"no"`, measured read-only
   * against the live database, so no stored row needed a backfill; every
   * photolitho step added from now on starts as an empty object and has to read
   * as 아니오 from its first render. The next test is what that buys.
   */
  it("answers a silent photolitho with 아니오 rather than leaving the question open", () => {
    expect(STORED_STEP_PARAMS.photolitho.parse({})).toEqual({ peb: "no" });
    expect(STORED_STEP_PARAMS.photolitho.parse({ developS: 60 })).toEqual({
      developS: 60,
      peb: "no",
    });
    expect(STORED_STEP_PARAMS.photolitho.parse({ peb: "yes" })).toEqual({ peb: "yes" });
    expect(STORED_STEP_PARAMS.photolitho.parse({ peb: "no" })).toEqual({ peb: "no" });
    // An answer this version cannot read lands on 아니오 rather than being
    // dropped, which is where this key parts company with the deposition's two
    // above: dropping it would put the silence back. The gate withholds the two
    // bake figures either way, so the reader loses nothing it used to have.
    for (const unreadable of [{ peb: "maybe" }, { peb: 3 }, { peb: null }]) {
      expect(STORED_STEP_PARAMS.photolitho.parse(unreadable), JSON.stringify(unreadable)).toEqual({
        peb: "no",
      });
    }
  });

  /**
   * What the answer above is for, stated as the thing a designer sees: a
   * photolithography step they filled in by hand reads 직접입력 rather than
   * 선택 안 함.
   *
   * `peb` is one of the seven slots the photo recipe owns and `recipeAnswerOf`
   * needs every owned slot the step still asks for to hold a value, so while
   * silence was a state this step could be in, a step with no bake had no way to
   * fill that slot: the box would have shown 아니오 with nothing stored, and
   * choosing the answer already on screen fires no change. Reading silence as
   * 아니오 is what closes that, and this holds the two modules' halves together.
   */
  it("lets a photolitho nobody answered the bake question on still read 직접입력", () => {
    const stored = STORED_STEP_PARAMS.photolitho.parse({ exposureMjCm2: 120, developS: 60 });
    const materials = {
      resist: { kind: "listed", optionId: 4 },
      developer: { kind: "listed", optionId: 6 },
    } as const;
    expect(recipeAnswerOf("photolitho", materials, stored)).toBe("own");
    // And the step with nothing else written is still the unfinished one, which
    // is the defect unit 149 fixed and must stay fixed: 레시피가 있는 공정의 경우
    // -> "선택 안 함" 이면 안됨. 골라야 함.
    expect(recipeAnswerOf("photolitho", {}, STORED_STEP_PARAMS.photolitho.parse({}))).toBe(
      "unanswered",
    );
  });

  /**
   * The other half. In zod 4 a bare `z.unknown()` is not optional for key
   * presence, so a stored layer with no `metal` key failed the whole parse, and
   * stepFrom parses rather than safeParses: a 500 on the chip page for every
   * reader of that chip.
   */
  it("drops a stage with no metal rather than failing the reader", () => {
    for (const stages of [[{}], [{ thicknessNm: 50 }], [{ metal: null }], [{ metal: "Au" }]]) {
      expect(STORED_STEP_PARAMS.metal_deposition.parse({ stages })).toEqual({ stages: [] });
    }
    expect(
      STORED_STEP_PARAMS.metal_deposition.parse({
        stages: [{ metal: { kind: "listed", optionId: 3 } }, {}],
      }),
    ).toEqual({ stages: [{ metal: { kind: "listed", optionId: 3 } }] });
  });

  it("drops a key a later version wrote rather than failing the reader", () => {
    expect(STORED_STEP_PARAMS.cleaning.parse({ stages: [], sonicationW: 40 })).toEqual({ stages: [] });
    // A clean's own time and temperature are two such keys now: 0033 moved
    // them into a stage, and a row it declined to convert reads without them
    // rather than throwing for every reader.
    expect(STORED_STEP_PARAMS.cleaning.parse({ durationMin: 10, temperatureC: 90 })).toEqual({});
    // A deposition's own two are `layers` and a step-level `rateAPerS`: 0035
    // moved both into the stages, and a row it declined to convert reads
    // without them rather than throwing for every reader.
    expect(
      STORED_STEP_PARAMS.metal_deposition.parse({
        layers: [{ metal: { kind: "listed", optionId: 3 } }],
        rateAPerS: 2,
      }),
    ).toEqual({});
  });
});

describe("the name a reader sees for an option", () => {
  it("is the primary label in Korean, whether or not an English one exists", () => {
    expect(labelFor(option({ labelEn: "Piranha" }), "ko")).toBe("피라냐");
    expect(labelFor(option({ labelEn: null }), "ko")).toBe("피라냐");
  });

  it("is the English label in English", () => {
    expect(labelFor(option({ labelEn: "Piranha" }), "en")).toBe("Piranha");
  });

  it("falls back to the primary label in English when there is no English one, as a person's name does", () => {
    expect(labelFor(option({ labelEn: null }), "en")).toBe("피라냐");
  });
});

describe("a spin curve", () => {
  const twoPoints = [
    { rpm: 3000, thicknessNm: 300 },
    { rpm: 1000, thicknessNm: 520 },
  ];

  it("comes back sorted by rpm, so nothing downstream has to sort before drawing it", () => {
    expect(spinCurveSchema.parse(twoPoints)).toEqual([
      { rpm: 1000, thicknessNm: 520 },
      { rpm: 3000, thicknessNm: 300 },
    ]);
  });

  it("refuses a single point and an empty list, because neither is a curve", () => {
    expect(spinCurveSchema.safeParse([{ rpm: 1000, thicknessNm: 520 }]).success).toBe(false);
    expect(spinCurveSchema.safeParse([]).success).toBe(false);
  });

  it("refuses two thicknesses for one rpm", () => {
    expect(
      spinCurveSchema.safeParse([
        { rpm: 1000, thicknessNm: 520 },
        { rpm: 1000, thicknessNm: 480 },
      ]).success,
    ).toBe(false);
  });
});

describe("the spin curve box the admin types into", () => {
  it("reads a blank box as no curve, which is a normal thing for a resist to have", () => {
    expect(readSpinCurveText("")).toEqual({ kind: "absent" });
    expect(readSpinCurveText("  \n\n ")).toEqual({ kind: "absent" });
  });

  it("reads one point per line, comma or tab separated", () => {
    expect(readSpinCurveText("1000, 520\n3000,300")).toEqual({
      kind: "points",
      points: [
        { rpm: 1000, thicknessNm: 520 },
        { rpm: 3000, thicknessNm: 300 },
      ],
    });
    expect(readSpinCurveText("1000\t520\n3000\t300").kind).toBe("points");
  });

  it("says a line it cannot read is unreadable, rather than reporting no curve", () => {
    expect(readSpinCurveText("1000, 520, 7")).toEqual({ kind: "unreadable" });
    expect(readSpinCurveText("fast, thick")).toEqual({ kind: "unreadable" });
  });

  it("catches a trailing comma, which Number would otherwise read as a thickness of zero", () => {
    expect(readSpinCurveText("1000,\n3000, 300")).toEqual({ kind: "unreadable" });
    expect(readSpinCurveText("1000, 520\n, 300")).toEqual({ kind: "unreadable" });
  });

  it("says one point is unreadable too, because the box asks for a curve", () => {
    expect(readSpinCurveText("1000, 520")).toEqual({ kind: "unreadable" });
    expect(readSpinCurveText("1000")).toEqual({ kind: "unreadable" });
  });
});

/**
 * The other direction, which the pen needs and nothing else does.
 *
 * It has to round-trip, because the pen opens the box holding this text and
 * then stores whatever comes back out of readSpinCurveText. A spelling the
 * reader cannot read would silently clear the measurement of every resist whose
 * name the manager touched.
 */
describe("a measured curve back in the box", () => {
  it("writes nothing for a resist nobody measured, which the box reads as absent", () => {
    expect(writeSpinCurveText(null)).toBe("");
    expect(readSpinCurveText(writeSpinCurveText(null))).toEqual({ kind: "absent" });
  });

  it("round-trips through the box without changing a point", () => {
    const curve = spinCurveSchema.parse([
      { rpm: 3000, thicknessNm: 300 },
      { rpm: 1000, thicknessNm: 520 },
    ]);

    expect(writeSpinCurveText(curve)).toBe("1000, 520\n3000, 300");
    expect(readSpinCurveText(writeSpinCurveText(curve))).toEqual({
      kind: "points",
      points: [...curve],
    });
  });
});

/**
 * The one list on this surface whose entries' names are data.
 *
 * 기타 공정은 아예 이런거 없애고 … 파라미터 추가/삭제를 넣어서 파라미터를 직접
 * 지정하게 하고, 파라미터 값을 넣을 수 있도록 하기. 단위도 직접 입력.
 */
describe("the figures a custom step records", () => {
  it("takes a named figure with its unit and the prefix in front of it", () => {
    expect(
      customQuantitiesSchema.safeParse([
        { name: "승온 속도", value: 10, unit: "K/min" },
        { name: "유지 온도", value: 400, unit: "°C" },
        { name: "빔 전류", value: 2, prefix: "n", unit: "A" },
      ]).success,
    ).toBe(true);
  });

  /**
   * The name is the only required half, which is every list on this surface's
   * line: a gas with no name is not a gas and a parameter with no name is not a
   * parameter, while a figure nobody has measured yet is the ordinary row.
   */
  it("takes a name on its own and refuses a row with none", () => {
    expect(customQuantitiesSchema.safeParse([{ name: "유지 온도" }]).success).toBe(true);
    expect(customQuantitiesSchema.safeParse([{ name: "" }]).success).toBe(false);
    expect(customQuantitiesSchema.safeParse([{ name: "   " }]).success).toBe(false);
    expect(customQuantitiesSchema.safeParse([{ value: 400, unit: "°C" }]).success).toBe(false);
  });

  /** A figure with no unit is the dimensionless case, which is a count or a ratio. */
  it("takes a figure with no unit at all", () => {
    expect(customQuantitiesSchema.safeParse([{ name: "반복 횟수", value: 3 }]).success).toBe(true);
  });

  /**
   * A prefix is the power of ten in front of a unit, and in front of nothing it
   * names no quantity: `µ` alone is not a measurement.
   */
  it("refuses a prefix with no unit to go in front of", () => {
    expect(customQuantitiesSchema.safeParse([{ name: "x", value: 1, prefix: "µ" }]).success).toBe(
      false,
    );
  });

  it("refuses a prefix that is not one of the symbols code offers", () => {
    expect(
      customQuantitiesSchema.safeParse([{ name: "x", value: 1, unit: "m", prefix: "h" }]).success,
    ).toBe(false);
  });

  /**
   * NO BOUND ON THE FIGURE BEYOND BEING FINITE, which is forced rather than
   * lazy: the designer chose the quantity and the unit, so 1e-15 and 1e9 are
   * both real figures and any range would refuse somebody's measurement. What is
   * bounded is what this file still owns, which is the name's length and the
   * list's.
   */
  it("bounds the name and the list and not the figure", () => {
    expect(customQuantitiesSchema.safeParse([{ name: "x", value: 1e-15, unit: "m" }]).success).toBe(
      true,
    );
    expect(customQuantitiesSchema.safeParse([{ name: "x", value: 1e9, unit: "Pa" }]).success).toBe(
      true,
    );
    expect(customQuantitiesSchema.safeParse([{ name: "a".repeat(81) }]).success).toBe(false);
    expect(
      customQuantitiesSchema.safeParse(
        Array.from({ length: MAX_LIST_ENTRIES + 1 }, (_, at) => ({ name: `p${at}` })),
      ).success,
    ).toBe(false);
  });

  /** An emptied list is the key's absence, so a stored empty array is a save the server refuses. */
  it("refuses an empty list, which is a step that records nothing but its name", () => {
    expect(customQuantitiesSchema.safeParse([]).success).toBe(false);
    expect(PLANNED_STEP_PARAMS.custom.safeParse({ name: "어닐링" }).success).toBe(true);
    expect(PLANNED_STEP_PARAMS.custom.safeParse({ name: "어닐링", quantities: [] }).success).toBe(
      false,
    );
  });

  /**
   * The name is the whole of what identifies a figure here, so two rows called
   * 온도 say nothing about which was which and no later reader can tell them
   * apart. Refused by the schema and named by `quantityProblemOf` so the pane can
   * say which problem it is rather than leaving 저장 보류 to be the whole
   * explanation.
   */
  it("refuses one name on two rows and says which problem it is", () => {
    expect(
      customQuantitiesSchema.safeParse([
        { name: "온도", value: 400 },
        { name: " 온도 ", value: 650 },
      ]).success,
    ).toBe(false);
    expect(quantityProblemOf([{ name: "온도" }, { name: "온도" }])).toBe("repeated");
    expect(quantityProblemOf([{ name: "온도" }, { name: "" }])).toBe("unnamed");
    expect(quantityProblemOf([{ name: "온도" }, { name: "시간" }])).toBeNull();
    expect(quantityProblemOf([])).toBeNull();
  });

  /**
   * THE DRAFT GUARD REFUSES THE ROW THE + MAKES, WHICH IS WHY THAT ROW IS NOT A
   * REFUSAL ON SCREEN. `storableEdit` asks this record, so a list holding a
   * nameless row is never posted and the pane reads 저장 보류 instead of a
   * server's sentence. D217 is the grade that followed from it: the designer was
   * shown the refusal colour over a state no request had been made in.
   *
   * Measured on chip 1's 기타 공정 at 1440 before the grade changed: pressing
   * 파라미터 추가 sent zero POSTs to `/api/beta/flows`, and typing a name sent
   * one that answered 200.
   *
   * Asserted on `PLANNED_STEP_PARAMS` rather than through `storableEdit`,
   * because this is the schema that answers and step-edit.test.ts owns the
   * wiring. The two problems are one answer here: both are held, and which ink
   * each gets is `CustomQuantitiesField`'s.
   */
  it("holds a draft whose parameter rows are nameless or repeated, rather than sending either", () => {
    const planned = (quantities: readonly { readonly name: string }[]) =>
      PLANNED_STEP_PARAMS.custom.safeParse({ name: "어닐링", quantities }).success;
    expect(planned([{ name: "" }])).toBe(false);
    expect(planned([{ name: "온도" }, { name: "" }])).toBe(false);
    expect(planned([{ name: "온도" }, { name: "온도" }])).toBe(false);
    expect(planned([{ name: "온도" }, { name: "시간" }])).toBe(true);
  });

  /**
   * A row the + has just added survives the round trip, which is what lets the
   * control be used at all: the card renders this reader's output on every
   * keystroke. That is the opposite of what every stage list does, and
   * `customQuantitiesOf` says why.
   */
  it("keeps a row nobody has named rather than dropping it", () => {
    expect(customQuantitiesOf([{ name: "" }])).toEqual([{ name: "" }]);
    expect(customQuantitiesOf([{}])).toEqual([{ name: "" }]);
    expect(customQuantitiesOf([{ name: "온도", value: 400, unit: "°C" }])).toEqual([
      { name: "온도", value: 400, unit: "°C" },
    ]);
  });

  it("reads nothing out of a value that is not a list", () => {
    expect(customQuantitiesOf(undefined)).toEqual([]);
    expect(customQuantitiesOf("온도 400")).toEqual([]);
    expect(customQuantitiesOf({ name: "온도" })).toEqual([]);
  });

  /** An unlisted prefix is dropped rather than carried, because the select cannot show it. */
  it("drops a prefix and a unit it cannot read", () => {
    expect(customQuantitiesOf([{ name: "x", value: 1, unit: "m", prefix: "h" }])).toEqual([
      { name: "x", value: 1, unit: "m" },
    ]);
    expect(customQuantitiesOf([{ name: "x", value: 1, unit: "   " }])).toEqual([
      { name: "x", value: 1 },
    ]);
    expect(customQuantitiesOf([{ name: "x", value: "400" }])).toEqual([{ name: "x" }]);
  });

  /**
   * The three keys the step used to record are dropped on read and there is no
   * migration, which the live database is what makes safe: the lab holds one
   * custom step and its planned_params is `{}`.
   */
  it("drops the temperature, the time and the memo a stored row may still carry", () => {
    expect(
      STORED_STEP_PARAMS.custom.parse({
        name: "어닐링",
        temperatureC: 400,
        durationS: 1_800,
        note: "RTA",
      }),
    ).toEqual({ name: "어닐링" });
  });
});

/**
 * The exposure recipes, against the step types that pick them.
 *
 * `lithoRecipeCatalogOf` is a declared record rather than a derivation, because
 * which of a step's catalogs is its recipe is a fact nothing else states: an
 * exposure records no stage list, so `recipeCatalogOf` beside it answers null
 * for both of these types and could not be asked. What has to hold is that the
 * record and the step's own `catalogs` agree, which is what a box drawn from one
 * and validated against the other needs.
 */
describe("the recipe a lithography step picks", () => {
  it("names a catalog the step actually draws on, in both directions", () => {
    for (const stepType of STEP_TYPES) {
      const catalog = lithoRecipeCatalogOf(stepType);
      if (catalog === null) continue;
      // The picker draws it, which is what makes it pickable at all, and the
      // write guard accepts it under the same reading.
      expect(pickedCatalogsOf(stepType), stepType).toContain(catalog);
      expect(stepTypeOfRecipeChoice(catalog)).toBe(stepType);
      expect(CATALOG_ROLES[catalog], catalog).toBe("recipe");
      // It is what the resist narrowing is read through, so a type with an
      // exposure recipe has to be a type that exposes something.
      expect(exposureOfStep(stepType), stepType).not.toBeNull();
    }
    expect(lithoRecipeCatalogOf("ebeam_litho")).toBe("ebeam_recipe");
    expect(lithoRecipeCatalogOf("photolitho")).toBe("photo_recipe");
    expect(lithoRecipeCatalogOf("cleaning")).toBeNull();
    // The inverse is asked of all six recipe boxes rather than of these two, and
    // this is why that costs nothing: a stage recipe's step type exposes
    // nothing, so `resistsForExposure` narrows by the resist class alone there,
    // which is what the manager's form did when the reader answered null.
    expect(stepTypeOfRecipeChoice("cleaning_recipe")).toBe("cleaning");
    expect(exposureOfStep("cleaning")).toBeNull();
  });

  /**
   * It is NOT the stage-recipe reader widened, and the two answering differently
   * for the same catalog is the property every downstream branch rests on. The
   * stage card is drawn off `recipeCatalogOf`, and an exposure drawing one would
   * be a card with no stage list behind it; `describeDetails` delegates to the
   * step's own field walk off `stepTypeOfRecipe`, and an exposure recipe's keys
   * are not that step's field keys.
   */
  it("stays apart from the recipe whose stages a step records", () => {
    expect(recipeCatalogOf("ebeam_litho")).toBeNull();
    expect(recipeCatalogOf("photolitho")).toBeNull();
    expect(stepTypeOfRecipe("ebeam_recipe")).toBeNull();
    expect(stepTypeOfRecipe("photo_recipe")).toBeNull();
    expect(lithoRecipeCatalogOf("cmp")).toBeNull();
    expect(recipeCatalogOf("cmp")).toBe("polish_recipe");
  });

  /**
   * The keys an exposure recipe publishes, held against the parameters its step
   * type records. tsc holds the three that are keys of a step; the dose's own
   * annotation reaches into the group schema, so it is asserted through the
   * schema here for the reason the variant key is.
   */
  it("publishes under keys the step it seeds actually records", () => {
    expect(Object.keys(STEP_REGISTRY.ebeam_litho.params.shape)).toContain(LITHO_DEVELOP_KEY);
    expect(Object.keys(STEP_REGISTRY.photolitho.params.shape)).toContain(LITHO_DEVELOP_KEY);
    expect(Object.keys(STEP_REGISTRY.photolitho.params.shape)).toContain(PHOTO_DOSE_KEY);
    for (const key of Object.values(PEB_KEYS)) {
      expect(Object.keys(STEP_REGISTRY.photolitho.params.shape), key).toContain(key);
    }
    // One exposure's own box rather than the step's, which is why the dose is
    // the one seeded key the pick does not write.
    expect(
      STEP_REGISTRY.ebeam_litho.params.safeParse({
        exposures: [{ [EXPOSURE_DOSE_KEY]: 200 }],
        beamCurrentNa: 1,
      }).success,
    ).toBe(true);
    expect(Object.keys(STEP_REGISTRY.ebeam_litho.params.shape)).not.toContain(EXPOSURE_DOSE_KEY);
  });

  /**
   * THE ONE INVARIANT THE SEED RESTS ON AND THE TYPE SYSTEM CANNOT STATE.
   *
   * `recipeSeedOf` writes `materials[field.catalog]` straight into the
   * step's own materials map, and `readStepMaterials` refuses the WHOLE save for
   * a key the step type does not draw on rather than dropping that key. So a
   * `choice` field declared over a catalog its step does not name would make
   * every save of a step that picked such a recipe answer 400, with the pane
   * showing nothing to blame.
   *
   * `RenderField`'s `choice` arm types `catalog` as a bare `CatalogKey`, because
   * the field table is declared per catalog and knows no step type, so tsc
   * cannot tie the two. This is that tie. `stepTypeOfRecipeChoice` is what says
   * which step a recipe seeds, and `pickedCatalogsOf` is the list that step's
   * picker draws and its write guard accepts.
   *
   * ASKED OF ALL SIX RECIPE BOXES AND IT USED TO ASK `stepTypeOfLithoRecipe`,
   * which answers for the two exposures. That was the whole of the seeding then.
   * A `choice` field added to a coating recipe would now be written onto a
   * coating step and this sweep would have skipped it, which is the hole the
   * widening opened and the one line that closes it.
   */
  it("publishes a material only into a box the step it seeds actually draws", () => {
    const seen: string[] = [];
    for (const catalogKey of CATALOG_KEYS) {
      const seeds = stepTypeOfRecipeChoice(catalogKey);
      for (const field of detailFieldsOf(catalogKey)) {
        if (field.kind !== "choice") continue;
        seen.push(`${catalogKey}.${field.key}`);
        // A catalog nobody's recipe seeds could still carry a choice box, and
        // then nothing writes it onto a step, so there is nothing to hold.
        if (seeds === null) continue;
        expect(pickedCatalogsOf(seeds), `${catalogKey}.${field.key}`).toContain(field.catalog);
      }
    }
    // The sweep found the boxes it is about, so an empty walk cannot pass it.
    expect(seen).toEqual([
      "ebeam_recipe.resist",
      "ebeam_recipe.developer",
      "photo_recipe.resist",
      "photo_recipe.developer",
    ]);
  });
});

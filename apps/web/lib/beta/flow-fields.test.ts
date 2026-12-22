import { describe, expect, it } from "vitest";
import { dictionary, translate, type DictKey } from "@/lib/i18n";
import { detailFieldsOf, detailsWriteSchema } from "./catalog-details";
import { FACT_SEPARATOR, unbroken } from "./fact-run";
import {
  EXPOSURE_GROUP_FIELDS,
  FIELD_KINDS,
  STEP_FIELDS,
  defaultedParams,
  describe as describeStep,
  describeLines,
  drawnByCaller,
  fieldsAt,
  fieldsOf,
  figured,
  labelled,
  gateQuestionsOf,
  gatedBoxesOf,
  offersCatalog,
  offersParam,
  qualifierOf,
  stageCardOf,
  stageFacts,
  stageFieldsOf,
  summarize,
  yesNoAnswers,
  widthOf,
  type ChoiceNamer,
  type RenderField,
} from "./flow-fields";
import { lockedKeys, stepLocks, type StepLockFacts } from "./step-locks";
import {
  CATALOG_KEYS,
  DEHYDRATION_KEYS,
  DEPOSITION_KINDS,
  DEPOSITION_METHODS,
  HARD_BAKE_KEYS,
  MASK_THICKNESS_KEYS,
  PEB_ANSWERS,
  RECIPE_STAGES_KEY,
  RF_ASHING_KEYS,
  STEP_REGISTRY,
  STEP_TYPES,
  pickedCatalogsOf,
  recipeShapeOf,
  stageVariantKeyOf,
  type StepType,
} from "./step-registry";

/**
 * The namer every call below passes, because there is no default any more.
 *
 * It answers `#41` for a listed choice nobody resolved, which is the point: the
 * default this replaced answered `?`, and a `?` on a line of figures reads as a
 * number somebody left blank rather than as a name the caller never supplied.
 * F12 was one page omitting that argument and nothing noticing for a year. Most
 * bags below name no option at all, so this is never called for them; the few
 * that do and care what a name looks like pass their own.
 */
const unresolved: ChoiceNamer = (choice) =>
  choice.kind === "typed" ? choice.text : `#${choice.optionId}`;

/**
 * Every answer the step's own box offers for the key that decides its stage
 * boxes, plus the unanswered state, which is what a card has to be honest about.
 *
 * Derived off the field table rather than listed, so the day a third method
 * arrives every walk below covers it without being told.
 */
function variantsOf(stepType: (typeof STEP_TYPES)[number]): readonly (string | null)[] {
  const key = stageVariantKeyOf(stepType);
  if (key === null) return [null];
  const field = fieldsOf(stepType).find((candidate) => candidate.key === key);
  return [null, ...(field?.kind === "pick" ? field.picks.map((pick) => pick.value) : [])];
}

/** Which control one named field draws, so an assertion about a box survives a box being added above it. */
function kindOf(stepType: (typeof STEP_TYPES)[number], key: string): string | undefined {
  return fieldsOf(stepType).find((field) => field.key === key)?.kind;
}

/**
 * `kindOf`'s sibling for a box inside a stage, keyed for the reason the etch's
 * own line below gives: the owner moves this order, and an index then asserts
 * whichever box has taken that place. Measured when the clean's ratio moved to
 * the end: two assertions written against index 2 came back claiming a tick
 * ought to carry `(min)` and be a decimal, which names neither the box they are
 * about nor the order that moved under them.
 */
function stageBoxOf(stepType: (typeof STEP_TYPES)[number], key: string): RenderField {
  const box = stageFieldsOf(stepType, null).find((candidate) => candidate.key === key);
  if (box === undefined) throw new Error(`a ${stepType} stage draws no ${key}`);
  return box;
}

/** `kindOf`'s sibling for the caption, so an assertion about one box's wording survives the same. */
function labelOf(stepType: (typeof STEP_TYPES)[number], key: string): DictKey {
  const field = fieldsOf(stepType).find((candidate) => candidate.key === key);
  if (field === undefined) throw new Error(`${stepType} draws no ${key}`);
  return field.label;
}

/**
 * Two claims the compiler cannot make. `keyof StepParams<T>` already refuses a
 * field naming a parameter its step type does not have, so the drift that is
 * left is a parameter with no field: the editor would then store a value nobody
 * can see and nobody can change.
 */
describe("the field table against the schemas it draws", () => {
  it("gives every parameter of every step type a field", () => {
    for (const stepType of STEP_TYPES) {
      expect(fieldsOf(stepType).map((field) => field.key).sort()).toEqual(
        Object.keys(STEP_REGISTRY[stepType].params.shape).sort(),
      );
    }
  });

  it("names a dictionary entry that is filled in, in both languages", () => {
    for (const stepType of STEP_TYPES) {
      for (const field of fieldsOf(stepType)) {
        expect(dictionary[field.label].ko.trim().length).toBeGreaterThan(0);
        expect(dictionary[field.label].en.trim().length).toBeGreaterThan(0);
      }
    }
  });

  /**
   * The one box whose label cannot say what its number means, and the one that
   * can.
   *
   * Held by name rather than by a count, because a hint moved from one box to
   * another leaves a count where it was. The hard mask is the only mask that can
   * reach an etch already part-consumed, and `maskOutlookFor` spends the whole
   * figure either way, so the sentence belongs to that box and would be noise on
   * the resist's. `FieldBase.hint` and the dictionary entry hold the argument.
   */
  it("hints the hard mask's thickness and not the resist's, in both languages", () => {
    const thickness = (key: string) =>
      fieldsOf("etch").find((field) => field.key === key);
    const hint = thickness(MASK_THICKNESS_KEYS.hardmask)?.hint;
    expect(hint).toBeDefined();
    expect(dictionary[hint as DictKey].ko.trim().length).toBeGreaterThan(0);
    expect(dictionary[hint as DictKey].en.trim().length).toBeGreaterThan(0);
    expect(thickness(MASK_THICKNESS_KEYS.resist)?.hint).toBeUndefined();
  });

  it("writes the unit into the label rather than leaving it off the page", () => {
    // A clean's own time moved inside its stages, so the unit is on the stage's
    // box rather than on the step's.
    expect(dictionary[stageBoxOf("cleaning", "durationMin").label].en).toContain("(min)");
    expect(dictionary[STEP_FIELDS.cvd[0].label].en).toContain("(nm)");
    // The e-beam's dose moved inside its exposure groups, so the unit is on the
    // group's own box rather than on the step's.
    expect(dictionary[EXPOSURE_GROUP_FIELDS[0].label].ko).toContain("µC/cm²");
  });

  it("asks for whole numbers only where the schema does", () => {
    // A clean takes minutes and a fraction of one, so this is the one duration
    // on the surface that is not whole numbers.
    expect(stageBoxOf("cleaning", "durationMin").kind).toBe("decimal");
    // Named rather than indexed, because the etch grew two boxes above its time
    // and an index would have asserted the new first field instead of the one
    // this line is about.
    expect(kindOf("etch", "durationS")).toBe("integer");
    // A bake is a temperature somebody may write as 150.5 and a time in whole
    // seconds, which is the split every other bake and duration on this surface
    // already has.
    expect(kindOf("etch", "hardBakeC")).toBe("decimal");
    expect(kindOf("etch", "hardBakeS")).toBe("integer");
    expect(STEP_FIELDS.cvd[0].kind).toBe("decimal");
    expect(STEP_FIELDS.metal_deposition[0].kind).toBe("pick");
    expect(STEP_FIELDS.metal_deposition[1].kind).toBe("pick");
    expect(STEP_FIELDS.metal_deposition[2].kind).toBe("recipeStages");
    expect(stageFieldsOf("metal_deposition", "sputter")[3].kind).toBe("decimal");
    // Found by key rather than by position, which is what the coat's own
    // pre-treatment boxes forced: 도포 단계 is no longer the first field on that
    // step and an index here was asserting where a field sits to say what kind
    // it is.
    expect(STEP_FIELDS.resist_coating.find((field) => field.key === "stages")?.kind).toBe(
      "recipeStages",
    );
    expect(STEP_FIELDS.cleaning.find((field) => field.key === "stages")?.kind).toBe("recipeStages");
  });

  it("offers exactly the deposition kinds the schema accepts", () => {
    const field = STEP_FIELDS.metal_deposition[0];
    expect(field.kind).toBe("pick");
    expect(field.kind === "pick" ? field.picks.map((pick) => pick.value) : []).toEqual([
      ...DEPOSITION_KINDS,
    ]);
  });

  it("offers exactly the two PEB answers the schema accepts", () => {
    const field = fieldsOf("photolitho").find((candidate) => candidate.key === "peb");
    expect(field?.kind).toBe("pick");
    expect(field !== undefined && field.kind === "pick" ? field.picks.map((pick) => pick.value) : []).toEqual(
      [...PEB_ANSWERS],
    );
  });

  /**
   * Which questions silence is a state of, as one list, because the answer is a
   * decision per question and not a property of `pick`.
   *
   * ONE MECHANISM NOW AND IT USED TO BE TWO. `FieldPick.assumed` marked the
   * answer silence meant and `defaultsTo` names the answer the box opens at, and
   * they suppressed the same 선택 안 함 for the same two sentences. The flag is
   * gone, so this list is every question on the surface with a default and the
   * sweep is what makes a sixth one say which kind it is.
   *
   * 기본은 아니오 on the PEB and on both of the coat's pre-treatment questions,
   * 기본은 레지스트 on the etch's mask type, 기본은 일반 노광 on an e-beam step's
   * alignment. The deposition's 리프트오프 여부, its
   * machine and the etch's 하드 베이크 여부 keep their silence, because on each a
   * stored row that says nothing is a row nobody has answered: 단순증착 is a
   * claim about the process and silence is not that claim, and a hard bake is
   * the resist's answer rather than this table's.
   */
  it("defaults the five questions the owner named an answer for and no others", () => {
    const defaulting: string[] = [];
    for (const stepType of STEP_TYPES) {
      for (const field of fieldsOf(stepType)) {
        if (field.kind !== "pick" || field.defaultsTo === undefined) continue;
        defaulting.push(`${stepType}.${field.key}=${field.defaultsTo}`);
      }
    }
    expect(defaulting).toEqual([
      "resist_coating.dehydrationBake=no",
      "resist_coating.rfAshing=no",
      "ebeam_litho.alignment=plain",
      "etch.maskType=resist",
      "photolitho.peb=no",
    ]);
  });

  /**
   * And the manager's own copy of the same question keeps its silence, which is
   * the one place the two tables part company on one key. A recipe that names no
   * PEB answer publishes none, which `recipeSeedOf` skips and
   * catalog-details.ts's own comment is about: publishing all three means a
   * recipe saying 안 함 shuts those boxes on the step. A recipe box with no
   * 선택 안 함 would make every entry claim an answer its author never gave.
   */
  it("leaves the photolithography recipe's own PEB box able to say nothing", () => {
    const field = detailFieldsOf("photo_recipe").find((candidate) => candidate.key === "peb");
    expect(field?.kind).toBe("pick");
    expect(field !== undefined && field.kind === "pick" ? field.defaultsTo : "set").toBeUndefined();
  });

  it("offers exactly the deposition methods the schema accepts", () => {
    const field = STEP_FIELDS.metal_deposition[1];
    expect(field.kind).toBe("pick");
    expect(field.kind === "pick" ? field.picks.map((pick) => pick.value) : []).toEqual([
      ...DEPOSITION_METHODS,
    ]);
  });

  /**
   * 리프트오프 여부 AND 증착 방식 ARE TWO QUESTIONS AND HAD ONE NAME. The
   * dictionary read 증착 방식 for the liftoff answer, which is the owner's own
   * phrase for the machine; a liftoff can be sputtered and an evaporation can be
   * blanket, so one name on both boxes of one pane would offer two sets of
   * answers under one label and nothing could be driven by name.
   */
  it("gives the two deposition picks names of their own, in both languages", () => {
    const [liftoff, method] = [STEP_FIELDS.metal_deposition[0], STEP_FIELDS.metal_deposition[1]];
    for (const lang of ["ko", "en"] as const) {
      expect(dictionary[liftoff.label][lang]).not.toBe(dictionary[method.label][lang]);
    }
    expect(dictionary[method.label].ko).toBe("증착 방식");
  });

  /**
   * TWO ANSWERS AND THREE MACHINES, WHICH IS THE OWNER'S OWN CALL AND NOT A GAP.
   * `thermal evaporator의 경우는 사실 e-beam이랑 크게 다를 게 없어서 말야. 그냥
   * e-beam에 통합해서 관리하면 어떨까 싶은데.` So the lab's thermal evaporator is
   * recorded under the same answer as its electron-beam ones, and what makes the
   * merge safe rather than lossy on the form is that the two machines ask one set
   * of boxes. step-registry.ts's DEPOSITION_METHODS says what it costs.
   *
   * THE LABEL IS WHAT THIS GATES AND THE STORED TOKEN IS NOT. A reader who ran a
   * thermal evaporation has to be able to find their answer in the select, so the
   * evaporation option names both machines out loud; the token behind it stays
   * `ebeam` because renaming it is a migration of live rows. A label that drops
   * either machine's name is a reader who cannot tell whether the option is
   * theirs, which is the regression here and is invisible to the schema.
   */
  it("covers both evaporators with one answer, naming each in the label", () => {
    const method = STEP_FIELDS.metal_deposition[1];
    const picks = method.kind === "pick" ? method.picks : [];
    expect(picks.map((pick) => pick.value)).toEqual(["ebeam", "sputter"]);
    const [evaporation, sputter] = picks.map((pick) => dictionary[pick.label]);
    for (const machine of ["전자빔", "열"]) expect(evaporation?.ko).toContain(machine);
    for (const machine of ["e-beam", "thermal"]) expect(evaporation?.en).toContain(machine);
    // The split that survives the merge: a sputter is still its own answer,
    // because its five plasma figures are not an evaporation's.
    expect(sputter?.ko).not.toContain("증발");
  });

  /**
   * THE MANAGER PICKS THE SAME TWO ANSWERS THE DESIGNER DOES, AND THEY ARE TWO
   * TABLES. A recipe's method is offered by catalog-details.ts and a step's by
   * this file, and the step copies the recipe's answer, so a label that read one
   * way on the admin form and another on the flow editor would let a manager
   * publish 전자빔 증착 that a designer reads as something else. One key on both
   * sides is what makes that unspellable.
   */
  it("offers the recipe's method and the step's under one pair of labels", () => {
    const onRecipe = detailFieldsOf("deposition_recipe").find((field) => field.key === "method");
    expect(onRecipe?.kind).toBe("pick");
    const onStep = STEP_FIELDS.metal_deposition[1];
    expect(onRecipe !== undefined && onRecipe.kind === "pick" ? onRecipe.picks.map((p) => p.label) : []).toEqual(
      onStep.picks.map((pick) => pick.label),
    );
  });

  /**
   * The two lithographies get two cards and not one, which is the owner's own
   * split: 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다
   * 레이어 지정해주는 식으로, against 포토리소그래피의 경우 단일 dose만
   * 선택되므로. The doses are not shared either, because µC/cm² of charge is not
   * mJ/cm² of light.
   */
  it("gives the e-beam the dose-group card and the photolitho the layer card", () => {
    expect(fieldsOf("ebeam_litho").some((field) => field.kind === "exposureGroups")).toBe(true);
    expect(fieldsOf("ebeam_litho").some((field) => field.kind === "exposureLayers")).toBe(false);
    expect(fieldsOf("photolitho").some((field) => field.kind === "exposureLayers")).toBe(true);
    expect(fieldsOf("photolitho").some((field) => field.kind === "exposureGroups")).toBe(false);
    expect(dictionary[EXPOSURE_GROUP_FIELDS[0].label].en).toContain("µC/cm²");
    // Named rather than indexed, because the photolitho grew the PEB question
    // above its dose and an index would assert the new first field instead of
    // the one this line is about. The etch's own assertion above says the same.
    expect(dictionary[labelOf("photolitho", "exposureMjCm2")].en).toContain("mJ/cm²");
  });
});

/**
 * The parameter a catalog's box brings with it, which is 현상액 시간 조건은 현상액
 * 오른쪽에 오게 하는게 맞음 as the two readers of one table see it.
 *
 * The claim worth a test is not which table entry exists; it is that a field is
 * drawn exactly once. A qualifier left in the pack is the number in two places,
 * and a pack filter that drops more than the picker draws is a box a designer
 * can no longer fill in at all.
 */
/**
 * The answers that leave every box on every step type on offer, as one bag.
 *
 * ONE BAG FOR THE WHOLE SWEEP, which works because two step types never gate on
 * one key: the deposition asks `kind` and the photolitho asks `peb`. A bag per
 * step type would be the gating table written a second time in a test, and the
 * sweep below already names what it is for. `offersCatalog`'s own sweep further
 * down uses the same device with the opposite answer.
 */
const EVERY_BOX_OFFERED: Readonly<Record<string, unknown>> = {
  kind: "liftoff",
  peb: "yes",
  // The coat's two, which are independent of each other and of everything else
  // on this bag: 예 on both is what puts all six of its figures on offer.
  dehydrationBake: "yes",
  rfAshing: "yes",
  // 레지스트, which is the etch answer that leaves every FIELD on the step on
  // offer. The other one withholds the bake and reveals a catalog box instead,
  // and a catalog box is not a field this count is about.
  maskType: "resist",
  // AND 예 UNDER IT, which is the one entry on this bag that is only read
  // because another entry on it says what it says. The two bake figures sit
  // under two gates, so a bag answering the mask type alone leaves them off and
  // this sweep would report them drawn nowhere.
  hardBake: "yes",
  // 정렬 노광, the e-beam answer that puts its mark boxes on offer.
  alignment: "aligned",
};

describe("the parameter drawn beside a catalog's own box", () => {
  it("leaves every field in exactly one of the four places, for every step type", () => {
    for (const stepType of STEP_TYPES) {
      const beside = pickedCatalogsOf(stepType).flatMap((catalogKey) => {
        const field = qualifierOf(stepType, catalogKey);
        return field === null ? [] : [field.key];
      });
      // FOUR PLACES AND NOT TWO, which is what the third pack made of this
      // count: a box goes beside a catalog box, in one of the three packs, and
      // nowhere else. A field drawn twice is two controls answering to one name,
      // and one dropped from every place is a box a designer cannot fill in at
      // all, so both failures are one assertion over the four lists.
      const drawn = [
        ...beside,
        ...fieldsAt(stepType, "aboveCatalogs", EVERY_BOX_OFFERED).map((field) => field.key),
        ...fieldsAt(stepType, "aboveStages", EVERY_BOX_OFFERED).map((field) => field.key),
      ];
      const pack = fieldsAt(stepType, "pack", EVERY_BOX_OFFERED).map((field) => field.key);

      expect(new Set(drawn).size, stepType).toBe(drawn.length);
      expect([...pack, ...drawn].sort(), stepType).toEqual(
        fieldsOf(stepType)
          .map((field) => field.key)
          .sort(),
      );
    }
  });

  /**
   * The same count with every gate left unanswered, which is the other half of
   * the claim above. A withheld box is drawn nowhere, and the one thing that
   * must not happen is it being drawn twice or being counted as present while
   * the pack has dropped it.
   */
  it("draws no field twice when a gate is withholding one, for every step type", () => {
    for (const stepType of STEP_TYPES) {
      const pack = fieldsAt(stepType, "pack", {}).map((field) => field.key);
      const every = fieldsOf(stepType).map((field) => field.key);

      expect(new Set(pack).size, stepType).toBe(pack.length);
      for (const key of pack) expect(every, stepType).toContain(key);
    }
  });

  it("pairs the develop time with the developer on both lithographies", () => {
    for (const stepType of ["ebeam_litho", "photolitho"] as const) {
      expect(qualifierOf(stepType, "developer")?.key, stepType).toBe("developS");
      expect(
        fieldsAt(stepType, "pack", EVERY_BOX_OFFERED).map((field) => field.key),
        stepType,
      ).not.toContain("developS");
    }
  });

  it("pairs nothing with a catalog that qualifies nothing, or with a step that records no such field", () => {
    expect(qualifierOf("ebeam_litho", "resist")).toBeNull();
    // A coating names a resist and no developer, so it pairs nothing even though
    // `developer` is the one catalog the table has an entry for.
    expect(qualifierOf("resist_coating", "developer")).toBeNull();
    // The two packs together and not the parameter pack alone, because the coat
    // declares both: eight boxes above the stage card and the card itself under
    // it. What this claim is about is that no catalog has taken any of the nine
    // out of a pack, so it holds the union against the whole table.
    //
    // EVERY_BOX_OFFERED and not an empty bag, which the coat's own two gates
    // forced: with nothing answered the packs correctly drop the six figures
    // those gates withhold, and this claim is about pairing rather than about
    // gating.
    expect([
      ...fieldsAt("resist_coating", "aboveStages", EVERY_BOX_OFFERED),
      ...fieldsAt("resist_coating", "pack", EVERY_BOX_OFFERED),
    ]).toEqual(fieldsOf("resist_coating"));
  });
});

/**
 * U+00A0, which `labelled` and `figured` put between a figure and its unit so
 * the two never land on different lines. D177. Written as an escape in these
 * expectations, because the two spaces are indistinguishable in source and an
 * assertion nobody can read is an assertion nobody maintains.
 */
const NB = "\u00a0";

/**
 * The rail's one line per step. It has to fit nineteen of these on a screen, so
 * it carries each figure with its unit and not with its name, and it has to stay
 * readable for a step nobody has filled in yet.
 */
describe("the one-line summary a rail row shows", () => {
  const t = (key: Parameters<typeof summarize>[2] extends (key: infer K) => string ? K : never) =>
    dictionary[key].en;

  it("is empty for a step with nothing filled in", () => {
    expect(summarize("etch", {}, t, unresolved)).toBe("");
  });

  /**
   * Asserted on a photolitho, which is the type left with the longest run of
   * plain parameters of its own. It stood on a polish until a polish became a
   * sequence, on a chip prep until the memo box went, and on a custom step until
   * that step's figures became a list the designer names; a chip prep's two sizes
   * can show an order but not an order and two gaps at once. The object is
   * written in the opposite order from the table on purpose, so the line proves
   * the table decides and not the bag.
   */
  it("reads the values in the order the form asks for them", () => {
    expect(
      summarize(
        "photolitho",
        { developS: 45, pebS: 60, pebC: 110, exposureMjCm2: 90 },
        t,
        unresolved,
      ),
    ).toBe(
      `90${NB}mJ/cm²${FACT_SEPARATOR}110${NB}°C${FACT_SEPARATOR}60${NB}s${FACT_SEPARATOR}45${NB}s`,
    );
  });

  it("skips a field nobody filled in rather than leaving a gap for it", () => {
    expect(summarize("chip_prep", { chipHeightMm: 8 }, t, unresolved)).toBe(`8${NB}mm`);
    // The parameter list is the second field a custom step has, so a step with
    // only its name is the gap. A stored `note`, which this type used to record,
    // contributes nothing because STORED_STEP_PARAMS no longer knows the key.
    expect(summarize("custom", { name: "anneal", note: "x" }, t, unresolved)).toBe("anneal");
  });

  /** An etch's whole line is its time, which is what the owner asked the step to be. */
  it("reads an etch as its one typed value", () => {
    expect(summarize("etch", { durationS: 170 }, t, unresolved)).toBe(`170${NB}s`);
  });

  /**
   * ONE STAGE IS ONE COAT, so each stage prints its own material and its own
   * bake. The line this replaced read `500/5s → 3000/30s · 180`, where the one
   * temperature at the end belonged to the step rather than to either film,
   * which is the shape the owner called 이상한 형태.
   */
  it("shows each coat with its own material and its own figures", () => {
    const named = (choice: { kind: string }) => (choice.kind === "typed" ? "typed" : "프라임");
    expect(
      summarize(
        "resist_coating",
        {
          stages: [
            { resist: { kind: "listed", optionId: 41 }, rpm: 3000, softBakeC: 150, softBakeS: 60 },
            { resist: { kind: "typed", text: "레지스트" }, rpm: 5000, softBakeC: 180, thicknessNm: 300 },
          ],
        },
        t,
        (choice) => (choice.kind === "typed" ? choice.text : named(choice)),
      ),
    ).toBe(
      `프라임 3000${NB}rpm 150${NB}°C 60${NB}s → 레지스트 5000${NB}rpm 180${NB}°C 300${NB}nm`,
    );
  });

  /**
   * The flag kind survived the one field that used it. A liftoff is now one of
   * two named answers rather than a tick, so `cmp` is the only type left with
   * nothing of the kind and the rail's handling of one is asserted on the one
   * step type that could grow one back.
   */
  it("names a chosen answer in the reader's language rather than printing the stored value", () => {
    expect(summarize("metal_deposition", { kind: "liftoff", method: "ebeam" }, t, unresolved)).toBe(
      `Liftoff${FACT_SEPARATOR}Evaporation (e-beam or thermal)`,
    );
    expect(summarize("metal_deposition", { kind: "plain", method: "sputter" }, t, unresolved)).toBe(
      `Plain deposition${FACT_SEPARATOR}Sputter`,
    );
  });

  /**
   * THE RAIL READS THE FIGURES THE STEP'S OWN METHOD DRAWS, which is what makes
   * the variant worth reading out of the bag rather than passing null. The
   * method is a key of this very parameter object, so one line can print a
   * sputter's five figures and an evaporation's one without being told which.
   */
  it("prints a deposition stage's figures by the method the step records", () => {
    const stages = [
      { metal: { kind: "typed" as const, text: "Ti" }, rateAPerS: 0.5, powerW: 150 },
      { metal: { kind: "typed" as const, text: "Au" }, rateAPerS: 5, powerW: 200 },
    ];
    expect(summarize("metal_deposition", { method: "ebeam", stages }, t, unresolved)).toBe(
      `Evaporation (e-beam or thermal)${FACT_SEPARATOR}Ti 0.5${NB}Å/s → Au 5${NB}Å/s`,
    );
    expect(summarize("metal_deposition", { method: "sputter", stages }, t, unresolved)).toBe(
      `Sputter${FACT_SEPARATOR}Ti 150${NB}W → Au 200${NB}W`,
    );
    // Nobody has said which machine, so no figure has a box and the line says
    // the metals and nothing else rather than guessing one of the two.
    expect(summarize("metal_deposition", { stages }, t, unresolved)).toBe("Ti → Au");
  });

  /**
   * ONE STAGE IS ONE SLURRY AND ONE PAD, which is the only stage shape on this
   * surface that names two materials: 1개 연마 단계에는 1가지 슬러리/패드 조합이
   * 대응되어야 함. Both names print, in the registry's order, and then the three
   * figures in the owner's: 왼쪽부터 차례대로 "연마 시간", "목표 제거 두께",
   * "목표 거칠기". The line this replaces read `500 · 0.3 · 120`, three figures
   * with one slurry on the step beside them, which could only describe a
   * single-pass polish.
   */
  it("shows each polish stage with both its materials and its own figures", () => {
    expect(
      summarize(
        "cmp",
        {
          stages: [
            {
              slurry: { kind: "typed", text: "colloidal silica" },
              polish_pad: { kind: "typed", text: "100um pad" },
              durationS: 120,
              removedNm: 500,
            },
            {
              slurry: { kind: "typed", text: "colloidal silica" },
              polish_pad: { kind: "typed", text: "10um pad" },
              durationS: 60,
              roughnessRaNm: 0.3,
            },
          ],
        },
        t,
        (choice) => (choice.kind === "typed" ? choice.text : "?"),
      ),
    ).toBe(
      `colloidal silica 100um pad 120${NB}s 500${NB}nm → colloidal silica 10um pad 60${NB}s 0.3${NB}nm`,
    );
  });

  /**
   * A HALF-NAMED STAGE STILL READS, which is what separates the rail from the
   * write guard. The schema demands both halves and the card holds the save
   * until they are there, and this line is handed whatever a row holds, so a
   * stage with a slurry and no pad prints the pad as unknown rather than
   * disappearing or throwing.
   */
  it("prints a polish stage that names one material and not the other", () => {
    expect(
      summarize(
        "cmp",
        { stages: [{ slurry: { kind: "typed", text: "ceria" }, durationS: 90 }] },
        t,
        (choice) => (choice.kind === "typed" ? choice.text : "?"),
      ),
    ).toBe(`ceria ? 90${NB}s`);
  });

  /**
   * Over every box that takes a number on every step type, in its own stage or
   * out of one, so a box added without a unit in its caption fails here rather
   * than printing a figure nobody can read. The one number the rail still prints
   * bare is a custom step's own quantity with no unit, which carries a name.
   */
  it("leaves no figure on any step type without its unit", () => {
    const takesNumber = (box: RenderField) => box.kind === "integer" || box.kind === "decimal";
    const bare = STEP_TYPES.flatMap((stepType) => [
      ...fieldsOf(stepType)
        .filter(takesNumber)
        .map((box) => [`${stepType}.${box.key}`, summarize(stepType, { [box.key]: 7 }, t, unresolved)]),
      ...[null, ...DEPOSITION_METHODS].flatMap((method) =>
        stageFieldsOf(stepType, method)
          .filter(takesNumber)
          .map((box) => [
            `${stepType}.stages.${box.key}`,
            summarize(stepType, { method, [RECIPE_STAGES_KEY]: [{ [box.key]: 7 }] }, t, unresolved),
          ]),
      ),
    ]).filter(([, line]) => !new RegExp(`7${NB}\\S`).test(line));
    expect(bare).toEqual([]);
  });

  /**
   * `아니오 · 아니오` under a coat says two things were refused and not which, so a
   * yes or a no needs its question beside it and the rail has no room for one.
   * What the yes opens still prints.
   */
  it("leaves out a yes and a no, and keeps what a yes opened", () => {
    expect(summarize("resist_coating", { dehydrationBake: "no", rfAshing: "no" }, t, unresolved)).toBe("");
    expect(
      summarize("resist_coating", { dehydrationBake: "yes", dehydrationBakeC: 180, rfAshing: "no" }, t, unresolved),
    ).toBe(`180${NB}°C`);
    expect(summarize("etch", { maskType: "resist", hardBake: "no", durationS: 170 }, t, unresolved)).toBe(
      `${dictionary.betaFlowMaskTypeResist.en}${FACT_SEPARATOR}170${NB}s`,
    );
    expect(describeStep("resist_coating", { rfAshing: "no" }, t, unresolved)).toBe(`RF${NB}ashing No`);
  });

  it("says the yes and the no under their questions for a step that holds nothing else", () => {
    expect(yesNoAnswers("resist_coating", { dehydrationBake: "no", rfAshing: "yes" }, t)).toBe(
      `Dehydration${NB}bake No${FACT_SEPARATOR}RF${NB}ashing Yes`,
    );
    expect(yesNoAnswers("resist_coating", {}, t)).toBe("");
    expect(yesNoAnswers("etch", { maskType: "resist" }, t)).toBe("");
  });

  it("survives a stored stage missing a number, because a draft may be half typed", () => {
    expect(
      summarize("resist_coating", { stages: [{ resist: { kind: "typed", text: "레지스트" } }] }, t, unresolved),
    ).toBe(
      "레지스트",
    );
  });
});

/**
 * The same values on a page that is explaining the step rather than listing
 * nineteen of them. The two forms share one walk, so what is worth asserting is
 * that they stay the same walk: the same parameters, in the same order, reading
 * the same way, with the names printed.
 */
describe("the described line a reference page shows", () => {
  const t = (key: Parameters<typeof summarize>[2] extends (key: infer K) => string ? K : never) =>
    dictionary[key].en;
  /** The other language, because a unit is a unit in either and only Korean spells minutes as a word. */
  const ko = (key: Parameters<typeof summarize>[2] extends (key: infer K) => string ? K : never) =>
    dictionary[key].ko;

  it("puts each value's name in front of it and its unit behind it, in the order the form asks", () => {
    expect(describeStep("chip_prep", { chipWidthMm: 10, chipHeightMm: 8 }, t, unresolved)).toBe(
      `Chip${NB}width 10${NB}mm${FACT_SEPARATOR}Chip${NB}height 8${NB}mm`,
    );
    expect(describeStep("etch", { durationS: 170 }, t, unresolved)).toBe(`Etch${NB}time 170${NB}s`);
  });

  it("is empty for a step with nothing filled in, like the summary", () => {
    expect(describeStep("etch", {}, t, unresolved)).toBe("");
  });

  it("names a deposition's kind by the answer rather than by the parameter", () => {
    expect(describeStep("metal_deposition", { kind: "liftoff", method: "sputter" }, t, unresolved)).toBe(
      `Liftoff${NB}or${NB}plain Liftoff${FACT_SEPARATOR}Deposition${NB}method Sputter`,
    );
  });

  /* Marks are made and placed differently by different people, so the line
     says where this step's own marks sit, each under its letter, in the order
     the machine names them. A letter left empty is a mark the step does not
     use and is not on the line. */
  it("says an aligned exposure's marks by letter and centre", () => {
    expect(
      describeStep(
        "ebeam_litho",
        {
          alignment: "aligned",
          alignMarks: { S: { xUm: 300, yUm: -400 }, P: { xUm: -1200.5, yUm: 800 } },
        },
        t,
        unresolved,
      ),
    ).toBe(
      `Exposure${NB}kind Aligned exposure${FACT_SEPARATOR}` +
        `Alignment${NB}marks P${NB}-1200.5${NB}800${NB}µm${FACT_SEPARATOR}S${NB}300${NB}-400${NB}µm`,
    );
  });

  it("says nothing for a deposition kind nobody has answered or that is not an answer", () => {
    expect(describeStep("metal_deposition", { method: "sputter" }, t, unresolved)).toBe(
      `Deposition${NB}method Sputter`,
    );
    expect(describeStep("metal_deposition", { kind: "sputtered", method: "sputter" }, t, unresolved)).toBe(
      `Deposition${NB}method Sputter`,
    );
  });

  it("reads a deposition's stages bottom to top, with the name the caller resolves", () => {
    const stages = [
      { metal: { kind: "listed" as const, optionId: 3 }, rateAPerS: 0.5 },
      { metal: { kind: "typed" as const, text: "Au/Pd" }, rateAPerS: 5 },
    ];
    expect(describeStep("metal_deposition", { method: "ebeam", stages }, t, unresolved)).toBe(
      `Deposition${NB}method Evaporation (e-beam or thermal)${FACT_SEPARATOR}Deposition${NB}stages #3 0.5${NB}Å/s → Au/Pd 5${NB}Å/s`,
    );
    expect(
      describeStep("metal_deposition", { method: "ebeam", stages }, t, (choice) =>
        choice.kind === "typed" ? choice.text : "Ti",
      ),
    ).toBe(
      `Deposition${NB}method Evaporation (e-beam or thermal)${FACT_SEPARATOR}Deposition${NB}stages Ti 0.5${NB}Å/s → Au/Pd 5${NB}Å/s`,
    );
  });

  it("names the coating stages once and gives every figure inside them its unit", () => {
    expect(
      describeStep(
        "resist_coating",
        {
          stages: [
            { resist: { kind: "typed", text: "프라임" }, rpm: 3000 },
            { resist: { kind: "typed", text: "레지스트" }, rpm: 5000, thicknessNm: 300 },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(`Coating${NB}stages 프라임 3000${NB}rpm → 레지스트 5000${NB}rpm 300${NB}nm`);
  });

  /**
   * D158, which is the line the ledger measured. Both figures of a clean are
   * minutes and the page said neither, on a line whose own etch sibling reads
   * `Etch rate 60 nm/min`. The tick is the one thing in a stage that stays
   * bare, because its label IS the figure.
   */
  it("gives a cleaning stage's figures their units and leaves the tick alone", () => {
    const stages = [
      { cleaning_chemistry: { kind: "typed" as const, text: "Acetone" }, durationMin: 5, ultrasonic: true },
      { cleaning_chemistry: { kind: "typed" as const, text: "DI water" }, durationMin: 2 },
    ];
    expect(describeStep("cleaning", { stages }, t, unresolved)).toBe(
      `Cleaning${NB}stages Acetone 5${NB}min Ultrasonic → DI water 2${NB}min`,
    );
    expect(describeStep("cleaning", { stages }, ko, unresolved)).toBe(
      `세정${NB}단계 Acetone 5${NB}분 초음파 → DI water 2${NB}분`,
    );
  });

  /**
   * The stage whose two figures are different quantities, which is the case a
   * bare run of numbers cannot be read at all: 90 is a temperature and 10 is a
   * time, and the ratio behind them is neither.
   */
  it("separates a temperature from a time inside one stage", () => {
    expect(
      describeStep(
        "cleaning",
        {
          stages: [
            {
              cleaning_chemistry: { kind: "typed", text: "H2SO4:H2O2" },
              ratioText: "4:1",
              temperatureC: 90,
              durationMin: 10,
            },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(`Cleaning${NB}stages H2SO4:H2O2 90${NB}°C 10${NB}min 4:1`);
  });

  /**
   * THE RAIL TAKES THE UNITS AND NOT THE NAMES, inside a stage as well as around
   * it. Nineteen rows share one 340px rail, so a name in front of each figure
   * would leave the ellipsis nothing but the first of them, and a figure with no
   * unit is one nobody can read (D218).
   */
  it("gives the same stages their units on the rail's own line", () => {
    const stages = [
      { cleaning_chemistry: { kind: "typed" as const, text: "Acetone" }, durationMin: 5, ultrasonic: true },
      { cleaning_chemistry: { kind: "typed" as const, text: "DI water" }, durationMin: 2 },
    ];
    expect(summarize("cleaning", { stages }, t, unresolved)).toBe(
      `Acetone 5${NB}min Ultrasonic → DI water 2${NB}min`,
    );
  });

  /**
   * The dose is not a stage and takes its unit for D158's reason anyway. It was
   * found by opening the operator's holdings page, where `노광 도즈 240 1/0`
   * sat two lines under a clean that had just gained `70 °C`. The layer is not
   * a quantity and stays bare.
   */
  /**
   * THE GROUP IS ONE UNBREAKABLE FACT, which is the half unit 188 added and
   * measured. Joining the groups on `FACT_SEPARATOR` closes the break in front
   * of each mark, and the browser then took the space between a dose and its
   * own layers instead. Measured on /slots/holdings/1 across 110 widths
   * from 320 to 1440 in both themes, `9000 µC/cm²` ended a line and
   * `1/0 + 2/0` began the next. So every space inside a group is a U+00A0,
   * which is what the `${NB}` runs below spell.
   */
  it("gives an exposure dose its unit and leaves the layers alone", () => {
    const exposures = [
      { doseUcCm2: 240, layers: [{ layer: 1, datatype: 0 }] },
      { doseUcCm2: 450, layers: [{ layer: 2, datatype: 0 }, { layer: 99, datatype: 0 }] },
    ];
    expect(describeStep("ebeam_litho", { exposures }, t, unresolved)).toBe(
      `Exposure${NB}doses 240${NB}µC/cm²${NB}1/0${FACT_SEPARATOR}450${NB}µC/cm²${NB}2/0${NB}+${NB}99/0`,
    );
    expect(summarize("ebeam_litho", { exposures }, t, unresolved)).toBe(
      `240${NB}µC/cm²${NB}1/0${FACT_SEPARATOR}450${NB}µC/cm²${NB}2/0${NB}+${NB}99/0`,
    );
  });

  /** A group nobody has typed a dose into prints the card's own `?` and no unit, because there is no figure to put one on. */
  it("leaves a dose nobody typed as the question mark the card draws", () => {
    expect(describeStep("ebeam_litho", { exposures: [{ layers: [{ layer: 1, datatype: 0 }] }] }, t, unresolved)).toBe(
      `Exposure${NB}doses ?${NB}1/0`,
    );
  });

  /**
   * D178, as D208 settled it. A polish stage's three figures are three
   * quantities and two of them share `nm`, so this stage is one where a unit
   * fails to identify a figure. Every figure in it is therefore named,
   * including the time whose own `s` is unambiguous: a caption is a grammar
   * and a stage holds one.
   */
  it("names every figure of a polish stage, because two of them share a unit", () => {
    expect(
      describeStep(
        "cmp",
        {
          stages: [
            {
              slurry: { kind: "typed", text: "silica" },
              polish_pad: { kind: "typed", text: "IC1000" },
              durationS: 90,
              removedNm: 120,
              roughnessRaNm: 0.4,
            },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(
      `Polish${NB}stages silica IC1000 Polish${NB}time 90${NB}s Target${NB}removal 120${NB}nm` +
        ` Target${NB}roughness 0.4${NB}nm`,
    );
  });

  /**
   * The other pair D178 names, and the one that shows the rule is per stage
   * rather than per step. A coat's spin time and its soft bake are both `(s)`,
   * so the first stage names everything it holds, the spin speed included. The
   * second stage holds one `s` and nothing repeats a unit, so it keeps the
   * short form, which is what the first stage would read if nobody had filled
   * the bake in.
   */
  it("names a coat's whole stage where it holds both seconds, and nothing where it holds one", () => {
    expect(
      describeStep(
        "resist_coating",
        {
          stages: [
            { resist: { kind: "typed", text: "프라임" }, rpm: 3000, durationS: 40, softBakeS: 120 },
            { resist: { kind: "typed", text: "레지스트" }, rpm: 5000, durationS: 40 },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(
      `Coating${NB}stages 프라임 Spin${NB}speed 3000${NB}rpm Spin${NB}time 40${NB}s` +
        ` Soft${NB}bake${NB}time 120${NB}s → 레지스트 5000${NB}rpm 40${NB}s`,
    );
  });

  /**
   * D208. THE ROW THIS CLOSES, IN THE SHAPE IT WAS MEASURED IN. A coat stage
   * carrying a spin time, a bake temperature and a bake time put a bare
   * `180 °C` between two named figures, so the one figure with no caption sat
   * between two with one and read as though it could belong to either. The
   * temperature's own `°C` is still unique in the stage; what changed is that
   * the stage, and not the figure, decides.
   */
  /* The figures here are invented, and a commercial resist's real bake numbers
     would not belong beside its name in a public repository even if they were
     right. The assertion is about which figure keeps its caption, so any three
     numbers prove it. A resist's name on its own is a product name and stays. */
  it("names the one figure whose unit is unique, where its stage names the others", () => {
    expect(
      describeStep(
        "resist_coating",
        {
          stages: [
            { resist: { kind: "typed", text: "ZEP520A" }, durationS: 33, softBakeC: 155, softBakeS: 77 },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(
      `Coating${NB}stages ZEP520A Spin${NB}time 33${NB}s Soft${NB}bake 155${NB}°C` +
        ` Soft${NB}bake${NB}time 77${NB}s`,
    );
  });

  /**
   * REPLACED A TEST THAT COULD NOT FAIL. It compared the two forms' field
   * counts, and both derive from one walk, so the counts are equal by
   * construction and `describe` could have printed the wrong label on every
   * entry and still passed. The label is the only thing this form adds, so the
   * label is what gets asserted.
   */
  it("names every parameter it writes down, for every step type", () => {
    const filled: Record<string, unknown> = {
      chipWidthMm: 10,
      chipHeightMm: 8,
      substrateThicknessUm: 525,
      note: "x",
      durationS: 60,
      durationMin: 10,
      temperatureC: 120,
      stages: [
        {
          resist: { kind: "typed", text: "레지스트" },
          cleaning_chemistry: { kind: "typed", text: "piranha" },
          metal: { kind: "typed", text: "Ti" },
          rpm: 3000,
          accelRpmPerS: 1000,
          softBakeC: 180,
          softBakeS: 90,
          thicknessNm: 300,
          rateAPerS: 2,
        },
      ],
      // The soft bake is a coating stage's own figure and the stage above
      // carries it. What stood here was the photolitho's box sharing that key,
      // and it is the PEB trio now: 소프트 베이크가 아니라 Post Exposure Bake야.
      peb: "yes",
      pebC: 110,
      pebS: 60,
      maskType: "resist",
      hardBakeC: 150,
      hardBakeS: 1_800,
      // The two mask thicknesses, which are separate keys because switching
      // the answer must not carry one film's figure onto the other.
      resistThicknessNm: 300,
      hardMaskThicknessNm: 580,
      thicknessNm: 300,
      doseUcCm2: 240,
      beamCurrentNa: 2,
      rfPowerW: 50,
      icpPowerW: 600,
      pressureMtorr: 5,
      depthNm: 200,
      exposureMjCm2: 90,
      developS: 45,
      kind: "liftoff",
      method: "ebeam",
      exposedLayers: [{ layer: 1, datatype: 0 }],
      exposures: [{ doseUcCm2: 240, layers: [{ layer: 1, datatype: 0 }] }],
      removedNm: 100,
      roughnessRaNm: 0.4,
      name: "anneal",
      quantities: [{ name: "Ramp rate", value: 10, unit: "K/min" }],
      // The coat's two pre-treatment questions and the figures each one opens,
      // and the etch's own bake answer beside the pair it opens.
      dehydrationBake: "yes",
      dehydrationBakeC: 180,
      dehydrationBakeS: 300,
      rfAshing: "yes",
      rfAshingW: 100,
      rfAshingO2Sccm: 50,
      rfAshingMtorr: 300,
      rfAshingS: 60,
      hardBake: "yes",
      targetFilm: { kind: "typed", text: "SiN" },
      // An aligned exposure and the two marks it needs.
      alignment: "aligned",
      alignMarks: { P: { xUm: -9000, yUm: 6000 }, Q: { xUm: 9000, yUm: 6000 } },
    };
    for (const stepType of STEP_TYPES) {
      const line = describeStep(stepType, filled, t, unresolved);
      for (const field of fieldsOf(stepType)) {
        const label = dictionary[field.label].en;
        /**
         * THE ONE KIND THIS SWEEP CANNOT ASK ITS OWN QUESTION OF, and the reason
         * is the kind's whole point. Every other field is a figure this
         * repository named, so the sweep can demand that the name is on the page.
         * A custom step's parameters are named by the designer, so the line
         * carries THEIR names and not this field's caption: `written` marks the
         * entry `named`, exactly as it does a tick, because a 파라미터 label in
         * front of a run of named figures would be the page naming a name.
         *
         * So the claim is made the other way round, and it is the stronger one:
         * the designer's own name and the unit they typed are both on the page,
         * and the field's caption is not.
         */
        if (field.kind === "quantities") {
          expect(line, `${stepType}.${field.key}`).toContain(unbroken("Ramp rate"));
          expect(line, `${stepType}.${field.key}`).toContain("K/min");
          expect(line, `${stepType}.${field.key}`).not.toContain(label);
          continue;
        }
        const unit = /\s*\(([^()]*)\)$/.exec(label);
        if (unit === null) {
          // A flag contributes its own label as the whole entry, which is why
          // it is the one kind describe() does not put a name in front of.
          expect(line, `${stepType}.${field.key}`).toContain(unbroken(label));
          continue;
        }
        // The name is on the page and the unit is too, and the bracketed form
        // the box's own caption carries is not: that spelling put the unit in
        // front of its figure, which is what this line stopped doing.
        //
        // `unbroken`, because a multi-word name reaches the page with its own
        // spaces made non-breaking: D177 measured `ICP 파워` splitting across a
        // line at 400px, so a name is one word on the page even where it is two
        // in the dictionary. The sweep asks whether the name is there, not how
        // its spaces are spelled, and this is what "there" now means.
        expect(line, `${stepType}.${field.key}`).toContain(unbroken(label.slice(0, unit.index)));
        expect(line, `${stepType}.${field.key}`).toContain(unit[1]);
        expect(line, `${stepType}.${field.key}`).not.toContain(label);
      }
    }
  });

  it("writes down exactly the parameters the summary does, for every step type", () => {
    const entriesIn = (line: string) => (line === "" ? 0 : line.split(FACT_SEPARATOR).length);
    const filled = {
      chipWidthMm: 10,
      chipHeightMm: 8,
      substrateThicknessUm: 525,
      note: "x",
      durationS: 60,
      durationMin: 10,
      temperatureC: 120,
      stages: [
        {
          resist: { kind: "typed", text: "레지스트" },
          cleaning_chemistry: { kind: "typed", text: "piranha" },
          metal: { kind: "typed", text: "Ti" },
          rpm: 3000,
          accelRpmPerS: 1000,
          softBakeC: 180,
          softBakeS: 90,
          thicknessNm: 300,
          rateAPerS: 2,
        },
      ],
      // The soft bake is a coating stage's own figure and the stage above
      // carries it. What stood here was the photolitho's box sharing that key,
      // and it is the PEB trio now: 소프트 베이크가 아니라 Post Exposure Bake야.
      peb: "yes",
      pebC: 110,
      pebS: 60,
      maskType: "resist",
      hardBakeC: 150,
      hardBakeS: 1_800,
      // The two mask thicknesses, which are separate keys because switching
      // the answer must not carry one film's figure onto the other.
      resistThicknessNm: 300,
      hardMaskThicknessNm: 580,
      thicknessNm: 300,
      doseUcCm2: 240,
      beamCurrentNa: 2,
      rfPowerW: 50,
      icpPowerW: 600,
      pressureMtorr: 5,
      depthNm: 200,
      exposureMjCm2: 90,
      developS: 45,
      kind: "liftoff",
      method: "ebeam",
      exposedLayers: [{ layer: 1, datatype: 0 }],
      exposures: [{ doseUcCm2: 240, layers: [{ layer: 1, datatype: 0 }] }],
      removedNm: 100,
      roughnessRaNm: 0.4,
      name: "anneal",
    };
    for (const stepType of STEP_TYPES) {
      // The rail leaves out the yes and no answers, which are the whole difference.
      const rail = [summarize(stepType, filled, t, unresolved), yesNoAnswers(stepType, filled, t)];
      expect(rail.reduce((sum, line) => sum + entriesIn(line), 0), stepType).toBe(
        entriesIn(describeStep(stepType, filled, t, unresolved)),
      );
    }
  });
});

/**
 * The boxes that come before every catalog box, and the one of them that rules
 * a catalog box out.
 *
 * 맨 처음부터 물어봐야 하는 것은 리프트오프 여부. 리프트오프가 아닌 단순증착이면
 * 리프트오프 용액 자체를 선택하지 않음. The gating and the ordering used to be
 * one table entry, because the box cannot be read before the question it turns
 * on is answered. The etch's hard bake is above the recipe box and gates
 * nothing, 식각 레시피에 종속되는 값이 아님, so the order is the field's own
 * place now and the gate keeps only the gating. The invariant that was free
 * while they were one entry is the last assertion here.
 */
describe("the catalog box one answer rules out", () => {
  it("draws the liftoff question ahead of the boxes, and the hard bake ahead of the etch recipe", () => {
    expect(fieldsAt("metal_deposition", "aboveCatalogs", {}).map((field) => field.key)).toEqual(["kind"]);
    // PEB 여부를 먼저 선택하고. The question is ahead of the boxes for the
    // deposition kind's reason, which is that it rules two of them out, and the
    // two figures it rules out are in the pack rather than beside it.
    expect(fieldsAt("photolitho", "aboveCatalogs", {}).map((field) => field.key)).toEqual(["peb"]);
    // FOUR BOXES UP HERE AND TWO GATES DECIDE WHICH OF THEM ARE DRAWN, in this
    // order, because 하드 베이크 온도와 시간 지정 가능 is two boxes under one
    // question and the mask type is what offers all three.
    expect(
      fieldsAt("etch", "aboveCatalogs", { maskType: "resist", hardBake: "yes" }).map((field) => field.key),
    ).toEqual(["maskType", "hardBake", "hardBakeC", "hardBakeS"]);
    // 아니오 keeps the question and drops the pair, which is the second gate on
    // its own and is the whole of what this step could not say before.
    expect(
      fieldsAt("etch", "aboveCatalogs", { maskType: "resist", hardBake: "no" }).map((field) => field.key),
    ).toEqual(["maskType", "hardBake"]);
    // A resist mask nobody has answered the bake on reads the same way, because
    // the answer is the resist entry's and silence here is not 아니오.
    expect(fieldsAt("etch", "aboveCatalogs", { maskType: "resist" }).map((field) => field.key)).toEqual([
      "maskType",
      "hardBake",
    ]);
    // Unanswered, and 하드마스크, each leave the mask type alone up here. Nothing
    // bakes a deposited oxide, so 하드마스크 takes the question away with the
    // pair even where the bake answer says 예: the two gates are read together.
    expect(fieldsAt("etch", "aboveCatalogs", {}).map((field) => field.key)).toEqual(["maskType"]);
    expect(fieldsAt("etch", "aboveCatalogs", { maskType: "hardmask" }).map((field) => field.key)).toEqual([
      "maskType",
    ]);
    expect(
      fieldsAt("etch", "aboveCatalogs", { maskType: "hardmask", hardBake: "yes" }).map((field) => field.key),
    ).toEqual(["maskType"]);
    // The etch time is NOT ahead of the recipe box. It is the one condition of
    // the etch the recipe leaves open, so it reads under the recipe it belongs
    // to, and that is the half of 식각 레시피 위쪽에 위치함 this assertion owns:
    // the sentence is a claim about the bake and not about every etch box.
    expect(fieldsAt("etch", "pack", {}).map((field) => field.key)).toEqual(["durationS"]);
    for (const stepType of STEP_TYPES) {
      if (stepType === "metal_deposition" || stepType === "etch" || stepType === "photolitho") {
        continue;
      }
      expect(fieldsAt(stepType, "aboveCatalogs", {}), stepType).toEqual([]);
    }
  });

  /**
   * The invariant the split left behind, and the coat is why it is about
   * position rather than about one place.
   *
   * A gate's question has to be drawn before every box it withholds, because a
   * box whose question is under it cannot be read. Three gates deliver that with
   * `aboveCatalogs`, which puts the question in its own pack above the catalog
   * boxes. The
   * coat's two cannot: 이 dehydration bake와 RF ashing 옵션은 도포 레시피에
   * 종속되는 파라미터 puts them under the recipe box, so they are in the pack and
   * the field table's own order is what gets each above its figures.
   *
   * Read off the field table's index, which is the one thing both places share:
   * `fieldsAt` filters this list for each of the three places and reorders
   * none of them.
   */
  it("keeps every gate's question ahead of every box it withholds", () => {
    const gating = STEP_TYPES.filter((stepType) => gateQuestionsOf(stepType).length > 0);
    // The sweep below passes on an empty list, so the types that gate anything
    // are named here rather than left to be assumed.
    expect(gating).toEqual([
      "resist_coating",
      "ebeam_litho",
      "etch",
      "photolitho",
      "metal_deposition",
    ]);
    for (const stepType of gating) {
      const order = fieldsOf(stepType).map((field) => field.key);
      for (const gate of gatedBoxesOf(stepType)) {
        const asked = order.indexOf(gate.key);
        expect(asked, `${stepType}.${gate.key}`).toBeGreaterThanOrEqual(0);
        for (const key of gate.withholds) {
          expect(order.indexOf(key), `${stepType}.${gate.key} withholds ${key}`).toBeGreaterThan(
            asked,
          );
        }
      }
    }
  });

  /**
   * The one state the gate type still cannot refuse, which the old `GateAnswers`
   * comment named as a cost of holding a list: `Two entries sharing one key
   * would be two questions that happen to read the same answer, and nothing in
   * the type would hold them to one`. Nothing does. This does.
   *
   * It is a redundancy rather than a contradiction, because the two would be
   * ANDed and the reading is well defined either way. What it would cost is a
   * reader: `gateQuestionsOf` would return one box twice and the picker would
   * draw two controls answering to one name, which is a form nothing can drive.
   */
  it("asks each question once per step type", () => {
    for (const stepType of STEP_TYPES) {
      const keys = gatedBoxesOf(stepType).map((gate) => gate.key);
      expect(new Set(keys).size, stepType).toBe(keys.length);
    }
  });

  /**
   * THE CONJUNCTION IS THE WHOLE OF NESTING AND THIS IS WHERE THAT IS CHECKED.
   * 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데, and 예를 고르면 온도와 시간.
   * Two gates name 하드베이크 온도: the mask type's `resist` arm and the bake
   * answer's `yes` arm. A box every gate allows is offered, so the pair is on
   * the form on exactly one of the four combinations.
   *
   * Driven over all four rather than on the one that passes, because the failure
   * this guards is a reading that takes either condition for both.
   */
  it("opens the hard bake figures only on a resist mask that says it was baked", () => {
    const offered = (maskType: string, hardBake: string | undefined): readonly boolean[] =>
      [HARD_BAKE_KEYS.temperature, HARD_BAKE_KEYS.duration].map((key) =>
        offersParam("etch", key, hardBake === undefined ? { maskType } : { maskType, hardBake }),
      );

    expect(offered("resist", "yes")).toEqual([true, true]);
    expect(offered("resist", "no")).toEqual([false, false]);
    // Unanswered withholds the pair, because the answer is the resist entry's
    // and silence here is a step nobody has answered rather than 아니오.
    expect(offered("resist", undefined)).toEqual([false, false]);
    // And the outer gate wins on a hard mask whatever the inner one says, which
    // is the half a single gate could not express: nothing bakes a deposited
    // oxide, so 예 on a hard mask must still draw no boxes.
    expect(offered("hardmask", "yes")).toEqual([false, false]);
    expect(offered("hardmask", "no")).toEqual([false, false]);
    // The question itself is the outer gate's box alone.
    expect(offersParam("etch", HARD_BAKE_KEYS.answer, { maskType: "resist" })).toBe(true);
    expect(offersParam("etch", HARD_BAKE_KEYS.answer, { maskType: "hardmask" })).toBe(false);
  });

  /**
   * #151's half of the same table, which is two questions that are not under
   * each other. A chip can be baked and not ashed, ashed and not baked, both or
   * neither, so each gate reaches its own figures and neither reads the other's
   * answer.
   */
  it("opens each of the coat's two pre-treatment packs on its own answer alone", () => {
    const bakeFigures = [DEHYDRATION_KEYS.temperature, DEHYDRATION_KEYS.duration];
    const ashFigures = [
      RF_ASHING_KEYS.power,
      RF_ASHING_KEYS.oxygen,
      RF_ASHING_KEYS.pressure,
      RF_ASHING_KEYS.duration,
    ];
    const offered = (keys: readonly string[], params: Readonly<Record<string, unknown>>) =>
      keys.map((key) => offersParam("resist_coating", key, params));

    const baked = { dehydrationBake: "yes", rfAshing: "no" };
    expect(offered(bakeFigures, baked)).toEqual([true, true]);
    expect(offered(ashFigures, baked)).toEqual([false, false, false, false]);

    const ashed = { dehydrationBake: "no", rfAshing: "yes" };
    expect(offered(bakeFigures, ashed)).toEqual([false, false]);
    expect(offered(ashFigures, ashed)).toEqual([true, true, true, true]);

    const both = { dehydrationBake: "yes", rfAshing: "yes" };
    expect(offered([...bakeFigures, ...ashFigures], both).every((one) => one)).toBe(true);
    // Nothing answered withholds all six, which is `shownOn` on both, and the
    // non-destructive reading for the four stored coating rows: none carries a
    // figure for either gate to hide.
    expect(offered([...bakeFigures, ...ashFigures], {}).some((one) => one)).toBe(false);
    // Both questions stay on the form whatever the answers are, and so does the
    // stage card: a `shownOn` gate reads its question only for the boxes some
    // answer of its own reaches.
    for (const params of [baked, ashed, both, {}]) {
      expect(offersParam("resist_coating", DEHYDRATION_KEYS.answer, params)).toBe(true);
      expect(offersParam("resist_coating", RF_ASHING_KEYS.answer, params)).toBe(true);
      expect(offersParam("resist_coating", "stages", params)).toBe(true);
      expect(offersCatalog("resist_coating", "coating_recipe", params)).toBe(true);
    }
  });

  it("keeps that question out of the pack, so it is not drawn twice", () => {
    const keys = fieldsAt("metal_deposition", "pack", {}).map((field) => field.key);
    expect(keys).not.toContain("kind");
    // The method is out of the pack too, by the other table: it qualifies the
    // recipe box, because it is which machine that recipe runs on and because
    // it has to be read before the card whose boxes it chooses.
    expect(keys).not.toContain("method");
    expect(qualifierOf("metal_deposition", "deposition_recipe")?.key).toBe("method");
    expect(keys).toContain("stages");
  });

  /**
   * 단순증착 IS THE POSITIVE CLAIM AND SILENCE IS NOT ONE, which is where the
   * decision about the unanswered state is written down. An unanswered step
   * still offers the box: that is the non-destructive reading for a row that
   * already names a solvent, which would otherwise hold a value nobody can see
   * while keeping its catalog entry undeletable. resistClassOf reads an unset
   * class the same way and says so in its own words.
   */
  it("offers the solvent until the step says it was not lifted off", () => {
    expect(offersCatalog("metal_deposition", "cleaning_chemistry", {})).toBe(true);
    expect(offersCatalog("metal_deposition", "cleaning_chemistry", { kind: "liftoff" })).toBe(true);
    expect(offersCatalog("metal_deposition", "cleaning_chemistry", { kind: "plain" })).toBe(false);
    // An answer no version of this code has written is not the positive claim
    // either, which is the same reading the stored schema gives it.
    expect(offersCatalog("metal_deposition", "cleaning_chemistry", { kind: "sputtered" })).toBe(true);
  });

  it("leaves every other box on the step and every box on every other step alone", () => {
    expect(offersCatalog("metal_deposition", "deposition_recipe", { kind: "plain" })).toBe(true);
    expect(offersCatalog("metal_deposition", "metal", { kind: "plain" })).toBe(true);
    for (const stepType of STEP_TYPES) {
      for (const catalogKey of pickedCatalogsOf(stepType)) {
        if (
          stepType === "metal_deposition" &&
          catalogKey === "cleaning_chemistry"
        )
          continue;
        // The etch's two vocabularies are one per answer and this bag says
        // nothing about the mask type, so both are the other gate's case rather
        // than exceptions to this one. The form never hands over a bag that says
        // nothing: 기본은 레지스트, and `defaultedParams` has its own cases.
        if (stepType === "etch" && (catalogKey === "film" || catalogKey === "resist")) continue;
        expect(offersCatalog(stepType, catalogKey, { kind: "plain" }), `${stepType}.${catalogKey}`).toBe(
          true,
        );
      }
    }
  });

  /**
   * 예를 선택하면 온도와 시간을 설정할 수 있도록 하는걸로, which is the entry
   * that reads `shownOn` where the deposition's reads `hiddenOn`. Silence
   * withholds the pair here, and that is safe to the row rather than merely
   * chosen: measured read-only against the live database, the one stored
   * photolitho step carries no bake figure for it to hide.
   */
  it("offers the PEB figures only once the step says it was baked", () => {
    for (const key of ["pebC", "pebS"] as const) {
      expect(offersParam("photolitho", key, { peb: "yes" }), key).toBe(true);
      expect(offersParam("photolitho", key, { peb: "no" }), key).toBe(false);
      // Unanswered withholds both, which is the whole of 먼저 선택하고.
      expect(offersParam("photolitho", key, {}), key).toBe(false);
      // An answer no version of this code has written is not 함 either, so it
      // withholds too. The stored schema drops such a value for its own reason.
      expect(offersParam("photolitho", key, { peb: "함" }), key).toBe(false);
    }
  });

  it("keeps the PEB figures out of the pack exactly while they are withheld", () => {
    const pack = (params: Readonly<Record<string, unknown>>): readonly string[] =>
      fieldsAt("photolitho", "pack", params).map((field) => field.key);

    expect(pack({ peb: "yes" })).toEqual(["exposureMjCm2", "exposedLayers", "pebC", "pebS"]);
    // The dose and the layer card stay whatever the answer is, and the develop
    // time is out of the pack on both because it qualifies the developer box.
    expect(pack({ peb: "no" })).toEqual(["exposureMjCm2", "exposedLayers"]);
    expect(pack({})).toEqual(["exposureMjCm2", "exposedLayers"]);
  });

  /**
   * ONE QUESTION, TWO ANSWERS, TWO DISJOINT SETS, which is what `GateAnswers`
   * exists for. 식각에 마스크 타입 (레지스트 or 하드마스크)를 설정하게 하고,
   * 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데. A single set per question
   * could only say "these boxes on either answer", so the thing worth asserting
   * is that each answer reveals its own and leaves the other's withheld.
   */
  it("offers the hard bake question on a resist mask and the film on a hard mask, never both", () => {
    for (const key of [HARD_BAKE_KEYS.answer, "resistThicknessNm"] as const) {
      expect(offersParam("etch", key, { maskType: "resist" }), key).toBe(true);
      expect(offersParam("etch", key, { maskType: "hardmask" }), key).toBe(
        false,
      );
      // A bag with no answer in it reaches nothing, which `shownOn` reads as
      // nobody having said. The form never hands one over: 기본은 레지스트, and
      // the case below is that reading driven the way the pane drives it.
      expect(offersParam("etch", key, {}), key).toBe(false);
      expect(offersParam("etch", key, { maskType: "soft" }), key).toBe(false);
    }
    expect(offersCatalog("etch", "film", { maskType: "hardmask" })).toBe(true);
    expect(offersCatalog("etch", "film", { maskType: "resist" })).toBe(false);
    expect(offersCatalog("etch", "resist", { maskType: "resist" })).toBe(true);
    expect(offersCatalog("etch", "resist", { maskType: "hardmask" })).toBe(false);
  });

  /**
   * THE DEFAULT AND THE GATE READ TOGETHER, WHICH IS WHAT THE FORM DOES.
   * 마스크 타입은 "선택 안 함" 옵션이 없음. 기본은 레지스트, and the gate reads an
   * answer out of a bag rather than asking the field table, so the two only
   * agree because `defaultedParams` runs first. Asserted on the pair, because
   * either one alone passes while the form is broken: the gate alone would
   * report a step that answers nothing as withholding every bake box, and the
   * default alone says nothing about which boxes arrive.
   */
  it("opens a step that answers nothing on the resist arm, once the default is applied", () => {
    for (const stored of [{ durationS: 170 }, { maskType: "soft" }]) {
      const params = defaultedParams("etch", stored);
      expect(params.maskType).toBe("resist");
      // The QUESTION arrives on the default and the figures do not, which is the
      // one thing the second gate changed about this claim: 기본은 레지스트 says
      // the mask is a resist and nothing says the etch was baked.
      expect(offersParam("etch", HARD_BAKE_KEYS.answer, params)).toBe(true);
      expect(offersParam("etch", "hardBakeC", params)).toBe(false);
      expect(offersParam("etch", "hardBakeS", params)).toBe(false);
      expect(offersCatalog("etch", "film", params)).toBe(false);
    }
  });

  /**
   * An answer already on the step is not replaced, which is what makes
   * 하드마스크 answerable at all. A default applied over a stored answer would be
   * a select the designer could not move off 레지스트.
   */
  it("leaves an answer the step already holds, including one that equals the default", () => {
    const held = { maskType: "hardmask", durationS: 170 };
    expect(defaultedParams("etch", held)).toBe(held);
    expect(offersCatalog("etch", "film", defaultedParams("etch", held))).toBe(
      true,
    );
  });

  /**
   * The two picks that keep their empty answer, and the seven step types with
   * no default at all. A deposition and a PEB each have a real third state, which
   * `defaultsTo`'s own entry says; a default added to either would take 선택 안 함
   * off a box whose absence of an answer is a fact about the step.
   */
  it("defaults nothing on any step type but the two that name an answer", () => {
    expect(defaultedParams("resist_coating", {})).toEqual({
      dehydrationBake: "no",
      rfAshing: "no",
    });
    expect(defaultedParams("photolitho", {})).toEqual({ peb: "no" });
    expect(defaultedParams("ebeam_litho", {})).toEqual({ alignment: "plain" });
    const defaulting: readonly StepType[] = ["etch", "resist_coating", "photolitho", "ebeam_litho"];
    for (const stepType of STEP_TYPES) {
      if (defaulting.includes(stepType)) continue;
      expect(defaultedParams(stepType, {}), stepType).toEqual({});
    }
  });

  /** A default naming an answer its own box does not offer would be a select showing a value nothing in it can reach. */
  it("defaults every pick to one of that pick's own answers", () => {
    const defaults = STEP_TYPES.flatMap((stepType) =>
      fieldsOf(stepType).flatMap((field) =>
        field.kind === "pick" && field.defaultsTo !== undefined
          ? [
              {
                at: `${stepType}.${field.key}`,
                said: field.defaultsTo,
                offers: field.picks.map((pick) => pick.value),
              },
            ]
          : [],
      ),
    );
    expect(defaults).toEqual([
      { at: "resist_coating.dehydrationBake", said: "no", offers: ["yes", "no"] },
      { at: "resist_coating.rfAshing", said: "no", offers: ["yes", "no"] },
      { at: "ebeam_litho.alignment", said: "plain", offers: ["plain", "aligned"] },
      { at: "etch.maskType", said: "resist", offers: ["resist", "hardmask"] },
      { at: "photolitho.peb", said: "no", offers: ["yes", "no"] },
    ]);
    for (const one of defaults) expect(one.offers, one.at).toContain(one.said);
  });

  /**
   * The boxes the question does not reach, on the step that asks it. A `shownOn`
   * gate that read its own question for them would withhold the whole form until
   * somebody answered it, which is the first line of `gateAllows`.
   */
  it("leaves the etch's recipe box and its time alone whatever the mask type says", () => {
    for (const params of [{}, { maskType: "resist" }, { maskType: "hardmask" }]) {
      expect(offersCatalog("etch", "etch_chemistry", params)).toBe(true);
      expect(offersParam("etch", "durationS", params)).toBe(true);
      expect(offersParam("etch", "maskType", params)).toBe(true);
    }
  });

  /**
   * The CVD's own film box, which draws on the catalog the etch's hard mask
   * draws on. A gate is per step type, so the day the etch withheld a film the
   * one thing that could have gone wrong was the step that deposits one losing
   * its box.
   */
  it("leaves the film box on the step that puts a film down", () => {
    expect(offersCatalog("cvd", "film", {})).toBe(true);
    expect(offersCatalog("cvd", "film", { maskType: "resist" })).toBe(true);
  });

  /**
   * The parameter half of the table, which the photolitho's pair is the whole
   * of. A gate reaching a key its own table does not name would be a box a
   * designer cannot fill in at all, and nothing but a sweep says so.
   */
  it("withholds no parameter but the ones the table names", () => {
    const withheld = STEP_TYPES.flatMap((stepType) =>
      fieldsOf(stepType)
        .map((field) => field.key)
        .filter((key) => !offersParam(stepType, key, {}))
        .map((key) => `${stepType}.${key}`),
    );
    expect(withheld).toEqual([
      "resist_coating.dehydrationBakeC",
      "resist_coating.dehydrationBakeS",
      "resist_coating.rfAshingW",
      "resist_coating.rfAshingO2Sccm",
      "resist_coating.rfAshingMtorr",
      "resist_coating.rfAshingS",
      "ebeam_litho.alignMarks",
      "etch.hardBake",
      "etch.hardBakeC",
      "etch.hardBakeS",
      "etch.resistThicknessNm",
      "etch.hardMaskThicknessNm",
      "photolitho.pebC",
      "photolitho.pebS",
    ]);
  });
});

/**
 * Which kinds the field table leaves to its caller, which is the whole of what
 * tells FieldBoxes to skip a field. It used to be a second list of kinds inside
 * that component, and the two were one decision written twice; it then rode on
 * a null width, and the two came apart the moment a checkbox arrived, because a
 * tick has no width worth naming and is still a box FieldBoxes draws.
 */
describe("the kinds the caller draws rather than the field pack", () => {
  /**
   * The six lists, each with a card of its own, the one single box the caller
   * draws because it offers the lab's own vocabulary, and an aligned
   * exposure's marks, which are four letters of two centres each.
   *
   * `choice` is in this list and is deliberately not called a card. It is the
   * reason the predicate stopped being `isListField`: the question is who draws
   * a kind, and a list card and a catalog select answer it the same way for two
   * different reasons.
   */
  const CARDS = [
    "alignMarks",
    "choice",
    "exposureGroups",
    "exposureLayers",
    "gasFlows",
    "quantities",
    "recipeStages",
    "resistSelectivities",
  ] as const;

  it("are exactly the eight the caller places itself", () => {
    expect([...FIELD_KINDS.filter(drawnByCaller)].sort()).toEqual([...CARDS]);
  });

  it("gives every one of them no width, because none has a box this module could size", () => {
    for (const kind of CARDS) expect(widthOf(kind)).toBeNull();
  });

  /**
   * EVERY KIND THIS MODULE DRAWS NOW STATES A WIDTH, AND THE TICK USED TO BE THE
   * EXCEPTION. It was `null` here, which is the same spelling the eight above
   * take, so this case had to carve it out by name and the registry held one
   * absence meaning two things. field-width.ts's `widget` member is how a
   * checkbox says how wide it is, so the carve-out is gone and the only null
   * left is the answer the eight give. D331.
   */
  it("gives every kind it draws a width, so no box renders at whatever it inherited", () => {
    for (const kind of FIELD_KINDS) {
      if (drawnByCaller(kind)) continue;
      expect(widthOf(kind), kind).not.toBeNull();
    }
    expect(widthOf("flag")).toBe("widget");
    expect(drawnByCaller("flag")).toBe(false);
  });
});

/**
 * The stage card table against the registry's own `recipe` member.
 *
 * Two tables keyed by step type, each in the module whose job it is: the
 * registry says which catalogs a stage names and the field table says what its
 * boxes are called. Nothing in the type system holds them together, and a step
 * type with a recipe and no card would render the box the picker draws with no
 * card under it to fill in.
 */
describe("the stage card against the recipe it draws", () => {
  it("gives a card to exactly the step types the registry gives a recipe", () => {
    for (const stepType of STEP_TYPES) {
      expect(stageCardOf(stepType) !== null, stepType).toBe(recipeShapeOf(stepType) !== null);
    }
  });

  it("names a dictionary entry that is filled in, in both languages", () => {
    for (const stepType of STEP_TYPES) {
      const card = stageCardOf(stepType);
      if (card === null) continue;
      for (const key of [card.heading, card.note]) {
        if (key === null) continue;
        expect(dictionary[key].ko.trim().length, key).toBeGreaterThan(0);
        expect(dictionary[key].en.trim().length, key).toBeGreaterThan(0);
      }
      for (const variant of variantsOf(stepType)) {
        for (const field of card.stageFields(variant, {})) {
          expect(dictionary[field.label].ko.trim().length, field.key).toBeGreaterThan(0);
          expect(dictionary[field.label].en.trim().length, field.key).toBeGreaterThan(0);
        }
      }
    }
  });

  /**
   * WHICH CARDS THE OWNER ASKED FOR THE LINE FORM ON, which is the three he
   * named: the clean, then `표면세정이랑 똑같이` for the coat and `얘도 표면
   * 세정과 마찬가지로` for the polish. The deposition stays on the card's own
   * boxes because he has not named it, which is a fact about the scope of the
   * ask rather than about the deposition, so this is the line that has to be
   * deliberately changed the day he does.
   */
  it("reads the three the owner named as lines and leaves the deposition on its boxes", () => {
    expect(stageCardOf("cleaning")?.presents).toBe("lines");
    expect(stageCardOf("resist_coating")?.presents).toBe("lines");
    expect(stageCardOf("cmp")?.presents).toBe("lines");
    expect(stageCardOf("metal_deposition")?.presents).toBe("boxes");
  });

  /**
   * WHICH CARD DROPS THE CAPTION IN FRONT OF ITS MATERIALS, which is the one he
   * named: 세정 단계에 "세정 용액 " <- 이거는 안나타나게 해도 될듯. Said of the
   * clean and of nothing else, and the other three could not take it anyway: a
   * polish stage names a slurry and a pad, so two bare names would leave nothing
   * on the line saying which of them is which.
   */
  it("prints its materials bare on the clean's card and on no other", () => {
    expect(STEP_TYPES.filter((stepType) => stageCardOf(stepType)?.bareMaterials === true)).toEqual([
      "cleaning",
    ]);
  });

  /**
   * NO COMMA IN ANY NAME THE CARD BUILDS. Every drive verb in the verification
   * harness splits a run of controls on commas, so a heading with one in it
   * makes the add button beside it unreachable: the spin stage card's
   * `스핀 단계, 한 번 도포` cost a measured thirty-second timeout. The add
   * button's accessible name is the heading plus the action, so the heading is
   * where this has to hold.
   */
  it("puts no comma in a heading or an action, because that is a control nothing can drive", () => {
    const names = [
      ...STEP_TYPES.flatMap((stepType) => {
        const card = stageCardOf(stepType);
        return card === null ? [] : [card.heading];
      }),
      "betaRecipeAddStage" as const,
      "betaRecipeRemoveStage" as const,
    ];
    for (const key of names) {
      expect(dictionary[key].ko, key).not.toContain(",");
      expect(dictionary[key].en, key).not.toContain(",");
    }
  });

  /**
   * A stage field naming a key the stage schema has no room for would be a box
   * whose every save is refused with `unrecognized_keys`, which is the generic
   * invalid answer with nothing on screen saying which box is at fault.
   *
   * Asked as a verdict rather than by reading the schema's shape, because what
   * has to agree is whether a value stores and not how zod spells its internals.
   * The probe is every box filled with something that box would take, through
   * the recipe catalog's own schema, which is the same object the step's
   * parameters hold.
   */
  it("draws only boxes the stage schema accepts", () => {
    // One value per kind, and each has to pass every bound any stage puts on a
    // box of that kind as well as being the right type. 100 rather than 1 for a
    // decimal because a coating stage's soft bake is `min(20)`: at 1 this probe
    // reported the box as refused when what was refused was the figure.
    const sample: Readonly<Record<string, unknown>> = {
      integer: 1,
      decimal: 100,
      text: "x",
      phrase: "3:1",
      longText: "x",
      flag: true,
      pick: "liftoff",
    };
    for (const stepType of STEP_TYPES) {
      const shape = recipeShapeOf(stepType);
      const card = stageCardOf(stepType);
      if (shape === null || card === null) continue;
      const named = Object.fromEntries(
        shape.stageMaterials.map((catalogKey) => [catalogKey, { kind: "listed", optionId: 1 }]),
      );
      // Every variant the step's own box offers, plus the unanswered state,
      // because a box drawn only for a sputter is still a box whose every save
      // would be refused with `unrecognized_keys` if the schema had no room.
      for (const variant of variantsOf(stepType)) {
        for (const field of card.stageFields(variant, {})) {
          const stage = { ...named, [field.key]: sample[field.kind] };
          expect(
            detailsWriteSchema(shape.catalog).safeParse({ [RECIPE_STAGES_KEY]: [stage] }).success,
            `${stepType}.${variant}.${field.key}`,
          ).toBe(true);
        }
      }
    }
  });
});

/**
 * The one card whose boxes turn on what its stage is made of.
 *
 * 기타 보호제가 아닌 레지스트는 목표 두께도 설정이 가능함, and the owner's reason
 * is about the process rather than the form: 실제 패턴이 현상되지 않으므로, so
 * there is no thickness a protectant was coated to hit.
 *
 * ASKED THROUGH THE CARD AND NOT THROUGH THE CONTROL, because the control is a
 * component and this is the decision. RecipeStagesField resolves each stage's
 * material to its detail bag and hands it here; what it hands over for an
 * unresolved material is the empty bag, which is the case the last two
 * assertions are.
 */
describe("the boxes one coating stage draws", () => {
  const keysFor = (details: Readonly<Record<string, unknown>>) =>
    stageFieldsOf("resist_coating", null, { resist: details }).map((field) => field.key);

  /**
   * In the owner's own order, and the first three are the whole of why this is
   * an ordered assertion: `스핀속도/가속도/스핀시간 순으로 보여주면 좋을듯`. The
   * two rpm figures are one setting of the machine and the seconds are what it
   * is held there for.
   */
  const EVERY = ["rpm", "accelRpmPerS", "durationS", "softBakeC", "softBakeS", "thicknessNm"];

  it("draws the target thickness for a resist", () => {
    expect(keysFor({ coatClass: "resist" })).toEqual(EVERY);
    expect(keysFor({ coatClass: "resist", tone: "positive" })).toEqual(EVERY);
  });

  it("withholds the target thickness for a protectant and keeps the other five", () => {
    expect(keysFor({ coatClass: "protectant" })).toEqual([
      "rpm",
      "accelRpmPerS",
      "durationS",
      "softBakeC",
      "softBakeS",
    ]);
  });

  /**
   * THE NON-DESTRUCTIVE DIRECTION, and it is the state the whole catalog is in
   * today. No resist row carries a class, because the field is new, and one live
   * row already carries a target thickness: hiding the box for an unclassified
   * entry would take the box away from the figure.
   */
  it("draws every box for an entry nobody has classified", () => {
    expect(keysFor({})).toEqual(EVERY);
  });

  /**
   * "Nothing to read", which this table takes one way however the caller got
   * there.
   *
   * IT USED TO SAY THREE FORMS AND THERE ARE NOW TWO ON ONE SURFACE. A stage
   * with no material picked and one naming a name the designer typed both
   * arrive as an empty bag everywhere. An entry the lab has withdrawn did too
   * until unit 189 handed the chip page's card the rows the flow names, so it
   * resolves there and still arrives empty on the admin catalog. This case is
   * about the table's answer to an empty bag and not about who hands it over,
   * which is why it did not move.
   */
  it("draws every box when the stage's material resolves to nothing", () => {
    expect(stageFieldsOf("resist_coating", null, {}).map((field) => field.key)).toEqual(EVERY);
    expect(stageFieldsOf("resist_coating", null).map((field) => field.key)).toEqual(EVERY);
  });

  /** A clean's stage reads neither argument, which is what keeps the two cards one control. */
  it("leaves the cleaning card unmoved by either argument", () => {
    const keys = stageFieldsOf("cleaning", null, {}).map((field) => field.key);
    expect(stageFieldsOf("cleaning", "sputter", { cleaning_chemistry: { coatClass: "protectant" } }).map((field) => field.key)).toEqual(
      keys,
    );
  });
});

/**
 * Every unit this surface writes in a label, which is the whole of what
 * `labelled` is allowed to move.
 *
 * Both languages in one list, because a unit is a unit in either and the two
 * spellings of a quantity differ only where the lab says it in Korean:
 * `세정 시간 (분)` against `Cleaning time (min)`.
 *
 * ADDING A FIELD WHOSE LABEL ENDS IN A NEW UNIT MEANS ADDING IT HERE, and that
 * is the point rather than the friction. The list is short, the sweep below
 * reads every field label on the surface, and a trailing parenthesis that is
 * not on this list is the one shape `labelled` gets wrong.
 */
const UNITS: readonly string[] = [
  "mm",
  "µm",
  "nm",
  "s",
  "분",
  "min",
  "°C",
  "rpm",
  "rpm/s",
  "nm/min",
  "nA",
  "mJ/cm²",
  // The e-beam's own dose, which the sweep below did not reach until a catalog
  // declared a field for it: the box that types it lives in
  // EXPOSURE_GROUP_FIELDS rather than in a step type's own list, so no label of
  // it was ever read here. That table is swept now.
  "µC/cm²",
  "Å/s",
  "W",
  "mTorr",
  "sccm",
];

/** The same parenthesis `labelled` reads off the end of a label, or null for a label it leaves alone. */
function trailingBracket(label: string): string | null {
  const split = /\s*\(([^()]*)\)$/.exec(label);
  return split === null ? null : split[1];
}

/** Which of these labels end in something this surface does not call a unit, named so a failure says which field. */
function notUnits(labels: readonly { readonly where: string; readonly text: string }[]): string[] {
  return labels
    .filter(({ text }) => {
      const bracket = trailingBracket(text);
      return bracket !== null && !UNITS.includes(bracket);
    })
    .map(({ where, text }) => `${where}: ${text}`);
}

/**
 * Every label that can reach `labelled`, in both languages.
 *
 * A step's own fields and a catalog entry's are the two `describe` and
 * `describeDetails` put a name in front of. A stage's boxes are swept with them
 * although only a flag's label reaches the line today, because they are the
 * same grammar's labels and a figure inside a stage is one field table away
 * from being printed with its name.
 */
function labelsReachingLabelled(): { readonly where: string; readonly text: string }[] {
  const labels: { where: string; text: string }[] = [];
  const add = (where: string, key: DictKey) => {
    labels.push({ where: `${where} (ko)`, text: dictionary[key].ko });
    labels.push({ where: `${where} (en)`, text: dictionary[key].en });
  };
  // The boxes one exposure group draws, which belong to no step type's own
  // field list and so were the one table this sweep missed. A dose is printed
  // through `labelled` like every other figure, so its label is as able to
  // carry a bracket the function would get wrong.
  for (const field of EXPOSURE_GROUP_FIELDS) add(`exposures.${field.key}`, field.label);
  for (const stepType of STEP_TYPES) {
    for (const field of fieldsOf(stepType)) add(`${stepType}.${field.key}`, field.label);
    for (const variant of variantsOf(stepType)) {
      for (const box of stageFieldsOf(stepType, variant)) {
        add(`${stepType}/${variant ?? "unanswered"}.${box.key}`, box.label);
      }
    }
  }
  for (const catalogKey of CATALOG_KEYS) {
    for (const field of detailFieldsOf(catalogKey)) add(`${catalogKey}.${field.key}`, field.label);
  }
  return labels;
}

/**
 * D155. `labelled` reads the parenthesis at the end of a label as a unit and
 * moves it behind the figure, so `식각률 (nm/min) 60` prints as
 * `식각률 60 nm/min`. It cannot tell a unit from anything else in brackets, and
 * the day somebody writes a field label like `메모 (선택)` the line reads
 * `메모 <value> 선택`, which is the page inventing a word about the value.
 *
 * The dictionary already holds three strings of that shape. All three are
 * placeholders or form labels rather than field labels, so none reaches the
 * function, and nothing but this file would notice the day one did.
 */
describe("the unit a field label carries into the line", () => {
  it("finds labels to check at all, so an empty sweep cannot pass the rule below", () => {
    expect(labelsReachingLabelled().length).toBeGreaterThan(60);
    expect(labelsReachingLabelled().filter(({ text }) => trailingBracket(text) !== null).length)
      .toBeGreaterThan(30);
  });

  it("ends every field label either in a unit or in no parenthesis at all", () => {
    expect(notUnits(labelsReachingLabelled())).toEqual([]);
  });

  /**
   * The rule above is only as good as its refusal, and `메모 (선택)` is the
   * exact string the dictionary already carries for a placeholder. The sentence
   * it would print is the second assertion, which is why this is not a style
   * preference.
   */
  it("refuses a label whose last bracket is not a unit", () => {
    expect(notUnits([{ where: "a field somebody labels with a placeholder", text: "메모 (선택)" }])).toEqual([
      "a field somebody labels with a placeholder: 메모 (선택)",
    ]);
    expect(labelled("메모 (선택)", "실리콘")).toBe(`메모 실리콘${NB}선택`);
  });

  /**
   * D158's own spelling, which reads the same bracket `labelled` does and
   * prints only the unit out of it. The pair is asserted together because the
   * two have to split a caption the same way or a stage's figures and the
   * step's would disagree about where the unit is.
   */
  it("prints the unit alone for a figure whose name the line has already said", () => {
    expect(figured("세정 시간 (분)", "5")).toBe(`5${NB}분`);
    expect(figured("Cleaning time (min)", "5")).toBe(`5${NB}min`);
    expect(figured("식각률 (nm/min)", "60")).toBe(`60${NB}nm/min`);
    expect(labelled("식각률 (nm/min)", "60")).toBe(`식각률 60${NB}nm/min`);
  });

  /** A caption that names no unit has none to print, which is every phrase and every name. */
  it("leaves a figure bare when its caption carries no bracket", () => {
    expect(figured("식각 대상", "SiN")).toBe("SiN");
    expect(figured("메모", "x")).toBe("x");
  });

  /**
   * EVERY STAGE BOX'S CAPTION GOES THROUGH `figured` NOW, where before only a
   * flag's label reached the line at all. The sweep above already held those
   * captions against the unit list for exactly this reason, and this is the
   * assertion that the reaching has happened: a stage box whose bracket were
   * not a unit would now print it after a figure on a page a designer reads.
   */
  it("finds a stage box to check, so the sweep above covers the new caller", () => {
    const stageLabels = STEP_TYPES.flatMap((stepType) =>
      variantsOf(stepType).flatMap((variant) =>
        stageFieldsOf(stepType, variant).map((box) => dictionary[box.label].ko),
      ),
    );
    expect(stageLabels.length).toBeGreaterThan(10);
    expect(stageLabels.filter((label) => trailingBracket(label) !== null).length).toBeGreaterThan(8);
    expect(notUnits(stageLabels.map((text) => ({ where: "a stage box", text })))).toEqual([]);
  });

  /** A unit nothing uses is a hole in the list rather than a spare: it would pass a label nobody checked. */
  it("keeps no unit the surface does not write", () => {
    const written = new Set(
      labelsReachingLabelled()
        .map(({ text }) => trailingBracket(text))
        .filter((bracket): bracket is string => bracket !== null),
    );
    expect(UNITS.filter((unit) => !written.has(unit))).toEqual([]);
  });
});

/**
 * The operator's holdings page, which is the one surface that spends a line per
 * stage. 주인의 말: `그냥 명시적으로 도포 단계는 단계1: , 단계2: 식으로
 * 줄바꿈으로 보여주는게 깔끔할듯.`
 *
 * Asserted beside `describeStep` on the same stages, because the point is that
 * the two forms differ in exactly one place. The arrow line is what
 * /steps/<type> and the rail still read.
 */
describe("the lines the operator's holdings page shows", () => {
  const t = (key: DictKey) => dictionary[key].en;
  const ko = (key: DictKey) => dictionary[key].ko;

  const coating = {
    stages: [
      { resist: { kind: "typed" as const, text: "프라임" }, rpm: 3000 },
      { resist: { kind: "typed" as const, text: "레지스트" }, rpm: 5000, thicknessNm: 300 },
    ],
  };

  it("gives each stage its own numbered line under the sequence's name", () => {
    expect(describeLines([], "resist_coating", coating, ko, unresolved)).toEqual([
      `도포${NB}단계`,
      `단계 1: 프라임 3000${NB}rpm`,
      `단계 2: 레지스트 5000${NB}rpm 300${NB}nm`,
    ]);
    expect(describeLines([], "resist_coating", coating, t, unresolved)).toEqual([
      `Coating${NB}stages`,
      `Stage 1: 프라임 3000${NB}rpm`,
      `Stage 2: 레지스트 5000${NB}rpm 300${NB}nm`,
    ]);
  });

  /** The same stages as one line, which is the form this replaced on that page and still the form everywhere else. */
  it("leaves the arrow line alone, so the rail and the reference page are unchanged", () => {
    expect(describeStep("resist_coating", coating, ko, unresolved)).toBe(
      `도포${NB}단계 프라임 3000${NB}rpm → 레지스트 5000${NB}rpm 300${NB}nm`,
    );
  });

  it("keeps everything that is not a sequence on the one line it was", () => {
    expect(describeLines([], "chip_prep", { chipWidthMm: 10, chipHeightMm: 8 }, t, unresolved)).toEqual([
      `Chip${NB}width 10${NB}mm${FACT_SEPARATOR}Chip${NB}height 8${NB}mm`,
    ]);
  });

  /** The materials lead the first line, which is the order the one-string form took before this. */
  it("puts the step's materials in front of its first line", () => {
    expect(describeLines(["ZEP520A"], "resist_coating", coating, ko, unresolved)).toEqual([
      "ZEP520A",
      `도포${NB}단계`,
      `단계 1: 프라임 3000${NB}rpm`,
      `단계 2: 레지스트 5000${NB}rpm 300${NB}nm`,
    ]);
  });

  /**
   * A sequence that is not the first field, which is the case the accumulator
   * exists for: the facts before it close their line rather than running into
   * the stage heading.
   */
  it("closes the line of plain facts before the sequence", () => {
    expect(
      describeLines(
        [],
        "metal_deposition",
        {
          method: "ebeam",
          stages: [{ metal: { kind: "typed" as const, text: "Ti" }, rateAPerS: 0.5 }],
        },
        t,
        unresolved,
      ),
    ).toEqual([
      `Deposition${NB}method Evaporation (e-beam or thermal)`,
      `Deposition${NB}stages`,
      `Stage 1: Ti 0.5${NB}Å/s`,
    ]);
  });

  it("is empty for a step nobody has filled in, which is what the page's own sentence answers", () => {
    expect(describeLines([], "etch", {}, t, unresolved)).toEqual([]);
  });
});

/**
 * The lines the edit form shows for one stage, which is the owner's own example
 * read back: `세정용액 Piranha (SPM) · 온도 90°C · 시간 15분 · 구성비율 H2SO4
 * (98%) : H2O2 (30%) = 3 : 1`. The material half is the control's, and so is
 * the break in front of the ratio, so these cover the figures, their order and
 * the grammar they are spelled with.
 */
describe("one stage as the facts a person reads", () => {
  const t = (key: DictKey) => dictionary[key].ko;
  const en = (key: DictKey) => dictionary[key].en;

  it("names every figure a clean's stage holds", () => {
    expect(
      stageFacts(
        stageFieldsOf("cleaning", null),
        {
          ratioText: "H2SO4 (98%) : H2O2 (30%) = 3 : 1",
          temperatureC: 90,
          durationMin: 15,
        },
        t,
      ),
    ).toEqual([
      `온도 90${NB}°C`,
      `세정${NB}시간 15${NB}분`,
      "구성비율 H2SO4 (98%) : H2O2 (30%) = 3 : 1",
    ]);
  });

  /**
   * WHAT THE CARD'S BOTTOM LINE IS DECIDED BY, which is the half of the owner's
   * 만약 구성비율이 들어올 경우엔 줄바꿈해서 맨 아랫줄에 that lives in this
   * table. The control breaks the line in front of a `phrase` rather than in
   * front of a named key, so what has to hold is that a clean's ratio is the one
   * box of that kind and that it is last: a second phrase, or a figure after it,
   * would put the break somewhere the owner did not ask for it.
   */
  it("ends a clean's stage on its one figure whose value is a sentence", () => {
    const boxes = stageFieldsOf("cleaning", null);
    expect(boxes.filter((box) => box.kind === "phrase").map((box) => box.key)).toEqual([
      "ratioText",
    ]);
    expect(boxes[boxes.length - 1].key).toBe("ratioText");
  });

  /**
   * Both figures named although neither unit repeats, which is where this parts
   * from the arrow line: `sayFigure` would leave a coat's lone spin speed bare,
   * and a line with nothing above it naming the figures cannot.
   */
  it("names a figure whose unit nothing else in the stage carries", () => {
    expect(stageFacts(stageFieldsOf("resist_coating", null), { rpm: 3000 }, en)).toEqual([
      `Spin${NB}speed 3000${NB}rpm`,
    ]);
  });

  it("says a tick's own word and says nothing for one nobody ticked", () => {
    const boxes = stageFieldsOf("cleaning", null);
    expect(stageFacts(boxes, { ultrasonic: true }, t)).toEqual(["초음파"]);
    expect(stageFacts(boxes, { ultrasonic: false }, t)).toEqual([]);
  });

  it("leaves out every figure nobody typed, so a blank stage says nothing at all", () => {
    expect(stageFacts(stageFieldsOf("cmp", null), {}, t)).toEqual([]);
    expect(stageFacts(stageFieldsOf("cmp", null), { removedNm: null }, t)).toEqual([]);
  });

  /** In the field table's order, because that is the order the boxes behind the pen are in. */
  it("reads in the order the card draws its boxes", () => {
    expect(
      stageFacts(
        stageFieldsOf("cmp", null),
        { roughnessRaNm: 0.4, durationS: 90, removedNm: 120 },
        en,
      ),
    ).toEqual([
      `Polish${NB}time 90${NB}s`,
      `Target${NB}removal 120${NB}nm`,
      `Target${NB}roughness 0.4${NB}nm`,
    ]);
  });
});

/**
 * A custom step's parameters as a page reads them.
 *
 * The thing to check here is the one claim that is unlike every other line on
 * this surface: the figures carry the names and the units the designer typed, so
 * the line has to print both and must not print the field's own caption.
 */
describe("the line a custom step's own parameters print", () => {
  const t = (key: DictKey) => dictionary[key].ko;

  it("prints each figure under the designer's own name with the unit against it", () => {
    expect(
      describeStep(
        "custom",
        {
          name: "어닐링",
          quantities: [
            { name: "유지 온도", value: 400, unit: "°C" },
            { name: "유지 시간", value: 30, unit: "min" },
          ],
        },
        t,
        unresolved,
      ),
    ).toBe(`공정${NB}이름 어닐링${FACT_SEPARATOR}유지${NB}온도 400${NB}°C${FACT_SEPARATOR}유지${NB}시간 30${NB}min`);
  });

  /**
   * The rail prints a custom step's NAMES too, which it does for no other step:
   * these are the designer's own words and no box on the page captions them.
   */
  it("keeps the name and the unit on the rail's own line", () => {
    const step = { name: "어닐링", quantities: [{ name: "유지 온도", value: 400, unit: "°C" }] };
    expect(summarize("custom", step, t, unresolved)).toBe(
      `어닐링${FACT_SEPARATOR}유지${NB}온도 400${NB}°C`,
    );
  });

  /** The prefix sits against the symbol, because `n` then `A` is `nA`. */
  it("writes the prefix and the symbol as one unit", () => {
    expect(
      summarize(
        "custom",
        { quantities: [{ name: "빔 전류", value: 2, prefix: "n", unit: "A" }] },
        t,
        unresolved,
      ),
    ).toBe(`빔${NB}전류 2${NB}nA`);
  });

  /**
   * A row the designer has named and not yet measured prints its name alone,
   * which is the honest reading of it, and a figure with no unit prints bare,
   * which is the dimensionless case.
   */
  it("prints a half-filled row for what it is", () => {
    expect(summarize("custom", { quantities: [{ name: "유지 온도" }] }, t, unresolved)).toBe(
      `유지${NB}온도`,
    );
    expect(
      summarize("custom", { quantities: [{ name: "반복 횟수", value: 3 }] }, t, unresolved),
    ).toBe(`반복${NB}횟수 3`);
  });

  /** A row nobody has named contributes nothing rather than a gap, and an empty list says nothing at all. */
  it("says nothing for a row with no name and nothing for an empty list", () => {
    expect(
      summarize("custom", { quantities: [{ name: "" }, { name: "온도", value: 400 }] }, t, unresolved),
    ).toBe("온도 400");
    expect(summarize("custom", { quantities: [] }, t, unresolved)).toBe("");
    expect(summarize("custom", { quantities: "온도 400" }, t, unresolved)).toBe("");
  });

  /**
   * NO COMMA ANYWHERE IN IT, which cost a round to find on two other cards: this
   * line lands in a rail row's accessible name and every `drive` verb that takes
   * a run of controls splits them on commas.
   */
  it("holds no comma, so a rail row named with it can still be clicked", () => {
    const line = summarize(
      "custom",
      {
        name: "어닐링",
        quantities: [
          { name: "유지 온도", value: 400, unit: "°C" },
          { name: "유지 시간", value: 30, unit: "min" },
        ],
      },
      t,
      unresolved,
    );
    expect(line).not.toContain(",");
  });
});

/**
 * The three facts a step's own box has to declare, and the two of them a type
 * cannot finish holding on its own.
 *
 * `at` and `need` are required members, so tsc stops a field added without
 * either and there is nothing here to check about their presence. What is left
 * is the part a required member cannot say: that a declared place is one the
 * pane can deliver, and that the boxes this table calls shuttable are exactly
 * the ones `stepLocks` can shut.
 */
describe("what a step's own box declares", () => {
  /**
   * A place is a lie where the landmark it names is not on the pane.
   *
   * `aboveStages` says a box is read under the catalog boxes and above the stage
   * card, and seven step types draw no stage card at all: with nothing between
   * them, that place and `pack` render in the same order, so a field declaring
   * it there would state a position the pane cannot deliver and nobody could see
   * the difference. The other two places are on every step type, because every
   * step type has a catalog pack and a parameter pack even when both are empty.
   */
  it("declares aboveStages only on a step type that draws a stage card", () => {
    for (const stepType of STEP_TYPES) {
      if (stageCardOf(stepType) !== null) continue;
      expect(
        fieldsOf(stepType).filter((field) => field.at === "aboveStages"),
        stepType,
      ).toEqual([]);
    }
  });

  /**
   * The boxes something other than the designer decides, held against what
   * `stepLocks` can produce, in both directions and over the whole fact space.
   *
   * THE SWEEP IS THE GATE AND THE TYPE IS ONLY HALF OF IT, which is what
   * `StepBox.shuttable` says and this is where the other half lives.
   * `ParamLocks` is keyed on `ShuttableKey`, so a lock arm naming a box this
   * table calls the designer's fails tsc; it cannot catch the reverse, because
   * whether a box is ever shut is a function of a commission and a catalog entry
   * rather than of this table, and it cannot catch an arm that spreads a key
   * list through `Object.fromEntries` either, because an index signature
   * satisfies any key set. Both of those are here.
   *
   * EVERY COMBINATION AND NOT A REPRESENTATIVE ONE. `StepLockFacts` is eleven
   * step types by one flag by four figures that are each either null or a
   * number, which is three hundred and fifty-two readings, and each arm asks the
   * step type as well as its own fact. A sweep that fixed the figures at null
   * would miss nothing today and would miss an arm added for a figure, which is
   * the shape of every arm there is.
   */
  it("calls a box shuttable exactly where stepLocks can shut it, per step type", () => {
    const facts = (stepType: StepType, at: number): StepLockFacts => ({
      stepType,
      commissionedChip: (at & 1) === 1,
      fixedChipSizeMm: (at & 2) === 2 ? 7.5 : null,
      fixedThicknessNm: (at & 4) === 4 ? 220 : null,
      slotBeamCurrentNa: (at & 8) === 8 ? 2 : null,
      listedSubstrateUm: (at & 16) === 16 ? 725 : null,
    });

    for (const stepType of STEP_TYPES) {
      const shut = new Set<string>();
      for (let at = 0; at < 32; at += 1) {
        for (const key of lockedKeys(stepLocks(facts(stepType, at)))) shut.add(key);
      }
      const declared = fieldsOf(stepType)
        .filter((field) => field.shuttable === true)
        .map((field) => field.key);
      expect([...shut].sort(), stepType).toEqual([...declared].sort());
    }
  });

  /**
   * The five, written out, because the sweep above would pass on a table that
   * declared nothing and a `stepLocks` that shut nothing.
   *
   * It is also the list `.claude/run/u156-required-fields.md` §3 names as the
   * boxes a 미입력 badge must not reach, minus the two of its five that are
   * `defaultsTo` rather than a lock: the etch's mask type and the photolitho's
   * PEB are always answered, which is a different reason for the same silence
   * and is declared on the field as a default.
   */
  it("names the chip's two sizes, its listed substrate's thickness, the film's thickness and the slot's beam current", () => {
    expect(
      STEP_TYPES.flatMap((stepType) =>
        fieldsOf(stepType)
          .filter((field) => field.shuttable === true)
          .map((field) => `${stepType}.${field.key}`),
      ),
    ).toEqual([
      "chip_prep.chipWidthMm",
      "chip_prep.chipHeightMm",
      "chip_prep.substrateThicknessUm",
      "ebeam_litho.beamCurrentNa",
      "cvd.thicknessNm",
    ]);
  });

  /**
   * Every box a flow step records that is legitimately blank, as one list.
   *
   * `.claude/run/u156-required-fields.md` §3 collects seven of them and this is
   * that list read off the table, step boxes and stage boxes together, so the
   * two cannot come apart. Two of its seven are not here and neither is a
   * disagreement: `exposures[].layers` is a key inside a group whose own field
   * table holds the dose alone, and `custom`'s `quantities` is here under the
   * word the investigation wrote beside 해당 없음.
   *
   * Written out rather than counted, because a count passes on a row that moved
   * from `optional` to `expected` while another moved the other way, and which
   * boxes may be blank is exactly what the next unit's badge turns on.
   */
  it("holds the boxes a flow step may leave blank against the investigation's own list", () => {
    const blank = STEP_TYPES.flatMap((stepType) => [
      ...fieldsOf(stepType)
        .filter((field) => field.need === "optional")
        .map((field) => `${stepType}.${field.key}`),
      ...VARIANTS_FOR_NEED.flatMap((variant) =>
        stageFieldsOf(stepType, variant)
          .filter((field) => field.need === "optional")
          .map((field) => `${stepType}.stages[].${field.key}`),
      ),
    ]);
    expect([...new Set(blank)]).toEqual([
      // Moved here by the owner, against the investigation's own list: 아세톤-IPA-DI는
      // 레시피에서 딱히 온도를 지정하지 않았기 때문에 굳이 입력하지 않아도 되는 거걸랑.
      // The reasoning and the measurement are beside the field in `flow-fields.ts`.
      // #156 is the owner's and still open, so the investigation document now
      // disagrees with the code on this one box and the code is what shipped.
      "cleaning.stages[].temperatureC",
      "cleaning.stages[].ultrasonic",
      "cleaning.stages[].ratioText",
      "resist_coating.stages[].accelRpmPerS",
      "etch.targetFilm",
      "photolitho.exposedLayers",
      "cmp.stages[].roughnessRaNm",
      "custom.quantities",
    ]);
  });
});

/** The variants a stage card is read against, so a deposition's two arms are both swept for what may be blank. */
const VARIANTS_FOR_NEED: readonly (string | null)[] = [null, "ebeam", "sputter"];

describe("the rail reads through the defaulting layer", () => {
  /**
   * D275. `maskType` drops an unlisted or absent value to `undefined` on
   * purpose, because `MASK_TYPE_DEFAULT` is meant to live in one place. A
   * reader that skips `defaultedParams` therefore prints a gap where the step
   * form prints the answer, and the rail was that reader.
   *
   * WHAT THIS PINS, EXACTLY: that the defaulting layer is load-bearing for this
   * summary. Measured on all three shapes below, raw gives "" and defaulted
   * gives 레지스트, so a change making `defaultedParams` a no-op for `maskType`
   * fails here.
   *
   * WHAT IT DOES NOT PIN: FlowEditor's own call. `railSummary` is private to a
   * client component, so reverting it to raw params leaves this green. The
   * wiring is held by nothing but the comment at that call site, and closing
   * that would take a render test over FlowEditor rather than a wider
   * assertion here. Said out loud because a reader would otherwise assume this
   * guards the rail.
   */
  it("names the default mask type that raw params leave out", () => {
    const say = (key: DictKey) => translate(key, "ko");
    const unresolved = () => "";
    for (const raw of [{}, { etchTimeS: 60 }, { maskType: "nonsense", etchTimeS: 60 }]) {
      expect(summarize("etch", raw, say, unresolved)).toBe("");
      expect(summarize("etch", defaultedParams("etch", raw), say, unresolved)).toBe(
        translate("betaFlowMaskTypeResist", "ko"),
      );
    }
  });
});

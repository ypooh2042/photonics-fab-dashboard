import type { Choice } from "./choice";
import { listedIdOf, readStoredChoice } from "./choice";
import {
  defaultedParams,
  fieldsOf,
  offersCatalog,
  offersParam,
  stageFieldsOf,
  EXPOSURE_GROUP_FIELDS,
  type FieldNeed,
  type StepBox,
} from "./flow-fields";
import { MIN_ALIGN_MARKS, alignMarksOf } from "./exposure-alignment";
import { holdsValue } from "./recipe-ownership";
import type { ParamLocks } from "./step-locks";
import {
  COATING_THICKNESS_KEY,
  RECIPE_STAGES_KEY,
  catalogLabelFor,
  pickedCatalogsOf,
  recipeChoiceCatalogOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogDetails,
  type CatalogKey,
  type StepType,
} from "./step-registry";
import type { DictKey } from "../i18n";

/**
 * Which of a step's three surfaces a box the flow still owes sits on.
 *
 * THE INDEX IS WHAT MAKES A COUNT READABLE, which is the whole reason this is a
 * union rather than a bare tag. A clean holds up to eight stages and a step
 * owing `durationMin` tells a designer to open the card; a step owing
 * `durationMin` in stage 3 tells them where to look. The step's own boxes carry
 * no index because there is one of each.
 *
 * The same three populations `RecordedField` names in flow-fields.ts, from the
 * other end: that type says which boxes have a verdict, and this says where the
 * ones still owed are drawn.
 */
export type OwedPlace =
  | { readonly kind: "step" }
  | { readonly kind: "stage"; readonly at: number }
  | { readonly kind: "exposure"; readonly at: number };

/**
 * One box this step is still asking somebody for.
 *
 * A BOX SOME CARD CERTAINLY DRAWS AND NOBODY HAS FILLED, which is the whole
 * definition and the word that carries D322 is `certainly`. A stage card's box
 * set is a function of what the stage is made of, so a reader that cannot
 * resolve one of a stage's materials cannot say whether that stage draws the
 * box at all. 주인의 말: a box no card draws cannot be a box somebody failed to
 * fill. `stageMaterialRead` is where the three answers to "what is this stage
 * made of" are told apart.
 *
 * `need` CANNOT BE `optional` AND THE TYPE IS WHAT SAYS SO. An optional box is
 * never owed, so an `OwedBox` carrying that value would be a record claiming a
 * debt its own field denies. The two values that are left are the two counts
 * `.claude/run/u156-required-fields.md` §6.1 measured over the live rows, which
 * is what lets a reader filter this list to the conservative half without a
 * second call.
 *
 * `label` AND NOT A SENTENCE, because this module knows no language. It is the
 * same `DictKey` the form's own box carries, so a badge naming what is missing
 * names it the way the control the designer is about to open does.
 *
 * `key` is a plain string for the reason `FieldBase.key` is one: it is a
 * parameter key, a stage field's key or a catalog key depending on where the box
 * is drawn, and the intersection of those names across eleven step types is
 * empty.
 */
export interface OwedBox {
  readonly key: string;
  readonly label: DictKey;
  readonly need: Exclude<FieldNeed, "optional">;
  readonly place: OwedPlace;
}

/**
 * What one step has to be read against to know what it still owes.
 *
 * `locks` ARRIVES RATHER THAN BEING DERIVED, because `stepLocks` needs the
 * booking, the commission and the film's own entry and this module needs none of
 * them. Keeping it an argument is what lets one judge answer for the pane, for
 * a rail drawing nineteen rows off one query, and for a test that hands it a
 * record by hand.
 */
export interface StepDebtFacts {
  readonly stepType: StepType;
  /** `planned_params` as stored, before any default this surface writes over silence. */
  readonly params: Readonly<Record<string, unknown>>;
  /** `planned_materials`, which answers the boxes this step picks once. A stage's own material is inside `params` instead. */
  readonly materials: Readonly<Record<string, Choice | undefined>>;
  /** What `stepLocks` answered for this step. Membership is the whole of what is read, which is why an undecided lock counts. */
  readonly locks: ParamLocks;
  /**
   * What the lab published about each catalog entry a stage of this step may
   * name, keyed by the entry's own id.
   *
   * REQUIRED AND NOT DEFAULTED, AND THE LIVE ROWS ARE WHY. One stage card's
   * boxes turn on what the stage is made of: 기타 보호제는 별도로 목표 두께가
   * 없고, 실제 패턴이 현상되지 않으므로, so a coat of a protectant draws five
   * boxes and a coat of a resist draws six. Measured over the live rows, two of
   * the four coating steps have a protectant second stage, so a caller that
   * handed over an empty map would be a caller that can read nothing about
   * either stage, and `stageMaterialRead` below then owes neither of them a
   * target thickness ANY card draws. A required member is what stops the next
   * caller taking that silently, which is the argument `ChoiceNamer` makes for
   * having no default of its own.
   *
   * Keyed by option id rather than by catalog key, because an id is what a
   * stage's own choice carries and resolving it is the whole of what this is
   * for.
   *
   * THE TWO CALLERS FILL IT FROM OPPOSITE ENDS AND BOTH ARE RIGHT. The
   * held-back booking page builds it off `namedMaterials`, so it holds exactly
   * the ids these steps name and nothing else; it is keyed on one booking and
   * has no reason to read the whole catalog. The flow editor's rail builds it
   * off the offered rows of every catalog AND the rows this flow names, because
   * a designer may name any entry in any of them, the rail asks about every row
   * of the flow at once, and a row the lab has since withdrawn is in the flow
   * and not in the offers.
   *
   * THE STAGE CARD IS HANDED THE SAME MAP, through `readStageMaterials` below
   * rather than through this interface, and that is D324. The card decides a
   * stage's boxes off what the stage is made of, so a card resolving that
   * question against a different source than the judge is two answers to one
   * question by construction. The flow editor passes the map it built here
   * straight down to the card, and the admin catalog's section builds the same
   * pair of sources for a card that has no judge beside it, which is D341.
   *
   * SO AN ABSENT ID MEANS ONE THING AND ARRIVES FOR ONE REASON, which is D322
   * and what this paragraph twice got wrong. It used to say the rail's absent
   * ids include an entry the lab has withdrawn, which stopped being true the
   * moment the flow editor started handing over the rows its flow names: every
   * caller now resolves what its own record names, withdrawn rows included, so
   * an absent id names no catalog row at all, which a JSON column cannot
   * refuse. THIS READER THEREFORE CANNOT SAY WHAT THAT ENTRY IS, so it cannot
   * say what the stage's card draws, and `stageMaterialRead` reads it as
   * unreadable rather than as unclassified. Reading it as unclassified is what
   * made the rail owe a withdrawn protectant stage a target thickness while the
   * holding page, reading the same flow off the same judge, owed nothing.
   */
  readonly detailsByOption: ReadonlyMap<number, CatalogDetails>;
}

/**
 * Every box this step is still asking for, in the order the form draws them.
 *
 * ONE JUDGE, WHICH IS WHAT THIS SURFACE DID NOT HAVE. `/steps/<type>`
 * published a required list read off the schemas and the editing form read none
 * of it, so the site answered "what is still empty" twice and in two voices: the
 * schema calls an etch's mask type optional and the owner's own sentence makes
 * it the first thing a designer answers, and 하드 베이크 온도 is a figure nothing
 * refuses and nobody can run the step without. `FieldNeed` is now the one place
 * that verdict is written and this is the one function that applies it.
 *
 * IT HOLDS NO TABLE OF ITS OWN AND THAT IS THE DESIGN. Five declarations already
 * exist and this reads them: `need` on the field, `shuttable` and `stepLocks`
 * for the boxes that are not the designer's, `GATED_BY` and `STAGE_CARDS`
 * through `offersParam`/`offersCatalog`/`stageFieldsOf` for the boxes a step is
 * not currently asking, `defaultsTo` through `defaultedParams` for the ones
 * silence already answers, and `COATING_THICKNESS_KEY` through
 * `turnsOnTheMaterial` for the one box whose presence a stage's own material
 * decides. A table here would be a second place for each of those to be wrong.
 *
 * DEFAULTS ARE APPLIED FIRST AND THE GATES ARE THEN READ OFF THE DEFAULTED BAG,
 * which is the order the form and the save already work in. Measured on the live
 * rows: one of the three stored etch steps says nothing about its mask type, and
 * `maskTypeOf` reads that row as 레지스트, so the resist arm's boxes are the ones
 * that row owes. Reading the gates off the stored bag instead would show it
 * neither arm and report a silent etch as complete.
 *
 * A LOCKED BOX IS NEVER OWED, WHETHER OR NOT ITS DECIDER HAS DECIDED.
 * Membership in `ParamLocks` is the test and the figure beside it is not read,
 * because `null` there means the box is shut and the lab has not settled on a
 * number yet: a commissioned chip's prep step is shut from the moment the
 * designer says the facility runs their e-beam, and the empty box is the
 * facility's to fill. Measured by that investigation: a rule that skips this
 * reports three live steps and five boxes nobody could ever fill.
 *
 * THE RECIPE BOX ITSELF IS NOT ONE OF THESE AND `recipeAnswerOf` IS WHY. 선택
 * 안 함 on a recipe box is not a figure anybody types; it is the state of the
 * boxes that recipe would have filled, which `recipe-ownership.ts` derives
 * rather than stores. So a cleaning step with no stages owes its stage list once
 * rather than owing both the list and the box that would have filled it, and an
 * e-beam missing only its develop time stays at that box's own weight instead of
 * being promoted to 필수 by the recipe box's. step-debt.test.ts holds the two
 * readers against each other over every step type.
 */
export function owedBoxesOf(facts: StepDebtFacts): readonly OwedBox[] {
  const { stepType, materials, locks } = facts;
  const params = defaultedParams(stepType, facts.params);
  return [
    ...ownBoxes(stepType, params, locks),
    ...catalogBoxes(stepType, params, materials),
    ...stageBoxes(stepType, params, facts.detailsByOption),
    ...exposureBoxes(stepType, params),
  ];
}

/** The boxes on the step's own form, which are the only ones a lock can shut and the only ones a gate names by key. */
function ownBoxes(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  locks: ParamLocks,
): readonly OwedBox[] {
  const shut = new Set<string>(Object.keys(locks));
  return fieldsOf(stepType).flatMap((field) =>
    field.need !== "optional" &&
    !shut.has(field.key) &&
    offersParam(stepType, field.key, params) &&
    !answered(field, params[field.key])
      ? [{ key: field.key, label: field.label, need: field.need, place: STEP_PLACE }]
      : [],
  );
}

/**
 * Whether one box on the step's own form holds its answer. An aligned
 * exposure's marks are answered by two filled marks, any two of the four, and
 * every other box by holding anything at all.
 */
function answered(field: StepBox, value: unknown): boolean {
  return field.kind === "alignMarks"
    ? Object.keys(alignMarksOf(value)).length >= MIN_ALIGN_MARKS
    : holdsValue(value);
}

const STEP_PLACE: OwedPlace = { kind: "step" };

/**
 * The material boxes the step answers once.
 *
 * EVERY ONE OF THEM IS `required` AND IT IS DERIVED RATHER THAN DECLARED, which
 * is the one verdict `FieldNeed` cannot hold: a catalog box is not a
 * `RenderField` at all, it is a `CatalogKey` in the registry's own `catalogs`
 * list, so there is no field to put `need` on. The derivation is that a step
 * names a catalog because it is made of what that catalog holds, and the
 * investigation's §2 marks all ten of them 필수 or gated with no third answer.
 * step-debt.test.ts names the ten per step type, so an eleventh catalog that is
 * genuinely optional fails that test rather than quietly becoming required here.
 *
 * The recipe box is the one exclusion and `owedBoxesOf` above says why.
 */
function catalogBoxes(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  materials: Readonly<Record<string, Choice | undefined>>,
): readonly OwedBox[] {
  const recipeBox = recipeChoiceCatalogOf(stepType);
  return pickedCatalogsOf(stepType).flatMap((catalogKey) =>
    catalogKey !== recipeBox &&
    offersCatalog(stepType, catalogKey, params) &&
    materials[catalogKey] === undefined
      ? [catalogOwed(stepType, catalogKey, STEP_PLACE)]
      : [],
  );
}

/**
 * What this reader could learn about one of a stage's materials.
 *
 * THREE ANSWERS AND NOT TWO, WHICH IS D322. The judge used to hold a bag of
 * details and read a key's absence as one thing, so "nobody has picked
 * anything" and "the designer picked an entry I cannot resolve" came out the
 * same. The second is the one that cost a false count. An unresolved material
 * draws the full box set, which is right for a card offering a box somebody may
 * still fill and wrong for a count claiming somebody failed to fill one.
 *
 * `read` CARRIES THE EMPTY BAG FOR A NAME NOBODY PUBLISHED, which is the one
 * arm worth reading twice. A typed material is an answer, and the lab has
 * classified nothing about it, so the card draws the full set and
 * `resistClassOf` says why an unclassified entry is read as a resist. That is
 * knowing what the stage is made of, not failing to.
 *
 * THE CARD READS THESE THREE AND ACTS ON TWO, which is D324 and is deliberate.
 * `RecipeStagesField` takes `unreadable` and `unanswered` as one case and draws
 * the full set for both, because a card offers a box and a judge accuses
 * somebody of not filling one: "I cannot tell what this is" is a reason to
 * offer and never a reason to accuse. What the two must not differ on is the
 * READING, which is why there is one of it below rather than one per screen.
 */
export type StageMaterialRead =
  | { readonly kind: "unanswered" }
  | { readonly kind: "read"; readonly details: CatalogDetails }
  | { readonly kind: "unreadable" };

const UNANSWERED: StageMaterialRead = { kind: "unanswered" };
const UNREADABLE: StageMaterialRead = { kind: "unreadable" };
const UNCLASSIFIED: StageMaterialRead = { kind: "read", details: {} };

function stageMaterialRead(
  stored: unknown,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): StageMaterialRead {
  const choice = readStoredChoice(stored);
  if (choice === null) return UNANSWERED;
  const id = listedIdOf(choice);
  if (id === undefined) return UNCLASSIFIED;
  const details = detailsByOption.get(id);
  return details === undefined ? UNREADABLE : { kind: "read", details };
}

/** One stage's materials read twice over: once per catalog it names, and once as the bag the field table takes. */
export interface StageMaterialsRead {
  readonly answers: readonly (readonly [CatalogKey, StageMaterialRead])[];
  readonly details: Readonly<Record<string, CatalogDetails>>;
}

/**
 * What one stage is made of, as far as whoever holds this map can tell.
 *
 * ONE READER FOR THE CARD AND THE JUDGE, WHICH IS THE WHOLE OF D324. The two
 * asked the same question in two places off two sources: the judge resolved an
 * id against a map the page built out of the offered rows AND the rows the flow
 * names, and the card resolved it against the offered lists alone. So a stage
 * naming a 기타 보호제 the lab had withdrawn read as a protectant to the judge
 * and as an unclassified entry to the card, and the card drew a 목표 두께 that
 * nothing owed. Measured on the real page before the fix: the dialog over such a
 * stage held seven controls where the same dialog over a stage naming a LISTED
 * protectant held six, and the rail owed that step nothing in both cases.
 *
 * THE SAME COUNT CAME BACK ON THE ADMIN CATALOG, WHICH IS D341, because having
 * one reader is not the same as every caller giving it a source that can answer.
 * That page passed the offered lists alone, so the recipe tab's stage dialog over
 * a recipe naming a withdrawn protectant read 7 against 6 for a listed one and 6
 * on the chip page over that identical entry. One reader with two sources is two
 * answers however few readers there are.
 *
 * SO THE SOURCE IS A PARAMETER AND THE RULE IS NOT. Which rows a surface can
 * resolve is that surface's own business, and the three callers legitimately
 * differ in how they fill it: the holding page hands over exactly what its one
 * booking names, the chip page the offered rows plus every entry its flow
 * names, the admin catalog the offered rows plus every entry its recipes name.
 * Each reads its own withdrawn rows, which D341 is what made true of the third.
 * What may not differ is what an id in the map, an id absent from it, and no
 * answer at all each mean, and that is here.
 *
 * `details` IS THE SAME BAG `StageCard.stageFields` TAKES, so the card hands
 * this straight to the field table and the judge reads the field table against
 * the identical bag. `answers` is what the judge needs beyond it: which
 * catalogs nobody has answered, and whether any answer was unresolvable.
 */
export function readStageMaterials(
  stepType: StepType,
  stage: Readonly<Record<string, unknown>>,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): StageMaterialsRead {
  const answers = stageMaterialsOf(stepType).map(
    (catalogKey) => [catalogKey, stageMaterialRead(stage[catalogKey], detailsByOption)] as const,
  );
  return {
    answers,
    details: Object.fromEntries(
      answers.flatMap(([catalogKey, answer]) =>
        answer.kind === "read" ? [[catalogKey, answer.details] as const] : [],
      ),
    ),
  };
}

/**
 * Whether this stage box is one the card draws only for some materials.
 *
 * ONE KEY, AND IT IS READ OFF step-registry.ts RATHER THAN LISTED HERE, which
 * is `owedBoxesOf`'s rule about holding no table of its own. That declaration
 * is named for exactly this fact, as the one box a coating stage draws only for
 * a resist. flow-fields.ts builds `PROTECTANT_STAGE_FIELDS` by filtering on the
 * same constant, so the judge and the field table are reading one declaration
 * rather than agreeing twice.
 *
 * step-debt.test.ts holds it against the field table over every step type and
 * variant, so a second box that turns on what a stage is made of fails that
 * test rather than quietly going uncounted here.
 */
function turnsOnTheMaterial(fieldKey: string): boolean {
  return fieldKey === COATING_THICKNESS_KEY;
}

/**
 * The boxes inside each stage of the step's recipe, with the stage they are in.
 *
 * THE STAGE'S MATERIAL IS READ WITH `readStoredChoice`, so an answer no reader
 * can use counts as nobody having answered. That is the same reading the chip
 * page and the write guard take, and the registry's own stage walk drops such a
 * stage outright; a judge that accepted it would call a stage complete that no
 * page can print.
 *
 * A STAGE HOLDING A MATERIAL THIS READER CANNOT RESOLVE IS OWED NO BOX THAT
 * TURNS ON IT, which is D322's fix and is applied here rather than subtracted
 * from the answer, because this is where the judge decides what to ask about.
 * The stage keeps every box the card draws whatever it is made of, so a
 * withdrawn cleaning solution still owes its stage's temperature and time and
 * only the one box whose presence the material decides goes unasked.
 *
 * THE WITHDRAWN ROW IS NOT THIS MODULE'S TO GUESS AT AND BOTH CALLERS NOW HAND
 * IT OVER. This paragraph used to record a cost: a stage naming a withdrawn
 * RESIST stopped being owed its target thickness on the rail while the holding
 * page still owed it, so the two screens disagreed on a case they used to agree
 * on. That was the rail guessing at a row it could have been given, and the chip
 * page now builds `detailsByOption` out of the offered rows AND the rows the
 * flow names. `unreadable` is left for the one case it is honest about, which
 * is an id naming no catalog row at all, and under-counting is still the
 * direction a count of what somebody failed to fill has to take.
 *
 * THE BOXES ARE ASKED PER STAGE AND NOT PER STEP, which is what the coat forced.
 * `stageFieldsOf` takes what the stage is made of, and the one card that reads
 * it withholds the target thickness from a 기타 보호제 stage. Asking the card
 * once for the step would be asking it about whichever stage happened to be
 * first: measured over the live rows, two of the four coating steps coat a
 * resist and then a protectant, so a per-step answer owes a thickness on the
 * second stage of both.
 *
 * The variant stays per step, because it is a fact about the recipe rather than
 * about the stage, which is what `StageCard.stageFields` says about its two
 * arguments.
 */
function stageBoxes(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): readonly OwedBox[] {
  const stages = params[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return [];
  const variant = stageVariantOf(stepType, params);
  return stages.flatMap((raw, at) => {
    const stage = (raw ?? {}) as Readonly<Record<string, unknown>>;
    const place: OwedPlace = { kind: "stage", at };
    const { answers, details } = readStageMaterials(stepType, stage, detailsByOption);
    const unreadable = answers.some(([, answer]) => answer.kind === "unreadable");
    return [
      ...answers.flatMap(([catalogKey, answer]) =>
        answer.kind === "unanswered" ? [catalogOwed(stepType, catalogKey, place)] : [],
      ),
      ...stageFieldsOf(stepType, variant, details).flatMap((field) =>
        field.need !== "optional" &&
        !holdsValue(stage[field.key]) &&
        !(unreadable && turnsOnTheMaterial(field.key))
          ? [{ key: field.key, label: field.label, need: field.need, place }]
          : [],
      ),
    ];
  });
}

/**
 * The boxes inside each exposure group, which is one dose each.
 *
 * The group list is found by the kind of box that draws it rather than by its
 * name, so a second step type that records exposure groups arrives with the
 * question already asked. `EXPOSURE_GROUP_FIELDS` carries the verdict, and its
 * `required` is a booking's refusal rather than a form's: a group whose dose
 * cannot be read is dropped on the way in and the window is priced off what is
 * left.
 *
 * NO `optional` FILTER HERE AND TSC IS THE REASON. That table is declared
 * `as const`, so its one box's `need` is the literal `required` and a filter on
 * it is dead code tsc names. An `optional` box added there would instead fail on
 * the `OwedBox` below, whose `need` cannot hold that value, which is the gate the
 * runtime check was standing in for.
 */
function exposureBoxes(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): readonly OwedBox[] {
  const field = fieldsOf(stepType).find((one) => one.kind === "exposureGroups");
  if (field === undefined) return [];
  const groups = params[field.key];
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((raw, at) => {
    const group = (raw ?? {}) as Readonly<Record<string, unknown>>;
    return EXPOSURE_GROUP_FIELDS.flatMap((box) =>
      holdsValue(group[box.key])
        ? []
        : [{ key: box.key, label: box.label, need: box.need, place: { kind: "exposure", at } }],
    );
  });
}

/**
 * One owed box as a person reads it: the box's own caption, and the stage or
 * the dose it is in.
 *
 * ONE SENTENCE FOR BOTH SCREENS, WHICH IS D323'S HALF OF THIS. The operator's
 * holding page named these boxes and the designer's flow editor printed only
 * how many there were, so the designer had to open every step to find out which
 * box a count of three meant. Both surfaces say it now, and a name a manager
 * reads off the holding page has to be the same name the designer reads in the
 * pane, or the phone call between them is about two different boxes.
 *
 * THE DICTIONARY ARRIVES RATHER THAN BEING IMPORTED, which is the same boundary
 * `OwedBox.label` keeps by being a `DictKey`. This module still knows no
 * language; it knows the grammar, which is a fact about the boxes and not about
 * Korean.
 *
 * The step's own boxes get no suffix, because there is one of each and the
 * caption is already the whole address. The other two are numbered the way
 * `describeLines` and `ExposuresField` number them, `단계 2` and `도즈 1`, so a
 * person reading this line and a designer reading the card are told the same
 * stage by the same name.
 */
export function owedSays(box: OwedBox, t: (key: DictKey) => string): string {
  return `${t(box.label)}${placeSays(box.place, t)}`;
}

function placeSays(place: OwedPlace, t: (key: DictKey) => string): string {
  if (place.kind === "step") return "";
  const word = place.kind === "stage" ? "betaFlowStageNumber" : "betaFlowExposureWord";
  return ` (${t(word)} ${place.at + 1})`;
}

function catalogOwed(stepType: StepType, catalogKey: CatalogKey, place: OwedPlace): OwedBox {
  return {
    key: catalogKey,
    label: catalogLabelFor(stepType, catalogKey),
    need: "required",
    place,
  };
}

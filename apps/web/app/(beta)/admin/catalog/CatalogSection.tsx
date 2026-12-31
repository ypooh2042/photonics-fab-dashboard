"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  describeDetails,
  detailFieldsOf,
  gasFlowsIncomplete,
  gasFlowsOf,
  nameCatalogChoice,
  detailsHintOf,
  needsResistClassNotice,
  needsHardBakeNotice,
  needsResistExposureNotice,
  needsSiConversionNotice,
  recipeStagesIncomplete,
  recipeStagesOf,
  resistSelectivitiesOf,
  resistsForExposure,
  selectivityProblemOf,
  type GasFlow,
  type ResistSelectivity,
} from "@/lib/beta/catalog-details";
import { hasBlankTypedChoice, readDraftChoice, type Choice } from "@/lib/beta/choice";
import type { DeleteOutcome } from "@/lib/beta/catalog-lifecycle";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import {
  NESTED_RECORD,
  RECORD,
  RECORD_CONTROLS,
  RECORD_FACTS,
  RECORD_LIST,
  RECORD_NAME,
} from "@/lib/beta/record-shape";
import { deleteBeta, patchBeta, postBeta, postBetaForm, type PostFailure } from "@/lib/beta/client";
import { narrowedOutNote, type RenderField } from "@/lib/beta/flow-fields";
import { retiredMaterialLabel, type MaterialView } from "@/lib/beta/material-view";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import type { ManagedOption } from "@/lib/beta/step-catalog";
import type { DictKey } from "@/lib/i18n";
import {
  CATALOG_LABELS,
  RECIPE_STAGES_KEY,
  STEP_REGISTRY,
  type CatalogDetails,
  exposureOfStep,
  labelFor,
  needsSpinCurveNotice,
  offersTypedChoice,
  readSpinCurveText,
  stageMaterialsOf,
  stageVariantOf,
  stepTypeOfRecipeChoice,
  type ResistExposure,
  stepTypeOfRecipe,
  stepTypesUsing,
  writeSpinCurveText,
  type CatalogKey,
  type CatalogOption,
  type CatalogOptionId,
} from "@/lib/beta/step-registry";
import AddButton from "../../AddButton";
import CancelButton from "../../CancelButton";
import ChoiceField from "../../ChoiceField";
import DeleteButton from "../../DeleteButton";
import FieldBoxes, { withParam } from "../../FieldBoxes";
import RecipeStagesField, { type RecipeStage, type StageOption } from "../../RecipeStagesField";
import RenameButton from "../../RenameButton";
import SaveButton from "../../SaveButton";
import { PlusIcon } from "../../glyphs";
import GasFlowsField from "./GasFlowsField";
import ResistSelectivitiesField from "./ResistSelectivitiesField";
import SpinCurveLinks from "./SpinCurveLinks";

/**
 * One catalog: its name, what it is used by, the box the manager types a new
 * entry into, and the two controls each entry offers.
 *
 * The heading is this component's rather than the page's, because adding is the
 * section's action and the only place that reads as the section's action is
 * beside its name. Below the entries it was at the same indent as another
 * entry's control and read as one more row of the list.
 *
 * Both halves live in one component because both end in router.refresh() over
 * the same list, and splitting them would leave two components refreshing each
 * other's data.
 *
 * The form sits behind a button, matching the way a status command on the
 * accounts page reveals the line it needs typed. Eight catalogs with their
 * forms always open is a wall of boxes, and this page is read far more often
 * than it is written to.
 *
 * WHAT EACH ENTRY OFFERS IS A RENAME AND A DELETE. It used to be a 제공 중단
 * that hid the row and a 다시 제공 that brought it back, which made the manager
 * drive a two-state machine by hand and left a second list under the first.
 * Deleting hides the row for the same reason and says so in the word the owner
 * actually wanted; coming back is registering the name again, which this same
 * 추가 form does. lib/beta/catalog-lifecycle.ts owns both rules.
 *
 * Every button carries the catalog and the entry in its accessible name,
 * because eight catalogs and their entries otherwise offer the same few labels
 * over and over, and one chemical can sit in two catalogs. A reader hearing
 * "Delete" eight times learns nothing, and two controls answering to one name
 * is a page nothing can drive. The pen, the + and the can carry no text at
 * all, so for those three the accessible name is the only name there is.
 *
 * Only a resist offers the spin curve box, because only a resist can carry one.
 * The schema and the column both refuse a curve elsewhere, so this is the
 * affordance rather than the check.
 *
 * EVERYTHING AN ENTRY CARRIES IS BEHIND THE PEN, which is the owner's: 짝이
 * 되는 레지스트 선택하는것도 그 펜 모양 수정 눌러서 편집하는 형태야 보기
 * 편할듯, and the same sentence again for 스핀커브 업로드. A developer's row
 * used to carry a checkbox per resist, open, and a resist's row a second button
 * for its picture, so a list of eight resists was eight buttons and a list of
 * eight developers a grid of forty boxes. The row is a name, its facts and two
 * glyphs now, and the pen is the one door to everything else.
 *
 * SO THE PEN IS A DRAFT AND 취소 PUTS EVERYTHING BACK. Each tick used to write
 * on its own, which made sense on a card with no save under it and would be a
 * lie inside one: a 취소 that leaves the ticks written is a 취소 that undoes
 * half of what the reader is looking at. The ticks, the curve and the picture
 * are all held here until 저장, and step-catalog.ts lands them in one
 * transaction.
 */

/**
 * Which exposure a recipe in this catalog is written for, or null.
 *
 * It is what narrows the recipe's own resist box, and the rule belongs to the
 * step rather than to the catalog: 전자빔 레지스트로 설정된 레지스트들만 전자빔
 * 공정에 뜨도록 함. A recipe naming a resist its exposure does not write in is a
 * recipe no step of that kind could be run with, so the manager's box offers
 * what the designer's box offers.
 *
 * ASKED OF ALL SIX RECIPE BOXES AND NOT OF THE TWO EXPOSURES. It used to read
 * `stepTypeOfLithoRecipe`, which answered for the two exposure recipes alone,
 * and today that is the same answer because only those two draw a resist box at
 * the top level of their details. The day a coating recipe grows one it would
 * not be, and the box would quietly stop being narrowed rather than be narrowed
 * by a rule somebody chose. Widening it costs nothing because the narrowing is
 * by exposure and not by step: `exposureOfStep` answers null for every step
 * that exposes nothing, and `resistsForExposure` reads that as the class alone,
 * which is exactly what a catalog outside the six already got.
 */
function exposureOfRecipeCatalog(catalogKey: CatalogKey): ResistExposure | null {
  const owner = stepTypeOfRecipeChoice(catalogKey);
  return owner === null ? null : exposureOfStep(owner);
}

/**
 * A problem found in the browser, which never reaches the server and so has no
 * error code of its own.
 *
 * Both are things the server would refuse anyway, read here because the server
 * can only answer that the values are wrong and this page knows which box is at
 * fault. Sending anyway cost a round trip and painted two notices for one
 * cause: the specific one and the generic one under it.
 *
 * IT IS A REFUSAL AND IT STAYS RED, WHICH IS WHERE D304 WAS WRONG ABOUT THIS
 * FILE. That row read these two sites as the same defect as the list controls'
 * and asked for all three to be graded in one wave. They are not the same
 * shape. `problem` is state the submit handler sets and `clearMessages` wipes,
 * so a notice here exists only because the manager pressed 저장 or 추가 and the
 * handler stopped before sending: the reader asked for a verdict and the answer
 * is no, which is the refusal colour whatever the sentence says. The five list
 * controls draw their notices from the form's own value with nobody having
 * asked anything, and `lib/beta/list-notice.ts` holds that rule.
 *
 * So the pair that reaches a reader twice is `selectivitiesCard`'s own notice,
 * which now opens amber the moment + makes a row, and this one, which turns red
 * only once they try to save it.
 */
type LocalProblem =
  | "spin_curve_unreadable"
  | "gas_unnamed"
  | "selectivity_unnamed"
  | "selectivity_repeated"
  | "stage_unnamed"
  /** 기타 chosen in one of a recipe's own vocabulary boxes with nothing typed into it, which `choiceSchema` refuses. */
  | "choice_unnamed";

/** Each one's sentence, so the two forms that can hit one render it from one place. */
const problemKeys: Readonly<Record<LocalProblem, DictKey>> = {
  spin_curve_unreadable: "betaCatalogSpinCurveUnreadable",
  gas_unnamed: "betaCatalogGasUnnamed",
  selectivity_unnamed: "betaCatalogSelectivityUnnamed",
  selectivity_repeated: "betaCatalogSelectivityRepeated",
  stage_unnamed: "betaRecipeStageIncomplete",
  /* The sentence a selectivity row's own blank resist already has, because it is
     the same mistake in the same kind of box: 기타 chosen and nothing typed. */
  choice_unnamed: "betaCatalogSelectivityUnnamed",
};

/**
 * The selectivity list's own problem, as this section's own kind of problem, or
 * null.
 *
 * One translation between the two tables rather than the list's names leaking
 * into the section's union, so the list control's reasons stay the list
 * control's and this section keeps naming every problem it can hit with a
 * `<thing>_<fault>` key.
 */
function selectivityProblemFor(details: Readonly<Record<string, unknown>>): LocalProblem | null {
  const problem = selectivityProblemOf(resistSelectivitiesOf(details.selectivities));
  if (problem === null) return null;
  return problem === "unnamed" ? "selectivity_unnamed" : "selectivity_repeated";
}

/**
 * Whether one of this catalog's own vocabulary boxes holds 기타 with nothing
 * typed into it.
 *
 * Read here rather than left to the route, which is what every entry in
 * `LocalProblem` is for: `choiceSchema`'s typed arm refuses an empty string, so
 * the server can only answer that the values are wrong, and this page knows
 * which box is at fault. `selectivityProblemOf` says the same thing for the
 * blank resist inside a selectivity row, which is the same mistake one list
 * deeper.
 *
 * Driven off the field table rather than naming the two keys, so a later recipe
 * kind that publishes a material is covered with nothing added here.
 *
 * IT READS THE DRAFT'S OWN VALUE AND NOT `readStoredChoice`, which is the whole
 * reason this reader exists rather than reusing the box's. That one answers null
 * for blank-trimmed text, so routing through it would make the state this is
 * looking for unobservable: a blank 기타 is exactly the value a form may hold
 * and a row may not, and `hasBlankTypedChoice` is what names it.
 */
function choiceProblemFor(
  fields: readonly RenderField[],
  details: Readonly<Record<string, unknown>>,
): LocalProblem | null {
  const held = fields.flatMap((field) => {
    if (field.kind !== "choice") return [];
    const value = details[field.key] as Choice | undefined;
    return value?.kind === "typed" || value?.kind === "listed" ? [value] : [];
  });
  return hasBlankTypedChoice(held) ? "choice_unnamed" : null;
}

/**
 * One entry open for editing, as typed so far.
 *
 * Every member is a value the pen shows, so the whole of what is on screen is
 * in one place and saving is one read of it. The three that are not a box on
 * every catalog are empty rather than absent for the reason withParam drops an
 * undefined: a second spelling of "this catalog has none" is a second thing for
 * the save to get wrong.
 */
interface Draft {
  /**
   * The entry as it stood when the pen opened, and every request this form
   * makes sends THIS one's version. Reading the version off the row instead
   * would hand a refused form the other person's state on the next refresh, and
   * its second 저장 would then write over what the refusal protected. Closing
   * the pen and opening it again is the only way to a newer one.
   */
  readonly opened: ManagedOption;
  readonly label: string;
  readonly labelEn: string;
  readonly details: Readonly<Record<string, unknown>>;
  /** Which resists this develops. Empty for every catalog but a developer. */
  readonly resistIds: readonly CatalogOptionId[];
  /** The measured curve as text, read back with readSpinCurveText on save. Empty for every catalog but a resist. */
  readonly spinCurveText: string;
  /**
   * The picture waiting to replace the stored one.
   *
   * The file itself and not its name, because the save is what sends it. A file
   * box is the one control whose value cannot be put back after a refresh, so
   * holding the name would mean holding a promise this form could not keep.
   */
  readonly image: File | null;
}

/**
 * What the last command did, as the one thing the section says out loud.
 *
 * One value rather than a flag per outcome, because the three are mutually
 * exclusive and a second boolean beside the first is how a page comes to claim
 * two of them at once.
 */
type Message =
  | { readonly kind: "revived" }
  /** The entry saved and its picture did not, which is the one way this form's save lands on half of what it held. */
  | { readonly kind: "imageRefused"; readonly reason: DictKey }
  /**
   * The same half save, refused because somebody else changed the entry in
   * between. Its own sentence and no reason beside it: the server's says that
   * nothing was applied and that the form should be closed, and here the entry
   * is saved and the form already is.
   */
  | { readonly kind: "imageOvertaken" }
  /**
   * `unpaired` is D21 and `stranded` is D194, and one erase can produce both at
   * once on different developers. The two say opposite things, which is why
   * catalog-lifecycle.ts makes the lists disjoint before they reach here.
   * Already in the reader's language.
   */
  | {
      readonly kind: "erased";
      readonly name: string;
      readonly unpaired: readonly string[];
      readonly stranded: readonly string[];
    }
  | {
      readonly kind: "archived";
      readonly name: string;
      readonly referenceCount: number;
      readonly stranded: readonly string[];
    };

/**
 * Why the last command did not happen, and which of the forms sent it. The add
 * form, the pen and an armed delete can be on screen together, and a refusal
 * under a button nobody pressed reads as an answer about that button.
 */
interface Refusal {
  readonly from: "add" | "pen" | "delete";
  readonly key: DictKey;
}

export default function CatalogSection({
  catalogKey,
  options,
  resists,
  masks,
  offered,
  named,
}: {
  catalogKey: CatalogKey;
  options: readonly ManagedOption[];
  /** Every resist on the list, which only the developer section reads: a pairing is stated against the resists a designer can pick today. */
  resists: readonly CatalogOption[];
  /**
   * Every entry a selectivity may be stated against, which only the etch recipe
   * section reads. `maskMaterialsOf` assembles it and says why it is one list
   * over two vocabularies.
   *
   * A SECOND PROP AND NOT A NARROWING OF THE FIRST, because the two lists answer
   * different questions and the sections that read them are different sections.
   * A developer's pairing is stated against the resists a designer can pick
   * today; a selectivity is stated against whatever can be over the chip.
   */
  masks: readonly CatalogOption[];
  /**
   * Every catalog's live entries, which only a recipe section reads.
   *
   * A recipe's stage picks a material out of another catalog, so that one
   * section needs a list its own does not hold. The page passes all of them
   * because which catalogs a stage names is the registry's answer.
   */
  offered: Readonly<Record<string, readonly StageOption[]>>;
  /**
   * The rows a recipe on this page names that the lab no longer offers, which
   * only a recipe section reads.
   *
   * BOTH PLACES A RECIPE NAMES ONE, which is D341 and D347. A stage names a
   * material, and an exposure recipe names its resist and its developer in a
   * top-level box of its own; page.tsx walks the two and hands one list over,
   * and both derivations below look an id up rather than a catalog. So the
   * stage card and `keptFor` read the same rows.
   *
   * SEPARATE FROM `offered` BECAUSE THE TWO ANSWER DIFFERENT QUESTIONS, which
   * is the same line `RecipeStagesField` draws between its own two props.
   * `offered` is what a stage's box may be SET to, and a withdrawn entry may
   * not: putting these in that record would put an archived entry back on the
   * list a manager picks from. This is what the card can READ about what a box
   * already holds, which is both halves of what it needs, the entry's fields so
   * the stage's boxes are the boxes that stage has and its name so the box can
   * show what it holds.
   *
   * Every catalog's withdrawn rows in one list rather than keyed by catalog,
   * because an option id is unique across them and both derivations below look
   * an id up rather than a catalog. page.tsx says why the read is the page's.
   */
  named: readonly StageOption[];
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [labelEn, setLabelEn] = useState("");
  const [spinCurveText, setSpinCurveText] = useState("");
  /** The fields this catalog's entries carry, as typed so far. lib/beta/catalog-details.ts says which they are. */
  const [details, setDetails] = useState<Readonly<Record<string, unknown>>>({});
  const [busy, setBusy] = useState(false);
  /** The entry the pen is open on, or null. One at a time, because a page of open forms is a page nobody reads. */
  const [renaming, setRenaming] = useState<Draft | null>(null);
  /**
   * The entry whose delete is armed and waiting for its second press, or null.
   *
   * One entry rather than a flag per row, so two entries armed at once is not a
   * state this section can hold: arming one disarms the other, and so does
   * starting any other command below. The third state, the write in flight, is
   * `busy` beside this, because every command on this section shares that one.
   *
   * The entry as it stood when the can was pressed, for Draft's reason: the
   * second press answers for what the reader saw at the first.
   */
  const [arming, setArming] = useState<ManagedOption | null>(null);
  /**
   * Whether the list is being read again after a command. The pen and the can
   * wait for it, because a form opened over the old list would carry the version
   * from before the reader's own save and be refused as if somebody else made it.
   */
  const [refreshing, startRefresh] = useTransition();
  // The armed row's can, which never unmounts, so disarming can hand focus back
  // to it. Without this a reader who presses 취소 loses focus to the document
  // and starts tabbing from the top of the page again. One ref and not one per
  // row, because only one row is ever armed.
  const canRef = useRef<HTMLButtonElement>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  // One triple and not one per row, because only one pen is ever open, and the
  // add form and the pen never draw the same box at the same time.
  const imageInputId = useId();
  const imageBoxId = useId();
  const spinCurveId = useId();
  const pairBoxId = useId();
  /**
   * The two name boxes every catalog's form carries, in the add form and in the
   * pen, through the one call.
   *
   * THEY SPELLED `field` BY HAND AND THAT IS WHAT D310 CLOSED. Neither says
   * anything under itself today, so nothing was wrong on screen; what was open
   * is the path. A label that writes its own class is a label the sweep cannot
   * see, so a sentence added under either of these would fold into the box's own
   * name and no gate would look. Suffixed by which form draws it, because the
   * add form and the pen can both be open and two labels answering to one id is
   * a form nothing can drive.
   *
   * `prose`, AND D331 EXPECTED THESE TO SHRINK. These are the boxes an admin
   * types a `step_catalog_options` label into, which is the population
   * field-width.ts's `catalog` member exists because nothing bounds, so the
   * ledger row read the 420px they take as a width nobody chose. Measured with
   * `drive fields` on this form before anything changed, with the cleaning
   * recipe D22 recorded in it: 348px of value in 394px of room at 1440, and
   * **326px of room at 400, where the box clips by 22px** and the pen's clips by
   * 40. These boxes are not oversized. They are the widest typed boxes on the
   * surface and the narrow viewport already cuts them.
   *
   * So the honest member is the widest figure there is, and `catalog` is not it:
   * that member's class sizes a `select` to its options and says nothing about
   * an `input`, so on this box it would resolve to exactly the full column it
   * replaced and claim a decision it had not made. `prose` is 480px, which is
   * past this shell's own 420px cap, so the rendering is unchanged at both
   * widths and the declaration states what the box needs rather than what the
   * form currently allows.
   */
  const nameBox = (form: "add" | "pen", key: "label" | "labelEn") =>
    fieldMarkup({
      base: `${pairBoxId}-${form}-${key}`,
      caption: t(key === "label" ? "betaCatalogFieldLabel" : "betaCatalogFieldLabelEn"),
      width: "prose",
      drawn: {},
    });

  const catalogName = t(CATALOG_LABELS[catalogKey]);
  const users = stepTypesUsing(catalogKey);
  const detailFields = detailFieldsOf(catalogKey);
  /* The one sentence under those boxes, off the table rather than branched on
     here: the form is drawn twice and a ternary per site was the same fact in
     two places. catalog-details.ts says which catalogs have one. */
  const hint = detailsHintOf(catalogKey);
  /**
   * The step type this catalog is the recipe of, or null for the eight that are
   * a vocabulary rather than a sequence.
   *
   * It is what the stage card needs to be drawn at all, and it is also what
   * tells this section to read its stages before submitting. Asked off the
   * registry rather than by naming the catalog, so the three later recipe kinds
   * reach the same card with nothing added here.
   */
  const recipeStepType = stepTypeOfRecipe(catalogKey);
  const stageMaterialKeys = recipeStepType === null ? [] : stageMaterialsOf(recipeStepType);
  /**
   * The boxes on this catalog's form that pick out of another vocabulary, which
   * is the two an exposure recipe has and none anywhere else.
   *
   * Read off the field table rather than branched on the catalog key, so the
   * third recipe kind that publishes a material reaches the same boxes with
   * nothing added here. `FieldBoxes` skips them for the reason that table says:
   * drawing one needs the offered rows, and only this layer has them.
   */
  const choiceFields = detailFields.filter((field) => field.kind === "choice");


  function disarm() {
    setArming(null);
    clearMessages();
    canRef.current?.focus();
  }

  function clearMessages() {
    setRefusal(null);
    setMessage(null);
  }

  /**
   * What an option this entry names is called, in this reader's language.
   *
   * The shared namer and not a copy of it, which `nameCatalogChoice` says why:
   * /steps/<type> builds the same line off the same rows, and this page
   * having its own answer for a listed resist is how the two came to print one
   * row two ways.
   *
   * THE WITHDRAWN ROWS ARE IN THE LOOKUP, AND THIS LINE IS WHERE D341 WAS
   * MEASURED TWICE. The offered lists alone left the row under a recipe's name
   * reading `도포 단계 이름을 찾을 수 없음 3000 rpm` while the stage card two
   * presses behind the pen, once it was handed the same rows, read
   * `PB 보호제 · 지금은 제공 안 함`. One page saying both about one row is the
   * whole shape of this unit, so the listing reads what the card reads.
   *
   * NO RETIREMENT MARK HERE AND THAT IS THE LINE `nameOf` ALREADY DRAWS. A box
   * offering a name it cannot offer has to say so; a listing is a reading of
   * what the entry records, and the retirement is a fact about the catalog
   * rather than about this recipe.
   */
  const nameEntryChoice = nameCatalogChoice([...Object.values(offered).flat(), ...named], lang, t);

  /**
   * What this page can read about an entry a recipe's stage names, keyed by the
   * entry's own id.
   *
   * `offered` IS NOT THE WHOLE ANSWER AND USED TO BE THE WHOLE SOURCE, which is
   * D341. The manager on this page IS editing the catalog, so it looks settled
   * that the live lists are by definition everything they can be shown. They are
   * not: a recipe's stage keeps naming what it named, deleting an entry a recipe
   * names ARCHIVES it rather than erasing it (OPTION_REFERENCE_SOURCES counts
   * `step_catalog_options.details_json`), and that entry is on no offered list
   * afterwards. So the question this resolves, which is what the stage is made
   * of, had an answer this page was not reading.
   *
   * `named` SECOND AND THAT ORDER IS THIS UNIT'S DATA HALF, which is the same
   * arrangement `FlowEditor` makes one page over: the withdrawn rows are
   * resolved in the server component and handed down, and the card then reads
   * what a stage names whether the lab still offers it or not. The two sources
   * cannot carry one id between them, because page.tsx keeps off the offered
   * list what it puts in `named`, so which copy the Map keeps is not a question.
   *
   * THE CARD AND THE JUDGE READ ONE MAP ON EVERY SURFACE NOW. `unreadable` is
   * left for the one case it is honest about, which is an id naming no catalog
   * row at all, and `readStageMaterials` is the one reader that says so.
   */
  const detailsByOption = new Map<number, CatalogDetails>([
    ...Object.values(offered).flatMap((options) =>
      options.map((option) => [option.id, option.details] as const),
    ),
    ...named.map((option) => [option.id, option.details] as const),
  ]);
  /**
   * What each withdrawn entry a recipe names is called, keyed by option id as a
   * string, which is the shape `RecipeStagesField.recorded` takes.
   *
   * READ BY THE STAGE CARD AND BY `keptFor` BOTH, which is D347's whole wiring.
   * A top-level 레지스트 box asks the same question a stage's does, so a second
   * record keyed the same way would be one row's name in two places.
   *
   * THE BOX USED TO SAY `이름을 찾을 수 없음` ABOUT A ROW THIS PAGE HOLDS, and
   * that sentence was the measured reason to build this. The card consults
   * `recorded` only for an id `offered` does not carry, so with an empty record
   * every archived entry read as a name nobody could find, while the chip page's
   * identical box over the identical row read `PB 보호제 · 지금은 제공 안 함`.
   * Two surfaces, one row, and one of the two words was false on the page where
   * the manager had just archived it.
   *
   * It is the same rows `detailsByOption` above reads, so saying what the entry
   * is called costs this page nothing it was not already reading. `keptFor` is
   * what turns a view here into the option the select shows, and the retirement
   * mark is in that label rather than here.
   */
  const recorded: Readonly<Record<string, MaterialView>> = Object.fromEntries(
    named.map((option) => [
      String(option.id),
      { kind: "listed", id: option.id, label: option.label, labelEn: option.labelEn } as const,
    ]),
  );

  function refreshList() {
    startRefresh(() => router.refresh());
  }

  /**
   * Shows a refusal in the form that asked. When somebody else moved the entry,
   * or one it picked, the list is read again, so that reopening shows what they
   * did and a box stops offering what has left.
   */
  function refuse(from: Refusal["from"], failure: PostFailure) {
    setRefusal({ from, key: failure.key });
    if (failure.key === ACCOUNT_ERROR_KEYS.catalog_entry_changed || failure.key === ACCOUNT_ERROR_KEYS.catalog_choice_unlisted) {
      refreshList();
    }
  }

  /**
   * Takes the resists a refusal named out of the open pen's pairing.
   *
   * After the refusal and never before it. A ticked resist that leaves the list
   * takes its box along, so nothing on screen could untick it and every save
   * would be refused; but dropping it before the manager has been told would
   * save a pairing they did not choose, and an empty one opens the developer to
   * every resist. A recipe's box still shows what it holds, so those stay put
   * for the manager to change.
   */
  function letGoOf(optionIds: readonly number[]) {
    setRenaming((open) =>
      open === null ? null : { ...open, resistIds: open.resistIds.filter((id) => !optionIds.includes(id)) },
    );
  }

  function refusalNotice(from: Refusal["from"]) {
    return refusal?.from === from ? <p className="notice notice-error">{t(refusal.key)}</p> : null;
  }

  /** The catalog and the entry, which is what makes one control's name its own on this page. */
  function entryName(option: CatalogOption): string {
    return `${catalogName} · ${labelFor(option, lang)}`;
  }

  /** The same, with the action a labelled control has to say for itself. */
  function controlName(option: CatalogOption, action: string): string {
    return `${entryName(option)} · ${action}`;
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearMessages();
    setArming(null);

    const reading = readSpinCurveText(spinCurveText);
    if (reading.kind === "unreadable") {
      setRefusal({ from: "add", key: problemKeys.spin_curve_unreadable });
      return;
    }
    if (gasFlowsIncomplete(gasFlowsOf(details.gases))) {
      setRefusal({ from: "add", key: problemKeys.gas_unnamed });
      return;
    }
    const selectivity = selectivityProblemFor(details);
    if (selectivity !== null) {
      setRefusal({ from: "add", key: problemKeys[selectivity] });
      return;
    }
    if (stagesUnnamed(details)) {
      setRefusal({ from: "add", key: problemKeys.stage_unnamed });
      return;
    }
    const choiceProblem = choiceProblemFor(detailFields, details);
    if (choiceProblem !== null) {
      setRefusal({ from: "add", key: problemKeys[choiceProblem] });
      return;
    }

    setBusy(true);
    const result = await postBeta<{ option: CatalogOption; revived: boolean }>("/api/beta/admin/catalog", {
      catalogKey,
      label,
      labelEn,
      details,
      spinCurve: reading.kind === "points" ? reading.points : null,
    });
    setBusy(false);

    if (!result.ok) {
      refuse("add", result.failure);
      return;
    }
    // Cleared only on success, so a refused name is still in the box and the
    // manager can read the message against what they actually typed.
    setLabel("");
    setLabelEn("");
    setSpinCurveText("");
    setDetails({});
    setAdding(false);
    if (result.data.revived) setMessage({ kind: "revived" });
    refreshList();
  }

  /**
   * The pen's one press, which stores the whole of what it is holding.
   *
   * THE PICTURE GOES LAST, AND THAT ORDERING IS THE WHOLE OF WHAT KEEPS A
   * REFUSAL FROM DESTROYING SOMETHING. It is the one half that cannot ride in
   * the JSON body, so a save carrying one is two requests and one of them can
   * be refused on its own.
   *
   * It went first at first, on the reasoning that the picture's refusals are
   * the common ones here: a 4 MiB cap and a sniff of bytes nobody can judge
   * before sending them. That reasoning missed what an upload does. It
   * REPLACES: storeCatalogImage writes the new row and unlinks the previous
   * file's bytes. So picture-first meant a name collision, which is an ordinary
   * refusal on a form whose first box is a name, destroyed the stored picture
   * and left the pen saying nothing had happened. 취소 then said so too.
   *
   * Last, neither refusal destroys anything. A refused PATCH leaves the stored
   * picture exactly where it was, and a refused upload leaves the entry saved
   * and the old picture still there, which the notice says out loud because the
   * pen has closed on half of what it held.
   */
  async function rename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (renaming === null) return;
    const draft = renaming;
    clearMessages();
    setArming(null);

    const reading = readSpinCurveText(draft.spinCurveText);
    if (reading.kind === "unreadable") {
      setRefusal({ from: "pen", key: problemKeys.spin_curve_unreadable });
      return;
    }
    // Read here rather than left to the route, for the reason the curve is: the
    // server can only answer that the values are wrong and this box knows which
    // row is empty.
    if (gasFlowsIncomplete(gasFlowsOf(draft.details.gases))) {
      setRefusal({ from: "pen", key: problemKeys.gas_unnamed });
      return;
    }
    const selectivity = selectivityProblemFor(draft.details);
    if (selectivity !== null) {
      setRefusal({ from: "pen", key: problemKeys[selectivity] });
      return;
    }
    if (stagesUnnamed(draft.details)) {
      setRefusal({ from: "pen", key: problemKeys.stage_unnamed });
      return;
    }
    const choiceProblem = choiceProblemFor(detailFields, draft.details);
    if (choiceProblem !== null) {
      setRefusal({ from: "pen", key: problemKeys[choiceProblem] });
      return;
    }

    setBusy(true);
    const result = await patchBeta<{ option: ManagedOption }>(`/api/beta/admin/catalog/${draft.opened.id}`, {
      version: draft.opened.version,
      label: draft.label,
      labelEn: draft.labelEn,
      details: draft.details,
      // Sent only by the catalog that has one. The route refuses either field
      // on an entry whose catalog cannot carry it, which is how a box that is
      // not on screen stays a box that cannot be written.
      ...(catalogKey === "resist"
        ? { spinCurve: reading.kind === "points" ? reading.points : null }
        : {}),
      ...(catalogKey === "developer" ? { resistIds: draft.resistIds } : {}),
    });

    if (!result.ok) {
      setBusy(false);
      refuse("pen", result.failure);
      letGoOf(result.failure.optionIds ?? []);
      return;
    }

    if (draft.image !== null) {
      const form = new FormData();
      form.set("file", draft.image);
      // The state this form's own save just left, so the picture is refused for
      // somebody else's change and never for the reader's.
      form.set("version", result.data.option.version);
      const upload = await postBetaForm<{ fileId: number }>(
        `/api/beta/admin/catalog/${draft.opened.id}/image`,
        form,
      );
      if (!upload.ok) {
        setBusy(false);
        // The pen closes, because the entry is saved and reopening it would
        // offer to save it again. What did not land is said out loud instead.
        setRenaming(null);
        setMessage(
          upload.failure.key === ACCOUNT_ERROR_KEYS.catalog_entry_changed
            ? { kind: "imageOvertaken" }
            : { kind: "imageRefused", reason: upload.failure.key },
        );
        refreshList();
        return;
      }
    }

    setBusy(false);
    setRenaming(null);
    refreshList();
  }

  async function remove(option: ManagedOption) {
    clearMessages();

    setBusy(true);
    // The name and the version the can was pressed over, which are one reading
    // of the entry: whoever renames it in the meantime makes this a refusal.
    const result = await deleteBeta<{ outcome: DeleteOutcome }>(
      `/api/beta/admin/catalog/${option.id}`,
      { confirmName: labelFor(option, lang), version: option.version },
    );
    setBusy(false);

    if (!result.ok) {
      // Left armed, so the message confirmBlock renders lands under the warning
      // that asked rather than at the foot of eight catalogs.
      refuse("delete", result.failure);
      return;
    }
    const name = labelFor(option, lang);
    const { outcome } = result.data;
    setArming(null);
    setMessage(
      outcome.kind === "erased"
        ? // The wire carries both of each developer's names, so the language
          // is picked here, beside the one picked for the entry just deleted.
          {
            kind: "erased",
            name,
            unpaired: outcome.unpaired.map((entry) => labelFor(entry, lang)),
            stranded: outcome.stranded.map((entry) => labelFor(entry, lang)),
          }
        : {
            kind: "archived",
            name,
            referenceCount: outcome.referenceCount,
            stranded: outcome.stranded.map((entry) => labelFor(entry, lang)),
          },
    );
    refreshList();
  }

  function messageFor(said: Message) {
    if (said.kind === "revived") return t("betaCatalogRevived");
    if (said.kind === "imageRefused") return t("betaCatalogImageRefused");
    if (said.kind === "imageOvertaken") return t("betaCatalogImageOvertaken");
    // D21. The second clause only when the erase actually reopened somebody,
    // which is a resist that was the whole of some developer's pairing. Every
    // other erase on this page says the one sentence it always said.
    if (said.kind === "erased") {
      // Each clause only when its own list fired, and both when both did: one
      // erase can reopen one developer and close another off, which is what
      // the two queries measure separately.
      return [
        `${said.name}${FACT_SEPARATOR}${t("betaCatalogDeleted")}`,
        ...(said.unpaired.length === 0
          ? []
          : [`${t("betaCatalogDeletedUnpaired")} ${said.unpaired.join(", ")}`]),
        ...(said.stranded.length === 0
          ? []
          : [`${t("betaCatalogDeletedStranded")} ${said.stranded.join(", ")}`]),
      ].join(FACT_SEPARATOR);
    }
    // D194, the same clause-only-when-it-fired shape as the erase above. An
    // archive keeps the pairing rows and takes the resist off the list, so
    // what it strands is a developer every one of whose resists has now left
    // it. The developer's own row carries 목록에서 내려간 레지스트와의 짝 <n>,
    // which is a count on a row nobody is looking at while they press this can.
    const kept = `${said.name}${FACT_SEPARATOR}${t("betaCatalogDeletedKept")} ${t("betaCatalogDeletedUses")} ${said.referenceCount}`;
    if (said.stranded.length === 0) return kept;
    return `${kept}${FACT_SEPARATOR}${t("betaCatalogDeletedStranded")} ${said.stranded.join(", ")}`;
  }

  /**
   * The entry as it stands, open for editing: both names, every field this
   * catalog carries, and the three things only one catalog each carries. Every
   * box holds what the row holds, and the save stores the whole of it, so
   * emptying a box clears that value.
   */
  function renameForm(draft: Draft) {
    const option = draft.opened;
    return (
      <form className="form-stack" onSubmit={rename}>
        <label className={nameBox("pen", "label").className}>
          <span>{t("betaCatalogFieldLabel")}</span>
          <input
            name="renameLabel"
            type="text"
            autoFocus
            value={draft.label}
            maxLength={64}
            required
            disabled={busy}
            onChange={(event) => setRenaming({ ...draft, label: event.target.value })}
            {...nameBox("pen", "label").control}
          />
        </label>
        <label className={nameBox("pen", "labelEn").className}>
          <span>{t("betaCatalogFieldLabelEn")}</span>
          <input
            name="renameLabelEn"
            type="text"
            value={draft.labelEn}
            maxLength={64}
            disabled={busy}
            onChange={(event) => setRenaming({ ...draft, labelEn: event.target.value })}
            {...nameBox("pen", "labelEn").control}
          />
        </label>
        {/* Above the figure boxes, because that is the field table's own order
            and the owner's: 레시피에 포함될 항목: 레지스트/현상액/현상시간/노광도즈.
            The two vocabularies the recipe names come before the figures about
            them, which is also the order the step's own pane puts a step in. */}
        {choiceFields.length === 0
          ? null
          : choiceBoxes(draft.details, (key, choice) =>
              setRenaming({ ...draft, details: withParam<unknown>(draft.details, key, choice) }),
            )}
        {detailFields.length === 0 ? null : (
          <FieldBoxes
            fields={detailFields}
            values={draft.details}
            editable
            busy={busy}
            onSet={(key, value) =>
              setRenaming({ ...draft, details: withParam<unknown>(draft.details, key, value) })
            }
          />
        )}
        {hint === null ? null : <small>{t(hint)}</small>}
        {recipeStepType === null
          ? null
          : stagesCard(draft.details, (stages) =>
              setRenaming({
                ...draft,
                details: withParam<unknown>(draft.details, RECIPE_STAGES_KEY, stages),
              }),
            )}
        {catalogKey === "etch_chemistry" ? (
          <>
            {selectivitiesCard(draft.details, (entries) =>
              setRenaming({
                ...draft,
                details: withParam<unknown>(draft.details, "selectivities", entries),
              }),
            )}
            {gasesCard(draft.details, (gases) =>
              setRenaming({ ...draft, details: withParam<unknown>(draft.details, "gases", gases) }),
            )}
          </>
        ) : null}
        {catalogKey === "resist" ? (
          <>
            {spinCurveBox(draft.spinCurveText, (text) => setRenaming({ ...draft, spinCurveText: text }))}
            {imageBox(option, draft)}
          </>
        ) : null}
        {catalogKey === "developer" ? pairingBoxes(option, draft) : null}
        {/* In the form rather than at the foot of eight catalogs, because a
            refused file and a refused name are both answers about a box that
            is on screen right here. */}
        {refusalNotice("pen")}
        <div className="record-actions">
          <SaveButton
            subject={entryName(option)}
            action="betaRenameSave"
            busyAction="betaRenaming"
            busy={busy}
          />
          <CancelButton
            subject={entryName(option)}
            disabled={busy}
            onPress={() => {
              setRenaming(null);
              clearMessages();
            }}
          />
        </div>
      </form>
    );
  }

  /**
   * The gases of an etch recipe, as a card rather than a box.
   *
   * It reads and writes the one `gases` key of the same details bag FieldBoxes
   * draws the rest of, so the add form and the pen both send one object and
   * nothing has to merge two. FieldBoxes skips a field with no width of its
   * own, which is what leaves this one to its caller.
   */
  /**
   * Whether a stage in this draft names nothing.
   *
   * Read here rather than left to the route, for the reason the gases and the
   * curve are: the server can only answer that the values are wrong and this
   * page knows which stage is empty. It is a convenience and not the check.
   */
  function stagesUnnamed(values: Readonly<Record<string, unknown>>): boolean {
    if (recipeStepType === null) return false;
    return recipeStagesIncomplete(recipeStagesOf(values[RECIPE_STAGES_KEY]), stageMaterialKeys);
  }

  /**
   * The stages of a recipe, as a card rather than a box.
   *
   * The same control the designer edits on the step, which is the whole of
   * Decision 3: the manager publishes a sequence and the designer edits a copy
   * of it, and two editors for one list is where the two come to disagree about
   * what a stage is. It reads and writes the one `stages` key of the same
   * details bag FieldBoxes draws the rest of, exactly as the gas card does, so
   * the add form and the pen both send one object and nothing has to merge two.
   *
   * The variant is read out of the same bag, which is the whole of what one key
   * in two homes buys: 증착 레시피 단에서 증착 방식을 지정해야 함, so the method
   * is a field of this form drawn by FieldBoxes directly above and the card asks
   * for it under the name the step will record it under. A recipe whose method
   * the manager has not picked yet draws no figure box, and the card says so
   * rather than guessing a machine.
   */
  function stagesCard(
    values: Readonly<Record<string, unknown>>,
    onSet: (stages: readonly RecipeStage[] | undefined) => void,
  ) {
    return (
      <RecipeStagesField
        recipeCatalog={catalogKey}
        variant={recipeStepType === null ? null : stageVariantOf(recipeStepType, values)}
        stages={recipeStagesOf(values[RECIPE_STAGES_KEY])}
        offered={offered}
        detailsByOption={detailsByOption}
        recorded={recorded}
        editable
        busy={busy}
        /* An emptied list takes the key off the object rather than storing an
           empty array, which is withParam's rule: two spellings of "no stages"
           is one for a later reader to get wrong. */
        onChange={(next) => onSet(next.length === 0 ? undefined : next)}
      />
    );
  }

  /**
   * The boxes that pick an entry out of another vocabulary, as the run of
   * selects they are.
   *
   * ONE READER FOR EVERY SUCH BOX, driven off the field table, which is what
   * keeps this from being a `catalogKey === "ebeam_recipe"` branch at the two
   * sites the form is drawn. Each box's `catalog` member says which list it
   * offers and the field's own `label` says what to call it, which is the label
   * `describeDetails` prints on the row beside it: asking `catalogLabelFor`
   * instead would be a second declaration of one caption, free to drift from the
   * one the listing uses.
   *
   * THE RESIST BOX IS NARROWED AND THE DEVELOPER BOX IS NOT, which is a
   * decision per box rather than an omission.
   *
   * The resist has to be. 전자빔 레지스트로 설정된 레지스트들만 전자빔 공정에
   * 뜨도록 함: an e-beam recipe naming a photoresist is a recipe no e-beam step
   * can be run with, so the box that publishes it offers exactly what the step's
   * own box offers, through `resistsForExposure`, which is that one narrowing
   * with the exposure asked for directly. Written twice, the manager's list and
   * the designer's would be two answers to one question.
   *
   * The developer is a different kind of narrowing and belongs where it already
   * is. `developersFor` narrows by the resist BESIDE the box, and on a recipe
   * that resist is a box the manager can change afterwards: a pairing that held
   * when they picked the developer would silently stop holding, and the form
   * would have taken an answer away rather than said so. The step's own box
   * states it instead, on the row, under `betaFlowMaterialUnpaired`, which is
   * where a designer reading a seeded pair can act on it. It also wants the
   * pairing rows, which the flattened view this form is handed does not carry.
   *
   * A VALUE THE BOX DOES NOT OFFER IS STILL SHOWN, which is `ChoiceField`'s own
   * contract and the one thing narrowing a box makes mandatory. A select can
   * only show a value it holds, and the pen stores the whole object: a resist
   * this row names that the narrowing has just ruled out would otherwise paint
   * as 선택 안 함 while the row still held the id, and the save would write that
   * id straight back. `MaterialPicker` keeps the same three reasons apart on the
   * designer's side, and `narrowedOutNote` is the sentence for this one.
   *
   * The stages card beside it keeps the same way and for one of the same three
   * reasons, which is what D347 closed here. Nothing narrows a stage's own
   * boxes, so a withdrawal is the only way an entry leaves one of those lists
   * and `RecipeStagesField.keptFor` has two arms where this has three.
   */
  function choiceBoxes(
    values: Readonly<Record<string, unknown>>,
    onSet: (key: string, choice: Choice | undefined) => void,
  ) {
    const offers = (field: { readonly catalog: CatalogKey }): readonly StageOption[] => {
      const all = offered[field.catalog] ?? [];
      return field.catalog === "resist"
        ? resistsForExposure(exposureOfRecipeCatalog(catalogKey), all)
        : all;
    };
    /**
     * The one entry a box shows that it does not offer, with the reason in its
     * label.
     *
     * THREE REASONS REACH HERE AND THEY READ DIFFERENTLY, AND THE MIDDLE ONE IS
     * D347. A row still on the catalog that this box has narrowed out is named
     * with the narrowing's own sentence after it. A row the lab has WITHDRAWN is
     * on no offered list at all, and until `named` carried the top-level boxes'
     * rows this arm fell straight through to the third sentence: measured on the
     * recipe tab, a recipe naming a resist archived a minute earlier held
     * `이름을 찾을 수 없음` about a row this page itself holds, while the stage
     * card two presses away read `지금은 제공 안 함` over the same withdrawal.
     * An id in neither source names no catalog row, which is the one case the
     * third sentence is honest about and is what `RecipeStagesField.keptFor`
     * says there.
     *
     * AT MOST THE ONE ENTRY THE BOX ALREADY HOLDS, which is the property that
     * makes a withdrawn row nameable without making it pickable. It is gated on
     * `choice.optionId` and answers for nothing else, so `offers` above stays
     * the whole of what any box of this catalog may be SET to.
     */
    const keptFor = (field: { readonly catalog: CatalogKey }, choice: Choice | undefined) => {
      if (choice === undefined || choice.kind !== "listed") return undefined;
      if (offers(field).some((option) => option.id === choice.optionId)) return undefined;
      const onCatalog = (offered[field.catalog] ?? []).find((option) => option.id === choice.optionId);
      if (onCatalog !== undefined) {
        return {
          id: choice.optionId,
          label: `${labelFor(onCatalog, lang)} · ${t(narrowedOutNote(field.catalog))}`,
        };
      }
      const withdrawn = recorded[String(choice.optionId)];
      return {
        id: choice.optionId,
        label: retiredMaterialLabel(withdrawn, lang, t) ?? t("betaFlowMaterialMissing"),
      };
    };
    return (
      <div className={FIELD_PACK}>
        {choiceFields.map((field) => {
          if (field.kind !== "choice") return null;
          /* `readDraftChoice` AND NOT `readStoredChoice`, FOR THE REASON
             `choiceProblemFor` ABOVE READS THE DRAFT'S OWN VALUE. This box is
             drawn off what the form is holding, and 기타 with nothing typed yet
             is a value the form holds and a row does not: read through the
             stored reader it came back as nothing, so the select snapped to
             `선택 안 함` and the free box never appeared. The option was
             unusable here while working on a step's own pane, which is one
             control behaving two ways. */
          const held = readDraftChoice(values[field.key]);
          return (
            <ChoiceField
              key={field.key}
              name={field.key}
              label={field.label}
              value={held}
              options={offers(field)}
              kept={keptFor(field, held)}
              /* Asked per catalog rather than assumed, so the one rule about
                 which boxes offer 기타(직접입력) holds wherever a catalog box is
                 drawn. Both of these answer yes, which is the same answer the
                 resist and developer boxes on the step give. */
              offersTyped={offersTypedChoice(field.catalog)}
              editable
              busy={busy}
              onChange={(choice) => onSet(field.key, choice)}
            />
          );
        })}
      </div>
    );
  }

  function gasesCard(
    values: Readonly<Record<string, unknown>>,
    onSet: (gases: readonly GasFlow[] | undefined) => void,
  ) {
    return (
      <GasFlowsField
        gases={gasFlowsOf(values.gases)}
        busy={busy}
        /* An emptied list takes the key off the object rather than storing an
           empty array, which is withParam's rule: two spellings of "no gases"
           is one for a later reader to get wrong. */
        onChange={(next) => onSet(next.length === 0 ? undefined : next)}
      />
    );
  }

  /**
   * The mask materials this recipe has a measured selectivity against, as a card.
   *
   * Above the gases, because the order of this form is the catalog's field table
   * and that table's order is the owner's: the facts a designer is choosing a
   * recipe between come before the conditions the tool is left at. It reads and
   * writes the one `selectivities` key of the same details bag FieldBoxes draws
   * the rest of, exactly as the gases card does.
   */
  function selectivitiesCard(
    values: Readonly<Record<string, unknown>>,
    onSet: (entries: readonly ResistSelectivity[] | undefined) => void,
  ) {
    return (
      <ResistSelectivitiesField
        entries={resistSelectivitiesOf(values.selectivities)}
        masks={masks}
        busy={busy}
        /* An emptied list takes the key off the object rather than storing an
           empty array, which is withParam's rule and the gases' answer: two
           spellings of "nobody has measured one" is one for a later reader to
           get wrong, and the etch step treats both as no information anyway. */
        onChange={(next) => onSet(next.length === 0 ? undefined : next)}
      />
    );
  }

  /**
   * The measured rpm-to-thickness points, as text.
   *
   * One box shared by the add form and the pen, because they ask the same
   * question and a second copy is where the two come to disagree about what a
   * line means. Until the pen had it there was no way to change a curve at all
   * once the entry existed, and a pen that edits the picture but not the points
   * is the same split door this unit is closing.
   */
  function spinCurveBox(text: string, onChange: (text: string) => void) {
    /* `prose`: measured points, one per line, which is words a person wrote in
       every sense this surface's widths care about. `null` before D331, where it
       said nothing. Unchanged on screen, because this shell caps at 420px. */
    const box = fieldMarkup({
      base: spinCurveId,
      caption: t("betaCatalogFieldSpinCurve"),
      width: "prose",
      drawn: { hint: true },
    });
    return (
      <label className={box.className}>
        <span>{t("betaCatalogFieldSpinCurve")}</span>
        <textarea
          name="spinCurve"
          rows={4}
          value={text}
          disabled={busy}
          onChange={(event) => onChange(event.target.value)}
          {...box.control}
        />
        <small id={box.id.hint}>{t("betaCatalogFieldSpinCurveHint")}</small>
      </label>
    );
  }

  /**
   * The picture the manager picks, which the save then sends.
   *
   * Chromium's own 파일 선택 / 선택된 파일 없음 widget is the last English (and
   * untranslatable Korean) on the page and cannot be restyled, so the input is
   * clipped out of sight and a label this surface owns stands in front of it.
   * design-system.css holds that pair; the layout upload and the dicing request
   * already wear it and this was the one file box that did not.
   *
   * The explicit aria-label rather than the label's own text, because that is
   * what every other control on this page does and one chemical can sit in two
   * catalogs. The <label> is left as the click target and the focus anchor.
   */
  function imageBox(option: CatalogOption, draft: Draft) {
    /* The caption above the box is not tied to it, so the name is written here
       and the sentence under it is bound rather than read as part of that name.
       It used to be two `useId()` calls and an attribute each; the describedby
       and the element it points at now come out of one call and cannot be
       spelled differently.

       `widget`: the input is clipped out of sight by `.file-input` and what a
       reader presses is the 20px `.icon-btn` in front of it, so no value sets
       this box's width. The markup is the base class alone, which is what the
       `null` here produced before D331 named the reason. */
    const box = fieldMarkup({
      base: imageBoxId,
      caption: controlName(
        option,
        `${t("betaCatalogFieldSpinCurveImage")} · ${t("betaCatalogImagePick")}`,
      ),
      width: "widget",
      drawn: { hint: true },
    });
    return (
      <div className={box.className}>
        <span>{t("betaCatalogFieldSpinCurveImage")}</span>
        <div className="file-field">
          <input
            className="file-input"
            id={imageInputId}
            name="file"
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            disabled={busy}
            {...box.control}
            onChange={(event) =>
              setRenaming({ ...draft, image: event.currentTarget.files?.[0] ?? null })
            }
          />
          {/* The plus the rest of the surface adds with, at the owner's word:
              파일 선택/올리기 이런것도 그냥 +버튼으로 퉁치고. */}
          <label className="file-pick icon-btn" htmlFor={imageInputId}>
            <PlusIcon />
          </label>
          {/* Always in the DOM and empty until there is a name, because a live
              region inserted at the same moment as its text does not announce. */}
          <span className="file-chosen" aria-live="polite">
            {draft.image === null ? "" : draft.image.name}
          </span>
        </div>
        <small id={box.id.hint}>{t("betaCatalogFieldSpinCurveImageHint")}</small>
      </div>
    );
  }

  /**
   * No `.field-control` in the run, so design-system.css puts it in the control
   * column directly under the can that asked rather than at the far left. The
   * warning above keeps the full width, because a sentence is not a control.
   */
  function confirmBlock(option: ManagedOption) {
    return (
      <>
        <p className="notice notice-error">{t("betaCatalogDeleteWarning")}</p>
        <div className="record-actions record-confirm">
          <button
            className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
            type="button"
            disabled={busy}
            aria-label={controlName(option, t(busy ? "betaCatalogDeleting" : "betaDeleteConfirm"))}
            onClick={() => void remove(option)}
          >
            {t(busy ? "betaCatalogDeleting" : "betaDeleteConfirm")}
          </button>
          <button
            className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
            type="button"
            disabled={busy}
            aria-label={controlName(option, t("cancel"))}
            onClick={disarm}
          >
            {t("cancel")}
          </button>
        </div>
        {refusalNotice("delete")}
      </>
    );
  }

  /**
   * Which resists this developer develops, as one checkbox each, ticked into
   * the draft rather than written on the spot.
   *
   * The ticks are what the pen is for here. Writing per tick made sense on a
   * card with no save under it; inside a form with a 저장 and a 취소 it would
   * mean a 취소 that puts the names back and leaves the pairing changed.
   *
   * The sentence above the boxes is the rule itself, which is otherwise
   * invisible: a developer nobody has paired is offered against every resist,
   * and that is what keeps the ones already on the list pickable. It reads off
   * the draft, so it answers for what is about to be saved rather than for what
   * the row still holds. The collapsed row says the same rule, in pairingFact.
   */
  /** One tick's markup. `widget`, because a checkbox is as wide as the word beside it and no wider. */
  function pairingBox(option: CatalogOption, resist: CatalogOption) {
    return fieldMarkup({
      base: `${pairBoxId}-${option.id}-${resist.id}`,
      caption: controlName(option, labelFor(resist, lang)),
      width: "widget",
      drawn: {},
    });
  }

  function pairingBoxes(option: CatalogOption, draft: Draft) {
    const carried = draft.resistIds.filter((id) => !resists.some((resist) => resist.id === id)).length;
    return (
      <>
        <p className="caption-strong">{t("betaCatalogPairHeading")}</p>
        {draft.resistIds.length === 0 ? <p className="meta">{t("betaCatalogPairNone")}</p> : null}
        {/* A resist a flow step used is archived rather than erased and its
            pairing survives, so the draft can hold ids this list has no box
            for. So can a tick made here before somebody took its resist off the
            list, which the save sends and the server refuses. Saying how many
            stops the reader counting ticks against a heading that disagrees with
            them. */}
        {carried === 0 ? null : (
          <p className="meta">
            {t("betaCatalogPairKept")} {carried}
          </p>
        )}
        {resists.length === 0 ? <p className="meta">{t("betaCatalogPairNoResists")}</p> : null}
        <div className={FIELD_PACK}>
          {resists.map((resist) => (
            <label className={pairingBox(option, resist).className} key={resist.id}>
              <span>{labelFor(resist, lang)}</span>
              <span>
                <input
                  name={`resist_${resist.id}`}
                  type="checkbox"
                  disabled={busy}
                  /* The developer as well as the resist, because every
                     developer's pen offers a box for the same resists and the
                     visible label alone names only half the pair. A tick draws
                     no sentence, so `pairingBox` carries no name of its own and
                     this is the whole of it. */
                  aria-label={controlName(option, labelFor(resist, lang))}
                  {...pairingBox(option, resist).control}
                  checked={draft.resistIds.includes(resist.id)}
                  onChange={(event) =>
                    setRenaming({
                      ...draft,
                      resistIds: event.target.checked
                        ? [...draft.resistIds, resist.id]
                        : draft.resistIds.filter((id) => id !== resist.id),
                    })
                  }
                />
              </span>
            </label>
          ))}
        </div>
      </>
    );
  }

  /**
   * What a developer's row says about its pairing now that the ticks are behind
   * the pen.
   *
   * On the row because the rule has to stay visible: an unpaired developer is
   * offered against every resist, and a manager who has just added a resist has
   * to be able to see at a glance which developers now need ticking. Opening
   * eight pens to find that out would be the wall of checkboxes under another
   * name.
   *
   * It names the resists a designer can pick today. A pairing with one that has
   * left the list is counted rather than named, because this component is given
   * the offered resists and an archived one has no name here to print. A
   * heading with nothing after it is the one thing it must never be, which is
   * the rule describeDetails keeps for an empty gas list.
   */
  function pairingFact(option: CatalogOption): string {
    if (resists.length === 0) return t("betaCatalogPairNoResists");
    if (option.pairedResistIds.length === 0) return t("betaCatalogPairNone");
    const names = resists
      .filter((resist) => option.pairedResistIds.includes(resist.id))
      .map((resist) => labelFor(resist, lang));
    const carried = option.pairedResistIds.length - names.length;
    const kept = carried === 0 ? [] : [`${t("betaCatalogPairKept")} ${carried}`];
    return [...(names.length === 0 ? [] : [`${t("betaCatalogPairHeading")} ${names.join(", ")}`]), ...kept].join(FACT_SEPARATOR);
  }

  function optionRow(option: ManagedOption) {
    const draft = renaming?.opened.id === option.id ? renaming : null;
    const armed = arming?.id === option.id;

    // Keep the stored values distinct from defaults implied by missing settings.
    const values = describeDetails(catalogKey, option.details as CatalogDetails, t, nameEntryChoice);
    const facts = [
      // Said for the same reason the missing curve is, and it matters more:
      // until somebody classifies the entry it is read as a resist and so is
      // still offered to every exposure step, which is silent everywhere else.
      needsResistClassNotice({ catalogKey, details: option.details as CatalogDetails })
        ? t("betaCatalogNoResistClass")
        : null,
      // The third of the resist's sentences, for the reason the class notice is
      // said: neither tick reads as both, so the entry is on offer to the
      // e-beam step and the photolithography step both and nothing else on the
      // page says so. A protectant is owed no such line, which is why the
      // reader and not the row decides.
      needsResistExposureNotice({ catalogKey, details: option.details as CatalogDetails })
        ? t("betaCatalogNoResistExposure")
        : null,
      // The fourth, for the third one's reason one fact along: an entry with no
      // answer opens an etch step's bake boxes empty, which reads on the
      // designer's screen exactly as a resist the lab knows is not baked.
      needsHardBakeNotice({ catalogKey, details: option.details as CatalogDetails })
        ? t("betaCatalogNoHardBake")
        : null,
      needsSpinCurveNotice(option) ? t("betaCatalogSpinCurveAbsent") : null,
      /* Said for the class notice's reason, one catalog over: a unit with no
         factor is a symbol the lab offers and the site cannot read, and the row
         beside it shows a perfectly good `mTorr` either way. */
      needsSiConversionNotice({ catalogKey, details: option.details as CatalogDetails })
        ? t("betaCatalogSiConversionMissing")
        : null,
      catalogKey === "developer" ? pairingFact(option) : null,
    ]
      .filter((fact) => fact !== null && fact !== "")
      .join(FACT_SEPARATOR);

    return (
      <div
        className={NESTED_RECORD}
        key={option.id}
        /* On the row and not on the two runs of buttons separately, because
           the row is the one element both halves of the question live in. */
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !armed || busy) return;
          event.stopPropagation();
          disarm();
        }}
      >
        {draft !== null ? (
          renameForm(draft)
        ) : (
          <>
            <p className={RECORD_NAME}>{labelFor(option, lang)}</p>
            {values || facts ? (
              <p className={`${RECORD_FACTS} meta`}>
                {values}
                {values && facts && (catalogKey === "resist" ? <br /> : FACT_SEPARATOR)}
                {facts}
              </p>
            ) : null}
            <div className={RECORD_CONTROLS}>
              <RenameButton
                subject={entryName(option)}
                action="betaCatalogEdit"
                disabled={busy || refreshing}
                onPress={() => {
                  clearMessages();
                  setArming(null);
                  // Every box opens holding what the row holds, the curve
                  // included. A pen that opened with an empty curve box would
                  // wipe the measurement of every resist whose name was
                  // touched, because the save stores the whole of what it shows.
                  setRenaming({
                    opened: option,
                    label: option.label,
                    labelEn: option.labelEn ?? "",
                    details: option.details,
                    resistIds: option.pairedResistIds,
                    spinCurveText: writeSpinCurveText(option.spinCurve),
                    image: null,
                  });
                }}
              />
              <DeleteButton
                ref={armed ? canRef : undefined}
                subject={entryName(option)}
                action="betaCatalogDelete"
                armed={armed}
                disabled={busy || refreshing}
                onPress={() => {
                  clearMessages();
                  setRenaming(null);
                  setArming(armed ? null : option);
                }}
              />
            </div>
          </>
        )}
        {armed ? confirmBlock(arming) : null}
        <SpinCurveLinks
          subject={entryName(option)}
          name={labelFor(option, lang)}
          /* A row kept only for its open form is off the list, and an erased
             entry's photo went with it, so the link would open a broken one. */
          imageFileId={options.some((held) => held.id === option.id) ? option.imageFileId : null}
          spinCurve={option.spinCurve}
        />
      </div>
    );
  }

  // The entry a form is open on stays drawn after somebody else takes it off the
  // list, because what was typed and the refusal are both in that form.
  const open = renaming?.opened ?? arming;
  const rows = open === null || options.some((option) => option.id === open.id) ? options : [...options, open];

  return (
    <div className={RECORD}>
      <div className={`${RECORD_NAME} list-head`}>
        <h2 className={RECORD_NAME}>{catalogName}</h2>
        {adding ? null : (
          <AddButton
            subject={catalogName}
            action="betaCatalogAdd"
            disabled={busy}
            onPress={() => {
              clearMessages();
              setArming(null);
              // Closed, because adding, editing and arming are one question at
              // a time. Without this the add form and a pen were open together
              // and one refused 추가 painted its notice in both, the second
              // directly above a 저장 nobody had pressed.
              setRenaming(null);
              setAdding(true);
            }}
          />
        )}
        {rows.length === 0 ? <span className="meta">{t("betaCatalogEmpty")}</span> : null}
      </div>
      <p className={`${RECORD_FACTS} meta`}>
        {t("betaCatalogUsedBy")}{" "}
        {/* Each step type's name whole, which is D103's defect read at a second
            site. `레지스트 도포` and `전자빔 리소그래피` carry a space, and
            `.record-facts` breaks at a space before it breaks anywhere else, so
            a wrapped run split one process name across two lines and read as
            two processes. `factRun` carries that protection and this
            surface's one separator together, so the run breaks only AFTER a
            dot and a line therefore ends on a whole name and the mark that
            says another follows. The sentence here promised that break
            while the code spelled `unbroken` per name over a plain `" · "`,
            which leaves the break in FRONT of the mark open: that is D325,
            and unit 188 measured this line beginning with a mark at 11 of
            110 widths between 320 and 1440 in both themes. */}
        {/* A unit is reached by the symbol a designer types and not by an id a
            step names, so this walk cannot see it and used to answer `아직 어느
            단계에서도 쓰지 않습니다` over a unit the custom step's own box was
            offering from its datalist. A sentence that is false on screen is
            worse than one that is thin, so this catalog says where units are
            read instead of counting steps that do not name them. */}
        {catalogKey === "unit"
          ? t("betaCatalogUsedByUnit")
          : users.length === 0
            ? t("betaCatalogUsedByNone")
            : factRun(users.map((type) => t(STEP_REGISTRY[type].label)))}
      </p>
      {rows.length > 0 ? (
        <div className={RECORD_LIST}>{rows.map((option) => optionRow(option))}</div>
      ) : null}

      {adding ? (
        <form className="form-stack" onSubmit={add}>
          <label className={nameBox("add", "label").className}>
            <span>{t("betaCatalogFieldLabel")}</span>
            <input
              name="label"
              type="text"
              value={label}
              maxLength={64}
              required
              disabled={busy}
              onChange={(event) => setLabel(event.target.value)}
              {...nameBox("add", "label").control}
            />
          </label>
          <label className={nameBox("add", "labelEn").className}>
            <span>{t("betaCatalogFieldLabelEn")}</span>
            <input
              name="labelEn"
              type="text"
              value={labelEn}
              maxLength={64}
              disabled={busy}
              onChange={(event) => setLabelEn(event.target.value)}
              {...nameBox("add", "labelEn").control}
            />
          </label>
          {/* The pen's own order, for the pen's reason. */}
          {choiceFields.length === 0
            ? null
            : choiceBoxes(details, (key, choice) =>
                setDetails(withParam<unknown>(details, key, choice)),
              )}
          {detailFields.length === 0 ? null : (
            <FieldBoxes
              fields={detailFields}
              values={details}
              editable
              busy={busy}
              onSet={(key, value) => setDetails(withParam<unknown>(details, key, value))}
            />
          )}
          {hint === null ? null : <small>{t(hint)}</small>}
          {recipeStepType === null
            ? null
            : stagesCard(details, (stages) =>
                setDetails(withParam<unknown>(details, RECIPE_STAGES_KEY, stages)),
              )}
          {catalogKey === "etch_chemistry" ? (
            <>
              {selectivitiesCard(details, (entries) =>
                setDetails(withParam<unknown>(details, "selectivities", entries)),
              )}
              {gasesCard(details, (gases) => setDetails(withParam<unknown>(details, "gases", gases)))}
            </>
          ) : null}
          {catalogKey === "resist" ? spinCurveBox(spinCurveText, setSpinCurveText) : null}
          {refusalNotice("add")}
          <div className="record-actions">
            <button
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-label={`${catalogName} · ${t(busy ? "betaCatalogAdding" : "betaCatalogAdd")}`}
              type="submit"
              disabled={busy}
            >
              {t(busy ? "betaCatalogAdding" : "betaCatalogAdd")}
            </button>
            <CancelButton
              subject={catalogName}
              action="betaAdminCancel"
              disabled={busy}
              onPress={() => {
                clearMessages();
                setAdding(false);
              }}
            />
          </div>
        </form>
      ) : null}

      {/* The one refusal with no form left to say it in: the pen closed on the
          entry it saved. */}
      {message?.kind === "imageRefused" ? <p className="notice notice-error">{t(message.reason)}</p> : null}
      {message === null ? null : <p className="notice">{messageFor(message)}</p>}
    </div>
  );
}

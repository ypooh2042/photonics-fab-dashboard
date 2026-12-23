"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { hasBlankTypedChoice, listedIdOf, typedChoice, type Choice } from "@/lib/beta/choice";
import type { PostFailure } from "@/lib/beta/client";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { beamCurrentSource, paramsAsRun } from "@/lib/beta/exposure-current";
import { estimateStepExposure } from "@/lib/beta/exposure-estimate";
import { fieldMarkup } from "@/lib/beta/field-markup";
import {
  defaultedParams,
  fieldsOf,
  offersCatalog,
  offersParam,
} from "@/lib/beta/flow-fields";
import {
  coatRowsOf,
  measuredBoxesOf,
  measuresResistThicknesses,
  offeredMeasurement,
  resistThicknessBag,
  resistThicknessesIn,
  rowThicknesses,
  rowsTakingTyping,
  thicknessesFrom,
} from "@/lib/beta/measured-fields";
import { etchResultLine, type EtchMeasurement } from "@/lib/beta/etch-measurement";
import type { EtchFitSummary } from "@/lib/beta/etch-fit";
import { anySlotRunsStepType } from "@/lib/beta/slot-coverage";
import { standingOf, storableEdit, type EditStanding } from "@/lib/beta/step-edit";
import {
  MASK_MATERIAL_CATALOGS,
  RECIPE_STAGES_KEY,
  STEP_REGISTRY,
  MASK_TYPE_KEY,
  carriesRequestDocument,
  customQuantitiesOf,
  isProtectant,
  labelFor,
  lithoRecipeCatalogOf,
  maskTypeOf,
  recipeCatalogOf,
  recipeChoiceCatalogOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogDetails,
  type CatalogKey,
  type CustomQuantity,
  type StepType,
} from "@/lib/beta/step-registry";
import type { DictKey } from "@/lib/i18n";
import {
  fixedThicknessForStep,
  listedSubstrateForStep,
  lithoDoseDefaultOf,
  recipeSeedOf,
  recipeStagesForStep,
  recipeStagesOf,
  recipeVariantForStep,
} from "@/lib/beta/catalog-details";
import {
  etchMaskFor,
  etchRecipeForStep,
  seededHardBakeForEtch,
} from "@/lib/beta/etch-prediction";
import { etchTargetMaterials, seededTargetFilm } from "@/lib/beta/etch-target-film";
import { editDropsRecipeChoice, type RecipeSlot } from "@/lib/beta/recipe-ownership";
import { BEAM_CURRENT_KEY, CHIP_SIZE_KEYS } from "@/lib/beta/commissions";
import { ALIGNMENT_KEYS, alignMarksOf } from "@/lib/beta/exposure-alignment";
import {
  forcedParams,
  lockedKeys,
  stepLocks,
  type ParamLocks,
} from "@/lib/beta/step-locks";
import type { SeatAsk } from "@/lib/beta/loading-seats";
import { SUBSTRATE_THICKNESS_KEY } from "@/lib/beta/substrate-thickness";
import CancelButton from "../../CancelButton";
import CustomQuantitiesField from "../../CustomQuantitiesField";
import FieldBoxes, { FieldBox, withParam } from "../../FieldBoxes";
import RecipeStagesField, { type RecipeStage } from "../../RecipeStagesField";
import { soleMachineForRecipe, stepChoicesOf } from "@/lib/beta/equipment-fit";
import { machineGroupOfStep } from "@/lib/beta/equipment-groups";
import type { MachineView } from "@/lib/beta/equipment-pick";
import OpenJobMakerButton from "../../loadings/OpenJobMakerButton";
import EquipmentField from "./EquipmentField";
import MeasuringEquipmentField from "./MeasuringEquipmentField";
import StepParamFields from "../../StepParamFields";
import AlignMarksField, { marksDraftOf, type MarksDraft } from "./AlignMarksField";
import type { BookingFix, BookingWayOn, UnsavedStep } from "@/lib/beta/booking-fix";
import type { BookingBlock } from "@/lib/beta/booking-verdict";
import type { BookingReads } from "@/lib/beta/verdict-ground";
import BookingPanel from "./BookingPanel";
import type { BookableSlotView } from "./SlotPickerDialog";
import EtchOutlook from "./EtchOutlook";
import ExposureTimeBox from "./ExposureTimeBox";
import MaterialPicker from "./MaterialPicker";
import RequestDocumentField from "./RequestDocumentField";
import ExposureLayersField, {
  type ExposureLayer,
  type MeasuredLayerView,
  exposureLayersOf,
} from "./ExposureLayersField";
import ExposuresField, { exposureGroupsOf, type ExposureGroup } from "./ExposuresField";
import type { CommissionView, OptionView, SaveState, StepView } from "./FlowEditor";

/**
 * One step, roomy, with a box per parameter its type records.
 *
 * The boxes come from the field table rather than from a form written per step
 * type, which is what keeps eleven types from being eleven forms that drift.
 * The materials come from the registry's own catalog list the same way. The
 * controls that are not a value are the lists, and each has its own component;
 * the stages of a clean and of a coat share one.
 *
 * The materials sit above the parameters, because what a step is made of is
 * what the numbers below are a recipe for: the dose belongs to a resist and the
 * seconds belong to a chemistry.
 *
 * A COMMISSION MEMBER WRITES ITS OWN NUMBERS FROM 0029, AND A BOOKING NO LONGER
 * TAKES THAT BACK. While the condition library existed the three members' boxes
 * were read-only and the panel above them was the only writer. The library is
 * withdrawn, so the boxes are the only writer; the booking then froze them
 * again, because it had priced an operator's minutes off those exact values, and
 * the owner asked for that too: `파라미터 수정은 가능하게 해야함.` Nothing on this
 * pane goes read-only for a booking now. What the booking costs instead is a
 * warning on the panel below carrying both figures, which bookings.ts computes.
 *
 * TWO BOXES ARE STILL SHUT AND NEITHER IS SHUT BY THE BOOKING. A commissioned
 * chip's prep step does not type its chip size and a commissioned exposure does
 * not type its beam current, because both are the facility's to decide and a
 * figure typed into either is a figure nothing will run. `chipSizeLocked` and
 * `beamCurrentLocked` below are those two, and they are shut for a commissioned
 * chip whether or not a slot has been named.
 */

/**
 * One word per state, or silence, which is the whole of what the pane says
 * about where an edit stands.
 *
 * A table and not a run of ifs, because the defect this replaced was two states
 * sharing one word. lib/beta/step-edit.ts decides which state it is and this
 * says what each one is called, so a seventh state cannot be added without a
 * reader being asked what it is called, and two states cannot quietly collapse
 * into one again.
 */
const STANDING_SAYS: Readonly<Record<EditStanding, DictKey | null>> = {
  quiet: null,
  held: "betaFlowSaveHeld",
  waiting: "betaFlowSavePending",
  saving: "betaFlowSaving",
  saved: "betaFlowSaved",
  failed: null,
};

/** A typed answer as the write schema stores it, which trims. */
function trimmedChoice(choice: Choice): Choice {
  return choice.kind === "typed" ? typedChoice(choice.text.trim()) : choice;
}

/**
 * The same trim for the one parameter that holds choices, which is a recipe's
 * stages.
 *
 * It reads which keys hold a choice off the registry rather than naming them,
 * so the day a polish stage names a slurry and a pad there is nothing here to
 * change. A deposition's `layers` had an arm of its own here until its metals
 * became stages, and that arm is gone with it rather than generalised: a stage
 * names its material under the catalog's own key, so the registry already says
 * which keys those are.
 */
function trimmedParams(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const stageKeys = stageMaterialsOf(stepType);
  const stages = params[RECIPE_STAGES_KEY];
  if (stageKeys.length === 0 || !Array.isArray(stages)) return params;
  return {
    ...params,
    [RECIPE_STAGES_KEY]: stages.map((stage) => {
      const held = { ...((stage ?? {}) as Record<string, unknown>) };
      for (const key of stageKeys) {
        const choice = held[key] as Choice | undefined;
        if (choice !== undefined) held[key] = trimmedChoice(choice);
      }
      return held;
    }),
  };
}

export interface Draft {
  readonly params: Readonly<Record<string, unknown>>;
  /**
   * What this draft answers in each catalog's box, keyed by catalog key. An
   * absent key is a box nobody has answered.
   *
   * A Choice rather than an id, because 기타(직접입력) made the answer one of
   * two things. lib/beta/choice.ts is why that is a union and not a second
   * nullable field here.
   */
  readonly materials: Readonly<Record<string, Choice>>;
  readonly note: string;
  /** What was actually used or measured, keyed like `params`. An absent key is a figure nobody measured, never "as planned". */
  readonly actual: Readonly<Record<string, unknown>>;
  /** The machine picked in the 장비 box, or null for 선택 안 함. */
  readonly equipmentId: number | null;
  /** The machine picked in the 측정 장비 box, or null for 선택 안 함. */
  readonly measuredEquipmentId: number | null;
}

export default function StepDetail({
  step,
  offered,
  detailsByOption,
  owed,
  limitTo,
  totalSteps,
  commissionedChip,
  fixedChipSizeMm,
  layoutLayers,
  layoutPatternFileId,
  machines,
  measuringMachines,
  etchMeasurement,
  etchFit,
  draft,
  dirty,
  save,
  busy,
  failure,
  slots,
  commission,
  seatAsk,
  layoutId,
  fixOf,
  onFix,
  exposurePosition,
  bookingReads,
  onBeforeBooking,
  onBookingChanged,
  onEdit,
  onRevert,
  onDuplicate,
  deleteLosesValues,
  onDelete,
}: {
  step: StepView;
  offered: Readonly<Record<string, readonly OptionView[]>>;
  /** What the catalog published about every entry this pane may have to read, the rows the lab has withdrawn included. RecipeStagesField's own prop says why that is not `offered`. */
  detailsByOption: ReadonlyMap<number, CatalogDetails>;
  /**
   * Which boxes this step is still asking for, already named, in the order the
   * form draws them.
   *
   * NAMED BY THE EDITOR AND NOT HERE, because the editor is what holds the
   * locks: whether a prep step's chip size is anybody's to fill is a fact about
   * the chip and the slot, and this pane sees one step. It is also the same
   * list the rail's own count is taken from, so the figure beside the row and
   * the names on the pane cannot come to disagree.
   */
  owed: readonly string[];
  /** The ids each narrowed catalog may offer on this step, worked out by the editor because only it can see the whole flow. */
  limitTo: Readonly<Record<string, readonly number[]>>;
  totalSteps: number;
  /** Whether this chip's electron-beam work is asked of the facility, which is what fixes the chip size on its prep step. */
  commissionedChip: boolean;
  /** The size the slot requires, in millimetres, or null when no slot carrying a requirement is booked yet. */
  fixedChipSizeMm: number | null;
  /** The layers this chip's layout measures, which the exposure step's layer boxes offer. Empty for a chip naming no live layout. */
  layoutLayers: readonly MeasuredLayerView[];
  /**
   * The layout's per-layer polygon document, as the id of the file that holds
   * it, or null for a chip with no layout and for a layout stored without one.
   *
   * Beside the layers rather than in them, because it is one fact about the
   * file and they are one per layer. The dialog fetches it when it opens; this
   * is only the id, so a chip page carrying eight steps still renders no
   * geometry it was not asked for.
   */
  layoutPatternFileId: number | null;
  /** Every machine of this step's group, which the 장비 box offers. */
  machines: readonly MachineView[];
  /** Every machine of the `measurement` group, which the 측정 장비 box offers. */
  measuringMachines: readonly MachineView[];
  /** What this etch measured, worked out by the editor over the whole flow with this draft in it; null on any other step. */
  etchMeasurement: EtchMeasurement | null;
  /** The lab's fit of this etch's recipe on the film it goes into, found by the editor off the same reading; null when there is none. */
  etchFit: EtchFitSummary | null;
  /* THE COAT ABOVE AN ETCH NO LONGER COMES IN HERE, which is what moving the
     mask onto the step's own boxes bought. This pane used to be handed the
     resist the flow said was masking the etch, because the mask was that walk;
     it is two boxes on the step now, 여기에서 레지스트와 레지스트 두께를 입력함,
     and what the walk is left deciding is what those boxes open at. A default
     belongs where a draft is born, which is the editor's `draftOf`, so the pane
     reads the flow for nothing at all. */
  draft: Draft;
  dirty: boolean;
  /** Where this step's edit stands with the server, or null when nothing is in flight and nothing was refused. */
  save: SaveState | null;
  busy: boolean;
  failure: PostFailure | null;
  slots: readonly BookableSlotView[];
  /** The commission this step is a member of, with its booking or the absence that is the warning. Null for a standalone step. */
  commission: CommissionView | null;
  /** Which kind of exposure that commission books as, read off its exposure member by the editor. Null for a standalone step. */
  seatAsk: SeatAsk | null;
  /** The layout this chip names, which the booking panel's verdict was read against. */
  layoutId: number | null;
  /** Where a refused booking is put right, and the way there. */
  fixOf: (block: BookingBlock) => BookingWayOn | null;
  onFix: (fix: BookingFix) => void;
  /** Where the exposure being booked stands now, or null for a step booked on its own. */
  exposurePosition: number | null;
  /** The values that booking is judged by, for BookingPanel to compare. */
  bookingReads: BookingReads;
  /** Awaited before the panel asks the server anything, because a window prices its minutes off the values on the row. Answers with the steps it could not save. */
  onBeforeBooking: () => Promise<readonly UnsavedStep[]>;
  onBookingChanged: () => void;
  /** Both shapes of the edit: what the boxes will draw, and what a save of them would store. */
  onEdit: (draft: Draft, wire: Draft) => void;
  onRevert: () => void;
  onDuplicate: () => void;
  /** Whether what the delete takes away, this step or its whole commission, holds anything anybody would miss. */
  deleteLosesValues: boolean;
  onDelete: () => void;
}) {
  const { t, lang } = useLanguage();
  const boxId = useId();
  /* `prose`, because this is a line somebody wrote about the step rather than a
     name. The box says nothing under itself, so the one call returns an empty
     control and the label's own text stays the name. */
  const noteBox = fieldMarkup({
    base: boxId,
    caption: t("betaFlowNote"),
    width: "prose",
    drawn: {},
  });
  const [asking, setAsking] = useState(false);
  /** What each option this step can name is called, which the 장비 box's mismatch lines name. The step's own record covers a retired one. */
  const optionNames = new Map<number, string>([
    ...[...Object.values(step.materials), ...Object.values(step.nestedMaterials)].flatMap((view) =>
      view.kind === "listed" && view.label !== null
        ? [[view.id, labelFor({ label: view.label, labelEn: view.labelEn }, lang)] as const]
        : [],
    ),
    ...Object.values(offered)
      .flat()
      .map((option) => [option.id, labelFor(option, lang)] as const),
  ]);
  /** What 식각 대상 막 offers, which is what the etch machines' 식각 가능 물질 are ticked from. */
  const targetMaterials = step.stepType === "etch" ? etchTargetMaterials(offered.substrate ?? [], machines) : [];
  /** Each option's name as stored rather than as this reader's language shows it, which an etch machine's materials are compared with. */
  const storedNames = new Map<number, string>([
    ...[...Object.values(step.materials), ...Object.values(step.nestedMaterials)].flatMap((view) =>
      view.kind === "listed" && view.label !== null ? [[view.id, view.label] as const] : [],
    ),
    ...Object.values(offered)
      .flat()
      .map((option) => [option.id, option.label] as const),
  ]);
  /**
   * The booking that names this step, through the body it is a member of or on
   * its own.
   *
   * IT NO LONGER DECIDES WHETHER THE FORM IS OPEN, which is this unit's whole
   * change. `의뢰 슬롯을 예약하면 왜 파라미터 수정을 못하게 하는지 모르겠음.
   * 파라미터 수정은 가능하게 해야함.` The form went read-only because a booking
   * froze how many of an operator's minutes the work takes and the figure came
   * from these exact values, so a save was a save the server would refuse.
   * setStep accepts it now and bookings.ts re-prices the work and warns with
   * both figures, which is the remedy the owner already chose for an unmet
   * layout rule, so there is nothing left here to shut.
   *
   * What it still decides is what the eyebrow says and what the slot has fixed
   * for the boxes below, which is why it is still read.
   */
  const booking = commission === null ? step.booking : commission.booking;
  /**
   * Whether this step may be taken away, which is the one thing a booking does
   * still refuse. `deleteStep` and `deleteCommission` hand an operator's minutes
   * back, and nothing can warn about that after the fact because the work the
   * reservation described would be gone. So the controls that remove a step stay
   * gated and the boxes that describe one do not.
   */
  const removable = booking === null;
  // A booking takes the delete away, and the confirmation with it, so that
  // cancelling the booking does not bring back a question nobody asked again.
  if (asking && !removable) setAsking(false);
  const spec = STEP_REGISTRY[step.stepType];
  const stepName = `${t(spec.label)} · ${t("betaFlowStepWord")} ${step.position}`;
  const exposedField = fieldsOf(step.stepType).find((field) => field.kind === "exposureLayers");
  const exposed = exposureLayersOf(draft.params.exposedLayers);
  /* The e-beam's own card, which is the photolitho card's sibling and not its
     shape: a dose per group of layers rather than one dose for the step.
     ExposuresField says why they are two cards. */
  const exposuresField = fieldsOf(step.stepType).find((field) => field.kind === "exposureGroups");
  const exposures = exposureGroupsOf(draft.params.exposures);
  /* The custom step's own card, found the way the two lithography cards above
     are: off the field table rather than off a condition on the step type, so
     the day a second type records designer-named figures nothing here changes.
     Its reader keeps a row nobody has named yet, which is what lets the + be
     pressed at all; customQuantitiesOf in step-registry.ts says why. */
  const quantitiesField = fieldsOf(step.stepType).find((field) => field.kind === "quantities");
  const quantities = customQuantitiesOf(draft.params.quantities);
  /* An aligned exposure's mark centres, read off the draft so a mark with one
     centre typed stays in its boxes; the save sends only whole marks. */
  const alignMarksField = fieldsOf(step.stepType).find((field) => field.kind === "alignMarks");
  const alignMarks = marksDraftOf(draft.params[ALIGNMENT_KEYS.marks]);
  /**
   * The recipe this step picks and the stages it holds right now.
   *
   * Off the registry rather than off a condition on the step type, so the two
   * later process types reach this card by declaring a `recipe` and nothing
   * here changes.
   *
   * THE VARIANT COMES OFF THE DRAFT'S OWN PARAMETERS AND NOT OFF THE RECIPE,
   * which `RecipeShape.variantKey` is where the reason is written down. The
   * short of it is that a step naming no recipe has none to ask and a
   * recipe the lab withdraws can no longer be read, and in both cases asking
   * the recipe would leave the card with no figure box on a step that has
   * figures. The pick copies the method down, and after that the step's copy is
   * the answer.
   */
  const recipeCatalog = recipeCatalogOf(step.stepType);
  const recipeStages = recipeStagesOf(draft.params[RECIPE_STAGES_KEY]);
  const stageVariant = stageVariantOf(step.stepType, draft.params);
  /**
   * The catalog holding the recipe a lithography step picks, or null.
   *
   * A SECOND READER BESIDE `recipeCatalog` ABOVE AND NOT A WIDENING OF IT. That
   * one answers "which catalog holds the recipe whose STAGES this step records",
   * and an exposure records none: `recipeShapeOf` is about a stage list and
   * everything downstream of it draws the stage card. An exposure recipe
   * publishes conditions instead, so it needs the catalog and none of the card,
   * and `lithoRecipeCatalogOf` in step-registry.ts is where the pair of them is
   * kept apart.
   */
  const lithoRecipeCatalog = lithoRecipeCatalogOf(step.stepType);
  /* Whichever of the two above this step has, which is the box the recipe rule
     drops the name out of. The two readers stay apart because they answer
     different questions about a recipe, and `recipeChoiceCatalogOf` is the one
     that asks only which box it is. */
  const recipeChoiceCatalog = recipeChoiceCatalogOf(step.stepType);
  /**
   * Which of this step's boxes are not the designer's to type, for a given pick
   * of materials, and what is in them.
   *
   * ONE BUILDER AND TWO CALLS, because the boxes the pane shuts and the figures
   * a save writes over them have to be the same set and used to be two spreads
   * kept in step by a comment. lib/beta/step-locks.ts holds the rule now, which
   * is also what lets a reader on the server ask it: an empty locked box is not
   * a box anybody is owed, and nothing off this pane could tell the two apart.
   *
   * The materials are an argument rather than read off the draft here because
   * the two callers mean different drafts. The pane's boxes answer what the
   * designer is looking at and a save answers what it is about to store.
   */
  function locksFor(materials: Draft["materials"]): ParamLocks {
    return stepLocks({
      stepType: step.stepType,
      commissionedChip,
      fixedChipSizeMm,
      fixedThicknessNm: fixedThicknessForStep(step.stepType, offered.film ?? [], listedIdOf(materials.film)),
      listedSubstrateUm: listedSubstrateForStep(step.stepType, materials.substrate, detailsByOption),
      slotBeamCurrentNa: booking?.window.slot.beamCurrentNa ?? null,
    });
  }

  const fixedThickness = fixedThicknessForStep(
    step.stepType,
    offered.film ?? [],
    listedIdOf(draft.materials.film),
  );
  const locks = locksFor(draft.materials);
  /**
   * The chip size a commissioned chip is cut to, and the beam current a
   * commissioned exposure runs at, read back out of the locks so the sentences
   * about them cannot disagree with the boxes.
   *
   * 의뢰 공정이면 칩 크기를 고정하고, 그 값은 슬롯에 따라 정해진다, and
   * `의뢰공정인 경우엔 애초에 이 파라미터 자체가 입력가능한 란으로 제공되어서는
   * 안됨` for the current. Both are the facility's to decide, so a commissioned
   * chip with no slot booked yet shows the box shut, holding whatever the step
   * already stored, under the sentence that says the slot has not decided yet.
   * A figure typed now is a figure the facility may refuse, which is why the
   * boxes are shut rather than merely advisory.
   *
   * A null current is read for anyway, although the slots table makes it
   * unrepresentable for an e-beam window: `CHECK ((step_type IN
   * ('ebeam_litho')) = (beam_current_na IS NOT NULL))`. The type says a slot
   * may have none, and a reader who has to work out that a CHECK two files away
   * makes the branch dead is a reader doing the database's job.
   */
  const chipSizeLocked = CHIP_SIZE_KEYS.some((key) => key in locks);
  const beamCurrentLocked = BEAM_CURRENT_KEY in locks;
  const slotBeamCurrentNa = locks[BEAM_CURRENT_KEY] ?? null;

  /**
   * What a save would store for a given set of boxes, which is those boxes plus
   * whatever something other than the designer decides, trimmed the way the
   * server trims it.
   *
   * A FUNCTION AND NO LONGER ONE VALUE, which is what autosave needed. Every
   * handler below now has to hand the editor both the boxes it is about to draw
   * and the object a save of them would send, and the second cannot be read off
   * the render that has not happened yet.
   *
   * Two things are written in here and they are the same mechanism from two
   * sides. A film can fix the thickness of the CVD step that names it, and a
   * commission fixes the chip size of its chip's prep step. Both are derived
   * per call rather than written into the draft when the choice was made,
   * because both can change after the step was written: a manager who fixes a
   * film's thickness today has to change what every CVD step naming it says,
   * and a chip booked into a slot this morning is cut to that slot's size
   * rather than to the one somebody typed last week.
   *
   * The trimming is here for a measured reason. Any trim the server does and
   * this does not reads as unsaved forever, because the editor compares this
   * object against the row: a typed name entered as `Ti ` came back as `Ti` and
   * the marker never cleared, and the note has had the same gap since it was
   * added.
   */
  function wireOf(next: Draft): Draft {
    /**
     * The same three boxes the pane shuts, as the figures a save writes into
     * them, which is why this asks the one builder rather than spreading the
     * three arms a second time.
     *
     * Writing them into the wire is what keeps the box the designer reads and
     * the row from being two numbers. Nothing is written where the decider has
     * not decided, so the step keeps whatever it stored.
     *
     * THE SLOT'S CURRENT IS SHOWN AND NEVER WRITTEN. The row keeps the planned
     * one, which is exposure-current.ts's rule, and every page lays the slot's
     * over it on reading. Written here, a memo saved while the step was booked
     * replaced the plan, and after the booking was cancelled the row said the
     * slot's current while this pane said the planned one.
     */
    const forced = Object.fromEntries(
      Object.entries(forcedParams(locksFor(next.materials))).filter(([key]) => key !== BEAM_CURRENT_KEY),
    );
    /**
     * An emptied exposure-layer list, which is the state that means "every
     * layer the slot allows" and has to be stored as absence to mean it.
     *
     * The write schema demands at least one entry, so a stored empty list is a
     * save the server would refuse; dropping the key is also the only way the
     * designer can get back to the default after choosing layers once. Same
     * answer as the metal layers above, for the same two reasons.
     */
    const noneChosen =
      exposedField !== undefined &&
      exposureLayersOf(next.params.exposedLayers).length === 0 &&
      "exposedLayers" in next.params;
    /**
     * An emptied stage list, which no save could store.
     *
     * A clean is at least one stage, so the write guard demands one and an
     * empty array is a save the server would refuse. Dropping the key is also
     * the only way back to "nobody has laid this clean out yet" once the
     * designer has deleted the last stage, and it is the same answer withParam
     * gives an emptied box. The two lists above say it for their own reasons.
     */
    const noStages =
      recipeCatalog !== null &&
      recipeStagesOf(next.params[RECIPE_STAGES_KEY]).length === 0 &&
      RECIPE_STAGES_KEY in next.params;
    /**
     * An emptied exposure list, which is a step nobody has costed yet.
     *
     * The write schema demands at least one group, for the reason a clean
     * demands at least one stage: a step with no group names no dose and is not
     * an exposure. So an emptied card is the key's absence, which is the state a
     * freshly added exposure step is in and the only way back to it.
     */
    const noExposures =
      exposuresField !== undefined &&
      exposureGroupsOf(next.params.exposures).length === 0 &&
      "exposures" in next.params;
    /**
     * An emptied parameter list, which no save could store.
     *
     * The write schema demands at least one entry, so a stored empty array is a
     * save the server would refuse, and dropping the key is the only way back to
     * a custom step that records nothing but its name. Same answer as the three
     * lists above, each of which states it for its own reason.
     */
    const noQuantities =
      quantitiesField !== undefined &&
      customQuantitiesOf(next.params.quantities).length === 0 &&
      "quantities" in next.params;
    /**
     * `defaultedParams` FIRST AND THEN `forced`, which is the order the two
     * mechanisms stand in rather than an arbitrary spread. A default is what an
     * unanswered box opens at and the designer may type over it; a forced value
     * is one something other than the designer decides and overwrites whatever
     * is there. So a default can never win over a lock.
     *
     * It is applied to the WIRE and not only to the boxes, because the pane
     * reads its own boxes off this object: 마스크 타입은 "선택 안 함" 옵션이 없음.
     * 기본은 레지스트 has to be the answer the gate reads, the answer the select
     * shows and the answer the row ends up carrying, and those are one object
     * here. The row gets it on the first save of the step, which is the earliest
     * moment anybody has asked for the step to be written at all.
     */
    const params = {
      ...defaultedParams(step.stepType, next.params),
      ...forced,
    };
    const withExposed = noneChosen ? withParam<unknown>(params, "exposedLayers", undefined) : params;
    const withGroups = noExposures
      ? withParam<unknown>(withExposed, "exposures", undefined)
      : withExposed;
    const withQuantities = noQuantities
      ? withParam<unknown>(withGroups, "quantities", undefined)
      : withGroups;
    /* The marks a save can store, which is the whole ones: a mark with one
       centre typed stays in the draft and off the row, and no whole mark at all
       is the key's absence. */
    const wholeMarks = alignMarksOf(withQuantities[ALIGNMENT_KEYS.marks]);
    const withMarks =
      alignMarksField === undefined
        ? withQuantities
        : withParam<unknown>(
            withQuantities,
            ALIGNMENT_KEYS.marks,
            Object.keys(wholeMarks).length === 0 ? undefined : wholeMarks,
          );
    const trimmed = trimmedParams(
      step.stepType,
      noStages ? withParam<unknown>(withMarks, RECIPE_STAGES_KEY, undefined) : withMarks,
    );
    /**
     * The parameters, with every figure a question above has withheld taken
     * off. The materials below get the same filter against the same table.
     *
     * PEB 여부를 먼저 선택하고, 예를 선택하면 온도와 시간을 설정할 수 있도록.
     * A designer who typed 110 °C and 60 s and then said 안 함 would otherwise
     * leave both figures on the row with no box left to clear them, and the
     * rail would go on printing a bake the step says did not happen. So the
     * save stores what the pane offers, asked of the same table the pack is
     * drawn from. The materials below are filtered against the same table for
     * the same reason and say it in their own words.
     *
     * DROPPED HERE AND NOT IN THE DRAFT, which is that comment's other half:
     * switching back to 함 brings both figures back, because the draft still
     * holds them, and that is what makes the question safe to change your mind
     * about. `offersParam` answers true for every key no gate names, so this
     * filter is the identity on the six step types that gate nothing.
     */
    const stored = Object.fromEntries(
      Object.entries(trimmed).filter(([key]) => offersParam(step.stepType, key, trimmed)),
    );
    return {
      params: stored,
      /**
       * Every box the designer can see, which is the one thing a gated catalog
       * changes about a save.
       *
       * 리프트오프가 아닌 단순증착이면 리프트오프 용액 자체를 선택하지 않음. A
       * designer who named a solvent and then said 단순증착 would otherwise
       * leave it on the row with no box to clear it, and that answer keeps its
       * catalog entry undeletable and prints on the rail. So the save stores
       * what the pane offers, asked of the same table the picker asks.
       *
       * DROPPED HERE AND NOT IN THE DRAFT, deliberately. Switching back to
       * 리프트오프 brings the answer back, because the draft still holds it,
       * which is what makes the question safe to change your mind about. The
       * emptied lists above are dropped in the same place for the same shape of
       * reason.
       */
      materials: Object.fromEntries(
        Object.entries(next.materials)
          .filter(([key]) => offersCatalog(step.stepType, key as CatalogKey, stored))
          .map(([key, choice]) => [key, trimmedChoice(choice)]),
      ),
      note: next.note.trim(),
      equipmentId: next.equipmentId,
      measuredEquipmentId: next.measuredEquipmentId,
      /* Only what the plan still offers, for the reason the parameters above
         are filtered: a figure the plan withdrew, or a coat stage it dropped,
         leaves nothing on the row that no box could clear. */
      actual: offeredMeasurement(step.stepType, stored, next.actual),
    };
  }

  /** One place the two shapes travel together, so no handler can send the boxes and forget the wire. */
  function edit(next: Draft) {
    onEdit(next, wireOf(next));
  }

  // Every box on this step that something other than the designer decides,
  // which is the same set `forced` writes into because both read one record. A
  // box cannot be written by one and left open by the other now that neither
  // spreads the arms itself.
  //
  // The kind of exposure as well, while a window holds the body: the seat a
  // loading gave it is the one fact a re-price cannot restate, and setStep
  // refuses the change for the same reason.
  const lockedParams: readonly string[] = [
    ...lockedKeys(locks),
    ...(commission === null || commission.booking === null ? [] : [ALIGNMENT_KEYS.kind]),
  ];
  /**
   * The stages the recipe this draft names publishes, or null when no recipe is
   * in play.
   *
   * Off the draft rather than off the row, the way the developer narrowing is,
   * so the sentence answers the recipe the designer is looking at rather than
   * the one the last save stored. An empty list is the one case worth a
   * sentence: a pick that visibly filled nothing in reads as the feature being
   * broken.
   */
  const publishedStages =
    recipeCatalog === null
      ? null
      : recipeStagesForStep(
          step.stepType,
          offered[recipeCatalog] ?? [],
          listedIdOf(draft.materials[recipeCatalog]),
        );
  /**
   * What an exposure recipe this draft names fills in, read for the sentence
   * rather than for the copy.
   *
   * Off the draft rather than off the row, which is what the stages above do and
   * for their reason: the sentence has to answer the recipe the designer is
   * looking at. A recipe published with nothing in it is the one case worth
   * saying out loud, because a pick that visibly filled nothing in reads as the
   * feature being broken. The copy itself happens once, in `setMaterial`.
   *
   * ON THE TWO EXPOSURES ALTHOUGH THE COPY BELOW IS ON ALL SIX, because this is
   * the sentence and not the copy. A stage recipe that publishes nothing already
   * says so through `publishedStages` one reader up, and asking `recipeSeedOf`
   * here as well would print two sentences for one empty recipe: an exposure
   * recipe is the one kind whose empty case no other reader can see.
   */
  const publishedDefaults =
    lithoRecipeCatalog === null
      ? null
      : recipeSeedOf(
          step.stepType,
          offered[lithoRecipeCatalog] ?? [],
          listedIdOf(draft.materials[lithoRecipeCatalog]),
          offered,
        );
  /**
   * The dose a newly added exposure opens at, or null.
   *
   * Off the draft for the reason above, and read here rather than written into
   * the step when the recipe was picked: 새로 레이어를 추가할 때 디폴트로 설정되는
   * 도즈값이 이 레시피에 속한 값으로 설정됨. `lithoDoseDefaultOf` is where the
   * whole of why a dose cannot be seeded onto this step is written down.
   */
  const doseDefault =
    lithoRecipeCatalog === null
      ? null
      : lithoDoseDefaultOf(
          step.stepType,
          offered[lithoRecipeCatalog] ?? [],
          listedIdOf(draft.materials[lithoRecipeCatalog]),
        );
  /**
   * The etch recipe this draft names, resolved.
   *
   * Off the draft rather than off the row, for the reason the cleaning defaults
   * above are: the conditions and the predicted depth have to answer the recipe
   * the designer is looking at rather than the one the last save stored.
   */
  const etchRecipe = etchRecipeForStep(
    step.stepType,
    offered.etch_chemistry ?? [],
    listedIdOf(draft.materials.etch_chemistry),
  );
  const toSave = wireOf(draft);
  /** The parameters as the boxes show them, which for a booked exposure is at its slot's current and not the stored one. */
  const shownParams = paramsAsRun(step.stepType, toSave.params, slotBeamCurrentNa);
  const measuredBoxes = measuredBoxesOf(step.stepType, toSave.params);
  /* Every stage naming a resist, so the figures line up with what the save
     stores; a protectant's row is the one not drawn. 레지스트(보호제 제외). */
  const coatRows = measuresResistThicknesses(step.stepType) ? coatRowsOf(toSave.params) : [];
  const coatFigures = rowThicknesses(coatRows, resistThicknessesIn(draft.actual));
  const coatTyping = rowsTakingTyping(coatRows, coatFigures);
  const drawnCoatRows = coatRows.flatMap((row, at) =>
    row.resist.kind === "listed" && isProtectant(detailsByOption.get(row.resist.optionId) ?? {})
      ? []
      : [{ row, at }],
  );
  const etchLine = etchMeasurement === null ? null : etchResultLine(etchMeasurement, t);
  /* Off the wire rather than off the draft, which the mask type's default
     forced and which is also what every box on this pane already reads. The
     card has to answer the question the designer has just answered, and on a
     step that has answered nothing that question is 레지스트 because
     `defaultedParams` put it there. */
  const maskType = maskTypeOf(toSave.params);
  const etchMask = etchMaskFor(toSave.params, toSave.materials);
  /**
   * Where this edit stands, as one value.
   *
   * `storableEdit` is asked here on exactly the object the editor was handed on
   * the last keystroke, which is `wireOf` of this same draft, so the word the
   * pane says and the decision the editor took cannot disagree. The two notices
   * below name the cases a designer reaches most; this says that nothing is on
   * its way, which no notice does.
   */
  const standing = standingOf({
    save: save?.kind ?? null,
    dirty,
    storable: storableEdit(step.stepType, toSave),
  });
  const standingSays = STANDING_SAYS[standing];
  /* There is no stage notice here, and the gate that used to pick which of two
     `stages` lists to complain about went with it: all three are recipe stages
     now, and RecipeStagesField says what a stage of any of them is missing,
     inside the card the designer is reading. */
  /**
   * Every box on the pane that a save would send, not only the materials map.
   * 기타 chosen with nothing typed in it is a value the server refuses.
   *
   * `toSave.materials` AND NOT `draft.materials`, which a gated box forced. A
   * blank 기타 typed into the liftoff solvent and then hidden by 단순증착 would
   * otherwise hold every later save of the step with nothing on screen to fix,
   * and the wire is the object the refusal would be about anyway.
   */
  const blankTyped = hasBlankTypedChoice([
    ...Object.values(toSave.materials),
    // A stage's materials too, read through the registry rather than named, so
    // a polish stage's pad is covered the day it arrives.
    ...recipeStages.flatMap((stage) =>
      stageMaterialsOf(step.stepType).map((catalogKey) => stage[catalogKey] as Choice | undefined),
    ),
  ]);
  /**
   * One box, and on the one answer that opens two more boxes, the standard
   * figures they open with.
   *
   * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로
   * 뜨게 하면 좋겠는데. The resist masking this etch is what knows the standard
   * bake, so saying 레지스트 here is what makes the pair readable AND is the
   * moment there is something to read. The copy is `seededHardBake`'s, which
   * fills an empty box and never overwrites a figure the designer typed.
   *
   * ON THE ANSWER AND NOT ON EVERY RENDER, deliberately. A figure recomputed per
   * render would fight the designer's own typing, and an empty box after they
   * cleared one would refill itself. A designer who wants the standard back
   * answers the question again, which `seededHardBakeForEtch` reads off the bag
   * carrying the new answer and was the whole of the bug it closes.
   *
   * THE MATERIALS GO IN BECAUSE THE RESIST IS A BOX ON THIS STEP NOW, and they
   * are computed first so the one `edit` call sends a bag seeded against the map
   * it travels with. `setMaterial` below fires the same seed for the same
   * reason, on the one box that changes which standard there is to read.
   */
  function setParam(key: string, value: unknown) {
    const next = withParam(draft.params, key, value);
    const materials = materialsAfter({ kind: "param", key });
    const seeded =
      key === MASK_TYPE_KEY
        ? seededHardBakeForEtch(
            next,
            step.stepType,
            offered.resist ?? [],
            materials,
          )
        : next;
    edit({ ...draft, params: seeded, materials });
  }

  /**
   * The materials map after an edit of the designer's, which is the map it was
   * unless the edit stops the step's recipe name being true.
   *
   * THE OWNER'S RULE IS APPLIED HERE AND NOWHERE ELSE ON THIS PANE, which is the
   * whole of what the unit is. He wrote it six times, once per process, and the
   * decision about which values it reaches is `recipeOwnershipOf`'s; this is the
   * one place a value a designer touched turns into the box dropping its name.
   * A second application would be the pane copying the owner's own repetition,
   * and the two copies would be free to disagree.
   *
   * DROPPING THE NAME IS THE WHOLE OF THE FLIP, and the box then reads 직접입력
   * rather than 선택 안 함 because the values the designer wrote are still there.
   * recipe-ownership.ts is where that reading lives and says why it is derived
   * rather than stored. Nothing else is cleared: 선택 안 함 COPIES NOTHING AND
   * CLEARS NOTHING is `setMaterial`'s rule below and this keeps it, because a
   * control that wiped the work it was invoked over would destroy the reason it
   * exists.
   */
  function materialsAfter(slot: RecipeSlot): Draft["materials"] {
    if (recipeChoiceCatalog === null || !editDropsRecipeChoice(step.stepType, slot)) {
      return draft.materials;
    }
    return withParam<Choice>(draft.materials, recipeChoiceCatalog, undefined);
  }

  /**
   * One list parameter, where an emptied list is sent as the key's absence.
   *
   * ONE FUNCTION FOR THE FOUR LISTS THIS PANE EDITS, which were four copies of
   * one body. A recipe's stages, an exposure's layers, an e-beam step's doses
   * and a custom step's figures each wrote the same `withParam` with the same
   * emptied-list arm and the same two sentences about why. `wireOf` drops an
   * empty list on the way out too, and both are needed: this keeps the draft and
   * the wire saying the same thing, and that one covers a row that already holds
   * a list. Collapsing them is also what puts every one of them behind the one
   * recipe rule above rather than three of the four being left out of it.
   */
  function setListParam(key: string, next: readonly unknown[]) {
    setParam(key, next.length === 0 ? undefined : next);
  }

  /** The stages of this step's recipe, which is the one list of the four the recipe owns, so editing one drops the recipe's name. */
  function setRecipeStages(next: readonly RecipeStage[]) {
    setListParam(RECIPE_STAGES_KEY, next);
  }

  /** The layers this exposure writes. No recipe publishes them, so this list is the designer's alone and editing it says nothing about the recipe. */
  function setExposedLayers(next: readonly ExposureLayer[]) {
    setListParam("exposedLayers", next);
  }

  /**
   * The doses this exposure writes.
   *
   * THE OWNER'S ONE EXCEPTION PASSES THROUGH HERE AND IS NOT WRITTEN HERE.
   * 도즈를 바꾸는 것은 직접입력으로 바뀌지 않음, and this setter needs no arm for
   * it: an e-beam recipe publishes one dose and a step holds a list of them, so
   * `exposures` is a key no recipe owns and `recipeOwnershipOf` reports the dose
   * as seeded rather than owned. A condition on the step type here is exactly
   * what that reader exists instead of.
   */
  function setExposures(next: readonly ExposureGroup[]) {
    setListParam("exposures", next);
  }

  /** The figures this custom step records. A custom step picks no recipe, so there is nothing for an edit here to contradict. */
  function setQuantities(next: readonly CustomQuantity[]) {
    setListParam("quantities", next);
  }

  /** An aligned exposure's mark centres, as typed. */
  function setAlignMarks(next: MarksDraft) {
    setParam(ALIGNMENT_KEYS.marks, Object.keys(next).length === 0 ? undefined : next);
  }

  /**
   * One pick, which on a step that records stages is also the stages that
   * recipe publishes.
   *
   * ONE `edit` CALL AND NOT TWO. The editor's pending slot holds one edit and
   * its timer restarts on each call, so two calls would still post once; what
   * two would get wrong is the draft, because each computes its next state from
   * the same `draft` this render closed over and the last would land alone.
   *
   * A LISTED RECIPE REPLACES THE WHOLE LIST, deliberately. A piranha then a
   * rinse is not an SC-1 then a rinse, and a designer asking for the second
   * recipe is asking for its sequence. After the copy the stages are theirs:
   * the stored choice records where they came from and stops being
   * authoritative, which is what lets every figure in them be typed over.
   *
   * 선택 안 함 COPIES NOTHING AND CLEARS NOTHING, which is what makes it the
   * answer for 세정 단계와 세정 용액을 바닥부터 짤 수 있음. It is a statement
   * about what the designer may do and not an instruction to throw away what
   * they have already done: on a fresh step the list is empty already, and on a
   * step they have built by hand wiping it would be the control destroying the
   * work the control exists for.
   *
   * IT IS ALSO THE ONE OPTION THAT NOW READS TWO WAYS, and that is this unit
   * rather than a second behaviour. Clearing nothing is what lets a step keep
   * the values the designer wrote, and a recipe box holding no recipe over
   * values somebody wrote is 직접입력: `unnamedRecipeAnswerOf` reads it and
   * MaterialPicker names the option for it. It reads that way **before** this
   * function runs as well, which is what stops the option renaming itself as a
   * result of being picked, and its own docblock holds why. The six recipe boxes no longer offer
   * a free name at all, so a typed answer arrives here only from a material box
   * or from a row the lab published before the change, and either is handled the
   * same way it always was. `offersTypedChoice` is where that rule lives.
   *
   * A RECIPE THAT PUBLISHES NO STAGES ALSO COPIES NOTHING, for the reason
   * recipeStagesForStep gives: a manager puts the name on the list and fills
   * the sequence in as the lab writes it down, so a pick must not be able to
   * wipe a designer's stages with a list nobody has typed yet. The pane says so
   * out loud instead.
   */
  function setMaterial(catalogKey: CatalogKey, choice: Choice | undefined) {
    const picked = catalogKey === recipeCatalog ? (offered[catalogKey] ?? []) : [];
    const seeded =
      catalogKey === recipeCatalog
        ? recipeStagesForStep(step.stepType, picked, listedIdOf(choice))
        : null;
    /**
     * What the picked recipe fills in, which is the third thing a pick copies
     * and the first that reaches the materials map as well as the parameters.
     *
     * 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨, and
     * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터.
     * ASKED OF THE BOX THAT IS THIS STEP'S RECIPE BOX RATHER THAN OF THE EXPOSURE
     * ONE, which is the whole of what makes the second sentence true on screen:
     * keyed on `lithoRecipeCatalog` the coating pick skipped this line, so a step
     * naming a recipe that says 예 at 180 °C stored 아니오, and the designer who
     * typed the recipe's own answer into the box dropped the recipe's name by
     * doing it. `recipeChoiceCatalogOf` is the reader that answers for all six.
     *
     * It is computed before the two writes below so the resist this pick seeds
     * lands in the same `edit` call as the figures: two calls would each compute
     * from the `draft` this render closed over and the last would land alone,
     * which is what the stages' own comment above says one level up.
     *
     * THE SEED IS WRITTEN OVER THE DESIGNER'S OWN ANSWER WHERE THE RECIPE HAS
     * ONE, which `recipeSeedOf` is where the argument lives: asking for a
     * recipe is asking for its conditions. 하지만 사용자가 레시피 설정된 디폴트
     * 값을 수정할 수 있음 is what comes after, and it is every box on the pane
     * being ordinary again.
     *
     * Null copies nothing, which is the box holding no recipe, a recipe the lab
     * has withdrawn, and every box that is not this step's recipe box. Those
     * all leave the step saying what it already said, for the reason a pick that
     * copies no stages leaves the stages alone. The first of the three used to
     * read as two states here, 선택 안 함 and 기타(직접입력); they were one
     * absence then and the box no longer offers the second name at all.
     */
    const recipeSeed =
      catalogKey === recipeChoiceCatalog
        ? recipeSeedOf(step.stepType, offered[catalogKey] ?? [], listedIdOf(choice), offered)
        : null;
    /**
     * The method the recipe names, copied down beside its stages.
     *
     * A SECOND THING THE PICK COPIES, AND IT IS COPIED FOR THE SAME REASON THE
     * STAGES ARE. 증착 레시피 단에서 증착 방식을 지정해야 함, so the recipe is
     * where the manager says it; what makes the step keep a copy is that a
     * designer who names no recipe has none to ask and a recipe the lab
     * withdraws stops being readable, and `RecipeShape.variantKey` is where
     * that is written out in full.
     *
     * Absent copies nothing, which is the box holding no recipe and a recipe
     * whose method the manager has not picked. Those all leave the step saying
     * what it already said, for the reason a pick that copies no stages leaves
     * the stages alone: the control must not destroy the work the control exists
     * for.
     */
    const method = recipeVariantForStep(step.stepType, picked, listedIdOf(choice));
    const withStages =
      seeded === null || seeded.length === 0
        ? draft.params
        : withParam<unknown>(draft.params, RECIPE_STAGES_KEY, seeded);
    const withMethod =
      method === null ? withStages : withParam<unknown>(withStages, method.key, method.value);
    /* The box the designer actually used, which is what the recipe rule is asked
       about. The seeds below are consequences of a pick rather than edits of
       theirs, so they are deliberately not asked: a recipe seeds the slots it
       owns, the coating's eight among them, and treating those writes as edits
       would make every pick clear itself one line later. Picking the recipe box
       itself never drops the pick, because no recipe publishes a field keyed by
       its own catalog, which recipe-ownership.test.ts holds for all six. */
    const kept = materialsAfter({ kind: "material", catalogKey });
    /* Through `withParam` and last, for two reasons. 선택 안 함 is the absence
       of the value rather than a key holding undefined, which is that
       function's whole rule; and the pick landing after the seed is what stops
       a recipe that somehow published an answer for its own catalog from
       overwriting the box the designer just used. */
    const materials = withParam(
      { ...kept, ...recipeSeed?.materials },
      catalogKey,
      choice,
    );
    const params = { ...withMethod, ...recipeSeed?.params };
    /**
     * The standard bake of the resist this step now names, on the one box that
     * changes which resist that is.
     *
     * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로
     * 뜨게 하면 좋겠는데. The etch names the resist itself now, so the mask type
     * is no longer the only moment a standard becomes readable: a designer who
     * switches the mask from ZEP520A to ma-N 2403 has a different lab standard
     * from that keystroke on, and `setParam`'s own seed cannot see it.
     *
     * ON THIS ONE CATALOG AND NOT ON EVERY PICK, which keeps `setParam`'s rule
     * intact. A seed on any material pick would refill a bake box the designer
     * had cleared the next time they touched the recipe select, which is the
     * per-render behaviour that comment rules out.
     */
    const seededBake =
      catalogKey === MASK_MATERIAL_CATALOGS.resist
        ? seededHardBakeForEtch(
            params,
            step.stepType,
            offered.resist ?? [],
            materials,
          )
        : params;
    /* The etch recipe's 식각 대상 fills an empty 식각 대상 막. */
    const seededTarget =
      catalogKey === "etch_chemistry"
        ? seededTargetFilm(seededBake, offered[catalogKey] ?? [], listedIdOf(choice), targetMaterials)
        : seededBake;
    /* A substrate the lab lists fills the thickness through its lock, and any
       other one is a different piece whose thickness nobody has typed yet, so
       the last one's figure does not stay in the box. */
    const ownThickness =
      catalogKey === "substrate"
        ? withParam<unknown>(seededTarget, SUBSTRATE_THICKNESS_KEY, undefined)
        : seededTarget;
    /* 전용 레시피 linked to exactly one machine fills an empty 장비 box, and
       never replaces a machine already picked. */
    const group = machineGroupOfStep(step.stepType);
    const pickedId = listedIdOf(choice);
    const filled =
      draft.equipmentId !== null || group === null || pickedId === undefined
        ? null
        : soleMachineForRecipe(group, machines, catalogKey, pickedId);
    edit({ ...draft, materials, params: ownThickness, equipmentId: filled ?? draft.equipmentId });
  }

  return (
    <div className="flow-detail-inner">
      <header>
        {/* THREE FACTS THROUGH THE DECLARATION, which also binds `스텝 5 / 6`
            together. The run is short enough that no width this surface is read
            at wraps it, measured 172.7px wide against a 250px line at 320 in
            both themes; the English eyebrow is uppercase micro-legal with its
            own tracking and has no such margin, and a figure parted from its
            total is the defect fact-run.ts exists for.

            The second fact is that this step is a member of a body, said here
            rather than on each rail row: the rail says a step is a member, the
            pane says what the body is, and saying it on all three rows would
            print one answer three times.

            WHICH KIND OF EXPOSURE IS NO LONGER IN THIS RUN. It was the third
            of these four pieces and it is a badge beside the title now; the
            comment over that badge says why. What is left here is the three
            facts about where this step sits, which is what an eyebrow is.

            The third is `슬롯 예약됨` and not the panel's own heading, which is
            what this said while the two were one key. The heading below is a
            title over a list of facts and reads as one; in a run of eyebrow
            words it has to be the word for the state, beside `슬롯 미지정`,
            which is its own opposite. */}
        <span className="flow-eyebrow">
          {factRun([
            `${t("betaFlowStepWord")} ${step.position} ${t("betaFlowOf")} ${totalSteps}`,
            ...(commission === null ? [] : [t("betaFlowCommissionMemberOf")]),
            ...(booking
              ? [t("betaBookSlotted")]
              : commission === null
                ? []
                : [t("betaBookUnslotted")]),
          ])}
        </span>
        <div className="step-title">
          {/* Focusable by the editor and not by Tab: where a reader lands when
              the control they pressed went away with the pane it was on. */}
          <h1 className="display-md" tabIndex={-1}>
            {t(spec.label)}
          </h1>
        </div>
        {/* 각 공정별로 편집 step이 있잖아? 거기서 각 공정 설명 페이지로 가는 링크만
            걸어주면 될 것 같아. 여기 눌러서 내용 읽어보고 뒤로가기 하면 편집하던
            페이지로 돌아와서 편집 계속할 수 있도록.

            INSIDE THE STEP'S OWN SENTENCE AND NOT UNDER IT, which is the owner's
            second reading of the same link. `텍스트 링크 이름이 너무 길고
            난잡해보여 [...] 그 문구를 더 이어 쓰는게 나아보여. 예를 들어 칩
            준비면 "기판을 고르고 알맞은 크기의 칩을 준비합니다. 이 공정 자세히
            알아보기" 이런 식으로.` Standing on a line of its own it was a
            paragraph, and a paragraph is a thing a reader is asked to read; as
            the tail of the sentence it is a way on from an answer already given.

            IT IS SMALLER AND IT IS UNDERLINED, AND ONE OF THOSE WAS ASKED FOR.
            `조그만한 글씨여도 상관없을것같음`: `.text-link` declares
            `font: var(--type-body)` at a specificity the container cannot beat,
            so on its own line this link rendered 17px inside a 13px pane, which
            is the `큰 글씨` the owner read. The underline is the half nobody
            asked for and the half a reader needs, because inside a sentence the
            link has no position left to identify it. design-system.css's
            prose-link rule carries both and says what each was measured at.

            All eleven types have a page; four of them also carry the owner's
            long description, and the link does not say which, because a link
            that appeared on four panes and not the other seven would read as
            the other seven having no reference page.

            AN `<a>` AND NOT A `Link`, WHICH IS MEASURED AND IS THE WHOLE OF
            WHETHER THE ROUND TRIP WORKS. Both forms save the edit: this editor
            autosaves on an 800 ms debounce, `editDraft` queues a storable edit,
            and the effect at the bottom of FlowEditor.tsx flushes that queue
            both on unmount and on `pagehide`, so the keystroke lands either way.
            What differs is what the reader sees when they come back.

            Measured on chip 1's prep step at 8097, typing `22` into 칩 가로 and
            pressing inside the debounce. Through `next/link` the row read
            `{"chipWidthMm":22}` and the box after the browser's Back read **""**,
            because App Router serves back/forward from its own router cache and
            that cache was filled before the save; a reload then showed 22. A
            designer in that second would read their edit as lost and type it
            again. Through a plain `<a>` the press is a document navigation, so
            `pagehide` fires, the beacon goes, and Back is the browser's own
            restore, which brings the page back with the value on it.

            THE SAME STALENESS IS ALREADY ON THIS PAGE THROUGH THE BAR. Measured
            the same way through 공정 정보 in the nav: row `{"chipWidthMm":19}`,
            box after Back `""`. That is a `Link` too and is not this unit's to
            change, but it is why the trade here is not an arbitrary one.

            The way back is the browser's own back button, which is what the
            owner asked for. An edit the row would refuse is never in the queue
            and goes with the document, which is what already happens when a
            designer closes the tab. */}
        <p className="step-sum">
          {t(spec.help)}{" "}
          <a className="text-link" href={`/steps/${step.stepType}`}>
            {t("betaFlowStepTypeLink")}
          </a>
        </p>
        {/* Said once, on whichever member is open, rather than as a heading
            above the three. The pane shows one step at a time, so the reader
            who lands on the etch has to be told here that it is not a loose
            etch; a heading over a body they cannot see would be a heading over
            nothing. */}
        {commission === null ? null : (
          <p className="step-sum body-note">{t("betaFlowCommissionBody")}</p>
        )}

        {/* WHICH BOXES THE COUNT IN THE RAIL MEANS, which is D323. The rail
            row says `3 칸 미입력` and has room for nothing more, so a designer
            who pressed it to find out which three was told nothing further.

            IN THE PANE AND NOT IN A `title` ON THE ROW. A tooltip is reachable
            by a pointer and by nothing else: a phone reader gets nothing at all
            and a keyboard reader gets nothing until the browser decides to show
            one. The press that opens this pane is the press the designer was
            already making, and it lands them on the form holding those boxes.

            Directly under the step's own sentence and above every box, because
            a designer scrolling a coat's two stages should not have to reach
            the bottom to learn what is missing from the top.

            `betaFlowOwedBoxesLead` AND NOT A SECOND KEY. The operator's holding page
            names the same boxes off the same judge, and two spellings of one
            sentence is how the manager on the phone and the designer at the
            screen come to be talking about different boxes.

            The hue is on an inner span and `.step-sum` on the paragraph, which
            is not a style choice: both rules are one class deep and
            `.step-sum`'s own `color` is declared later in design-system.css, so
            the two on one element resolve to the muted ink and the warn class
            draws nothing. `HeldStepFacts` carries the measurement.

            `factRun` for the reason every run on this surface takes it: a box
            and the stage it is in are one address, and a plain join offers the
            browser a break inside it. */}
        {owed.length === 0 ? null : (
          <p className="step-sum">
            <span className="fact-warn">{`${t("betaFlowOwedBoxesLead")}: ${factRun(owed)}`}</span>
          </p>
        )}
      </header>

      <EquipmentField
        stepType={step.stepType}
        machines={machines}
        picked={draft.equipmentId}
        stored={step.equipment}
        choices={stepChoicesOf(step.stepType, draft.materials, draft.params, (id) => storedNames.get(id))}
        optionNames={optionNames}
        editable
        busy={busy}
        onPick={(equipmentId) => edit({ ...draft, equipmentId })}
      />

      {/* The materials, and the one parameter a material's box brings with it.
          현상액 시간 조건은 현상액 오른쪽에 오게 하는게 맞음: the develop time is
          drawn inside this row rather than in the pack below, which is why the
          picker reads `toSave.params` and `setParam` the same way the pack
          does. Which parameter travels with which box is flow-fields.ts's
          table, not a case here. */}
      <MaterialPicker
        stepType={step.stepType}
        chosen={draft.materials}
        recorded={step.materials}
        recordedInParams={step.nestedMaterials}
        offered={offered}
        targetMaterials={targetMaterials}
        limitTo={limitTo}
        params={toSave.params}
        locked={lockedParams}
        editable
        busy={busy}
        onPick={setMaterial}
        onSetParam={setParam}
      />

      {/* Directly under the recipe box that seeds it, because the card is what
          that box filled in and a designer reading down the pane is reading
          the sequence they just chose. */}
      {recipeCatalog === null ? null : (
        <RecipeStagesField
          recipeCatalog={recipeCatalog}
          variant={stageVariant}
          stages={recipeStages}
          offered={offered}
          detailsByOption={detailsByOption}
          recorded={step.nestedMaterials}
          editable
          busy={busy}
          onChange={setRecipeStages}
        />
      )}

      {/* It was once the one control on this pane a booking did not shut, and
          the exception is gone because the rule is: nothing here goes read-only
          for a booking any more. What is left of the original reasoning is why
          the upload route has no unbooked check of its own, which was never
          needed and now could not be added without contradicting the form
          beside it. The designer's order of work is to take the dicing date and
          then send the facility the sheet. */}
      {carriesRequestDocument(step.stepType) ? (
        <RequestDocumentField stepId={step.id} file={step.requestFile} editable={!busy} />
      ) : null}

      {exposedField ? (
        <ExposureLayersField
          layers={exposed}
          measured={layoutLayers}
          patternFileId={layoutPatternFileId}
          editable
          busy={busy}
          onChange={setExposedLayers}
        />
      ) : null}

      {/* In the same place on the pane as the photolitho card above, because the
          two answer the same question about a lithography step and a designer
          who works on both should find the answer in one place. The dose boxes
          are inside this card rather than in the parameter pack below it, which
          is the whole of what moved: 노광할 dose를 선택하고, 레이어를 맞추어
          선택해주면. */}
      {exposuresField ? (
        <ExposuresField
          groups={exposures}
          measured={layoutLayers}
          patternFileId={layoutPatternFileId}
          doseDefault={doseDefault}
          editable
          busy={busy}
          onChange={setExposures}
        />
      ) : null}

      {fixedThickness === null ? null : (
        <p className="step-sum">{t("betaFlowThicknessFixed")}</p>
      )}
      {/* ONLY WHILE NO SLOT HAS DECIDED, because the sentence for the other
          half is deleted: `"의뢰 공정이라 칩 크기는 슬롯이 정합니다. 슬롯이
          요구하는 크기에 맞춰 잘라 오세요." -> 문구 삭제`. A booked commissioned
          prep step therefore shows two shut boxes carrying the slot's figure
          with nothing saying so. That is the owner's call and not an oversight;
          the only other place the figure is named is the slot picker's 칩 크기
          row, which states it as a fact about the window and asks nothing. */}
      {chipSizeLocked && fixedChipSizeMm === null ? (
        <p className="step-sum">{t("betaFlowChipSizeSlotUnknown")}</p>
      ) : null}
      {/* The same sentences in the same place for the same reason, which is what
          makes the locked box below read as a decision rather than as a disabled
          control. Three here and not a pair, because the box below may hold a
          figure no slot has confirmed; `beamCurrentSource` holds the rule. */}
      {beamCurrentLocked ? (
        <p className="step-sum">{t(beamCurrentSource(slotBeamCurrentNa, toSave.params))}</p>
      ) : null}
      {/* Above the boxes, beside the line that says a film fixed a thickness and
          the one that says no slot has fixed a chip size yet, because all of
          them answer the same question about the form under them, which is where
          a value in it came from. The difference this one states is that the
          answer does not bind: it is said only for a published recipe with
          nothing in it, which is the one pick that visibly fills nothing in and
          would otherwise read as the feature being broken. */}
      {publishedStages !== null && publishedStages.length === 0 ? (
        <p className="step-sum">{t("betaFlowRecipeStagesNone")}</p>
      ) : null}
      {/* The same sentence for the recipe kind that publishes conditions rather
          than stages, beside it and for its reason. A recipe the manager has
          named and not filled in leaves every box on this pane where it was,
          which on this surface is indistinguishable from a pick that failed.
          THE DOSE IS IN THE TEST although it is in neither bag, because a recipe
          that publishes only an e-beam dose has published something: the next
          dose the designer adds opens at it, so the sentence would be false. */}
      {publishedDefaults !== null &&
      doseDefault === null &&
      Object.keys(publishedDefaults.params).length === 0 &&
      Object.keys(publishedDefaults.materials).length === 0 ? (
        <p className="step-sum">{t("betaFlowLithoRecipeNothing")}</p>
      ) : null}
      <StepParamFields
        stepType={step.stepType}
        params={shownParams}
        editable
        busy={busy}
        locked={lockedParams}
        after={
          exposuresField
            ? {
                [BEAM_CURRENT_KEY]: (
                  <ExposureTimeBox
                    reservation={estimateStepExposure({
                      layers: layoutLayers.map(({ areaUm2, ...measured }) => ({
                        ...measured,
                        area_um2: areaUm2,
                      })),
                      plannedParams: shownParams,
                    })}
                  />
                ),
              }
            : undefined
        }
        onSet={setParam}
      />

      {/* Under the pack, whose last box is 노광 종류, and only while that box
          says 정렬 노광: GATED_BY in flow-fields.ts offers the marks on that
          answer alone. */}
      {alignMarksField !== undefined &&
      offersParam(step.stepType, ALIGNMENT_KEYS.marks, toSave.params) ? (
        <AlignMarksField marks={alignMarks} busy={busy} onChange={setAlignMarks} />
      ) : null}

      {/* UNDER THE PARAMETER PACK AND NOT ABOVE IT, which is the opposite of
          where every other list card on this pane sits and is the step's own
          order rather than a slip. The pack holds one box on this step type and
          it is 공정 이름, which is what the step IS; the parameters are figures
          about it, so a card drawn above the name would ask for the numbers
          before asking what they are numbers of. The other cards go first
          because the figures left in the pack below them belong beside the
          card's own, which is not the case here. */}
      {quantitiesField ? (
        <CustomQuantitiesField
          quantities={quantities}
          units={offered.unit ?? []}
          busy={busy}
          onChange={setQuantities}
        />
      ) : null}

      {/* Under the one box rather than above it, which is the opposite of where
          the three lines about a fixed thickness and a slot's chip size sit, and
          deliberately. Those three answer a question about the form below them,
          which is where a number in it came from. These answer a question about
          the form above: what the recipe does with the seconds just typed. The
          conditions card leads, because a designer checks the recipe is the one
          they meant before reading what it predicts.

          Absent entirely when no recipe is named, because every figure on it is
          the recipe's and the picker at the top of the pane already shows the
          box empty. A card of 적혀 있지 않음 rows under an unanswered picker
          would be the page blaming a recipe nobody chose. */}
      {etchRecipe === null ? null : (
        <EtchOutlook
          recipe={etchRecipe.details}
          recipeName={labelFor(etchRecipe, lang)}
          durationS={toSave.params.durationS}
          maskType={maskType}
          mask={etchMask}
          fit={etchFit}
        />
      )}

      {/* 작업 전 계획, 작업 후 실측. The measured boxes open once the flow's
          frontier covers this step, and stay open on a step that already holds
          a measurement so rewinding the frontier never hides one.

          `실제 수행값 · 아직 수행된 것이 없습니다. 여기 적힌 값은 계획입니다.`
          stood on this pane once and the owner struck it: `이 문구는 왜
          넣은겨? 넣지마.` So the heading is one word, a box says nothing about
          being empty, and the plan sits in each box as its placeholder rather
          than in a sentence.

          A step that already names a measuring machine keeps the section with
          no box in it, so a machine recorded before its process lost its
          measured boxes can still be seen and cleared. */}
      {(measuredBoxes.length > 0 || drawnCoatRows.length > 0 || step.measuringEquipment !== null) &&
      (step.done || step.actualParams !== null || step.measuringEquipment !== null) ? (
        <>
          <p className="caption-strong">{t("betaFlowMeasured")}</p>
          {measuredBoxes.length > 0 ? (
            <FieldBoxes
              fields={measuredBoxes}
              values={draft.actual}
              editable
              busy={busy}
              measured={{
                planned: Object.fromEntries(
                  measuredBoxes.map((box) => [
                    box.key,
                    box.plannedFrom === undefined ? undefined : toSave.params[box.plannedFrom],
                  ]),
                ),
                word: t("betaFlowMeasured"),
              }}
              onSet={(key, value) => edit({ ...draft, actual: withParam(draft.actual, key, value) })}
            />
          ) : null}
          {/* One row per resist stage, numbered as the coat card numbers it: the
              resist and the speed its stage was planned at, assigned rather
              than typed, then the thickness measured at that speed. All three
              carry the measured word because all three are the stored point,
              and so none answers to the name of the stage's planned box. */}
          {drawnCoatRows.map(({ row, at }) => (
            <div className="recipe-stage" key={row.stage}>
              <span className="stage-index">{row.stage}</span>
              <FieldBox
                field={{ key: "resist", label: "betaCatalogResistOnly", kind: "text" }}
                value={row.resist.kind === "typed" ? row.resist.text : optionNames.get(row.resist.optionId)}
                indexedAs={row.stage}
                writable={false}
                busy={busy}
                measuredAgainst={{ planned: undefined, word: t("betaFlowMeasured") }}
                onSet={() => undefined}
              />
              <FieldBox
                field={{ key: "rpm", label: "betaFlowFieldRpm", kind: "integer" }}
                value={row.rpm}
                indexedAs={row.stage}
                writable={false}
                busy={busy}
                measuredAgainst={{ planned: undefined, word: t("betaFlowMeasured") }}
                onSet={() => undefined}
              />
              <FieldBox
                field={{ key: "thicknessNm", label: "betaFlowFieldThicknessNm", kind: "decimal" }}
                value={coatFigures[at]}
                indexedAs={row.stage}
                writable={coatTyping[at]}
                busy={busy}
                measuredAgainst={{ planned: row.targetNm, word: t("betaFlowMeasured") }}
                onSet={(_, value) => {
                  const figures = coatFigures.map((held, k) =>
                    k === at ? (typeof value === "number" ? value : undefined) : held,
                  );
                  edit({ ...draft, actual: resistThicknessBag(thicknessesFrom(coatRows, figures)) });
                }}
              />
            </div>
          ))}
          {etchLine === null ? null : <p className="step-sum">{etchLine}</p>}
          <MeasuringEquipmentField
            machines={measuringMachines}
            picked={draft.measuredEquipmentId}
            stored={step.measuringEquipment}
            editable
            busy={busy}
            onPick={(measuredEquipmentId) => edit({ ...draft, measuredEquipmentId })}
          />
        </>
      ) : null}

      {/* `stepNote` rather than `note`, and the collision it was dodging is now
          gone. A custom step used to record a parameter called `note`, so two
          controls would have answered to one name on one form. All three step
          types that had one have since lost it, because this box is the answer:
          이 스텝 메모란이 있는데 왜 메모란이 또 있지? 그럴 필요가 없을것같아, and
          then 메모란도 삭제(메모는 이 스텝 메모로 충분) for the custom step. The
          name stays what it is because the harness addresses this box by it, and
          renaming a control nothing else needs renamed is a round of recipe
          edits for no gain. */}
      <label className={noteBox.className}>
        <span>{t("betaFlowNote")}</span>
        <input
          name="stepNote"
          type="text"
          maxLength={500}
          disabled={busy}
          value={draft.note}
          onChange={(event) => edit({ ...draft, note: event.target.value })}
          {...noteBox.control}
        />
      </label>

      {/* THE OWN-PROCESS WAY INTO THE e-beam Job BUILDER, and until it landed
          nothing on the surface linked to that screen at all: it shipped
          reachable only by typing its URL, which to the person it is for is
          indistinguishable from not having shipped.
          `들어오는 길이 둘, 빌더는 하나` names two ways in and this is the first
          of them, proposed by the owner himself --
          `이를테면 공정 플로우 편집 페이지에서 짠다던지?`

          A BUTTON UNDER THE MEMO, WHICH REVERSES WHAT THIS COMMENT USED TO SAY.
          It shipped as a text link in the header beside the reference link,
          argued there on the grounds that giving it a button would rank going to
          another page above saving this one. The owner read the shipped pane and
          said otherwise: `텍스트 링크 말고 버튼으로 만들어 주는 게 좋을 것
          같고, 버튼 위치는 이 스텝 메모 아래쪽이 좋아보여.` The argument was
          wrong about what it was ranking. There is no save button on this pane
          at all -- the edit autosaves and `.record-actions` only reports on it --
          so the link was not out-ranking a control, it was the only action on the
          surface drawn as prose. Here it is the last thing after the boxes, which
          is where a designer who has finished filling them is already looking.

          NOT IN THE BAR, AND THE COST OF THAT WAS MEASURED.
          `design-system.css` turns the destinations row off below 1280 unless
          the bar holds four or fewer, so a fifth entry drops every reader
          between 900 and 1280 into the tray -- four shipped surfaces made
          slower to reach a fifth. The rehearsal belongs to the step anyway:
          `Job 빌더의 입력은 예약이 아니라 flow다.`

          `secondary` AND NOT `primary`. The scale's own words decide it: a
          primary is `the one thing this screen wants done` and this screen wants
          a flow described. Leaving for the builder is `a real action, but not the
          one the screen is for`, which is secondary verbatim.

          The label does not say whether anything is saved under this step. The
          press always leads to a new loading filed here, and what is already
          saved is the list under it rather than a second meaning for one
          button. */}
      {step.rehearsals === null ? null : (
        <>
          {/* 지금은 의뢰 공정인 경우에도 모의 JobMaker를 실행할 수 있는데,
              실행할 수 있는 건 좋은데, 의뢰 공정인 경우는 [...] 실제 Job은
              전자빔 공정 담당자가 진행한다는 주의문구를 띄워주면 좋을 것 같아.

              ABOVE THE BUTTON AND NOT UNDER IT. The owner asked for the sentence
              at the moment of `실행했을 때`, and that moment is on the builder
              screen, which is another unit's file this round. The nearest place
              this pane can put it is on the way to the press rather than after
              it: a caution a reader meets once they have already left is not a
              caution. It costs the commissioned e-beam step one box between the
              memo and the button, and the self-run one nothing.

              A PLAIN `.notice` AND NOT `notice-warn`. design-system.css reserves
              the warn hue for a plan that is unfinished and the danger hue for
              something refused, and this is neither: nothing here is blocked,
              and the rehearsal still runs. It states who owns the real Job. The
              parchment box is this surface's shape for `there is something to
              read here`, and spending a status hue on a statement of fact is how
              an actual status stops being louder than the page around it. */}
          {commission === null ? null : (
            <p className="notice">{t("betaFlowJobBuilderCommissioned")}</p>
          )}
          <div className="record-actions">
            <OpenJobMakerButton
              from={{ kind: "step", stepId: step.id }}
              onBeforeOpen={async () => {
                await onBeforeBooking();
              }}
            />
          </div>
          {/* WHAT WAS SAVED UNDER THIS STEP, UNDER THE PRESS THAT MAKES MORE.
              `이렇게 저장한 Job 목록은 전자빔리소그래피 편집 페이지에서 볼 수
              있고.`

              A LIST OF LINKS AND NOT A SECOND BUTTON. Each line is one cassette
              loading, named by the Batch the builder calls it and followed by the
              Jobs in it, which is the `Job 목록` the owner asked to see. A reader
              scanning for the one they want reads the Job names rather than
              pressing four buttons to find out.

              NOTHING HERE WHEN NOTHING IS SAVED, including the heading. A step
              nobody has rehearsed says so by the absence of a list, and a heading
              standing over nothing is the defect this round fixed in the pattern
              picker. */}
          {step.rehearsals.length === 0 ? null : (
            <div className="flow-rehearsals">
              <p className="caption-strong">{t("betaFlowSavedLoadings")}</p>
              <ul className="flow-rehearsal-list">
                {step.rehearsals.map((saved) => (
                  <li key={saved.href}>
                    <a className="text-link" href={saved.href}>
                      {saved.name}
                    </a>
                    <span className="meta">
                      {factRun([
                        saved.cassetteType,
                        saved.jobNames.length === 0
                          ? t("betaFlowSavedLoadingNoJobs")
                          : saved.jobNames.join(", "),
                      ])}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {blankTyped ? <p className="notice notice-error">{t("betaChoiceTypedEmpty")}</p> : null}
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      {/* A REFUSAL NOBODY PRESSED FOR, SAID AS ONE. With a save button a failed
          write answered a press and the designer was looking at it; autosave
          has no press, so the sentence has to say that this was the page's own
          attempt before it says what the server said. The step stays marked
          저장 안 됨 on the rail for as long as the edit differs from the row, so
          a designer who has already moved on is told there too. */}
      {save?.kind === "failed" ? (
        <p className="notice notice-error">
          {t("betaFlowSaveFailed")}
          {FACT_SEPARATOR}
          {t(save.failure.key)}
        </p>
      ) : null}

      {/* 자동저장 아니야? 왜 저장버튼이 공정 편집 페이지에 있지? The diskette is
          gone and nothing took its place: the line below is what says where the
          edit stands. Both reasons it was kept for failed. A keystroke already
          resends a refused edit, so the retry was never the button's, and
          waiting out 800 ms is not worth a control.

          The x stays, because it is 되돌리기 and not a 취소. This form has
          nothing to close, being the pane itself, and the control puts the
          boxes back to what the step holds. That is the 진행중인 편집 버리기 the
          owner scoped the glyph to, and it has nothing to do with saving.

          No longer gated on a booking, because the edit it reports on is no
          longer gated on one. A booked step saves like any other, so it is a
          booked step whose designer most needs to be told that the save landed.
      */}
      <div className="record-actions">
        {dirty ? <CancelButton subject={stepName} action="betaFlowRevert" disabled={busy} onPress={onRevert} /> : null}
          {/* A word per state and never one word for two of them. A designer
              who has stopped typing needs the difference between `nothing is
              going because the server would refuse this`, `it is on its way`
              and `the server has it`, because autosave took away the press that
            used to say all three. Empty on a step nobody has touched, so an
            untouched pane carries no line about a save that never happened. */}
        <span className="step-sum" role="status" aria-live="polite">
          {standingSays === null ? "" : t(standingSays)}
        </span>
      </div>

      {/* One position whether the step is booked or not. The eyebrow above
          already says which of the two this step is, and the panel itself says
          what the booking holds and whether an edit has outgrown it.

          Absent entirely for a step type no window runs. Showing the panel
          there said "no open slot runs this process", which reads as a queue a
          reader could wait out, and no window for a chip prep is ever going to
          open.

          A commission asks first, because the body is what books and its own
          first member is a resist coating, which no window runs on its own. */}
      {commission !== null || anySlotRunsStepType(step.stepType) ? (
        <BookingPanel
          // A verdict read against one layout says nothing about the next one,
          // so choosing another starts the panel over.
          key={layoutId ?? "none"}
          subject={
            commission === null
              ? { kind: "step", stepId: step.id }
              : { kind: "commission", commissionId: commission.id }
          }
          stepType={step.stepType}
          seatAsk={seatAsk}
          slots={slots}
          booking={booking}
          busy={busy}
          fixOf={fixOf}
          onFix={onFix}
          exposurePosition={exposurePosition}
          valuesRead={bookingReads}
          onBeforeSend={onBeforeBooking}
          onChanged={onBookingChanged}
        />
      ) : null}

      {/* STILL GATED, AND ON THE ONE THING A BOOKING STILL REFUSES. deleteStep
          and deleteCommission hand an operator's minutes back, and there is no
          figure anybody could be shown afterwards because the work the
          reservation described would be gone, so those two are refusals and
          this is what keeps the page from offering one.

          It takes 복제 with it, which duplicateStep would accept on a booked
          step. That is the behaviour this unit found rather than the behaviour
          it chose, and widening it is a decision about what copying a booked
          body means rather than a consequence of opening the form. */}
      {removable ? (
        <>
          <div className="record">
            {asking && deleteLosesValues ? (
              <p className="notice notice-error">
                {t(
                  commission === null
                    ? "betaFlowDeleteWarning"
                    : "betaFlowDeleteCommissionWarning",
                )}
              </p>
            ) : null}
            <div className="record-actions">
              {/* Labelled for what it will do, like the delete beside it. A
                  member's duplicate copies the whole body as a second
                  commission, because copying one member alone would leave a
                  stray coating on a commissioned chip and the designer asking
                  for it wants a second exposure.

                  So 복제 is the one gesture on this surface that keeps its
                  word. Two overlapping squares cannot say whether this press
                  copies one step or three, and that difference is a fact about
                  what happens rather than chrome. The 삭제 beside it was kept
                  labelled on this same reasoning before any glyph existed. */}
              <button
                className={actionClass({
                  form: "labelled",
                  prominence: "secondary",
                  tone: "neutral",
                })}
                type="button"
                disabled={busy}
                onClick={onDuplicate}
              >
                {t(
                  commission === null
                    ? "betaFlowDuplicate"
                    : "betaFlowDuplicateCommission",
                )}
              </button>
              {asking ? (
                <>
                  <button
                    className={actionClass({
                      form: "labelled",
                      prominence: "primary",
                      tone: "danger",
                    })}
                    type="button"
                    disabled={busy}
                    onClick={onDelete}
                  >
                    {/* Not the first button's words again: two presses under
                        one name read as the first one not having taken. */}
                    {t(
                      !busy
                        ? "betaDeleteConfirm"
                        : commission === null
                          ? "betaFlowDeleting"
                          : "betaFlowDeletingCommission",
                    )}
                  </button>
                  <button
                    className={actionClass({
                      form: "labelled",
                      prominence: "quiet",
                      tone: "neutral",
                    })}
                    type="button"
                    disabled={busy}
                    onClick={() => setAsking(false)}
                  >
                    {t("cancel")}
                  </button>
                </>
              ) : (
                // The same shape as 스텝 복제 beside it and the only red thing in
                // the row. Shape says these three are the same kind of control;
                // colour says which one takes a step away.
                // Labelled for what it will actually do. A member's delete
                // takes the whole body, so offering `스텝 삭제` here would be
                // a control that does more than it says.
                <button
                  className={actionClass({
                    form: "labelled",
                    prominence: "secondary",
                    tone: "danger",
                  })}
                  type="button"
                  onClick={() => setAsking(true)}
                >
                  {t(
                    commission === null
                      ? "betaFlowDelete"
                      : "betaFlowDeleteCommission",
                  )}
                </button>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

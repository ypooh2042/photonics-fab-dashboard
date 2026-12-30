"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  bookingFixOf,
  exposureIn,
  prepBefore,
  readByBooking,
  type BookingFix,
  type UnsavedStep,
} from "@/lib/beta/booking-fix";
import { blockBox, dropBeforeBlock, dropPositionAt, type BlockBox } from "@/lib/beta/block-drag";
import {
  fixedThicknessForStep,
  hardMasksForStep,
  listedSubstrateForStep,
  resistsForStep,
} from "@/lib/beta/catalog-details";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import {
  listedChoice,
  listedIdOf,
  readStoredChoice,
  typedChoice,
  type Choice,
} from "@/lib/beta/choice";
import {
  addsAsCommission,
  EBEAM_MODE_RULES,
  isCommissionable,
  type EbeamMode,
} from "@/lib/beta/commissions";
import { developersFor, resistInForce } from "@/lib/beta/developer-pairing";
import type { SavedLoadingView } from "@/lib/beta/loading-view";
import {
  maskSeedForEtch,
  seededHardBakeForEtch,
  seededMaskThickness,
} from "@/lib/beta/etch-prediction";
import { etchMeasurementOf } from "@/lib/beta/etch-measurement";
import { fitFor, type EtchFitSummary } from "@/lib/beta/etch-fit";
import { exposureKindOf } from "@/lib/beta/exposure-alignment";
import { paramsAsRun } from "@/lib/beta/exposure-current";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import { FACT_SEPARATOR, factRun, unbroken } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import type { StepSeen } from "@/lib/beta/flows";
import { blocksOf, flowBands, labelsBand, movedBlockTo, type FlowBlock } from "@/lib/beta/flow-blocks";
import { defaultedParams, summarize, yesNoAnswers } from "@/lib/beta/flow-fields";
import { offeredMeasurement } from "@/lib/beta/measured-fields";
import { materialName, nameNestedChoice, type MaterialView } from "@/lib/beta/material-view";
import { clampRail, railCeiling, RAIL_DEFAULT, RAIL_MAX, RAIL_MIN } from "@/lib/beta/rail-width";
import { holdsAnything } from "@/lib/beta/step-holds";
import {
  MAX_PATTERNINGS,
  recommendedFlow,
  recommendedWrites,
} from "@/lib/beta/recommended-flow";
import { owedBoxesOf, owedSays, type OwedBox } from "@/lib/beta/step-debt";
import { storableEdit, type SaveState } from "@/lib/beta/step-edit";
import type { SeatAsk } from "@/lib/beta/loading-seats";
import { stepLocks } from "@/lib/beta/step-locks";
import { prepThicknessUm } from "@/lib/beta/substrate-thickness";
import {
  RECIPE_STAGES_KEY,
  STEP_REGISTRY,
  STEP_TYPES,
  catalogsOf,
  isProtectant,
  type CatalogDetails,
  type StepType,
} from "@/lib/beta/step-registry";
import type { BookingReads } from "@/lib/beta/verdict-ground";
import { countPhrase, type DictKey, type Lang } from "@/lib/i18n";
import type { CompletionFill } from "@/lib/beta/completion-fill";
import type { CompletionReview } from "@/lib/beta/completion-review";
import type { MachineView } from "@/lib/beta/equipment-pick";
import type { BookingView } from "./BookingPanel";
import type { BookableSlotView } from "./SlotPickerDialog";
import type { OptionView } from "./MaterialPicker";
import type { MeasuredLayerView } from "./ExposureLayersField";
import type { RequestFileView } from "./RequestDocumentField";
import ChipName from "./ChipName";
import ChipTags from "./ChipTags";
import FlowPdfButton from "./FlowPdfButton";
import ChipLayout, { type ChipLayoutView, type LayoutChoiceView } from "./ChipLayout";
import ChipCompletion from "./ChipCompletion";
import FlowShare from "./FlowShare";
import FlowFileDownload from "./FlowFileDownload";
import StepDetail, { type Draft } from "./StepDetail";

/**
 * The split pane. The rail on the left holds the whole flow and the detail pane
 * on the right holds the one step being edited.
 *
 * The rail promises that the flow stays visible while a step is edited, so each
 * row is one line. The prototype's two-line rows broke that promise at about
 * sixteen steps, which is fewer than a real flow. Measured here at 900px of
 * viewport height, the rail first scrolls internally at 25 steps at 1440 wide
 * and at 23 at 400.
 *
 * Every change is one request against /api/beta/flows and then a refresh. There
 * is no save-the-whole-flow button, because a flow is a list of separate facts
 * and a single button would make an unrelated failure lose all of them.
 *
 * REORDERING IS A DRAG, AND THE DIVIDER BETWEEN THE PANES IS ONE TOO. Both are
 * pointer events and a key path on the same control, with no library: a handle
 * that only answers a mouse is a handle a designer with a keyboard does not
 * have. lib/beta/block-drag.ts owns where a drop lands and
 * lib/beta/rail-width.ts owns how wide the rail may get, so neither rule lives
 * inside an event handler.
 */

/** Re-exported from the modules that own them, so the pages this editor feeds keep one import site. */
export type { SaveState } from "@/lib/beta/step-edit";
export type { OptionView } from "./MaterialPicker";
export type { MaterialView } from "@/lib/beta/material-view";
export type { RequestFileView } from "./RequestDocumentField";
export type { ChipLayoutView, LayoutChoiceView } from "./ChipLayout";
export type { MeasuredLayerView } from "./ExposureLayersField";

export interface StepView {
  readonly id: number;
  readonly position: number;
  /** The commission this step is a member of, or null. What makes the rail draw three rows as one body. */
  readonly commissionId: number | null;
  readonly stepType: StepType;
  readonly plannedParams: Readonly<Record<string, unknown>>;
  /** What was measured, in measured-fields.ts's shape, or null for nothing measured. The pane's measured boxes write it. */
  readonly actualParams: Readonly<Record<string, unknown>> | null;
  /**
   * Whether the flow's frontier covers this step, which is what opens its
   * measured boxes: 작업 전 계획, 작업 후 실측.
   */
  readonly done: boolean;
  /** What this step names out of each catalog it draws on, resolved, retired options included. */
  readonly materials: Readonly<Record<string, MaterialView>>;
  /**
   * What every option this step names INSIDE its own parameters is called, keyed
   * by option id as a string, resolved and blind to retirement.
   *
   * Two parameters hold one: a deposition's layers each name a metal and a
   * recipe's stages each name their own materials. Keyed by id rather than by
   * position, because one step may name the same bottle in two stages and the
   * question each box asks is "what is this id called". Empty for a step type
   * whose parameters hold no choice.
   *
   * It was `layerMetals` while a deposition's layers were the only such
   * parameter. The name is now what the thing is, so the three process types
   * still to move onto stages need nothing renamed.
   */
  readonly nestedMaterials: Readonly<Record<string, MaterialView>>;
  /** The machine the row names, or null for none picked. */
  readonly equipment: MachineView | null;
  /** The 측정 장비 the row names, or null for none picked. */
  readonly measuringEquipment: MachineView | null;
  /** The request document this step carries, or null. Only a dicing step ever has one. */
  readonly requestFile: RequestFileView | null;
  readonly note: string | null;
  /** When the row was made, which a delete sends back so that a row which has since taken this id is left alone. */
  readonly createdAt: string;
  /**
   * The booking this step has, or null. Only a standalone step ever has one:
   * a commission's booking is the body's and lives on the CommissionView.
   *
   * The presence of this object is the whole of what makes a step
   * operator-guaranteed; there is no flag behind it, and the page re-reads it
   * on every load.
   */
  readonly booking: BookingView | null;
  /**
   * What the e-beam Job builder holds for this step, or null for a step no Job
   * shoots.
   *
   * `들어오는 길이 둘` names this pane as the own-process way in,
   * `이를테면 공정 플로우 편집 페이지에서 짠다던지?` is the owner proposing it, and
   * `이렇게 저장한 Job 목록은 전자빔리소그래피 편집 페이지에서 볼 수 있고` is what
   * turned the one link into a list beside it.
   *
   * HREFS AND NAMES AND NOT Batch IDS, because the facts an id would have to
   * carry are the page's rather than the pane's. Whether a Job shoots this step
   * type is the builder's own rule, which this pane cannot ask: `EXPOSURE_STEP`
   * lives beside the connection and a value import of it from a client component
   * drags better-sqlite3 towards a bundle, which client-bundle-purity.test.ts is
   * the gate on. So the page resolves it, and null here means only that there is
   * nothing to show.
   *
   * AN EMPTY LIST WITH NOTHING SAVED, rather than null: the pane still draws the
   * way into the builder, and the loading made there is filed under this step.
   */
  readonly rehearsals: readonly SavedLoadingView[] | null;
}

/**
 * One commission, and the booking that names it or null.
 *
 * Null is the warning. It is the absence of a row rather than a stored flag,
 * which is why it survives a reload and why cancelling a booking brings the
 * warning back with nobody having to clear anything.
 */
export interface CommissionView {
  readonly id: number;
  /** When the row was made, for the reason StepView's is here. */
  readonly createdAt: string;
  readonly booking: BookingView | null;
}

export interface ChipView {
  readonly id: number;
  readonly name: string;
  /** Which uploaded layout this chip is drawn from, including the case where that row is a tombstone. */
  readonly layout: ChipLayoutView;
  /** What the designer said about this chip's electron-beam work. Stored, never derived from the layout. */
  readonly ebeamMode: EbeamMode;
  /**
   * The chip size the facility requires of this chip, in millimetres, or null.
   *
   * Derived on every load from the requirement set of the slot one of this
   * chip's commissions is booked into, which is where the number lives: a slot
   * carries no chip size column and lib/beta/commissions.ts says why reading it
   * off the requirement set is the right place rather than adding one. Null for
   * a self-run chip and for a commissioned chip with no such slot yet.
   */
  readonly fixedChipSizeMm: number | null;
  /**
   * Whether the designer has declared this flow finished.
   *
   * Unit 137. It locks nothing on this page: every box below stays editable and
   * every control stays where it was, which is what the owner asked for when he
   * asked for a way back from it. All it does here is choose which direction
   * ChipCompletion offers and put the word in the head.
   */
  readonly closed: boolean;
  /** What the chip is made of (0046), which the etch reading falls back to when the flow has no 칩 준비 step. */
  readonly substrate: Choice | null;
  /** The flow's tags, in the order the designer entered them. */
  readonly tags: readonly string[];
  /** The designer's own tags, which the tag popup offers. */
  readonly tagsOffered: readonly string[];
  /**
   * Whether every step of this flow carries a mark, 척추를 끝까지 채웠다는 뜻.
   *
   * Served with the chip rather than read off the steps in the browser, for the
   * same reason `fixedChipSizeMm` is: this view is what the page needs to know
   * and not a mirror of the row. The rail draws no mark per step, because the
   * measure is the listing's and lib/beta/flow-progress.ts is where the reading
   * is done; StepView's `done` is read by the pane alone, to open the measured
   * boxes.
   */
  readonly flowFinished: boolean;
  /** What ChipCompletion's popup asks before the flow is closed. */
  readonly completionReview: CompletionReview;
  /** Which flow this page is showing, for 공유 to be held to: ChipSeen in lib/beta/flows.ts. The page always sends it, and without it 공유 finds no flow. */
  readonly createdAt?: string;
}

/** A value with the keys of every object in it in one order, however deep, because the row is written in the schema's order and a box in the order it was typed. */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, held]) => [key, ordered(held)]),
  );
}

/**
 * Two drafts compared field by field, with the keys ordered, so that a draft
 * holding the same values as the stored step reads as clean however the browser
 * happened to insert them. Unsaved is therefore a comparison rather than a flag
 * somebody has to clear, and a save that lands cannot leave a stale marker.
 */
function canonical(draft: Draft): string {
  return JSON.stringify([
    draft.note.trim(),
    ordered(draft.params),
    ordered(draft.materials),
    ordered(draft.actual),
    draft.equipmentId,
    draft.measuredEquipmentId,
  ]);
}

/**
 * One step's unsaved edit, in both of the shapes it has to be in at once.
 *
 * `draft` is what the boxes hold and `wire` is what a save would store, and
 * they are not the same object. StepDetail trims every typed answer the way the
 * server trims it, drops a layer list nothing could restore, and writes in the
 * values something other than the designer decides, which is a film's fixed
 * thickness and a commissioned chip's size.
 *
 * TWO FIELDS RATHER THAN ONE, AND THIS IS WHAT AUTOSAVE NEEDED. The press that
 * used to save could overwrite the boxes with the wire form, because a person
 * who has just pressed 저장 has stopped typing. Autosave fires 800 ms after a
 * keystroke, which is a pause in the middle of a sentence, so rewriting the
 * boxes there takes the trailing space out from under the next word and the
 * designer types `공정앞` where they typed `공정 앞`. Keeping both means the
 * boxes are never written to by a save, and `wire` is what isDirty compares, so
 * the marker still clears when the row and the save agree.
 */
interface StepEdit {
  readonly draft: Draft;
  readonly wire: Draft;
  /** When the row it was typed over was made, because the id alone may be another row's by now. */
  readonly madeAt: string;
}

/** An edit no write has landed for, and whether the server would store it as it stands. */
interface WaitingEdit {
  readonly wire: Draft;
  readonly storable: boolean;
  /** The row it was typed over, which goes with it so that it lands on no other. */
  readonly seen: StepSeen;
}

/** A map without one of its keys, or the map itself where it never held it. */
function without<V>(map: ReadonlyMap<number, V>, key: number): ReadonlyMap<number, V> {
  return map.has(key) ? new Map([...map].filter(([held]) => held !== key)) : map;
}

/**
 * How long a keystroke waits before it is sent.
 *
 * A debounce and never a throttle, which is the whole of why typing `240` is
 * one write and not three. A throttle sends on a schedule, so it would store
 * `2`, then `24`, then `240`, each a round trip against a row somebody else
 * may be reading. This timer restarts on every keystroke and fires only once
 * the designer has stopped, so the only thing that reaches the server is what
 * they finished typing.
 */
const AUTOSAVE_AFTER_MS = 800;

/** The wire shape of one step's save, which three call sites send and one of them sends after the page is gone. */
function setStepBody(stepId: number, { wire, seen }: WaitingEdit): Record<string, unknown> {
  return {
    type: "set_step",
    stepId,
    seen,
    plannedParams: wire.params,
    plannedMaterials: wire.materials,
    note: wire.note.trim() === "" ? null : wire.note,
    actualParams: wire.actual,
    equipmentId: wire.equipmentId,
    measuredEquipmentId: wire.measuredEquipmentId,
  };
}

/**
 * The one line the rail gives a step: the machine it runs on, what it is made
 * of, then what it is set to. The machine leads because its box leads the pane.
 *
 * The materials come first because they are what the numbers are a recipe for,
 * which is the order the detail pane uses. They are here at all because a step
 * naming a resist and no numbers is a step with a recorded fact, and a rail
 * that read it as "nothing filled" was hiding the half of the step a person
 * scanning nineteen rows most wants.
 *
 * AN EMPTY STRING FOR A STEP WITH NEITHER, and the sentence that used to be
 * here is now said rather than shown. D146: a nine-row rail wrote `값 없음`
 * nine times, measured, so the summary column carried no information on any row
 * and inked every one of them for it. A blank column says the same thing to a
 * reader who has the whole rail in view, because the rows that do hold values
 * are the ones with a `·` and a figure after the name.
 *
 * IT IS STILL SAID OUT LOUD, which is not a courtesy to the harness and is the
 * reason this is a `said-aloud` span rather than a deletion. A blank is
 * information a sighted reader takes from the column; somebody hearing one row
 * at a time has no column to compare against, so for them the absence is not
 * perceivable at all and the sentence is the only thing that carries it.
 *
 * `.said-aloud` clips rather than hides, so the sentence is in the name a
 * browser computes and in the name `drive.mjs` walks, not only in the tree.
 *
 * THE ROW'S ACCESSIBLE NAME IS NO LONGER WHAT IT WAS, AND THIS PARAGRAPH USED
 * TO PROMISE THAT IT WAS. Unit 173 put the debt badge on the line, between the
 * step's name and this summary, so a row that owes boxes now reads
 * `<n> <step> · <k> 칸 미입력 · 값 없음` where it read `<n> <step> · 값 없음`.
 * That badge is deliberately inside the name rather than `aria-hidden`: it is
 * the one new thing on the line a sighted reader scans for, and a visible marker
 * kept out of the tree is a marker a screen reader cannot report at all.
 *
 * What it costs is five documented handles in the verification skill, which
 * address a rail row by name in six places across five files:
 * `features/commissions.md`, `features/bookings.md`,
 * `features/catalog-entries.md`, `fixtures/autosave-probe.mjs` and
 * `fixtures/pane-tail-sweep.sh`, the last of which names two such rows. Each is
 * an example a reader copies rather than a string any script holds, and
 * `drive.mjs` exits 2 on a name that answers for nothing and prints every name
 * on the page beside it, so a stale handle costs one call.
 * `features/chip-flows.md` carries the badge's own spelling.
 *
 * THE MARKS IN THAT NAME ARE `FACT_SEPARATOR` AND THE HANDLES ARE STILL
 * SPELLED WITH ORDINARY SPACES, which is one fact about the harness and not
 * two spellings of the name. This line and the row it lands in are joined
 * with the surface's own separator, so each mark is preceded by a U+00A0;
 * `playwright-core` folds `\s+` on both sides of a name comparison and
 * JavaScript's `\s` includes U+00A0, so every documented handle above
 * answers unchanged. Unit 188 measured that on this rail after the change.
 */
function railSummary(
  step: StepView,
  slotBeamCurrentNa: number | null,
  lang: Lang,
  t: (key: DictKey) => string,
): string {
  const machine = step.equipment === null ? [] : [step.equipment.name];
  const materials = catalogsOf(step.stepType)
    .map((catalogKey) => step.materials[catalogKey])
    .filter((material) => material !== undefined)
    .map((material) => materialName(material, lang, t));
  // THROUGH THE SAME DEFAULTING LAYER THE FORM READS, which is what D275 was
  // about. `maskType` drops an unlisted value to `undefined` on purpose, so the
  // default lives in one place and a reader that skips `defaultedParams` prints
  // a gap where the form prints the answer. `paramsAsRun` is under it for a booked
  // exposure, whose box in the form holds the slot's current and not the stored one.
  const values = summarize(
    step.stepType,
    defaultedParams(step.stepType, paramsAsRun(step.stepType, step.plannedParams, slotBeamCurrentNa)),
    t,
    nameNestedChoice(step.nestedMaterials, lang, t),
  );
  const parts = [...machine, ...materials, values].filter((part) => part !== "");
  // `summarize` leaves out a yes and a no, so a coat that records only those would
  // be told it holds nothing. Off the stored bag, which `yesNoAnswers` says why.
  return parts.length === 0
    ? yesNoAnswers(step.stepType, step.plannedParams, t)
    : parts.join(FACT_SEPARATOR);
}

/**
 * The resist a stored step leaves on the chip, as the choice it is.
 *
 * TWO SHAPES, BECAUSE A COAT STOPPED NAMING ONE RESIST. A lithography step
 * names a resist in its materials map, resolved, which is a different shape from
 * the draft's, so this is the one place the two are brought back to the same one
 * before the walk that reads them as one list. A coating step names one per
 * stage: 1개 도포 단계에는 1개 레지스트 or 기타 보호제만이 대응됨.
 *
 * THE TOP RESIST FILM OF A COAT IS THE ONE IN FORCE, AND A PROTECTANT IS STEPPED
 * OVER. The last stage is the top film, which is what the next step meets, and an
 * conductive top coat spun over a resist is the ordinary reason the top film is
 * not the resist: nothing develops in one, so narrowing the developer against it
 * would be narrowing by a material the exposure is not developing. That is the
 * one thing here that has to read a catalog row, which is why the offered
 * resists are a parameter.
 *
 * A typed resist stays typed, because resistInForce has to stop on it: it is in
 * force on the chip whatever paired with it. A typed one inside a stage counts
 * too and reads as a resist, because nobody has classified a name somebody
 * typed and resistClassOf answers the same for an unset class.
 */
function resistOf(step: StepView, resists: readonly OptionView[]): Choice | undefined {
  if (step.stepType === "resist_coating") {
    const stages = step.plannedParams[RECIPE_STAGES_KEY];
    if (!Array.isArray(stages)) return undefined;
    const films = stages.flatMap((stage) => {
      const choice = readStoredChoice((stage as { resist?: unknown } | null)?.resist);
      if (choice === null) return [];
      const named =
        choice.kind === "listed"
          ? resists.find((option) => option.id === choice.optionId)
          : undefined;
      return isProtectant(named?.details ?? {}) ? [] : [choice as Choice];
    });
    return films.at(-1);
  }
  const resist = step.materials.resist;
  if (resist === undefined) return undefined;
  return resist.kind === "typed" ? typedChoice(resist.text) : listedChoice(resist.id);
}

/**
 * What the patterning box's typed text means, as a count this editor can hold.
 *
 * An emptied box reads as one, which is the standard flow, and a figure over the
 * cap reads as the cap, which is what the server would answer anyway.
 *
 * IT IS READ OFF THE DRAFT AND NO LONGER WRITTEN INTO IT, WHICH IS D28b. This
 * used to clamp inside the box's `onChange`, so the state was the count and the
 * box drew the count: an emptied box put `1` straight back, and typing a `3`
 * after a standing `1` made `13`, clamped to `8`, and drew `8`. The `3` the
 * person pressed appeared nowhere on the page.
 *
 * The comment here used to justify that by saying the line under the button
 * would otherwise have to say what a half-typed answer produces. That premise
 * was wrong, and moving the clamp from the setter to the read is what shows it:
 * the line reads this function, so it still never sees a half-typed answer,
 * while the box draws what the reader actually typed. The two were only ever one
 * value because they were stored as one.
 */
function clampPatternings(raw: string): number {
  const asked = Number.parseInt(raw, 10);
  if (!Number.isFinite(asked)) return 1;
  return Math.min(Math.max(asked, 1), MAX_PATTERNINGS);
}

/** The block holding the step the reader has open, or null when nothing is open. */
function blockHolding(
  blocks: readonly FlowBlock<StepView>[],
  stepId: number | null,
): FlowBlock<StepView> | null {
  if (stepId === null) return null;
  return blocks.find((block) => block.members.some((member) => member.id === stepId)) ?? null;
}

/**
 * The step's answered material boxes as the union a form and a judge both read,
 * which is the shape the row carries rather than the resolved one the rail
 * prints.
 *
 * Its own function because two readers want it and they are not the same
 * reader. `draftOf` below needs it to open the boxes, and the rail's debt badge
 * needs it to ask which boxes are still empty, and a second spelling of this
 * conversion is a place for the two to disagree about whether a name somebody
 * typed counts as an answer.
 */
function storedMaterials(step: StepView): Readonly<Record<string, Choice>> {
  return Object.fromEntries(
    Object.entries(step.materials).map(([catalogKey, material]) => [
      catalogKey,
      material.kind === "listed" ? listedChoice(material.id) : typedChoice(material.text),
    ]),
  );
}

/**
 * The stored step as a form holds it, with the one box that opens at another
 * step's figure already holding it.
 *
 * The materials come back as the union the row carries rather than as ids,
 * because an answer is either an entry or a name somebody typed and a draft
 * that flattened the second into the first would lose it on the next save.
 *
 * IT TAKES THE WHOLE FLOW, WHICH IS WHAT THE ETCH'S MASK THICKNESS NEEDS.
 * 이전 단계에서 도포한 레지스트가 있고(보호제는 아님), 목표 두께가 적혀 있으면
 * 해당 값을 기본으로 입력받지만, 아닌 경우엔 빈칸으로 생성: 생성 is the word, so
 * the figure has to be in the box the first time a designer looks at the step
 * rather than after a keystroke. This is the one function every reading of a
 * stored step goes through, including the dirty check and the autosave's
 * comparison, so seeding here is what keeps those three from disagreeing about
 * what the step says. `seededMaskThickness` is where the rule and its cost are
 * written down.
 *
 * The resist beside it needs nothing here: `inheritedResist` in lib/beta/flows.ts
 * puts it on the row when the step is added, because the etch step names the
 * resist catalog.
 */
function draftOf(
  step: StepView,
  flow: readonly StepView[],
  resists: readonly OptionView[],
): Draft {
  const materials = storedMaterials(step);
  const seeded = seededMaskThickness(
    step.stepType,
    step.plannedParams,
    materials,
    maskSeedForEtch(
      flow.map((one) => ({
        position: one.position,
        stepType: one.stepType,
        params: one.plannedParams,
        actual: one.actualParams,
      })),
      step.position,
    ),
  );
  return {
    /* The bake standard of whichever resist the step names, seeded here for the
       same reason the thickness above is: 공정 항목에서 설정한 하드베이크 온도와
       시간이 디폴트로 설정됨, and the mask type now has a default rather than an
       answer, so there is no keystroke left for the pane's own seed to ride on
       when the step is first opened. StepDetail keeps that seed for the two
       answers a designer gives inside a session, which this never sees. */
    params: seededHardBakeForEtch(seeded, step.stepType, resists, materials),
    materials,
    note: step.note ?? "",
    /* Only what the pane offers, through the one filter its save uses, so a
       stored figure the plan no longer offers is not an edit nobody made. */
    actual: offeredMeasurement(step.stepType, step.plannedParams, step.actualParams),
    equipmentId: step.equipment?.id ?? null,
    measuredEquipmentId: step.measuringEquipment?.id ?? null,
  };
}

export default function FlowEditor({
  measureClass,
  chip,
  steps,
  commissions,
  offered,
  namedDetails,
  slots,
  layouts,
  layoutLayers,
  layoutPatternFileId,
  machines,
  etchFits,
  openStepId,
}: {
  /**
   * What the page's own frame declaration contributes to this shell's classes,
   * which for the window is nothing. page.tsx says why the measure is `full`.
   */
  measureClass: string;
  chip: ChipView;
  steps: readonly StepView[];
  /** Every commission on this chip, with its booking or the absence that is the warning. */
  commissions: readonly CommissionView[];
  /** The lab's whole offered vocabulary, by catalog key. Every catalog, because a designer may add any step type next. */
  offered: Readonly<Record<string, readonly OptionView[]>>;
  /**
   * The details of the rows this flow's steps name, including the ones the lab
   * has withdrawn, which `offered` above cannot carry.
   *
   * Pairs rather than a Map, because this crosses the server boundary and a Map
   * does not. The page's own docblock over `namedDetails` is where the reason it
   * exists is written.
   */
  namedDetails: readonly (readonly [number, CatalogDetails])[];
  /** Every open slot, filtered per step by the booking panel rather than per selection on the server. */
  slots: readonly BookableSlotView[];
  /** The lab's machines by group key, which a step's 장비 box offers from its own group. */
  machines: Readonly<Record<string, readonly MachineView[]>>;
  /** The lab's fit of each etch recipe on each film, from every measured etch; what the etch prediction prefers. */
  etchFits: readonly EtchFitSummary[];
  /** Every live layout this designer owns, which is what the head's layout box may offer. */
  layouts: readonly LayoutChoiceView[];
  /**
   * The layers this chip's own layout measures, which the exposure step's layer
   * boxes offer. Empty for a chip naming no layout, and for one naming a layout
   * its designer has since deleted.
   *
   * Per chip and not per step, because every exposure on one chip writes the
   * same file. A step-shaped prop would be the same list repeated down the flow
   * and a place for two steps to disagree about what the chip is drawn from.
   */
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
  /** The step the URL's `?step=` names, which is where the Job builder's 돌아가기 lands; the first step when it names none of this chip's. */
  openStepId: number | null;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<number | null>(
    steps.some((step) => step.id === openStepId) ? openStepId : (steps[0]?.id ?? null),
  );
  const [edits, setEdits] = useState<Record<number, StepEdit>>({});
  const [saves, setSaves] = useState<Record<number, SaveState>>({});
  const [adding, setAdding] = useState(false);
  const [pickingLayout, setPickingLayout] = useState(false);
  // The generator's two answers. One is the standard flow and no extra cycle, so
  // a designer who presses the button without touching either box gets exactly
  // the order the lab runs.
  // The box's own text, which is what the reader typed, and the count beside
  // it, which is what the recipe is generated from. `clampPatternings` says why
  // the two are separate values now.
  const [patterningsDraft, setPatterningsDraft] = useState("1");
  const boxId = useId();
  /* The generator's one box. The line under the button that reads this count is
     a `<p>` outside the label, so it was never part of the box's name and this
     call returns an empty control. */
  const patterningsBox = fieldMarkup({
    base: `${boxId}-patternings`,
    caption: t("betaFlowRecipePatternings"),
    width: "digits",
    drawn: {},
  });
  const patternings = clampPatternings(patterningsDraft);
  const [metal, setMetal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [pane, setPane] = useState<"rail" | "detail">("rail");
  // The block being dragged and where it would land, or null when nothing is
  // being dragged. One object rather than two states, because a drop position
  // with no block under it is not a state this editor can be in.
  const [drag, setDrag] = useState<{ from: number; toPosition: number } | null>(null);
  // Null until the designer moves the divider, which is what keeps the
  // stylesheet's own --size-rail the width every flow opens at.
  const [railPx, setRailPx] = useState<number | null>(null);
  // What the rail last announced, for the reader who cannot see it move.
  const [moved, setMoved] = useState<string>("");
  // A refresh is not instant, and between the response and the new props every
  // position on this page is the old one. Without this the editor reports idle
  // while it is mid-refresh, and a second arrow press computes its target from
  // indexes the server has already changed.
  const [refreshing, startRefresh] = useTransition();
  const shellRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  /**
   * Every edit no write has landed for, by step.
   *
   * ONE PER STEP. It was one slot, on the argument that leaving a step flushes
   * it first; a flush whose write is refused leaves the edit where it was, and
   * the next step's keystroke then took the slot. The refused dose was gone from
   * the queue while its box still showed it, and a booking read the row.
   *
   * What the server would refuse is here too, marked, and is never sent. It is
   * the other way a box and its row disagree, and flush() answers for both.
   *
   * A ref and not state, deliberately. It is written inside a keystroke handler
   * and read inside a promise that landed three renders later, and a state
   * value read from a closure is whatever it was when that closure was made.
   * That staleness is exactly the bug this has to avoid.
   */
  const waitingRef = useRef<ReadonlyMap<number, WaitingEdit>>(new Map());
  /**
   * What a write put on a row since the props were last read, in canonical form.
   * Until the refresh lands the props still hold the value before it, and a box
   * put back to that value would read as saved.
   */
  const landedRef = useRef<ReadonlyMap<number, string>>(new Map());
  /**
   * Steps whose last save got no answer, so what their rows hold is not known.
   * A save can land and lose only its answer. A box then put back to the value
   * the props hold read as saved, and the row was booked at the other one.
   */
  const unansweredRef = useRef<ReadonlySet<number>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * The write in flight, or null. Awaiting it is how every other caller gets a
   * barrier rather than a race: it resolves only once nothing is left to send,
   * because the write re-enters itself when the designer typed while it was out.
   */
  const inFlightRef = useRef<Promise<void> | null>(null);
  /** Whether a command is out, from its press on. A ref, because a second press can come before `busy` is drawn. */
  const sendingRef = useRef(false);
  // The current props, for the same reason waitingRef is a ref: the write that
  // lands reads the flow to decide whether the row already says what it sent,
  // and by then the closure's own copy is a refresh out of date.
  const stepsRef = useRef(steps);
  const reordering = busy || refreshing;

  useEffect(() => {
    stepsRef.current = steps;
    landedRef.current = new Map();
  }, [steps]);

  const selected = steps.find((step) => step.id === selectedId) ?? null;

  /** What was typed over this very row, and never what was typed over one that had its id before. */
  function editOf(step: StepView): StepEdit | undefined {
    const edit = edits[step.id];
    return edit?.madeAt === step.createdAt ? edit : undefined;
  }

  /**
   * Which developers the selected step may offer.
   *
   * The resist in force decides it, and the resist in force is a fact about the
   * whole flow rather than about one step, which is why it is worked out here
   * and not in the control that draws the box. The step being edited reads its
   * own resist out of the draft rather than off the row, so changing the resist
   * narrows the developer beside it in the same keystroke rather than after a
   * save.
   */
  /* The resists the lab publishes, named once because `draftOf` reads them to
     open an etch step's bake boxes at the standard its own resist publishes:
     레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로
     뜨게. The whole list rather than the narrowed one, because this resolves an
     id a step already names and a narrowing is about what a box may OFFER. */
  const offeredResists = offered.resist ?? [];
  const selectedIndex = steps.findIndex((step) => step.id === selectedId);
  const selectedDraft =
    selected === null
      ? null
      : (editOf(selected)?.draft ?? draftOf(selected, steps, offeredResists));
  const draftMaterials = selectedDraft?.materials ?? {};
  const resistHere = resistInForce(
    steps.map((step, index) =>
      /* The draft's own answer for the step being edited, so changing a resist
         narrows the developer beside it in the same keystroke. Not for a coat,
         whose resists are in its stages rather than in its materials map: the
         draft of those is the pane's, and the row is one save behind at worst. */
      index === selectedIndex && selected?.stepType !== "resist_coating"
        ? draftMaterials.resist
        : resistOf(step, offered.resist ?? []),
    ),
    selectedIndex,
  );
  /**
   * What the selected step's own boxes may offer, per catalog.
   *
   * Two narrowings now, and they answer different kinds of question. A developer
   * is narrowed by another choice, which is the resist in force across the whole
   * flow and so can only be worked out here.
   *
   * A RESIST IS NARROWED BY WHAT THE ENTRY IS AND BY WHAT THIS STEP WRITES
   * WITH, which `resistsForStep` is the whole of and says why. Both halves are
   * facts about the entry against one step type, so neither needs the flow, and
   * they are here because this is where `limitTo` is assembled.
   *
   * IT REACHES EXACTLY THE BOXES IT SHOULD, and the step type it is given is
   * the selected step's own. MaterialPicker draws a box per `pickedCatalogsOf`,
   * and now that a coat picks a recipe the only step types that pick a resist
   * once are the two lithographies, which are the two `exposureOfStep` answers
   * for. The resist a coat puts down is picked inside a stage, which
   * RecipeStagesField draws off the unfiltered offered list, so that box still
   * offers the whole vocabulary: 레지스트&기타 보호제, one list, as the owner
   * scoped it.
   */
  const limitTo = {
    developer: developersFor(offered.developer ?? [], resistHere).map((option) => option.id),
    resist: resistsForStep(selected?.stepType ?? null, offered.resist ?? []).map((option) => option.id),
    /* A FILM IS NARROWED BY WHAT THE MANAGER HAS DESIGNATED, on the one step
       type that names a film it did not deposit. 하드마스크 물질도 따로 공정항목
       관리에 넣어주면 좋을듯: an etch's box offers the ticked films and the CVD
       step's offers all of them, which `hardMasksForStep` is the whole of. The
       third narrowing here and the second that needs no flow. */
    film: hardMasksForStep(selected?.stepType ?? null, offered.film ?? []).map(
      (option) => option.id,
    ),
  };

  // The flow as the rail reads it. A commission is one block of three, so the
  // arrows move all three, an insert cannot land between them, and the band
  // below covers the body.
  /**
   * Which pane the narrow layout is showing, which is `pane` except that an
   * empty flow has only one.
   *
   * DERIVED AND NOT STORED, BECAUSE THE STORED ONE GOES STALE IN A STATE THE
   * READER CANNOT GET OUT OF. Under 860px the shell draws one pane at a time
   * and `data-empty` folds the detail pane and the pager away; `pane` is still
   * whatever the last pick left it. So a designer who opens the last step and
   * deletes it lands on a flow with no steps and `pane` still "detail", where
   * the rail is hidden by the narrow rule, the detail pane and the pager are
   * hidden by the empty rule, and the page holds the head band and nothing
   * else: no control that adds a step and no control that goes back. A second
   * reader found it; no gate here can see it, because every rule involved is
   * correct on its own. `delete_commission` reaches the same state three rows
   * at a time.
   *
   * Resetting `pane` inside `remove` would have been a second place that has to
   * know, and a refresh landing on an empty flow for any other reason would
   * still miss it. There is one pane when there are no steps, so the render
   * says one pane.
   */
  const shownPane = steps.length === 0 ? "rail" : pane;

  /**
   * Where focus goes when the pane or the open step changes under it.
   *
   * On the narrow page a press on a rail row hides that row, and a press inside
   * the detail pane that opens another step takes its own button away. Either
   * way focus fell to the document and the next Tab started at the top bar. It
   * lands on the open step's title, or on its row when the list is what came
   * up. A control still on screen keeps it, which is every row press on the
   * wide page, where both panes stand.
   *
   * The pager's press moves it although the pager stays: it is the one press
   * whose whole answer is the pane above it.
   */
  const selectedStepId = selected?.id ?? null;
  const shownRef = useRef({ pane: shownPane, stepId: selectedStepId });
  const turnedRef = useRef(false);
  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = { pane: shownPane, stepId: selectedStepId };
    if (before.pane === shownPane && before.stepId === selectedStepId) return;
    const turned = turnedRef.current;
    turnedRef.current = false;
    const held = document.activeElement;
    const stillThere =
      held !== null && held !== document.body && held.getClientRects().length > 0;
    if (stillThere && !turned) return;
    shellRef.current
      ?.querySelector<HTMLElement>(
        shownPane === "rail" ? '.step-pick[aria-current="true"]' : ".step-title > h1",
      )
      ?.focus();
  }, [shownPane, selectedStepId]);

  const blocks = blocksOf(steps);
  const bookedCommissions = new Map(commissions.map((held) => [held.id, held.booking]));

  // One rule down the leading edge of each block, rather than a marker per row.
  // Derived here on every render from what the page read, which is what "never
  // stored as a flag" means in the one place a reader can see it. A commission
  // with no booking is banded too, in the warning colour: that is the whole of
  // this unit on screen.
  const bands = flowBands(blocks, (block) =>
    block.commissionId === null
      ? (block.members[0]?.booking ?? null) !== null
      : (bookedCommissions.get(block.commissionId) ?? null) !== null,
  );
  /**
   * What the lab published about every entry it offers, keyed by the entry's own
   * id, which is the bag `owedBoxesOf` needs to know what a stage is made of.
   *
   * REQUIRED BY THE JUDGE AND NOT DEFAULTABLE, and `StepDebtFacts.detailsByOption`
   * is where the measured reason is written: a 기타 보호제 stage draws no target
   * thickness, and a judge handed the empty bag owes one on every protectant
   * stage in the flow. Reproduced by unit 173 against a coat whose first
   * stage is a resist and whose second is a 기타 보호제: the row owed nine boxes
   * with the bag and ten without it, and the tenth was that stage's target
   * thickness.
   *
   * Over every catalog rather than the selected step's, because the rail asks
   * about every row and a designer may name any entry in any of them.
   *
   * `namedDetails` SECOND AND THAT ORDER IS THE WHOLE OF D322'S DATA HALF. An
   * entry the lab has withdrawn is absent from `offered`, so without the second
   * source the judge is handed no details for a row this flow names and has to
   * guess at which boxes that stage's card draws. It used to guess the empty
   * bag, which reads as a resist and made the rail owe a withdrawn protectant's
   * stage a target thickness no card draws. The judge now reads an unresolvable
   * id as unreadable instead, which is honest and costs the opposite box: a
   * withdrawn RESIST's stage does draw its thickness and the rail stopped owing
   * it. Neither guess is right, so this hands over the rows instead. A row that
   * is both offered and named is written twice with the same fields, because
   * both sources read the same database row, so which copy the Map keeps
   * changes nothing.
   *
   * THE STAGE CARD READS THIS SAME MAP, which is D324. It resolved a stage's
   * material through `offered` alone, so the dialog over a stage naming a
   * withdrawn 기타 보호제 drew a 목표 두께 the rail owed nobody. The card and the
   * judge now read one value, so the question of which boxes a stage draws has
   * one answer on this page by construction rather than by two readers agreeing.
   */
  const detailsByOption = new Map<number, CatalogDetails>([
    ...Object.values(offered).flatMap((options) =>
      options.map((option) => [option.id, option.details] as const),
    ),
    ...namedDetails,
  ]);
  const namesById = new Map<number, readonly string[]>([
    ...steps
      .flatMap((step) => [...Object.values(step.materials), ...Object.values(step.nestedMaterials)])
      .flatMap((view) =>
        view.kind === "listed" && view.label !== null
          ? [[view.id, [view.label, ...(view.labelEn === null ? [] : [view.labelEn])]] as const]
          : [],
      ),
    ...Object.values(offered)
      .flat()
      .map((option) => [option.id, [option.label, ...(option.labelEn === null ? [] : [option.labelEn])]] as const),
  ]);
  /* Over the whole flow with every unsaved edit in it, so the line under the
     etch's two boxes moves with the keystroke and a coat thickness typed a
     moment ago is already its mask. */
  const etchMeasurement =
    selected === null || selected.stepType !== "etch"
      ? null
      : etchMeasurementOf(
          steps.map((step) => {
            const held = editOf(step)?.wire ?? draftOf(step, steps, offeredResists);
            return {
              position: step.position,
              stepType: step.stepType,
              plannedParams: held.params,
              plannedMaterials: held.materials,
              actualParams: held.actual,
            };
          }),
          selected.position,
          {
            detailsOf: (optionId) => detailsByOption.get(optionId),
            namesOf: (choice) =>
              choice.kind === "typed" ? [choice.text] : (namesById.get(choice.optionId) ?? []),
            chipSubstrate: chip.substrate,
          },
        );
  const etchFit =
    etchMeasurement === null
      ? null
      : fitFor(etchFits, etchMeasurement.context.recipe, etchMeasurement.context.etchedFilm);
  const commissionedChip = chip.ebeamMode === "commissioned";
  /**
   * Which boxes one row of the rail is still asking somebody for.
   *
   * OFF THE STORED ROW AND NOT OFF THE DRAFT, which is the same authority
   * `railSummary` reads and is what keeps the two halves of one line from
   * disagreeing. A keystroke in the pane therefore clears the badge when the
   * autosave lands and the refresh brings the row back, which is the 저장 안 됨
   * marker's job to cover in between.
   *
   * The locks arrive rather than being derived inside the judge, and the three
   * facts they are read against are not equally load-bearing here. Membership is
   * the whole of what the judge reads, so the chip size and the beam current
   * only have to be the right SHAPE: both arms turn on `commissionedChip` alone.
   * The fixed thickness is the one whose figure decides a lock at all, so it is
   * resolved per row against the film that row names.
   */
  function owedOf(step: StepView): readonly OwedBox[] {
    const materials = storedMaterials(step);
    return owedBoxesOf({
      stepType: step.stepType,
      params: step.plannedParams,
      materials,
      locks: stepLocks({
        stepType: step.stepType,
        commissionedChip,
        fixedChipSizeMm: chip.fixedChipSizeMm,
        fixedThicknessNm: fixedThicknessForStep(
          step.stepType,
          offered.film ?? [],
          listedIdOf(materials.film),
        ),
        listedSubstrateUm: listedSubstrateForStep(step.stepType, materials.substrate, detailsByOption),
        slotBeamCurrentNa: slotCurrentOf(step),
      }),
      detailsByOption,
    });
  }

  /** The current of the slot this step is booked into, by itself or through its body, or null for none. */
  function slotCurrentOf(step: StepView): number | null {
    const booking =
      step.commissionId === null
        ? step.booking
        : (bookedCommissions.get(step.commissionId) ?? null);
    return booking?.window.slot.beamCurrentNa ?? null;
  }

  // One entry per rail row, carrying the block it belongs to. The bands above
  // are aligned with this same order, which is what lets a row read its band by
  // index. `startsBlock` is where a commission's three rows differ from three
  // standalone ones: the insertion line goes above the body and not inside it.
  const rows = blocks.flatMap((block, blockIndex) =>
    block.members.map((step, memberIndex) => ({
      step,
      blockIndex,
      startsBlock: memberIndex === 0,
    })),
  );

  // Where the insertion line goes while a drag is in flight: above the block
  // that would follow the dragged one, or under the last row that is not part
  // of it, which is the end of the list and has nothing to draw a line above.
  // Both are per drag rather than per row, so they are read here once.
  const dropBefore = drag === null ? null : dropBeforeBlock(blocks.length, drag.from, drag.toPosition);
  const lastSettled = drag === null ? null : rows.findLast((row) => row.blockIndex !== drag.from);

  const selectedBlock = blockHolding(blocks, selectedId);
  const selectedBlockIndex = blocks.findIndex((block) => block === selectedBlock);
  const selectedCommission =
    selectedBlock?.commissionId === undefined || selectedBlock.commissionId === null
      ? null
      : (commissions.find((held) => held.id === selectedBlock.commissionId) ?? null);
  /**
   * What seat the open body asks for: its exposure's kind and the chip's
   * substrate thickness, both with the edit not yet saved included, so the slot
   * picker counts the seat the designer is looking at.
   */
  function seatAskOf(members: readonly StepView[]): SeatAsk | null {
    const paramsOf = (step: StepView) => editOf(step)?.wire.params ?? step.plannedParams;
    for (const member of members) {
      const kind = exposureKindOf(member.stepType, paramsOf(member));
      if (kind === null) continue;
      const prep = prepBefore(steps, member.position);
      if (prep === null) return { kind, thicknessUm: null };
      const { substrate } = editOf(prep)?.wire.materials ?? storedMaterials(prep);
      const details = substrate?.kind === "listed" ? detailsByOption.get(substrate.optionId) : undefined;
      return { kind, thicknessUm: prepThicknessUm(paramsOf(prep), details ?? null) };
    }
    return null;
  }
  const selectedSeatAsk =
    selectedCommission === null || selectedBlock === null ? null : seatAskOf(selectedBlock.members);

  /**
   * Whether this step's edit says something the row does not.
   *
   * It compares `wire` and not `draft`, which is the half that changed with
   * autosave. The two differ by whatever the server would trim and whatever
   * something other than the designer decides, so comparing the boxes would
   * leave a step whose only edit was a trailing space marked unsaved after a
   * save that stored everything it had.
   */
  function isDirty(step: StepView): boolean {
    const edit = editOf(step);
    return (
      edit !== undefined &&
      canonical(edit.wire) !== canonical(draftOf(step, steps, offeredResists))
    );
  }

  /**
   * What a booking of this body is judged by, in the boxes and on the rows. No
   * memo and no machine, which it does not read, and every default filled in,
   * because the first save of a step writes its defaults and saving a memo
   * changes no answer.
   */
  function bookingReadsOf(members: readonly StepView[]): BookingReads {
    const read = readByBooking(steps, members);
    const inOneString = (valuesOf: (step: StepView) => Draft) =>
      JSON.stringify(
        read.map((step) => {
          const { params, materials } = valuesOf(step);
          return [step.id, ordered(defaultedParams(step.stepType, params)), ordered(materials)];
        }),
      );
    const stored = (step: StepView) => draftOf(step, steps, offeredResists);
    return { boxes: inOneString((step) => editOf(step)?.wire ?? stored(step)), rows: inOneString(stored) };
  }

  function forget(previous: Record<number, SaveState>, stepId: number): Record<number, SaveState> {
    const next = { ...previous };
    delete next[stepId];
    return next;
  }

  function cancelTimer() {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  /** What this step's row holds, in canonical form, or null where that is not known. */
  function rowSays(step: StepView): string | null {
    if (unansweredRef.current.has(step.id)) return null;
    return landedRef.current.get(step.id) ?? canonical(draftOf(step, stepsRef.current, offeredResists));
  }

  /**
   * Sends whatever is waiting, and answers with the steps whose boxes still say
   * something their rows do not: an edit the server would refuse, which is never
   * sent, and one it did refuse.
   *
   * THE ANSWER IS NOT OPTIONAL TO A CALLER THAT READS THE ROW. Returning used to
   * be taken for having saved, and a designer who emptied a dose, or whose save
   * failed, was quoted and booked at the dose they had replaced.
   *
   * THE BARRIER IS THE POINT. Every other write this editor makes reads or
   * reorders the row an unsent keystroke belongs to, and a booking prices its
   * minutes off the values stored on it, so each of them awaits this first. A
   * designer who types a dose and immediately presses 예약 would otherwise have
   * the facility quote them the dose they replaced.
   *
   * It never runs two writes at once for the same step. A second write started
   * while the first was out could land first and leave the older values on the
   * row, which is the one way autosave can lose typing without anything
   * failing. Instead the write runs again when it lands and finds the designer
   * has typed since, so the order the keystrokes happened in is the order the
   * row sees.
   */
  async function flush(): Promise<readonly UnsavedStep[]> {
    cancelTimer();
    if (inFlightRef.current === null) {
      const run = writeWaiting();
      inFlightRef.current = run;
      try {
        await run;
      } finally {
        inFlightRef.current = null;
      }
    } else {
      await inFlightRef.current;
    }
    return stepsRef.current.flatMap((step) => {
      const edit = waitingRef.current.get(step.id);
      if (edit === undefined || edit.seen.createdAt !== step.createdAt) return [];
      if (canonical(edit.wire) === rowSays(step)) return [];
      return [
        {
          id: step.id,
          position: step.position,
          stepType: step.stepType,
          why: edit.storable ? ("failed" as const) : ("held" as const),
        },
      ];
    });
  }

  async function writeWaiting(): Promise<void> {
    // What this run has already been refused, so one refusal neither repeats for
    // ever nor keeps the other steps' edits from being sent.
    let refused: ReadonlyMap<number, string> = new Map();
    for (;;) {
      const next = [...waitingRef.current].find(
        ([stepId, edit]) => edit.storable && refused.get(stepId) !== canonical(edit.wire),
      );
      if (next === undefined) return;
      const [stepId, edit] = next;
      const step = stepsRef.current.find(
        (held) => held.id === stepId && held.createdAt === edit.seen.createdAt,
      );
      const sent = canonical(edit.wire);
      // The step went while the edit waited, which a delete can do, or its row
      // already says this. Nothing to write and nothing to report.
      if (step === undefined || sent === rowSays(step)) {
        waitingRef.current = without(waitingRef.current, stepId);
        continue;
      }

      setSaves((previous) => ({ ...previous, [stepId]: { kind: "saving" } }));
      const result = await postBeta<unknown>("/api/beta/flows", setStepBody(stepId, edit));
      const unanswered = !result.ok && result.failure.key === ACCOUNT_ERROR_KEYS.internal;
      unansweredRef.current = new Set([
        ...[...unansweredRef.current].filter((held) => held !== stepId || !result.ok),
        ...(unanswered ? [stepId] : []),
      ]);
      if (!result.ok) {
        // The edit goes on waiting, so the next flush sends it again. It is not
        // retried on its own: what is left here is a lost connection, or an
        // invalid_input from a bound storableEdit cannot ask about, and neither
        // gets better by asking twice in a row. A flush runs on every pick.
        refused = new Map([...refused, [stepId, sent]]);
        setSaves((previous) => ({ ...previous, [stepId]: { kind: "failed", failure: result.failure } }));
        continue;
      }
      landedRef.current = new Map([...landedRef.current, [stepId, sent]]);
      setSaves((previous) => ({ ...previous, [stepId]: { kind: "saved" } }));
      startRefresh(() => router.refresh());
      const now = waitingRef.current.get(stepId);
      if (now !== undefined && canonical(now.wire) === sent) {
        waitingRef.current = without(waitingRef.current, stepId);
      }
    }
  }

  /**
   * Every command but a save, after whatever is waiting has gone.
   *
   * An edit that could not be saved does not stop one: a move, an add and a
   * delete read none of the values it is about, and a step whose boxes hold a
   * half-typed figure has to stay deletable. A copy does read them, so `copied`
   * names the steps whose edits have to be on their rows first.
   *
   * ONE AT A TIME, SHUT AT THE PRESS. `busy` used to be set once the flush was
   * over, so a second press during a slow autosave waited for the same flush and
   * then sent the command again: two chip preps, two copies.
   */
  async function send(
    body: Record<string, unknown>,
    {
      copied = [],
      onRefused = () => {},
    }: {
      readonly copied?: readonly StepView[];
      readonly onRefused?: (failure: PostFailure) => void;
    } = {},
  ): Promise<{ step: { id: number } | null } | null> {
    if (sendingRef.current) return null;
    sendingRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const unsaved = await flush();
      if (unsaved.some((held) => copied.some((step) => step.id === held.id))) {
        setFailure({ key: "betaFlowDuplicateUnsaved" });
        return null;
      }
      const result = await postBeta<{ step: { id: number } | null }>("/api/beta/flows", body);
      if (!result.ok) {
        setFailure(result.failure);
        onRefused(result.failure);
        return null;
      }
      startRefresh(() => router.refresh());
      return result.data;
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }

  /** A block position, not a step position: the place after the block the reader has open. */
  function insertAt(): number {
    return selectedBlockIndex === -1 ? blocks.length + 1 : selectedBlockIndex + 2;
  }

  /**
   * One press in the add tray, which on a commissioned chip's exposure adds
   * three steps rather than one.
   *
   * addsAsCommission is the whole of that decision and it lives in
   * lib/beta/commissions.ts, so the tray does not state the rule and neither
   * does the generated flow. The server's two commands are unchanged, and this
   * chooses between them rather than teaching add_step a second meaning, so a
   * caller that really wants a loose exposure on a commissioned chip can still
   * ask for one and the booking boundary is still the thing that refuses it a
   * window.
   */
  async function addStep(stepType: StepType) {
    // Whether the exposure is aligned is the exposure step's own box, so the
    // press asks nothing and the body is written at once.
    const atPosition = insertAt();
    await addAt(
      addsAsCommission(stepType, chip.ebeamMode)
        ? { type: "add_commission", chipId: chip.id, atPosition }
        : { type: "add_step", chipId: chip.id, stepType, atPosition },
    );
  }

  /**
   * A new layout starts the booking panel over, which takes away the button that
   * opened the layout list. Focus goes to the slot picker, the next press there.
   */
  const layoutId = chip.layout.kind === "none" ? null : chip.layout.id;
  const bookedLayoutRef = useRef(layoutId);
  useEffect(() => {
    if (bookedLayoutRef.current === layoutId) return;
    bookedLayoutRef.current = layoutId;
    const held = document.activeElement;
    if (held !== null && held !== document.body) return;
    shellRef.current?.querySelector<HTMLElement>(".book-card button")?.focus();
  }, [layoutId]);

  /**
   * Goes to where a refused booking is put right.
   *
   * A prep step goes in where booking-fix.ts says and not after the open block,
   * which is where the tray would put it: the gate reads the thickness off a
   * prep before the exposure, so one added behind it would leave the same
   * refusal standing.
   */
  function goFix(fix: BookingFix) {
    if (fix.kind === "choose_layout") {
      setPickingLayout(true);
      return;
    }
    if (fix.kind === "add_prep") {
      void addAt({ type: "add_step", chipId: chip.id, stepType: "chip_prep", atPosition: fix.atPosition });
      return;
    }
    const target = steps.find((step) => step.id === fix.stepId);
    if (target !== undefined) pick(target);
  }

  async function addAt(body: Record<string, unknown>) {
    const data = await send(body);
    if (!data) return;
    setAdding(false);
    // Selecting what was just added, because the next thing anybody does is
    // fill it in. For a commission that is the exposure, the member the press
    // named, and the pane it opens carries the slot picker for all three.
    if (data.step) setSelectedId(data.step.id);
  }

  /**
   * What the press will produce, before it is pressed.
   *
   * A recipe is eleven to forty-four rows and nobody checks a flow they did not
   * expect, so this is the one line that lets them. The body count comes from
   * the same recommendedWrites the server will run, rather than from arithmetic
   * here, so the line cannot promise a shape the write does not make.
   */
  function recipeSays(): string {
    const steps = countPhrase(recommendedFlow({ patternings, metal }).length, "betaFlowRecipeWillMake", lang);
    const bodies = recipeBodies();
    // `unbroken` on the one-fact answer as well, so the figure keeps its word in
    // both branches. A run that protected the pair only when a second fact
    // happened to follow would be two spellings of one decision.
    if (bodies === 0) return unbroken(steps);
    return factRun([steps, countPhrase(bodies, "betaFlowRecipeWillBody", lang)]);
  }

  /**
   * The standard flow, laid down in one press.
   *
   * The answers go to the server as answers and not as a list of steps, so the
   * recipe is stated once in lib/beta/recommended-flow.ts and the browser cannot
   * post a flow the table does not describe.
   */
  async function generate() {
    const data = await send({
      type: "generate_flow",
      chipId: chip.id,
      answers: { patternings, metal },
    });
    if (!data) return;
    if (data.step) setSelectedId(data.step.id);
  }

  /** How many bodies this recipe would write, from the same recommendedWrites the server runs. */
  function recipeBodies(): number {
    return recommendedWrites({ patternings, metal }, isCommissionable(chip.ebeamMode)).filter(
      (write) => write.kind === "commission",
    ).length;
  }

  /**
   * One block to a 1-based block position, and the one place a reorder is said
   * out loud.
   *
   * Both the handle's arrows and its drop come through here, so the sentence a
   * screen reader is given is written once and only after the server has taken
   * the move. The alternative is the number inside the accessible name of the
   * control that already had focus, which a screen reader announces
   * inconsistently and which says nothing when the move was refused.
   *
   * IT SAYS A STEP POSITION, NOT A BLOCK POSITION. The wire carries blocks and
   * the rail numbers steps, and a sentence counting one while every number
   * around it counts the other is worse than no sentence. movedBlockTo() is the
   * same transform the server runs, so the position said here is the one the
   * refresh is about to draw.
   */
  async function move(step: StepView, toPosition: number) {
    if (toPosition < 1 || toPosition > blocks.length) return;
    const from = blocks.findIndex((block) => block.members.some((member) => member.id === step.id));
    const data = await send({ type: "move_block", stepId: step.id, toPosition });
    if (data === null) return;
    const landed = movedBlockTo(blocks, from, toPosition)
      .slice(0, toPosition - 1)
      .reduce((steps, block) => steps + block.members.length, 1);
    setMoved(`${t("betaFlowMoved")} · ${landed} / ${steps.length}`);
  }

  /**
   * Where every block sits right now, read off the rail.
   *
   * Read on each move rather than once at the grab, because the rail scrolls
   * under a drag and a cached rectangle would then name the wrong row. The
   * insertion line is an inset shadow for the same reason: a border would move
   * the rows it is measuring.
   */
  function blockBoxes(): BlockBox[] | null {
    const rail = railRef.current;
    if (rail === null) return null;
    const boxes: BlockBox[] = [];
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
      const [first, ...rest] = [...rail.querySelectorAll(`[data-block="${blockIndex}"]`)].map((row) =>
        row.getBoundingClientRect(),
      );
      // A block the rail is not drawing, which nothing should produce. Null
      // rather than a stand-in box: a box at the top of the viewport reads as
      // passed by every drop and would land the block at the end of the flow
      // quietly, which is worse than a drag that does nothing.
      if (first === undefined) return null;
      boxes.push(blockBox(first, ...rest));
    }
    return boxes;
  }

  /**
   * The left button of one pointer, and only when nothing is already being
   * dragged.
   *
   * Every clause is a way the gesture ends without this component hearing about
   * it. A right-click opens the context menu and the pointerup never arrives, a
   * second finger would overwrite the block being dragged while the first is
   * still down, and either leaves `drag` set, the rail at half opacity, and the
   * next ordinary press of any handle sending a move nobody asked for.
   */
  function grab(blockIndex: number, event: React.PointerEvent<HTMLButtonElement>) {
    if (reordering || drag !== null || event.button !== 0 || !event.isPrimary) return;
    // Capture on the handle, so the pointer can leave the 20px grip and the
    // moves still arrive here. Without it a drag ends the moment the cursor
    // crosses into the row beside it.
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ from: blockIndex, toPosition: blockIndex + 1 });
  }

  function dragTo(event: React.PointerEvent<HTMLButtonElement>) {
    if (drag === null) return;
    const boxes = blockBoxes();
    if (boxes === null) return;
    const toPosition = dropPositionAt(boxes, drag.from, event.clientY);
    if (toPosition !== drag.toPosition) setDrag({ from: drag.from, toPosition });
  }

  /**
   * Where the pointer actually was when it was released, measured here rather
   * than taken from the last preview.
   *
   * The preview is written from a pointermove at React's continuous priority,
   * so the last one before the release is not guaranteed to have committed and
   * a fast flick could send a position one short of the line the reader was
   * looking at. Measuring at the release makes the two agree by construction,
   * and leaves `drag.toPosition` as nothing but what the rail draws.
   */
  function drop(blockIndex: number, step: StepView, event: React.PointerEvent<HTMLButtonElement>) {
    const held = drag;
    setDrag(null);
    // Not this row's drag, which is what a handle reached by a gesture that
    // began on another one amounts to.
    if (held === null || held.from !== blockIndex) return;
    const boxes = blockBoxes();
    if (boxes === null) return;
    const toPosition = dropPositionAt(boxes, held.from, event.clientY);
    // A drop where the block already is, which is what a stray click on the
    // handle amounts to. The server treats it as a no-op, so this is only
    // saving the request.
    if (toPosition === held.from + 1) return;
    void move(step, toPosition);
  }

  /**
   * The handle's keyboard path.
   *
   * The arrows move the block one place, which is the move the two arrow
   * buttons this handle replaced made, so a reader with no pointer kept the
   * only reorder they had. Escape abandons a drag that is in flight.
   */
  function nudge(step: StepView, blockIndex: number, event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      setDrag(null);
      return;
    }
    const toPosition =
      event.key === "ArrowUp" ? blockIndex : event.key === "ArrowDown" ? blockIndex + 2 : null;
    if (toPosition === null) return;
    // Before the busy check, not after it. An arrow swallowed by a write in
    // flight would otherwise scroll the rail out from under the reader.
    event.preventDefault();
    if (reordering) return;
    // The arrows this replaced were disabled at the ends of the list, which is
    // how a reader was told there was nowhere further to go. A handle that is
    // never disabled has to say it instead.
    if (toPosition < 1 || toPosition > blocks.length) {
      setMoved(t("betaFlowMoveEnd"));
      return;
    }
    void move(step, toPosition);
  }

  // On the window rather than on the handle, because a drag is in flight
  // whether or not the handle took focus, and Safari does not focus a button on
  // pointerdown. Without this there is no way out of a drag on that browser
  // except to complete it.
  useEffect(() => {
    if (drag === null) return;
    const abandon = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrag(null);
    };
    window.addEventListener("keydown", abandon);
    return () => window.removeEventListener("keydown", abandon);
  }, [drag]);

  function slide(event: React.PointerEvent<HTMLDivElement>) {
    // The capture is the whole of the dragging state: a move with no capture is
    // a pointer passing over the divider.
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const shell = shellRef.current?.getBoundingClientRect();
    if (shell === undefined) return;
    setRailPx(clampRail(event.clientX - shell.left, shell.width));
  }

  function nudgeSplit(event: React.KeyboardEvent<HTMLDivElement>) {
    const shell = shellRef.current?.getBoundingClientRect();
    if (shell === undefined) return;
    const from = railPx ?? RAIL_DEFAULT;
    const to =
      event.key === "ArrowLeft"
        ? from - 16
        : event.key === "ArrowRight"
          ? from + 16
          : event.key === "Home"
            ? RAIL_MIN
            : event.key === "End"
              ? railCeiling(shell.width)
              : null;
    if (to === null) return;
    event.preventDefault();
    setRailPx(clampRail(to, shell.width));
  }

  async function duplicate(step: StepView) {
    const copied = blockHolding(blocks, step.id)?.members ?? [step];
    const data = await send({ type: "duplicate_step", stepId: step.id }, { copied });
    if (data?.step) setSelectedId(data.step.id);
  }

  /**
   * Whether deleting this block loses anything, on the rows or in the boxes.
   *
   * BOTH, because until a save lands they are two different things. Asking the
   * boxes alone let a memo that had just been emptied, and whose save had failed,
   * be deleted off the row without a word.
   */
  function losesValues(members: readonly StepView[]): boolean {
    return members.some((member) => {
      const stored = {
        params: member.plannedParams,
        materials: member.materials,
        actual: member.actualParams,
        note: member.note,
        equipmentId: member.equipment?.id ?? null,
        measuredEquipmentId: member.measuringEquipment?.id ?? null,
        hasRequestFile: member.requestFile !== null,
      };
      const typed = editOf(member)?.wire;
      return (
        holdsAnything(stored) ||
        (typed !== undefined && holdsAnything({ ...typed, hasRequestFile: false }))
      );
    });
  }

  /**
   * Deletes the step, or the whole commission the step belongs to.
   *
   * The control that calls this is labelled for whichever it will do, so a
   * designer is never told "delete step" and handed three fewer rows. The
   * server refuses a member delete outright, so a mislabelled control here
   * would be a refusal rather than a surprise, but a refusal the page could
   * have avoided asking for is still a defect.
   *
   * WHAT WAS BEING TYPED IS FORGOTTEN ONCE THE ROW IS GONE AND NOT BEFORE. A
   * chip prep whose exposure is booked looks deletable here and is refused by
   * the server, and forgetting first took the memo with a step that then stayed.
   * Until the answer it only stops waiting, so nothing is written onto a row that
   * is being deleted; a refusal queues it again. Not when the id turned out to be
   * another row's or nobody's: the boxes keep it and that row is left alone.
   */
  async function remove(step: StepView) {
    // Asked here as well as in send(), which would answer a press during another
    // command with nothing at all and leave what is parked below unqueued.
    if (sendingRef.current) return;
    const doomed = blockHolding(blocks, step.id)?.members ?? [step];
    const parked = [...waitingRef.current].filter(([stepId]) =>
      doomed.some((member) => member.id === stepId),
    );
    waitingRef.current = parked.reduce((held, [stepId]) => without(held, stepId), waitingRef.current);
    const onRefused = (refused: PostFailure) => {
      if (refused.key === ACCOUNT_ERROR_KEYS.stale_state || refused.key === ACCOUNT_ERROR_KEYS.not_found) return;
      waitingRef.current = new Map([...parked, ...waitingRef.current]);
      saveSoon();
    };
    // Chosen before the request, because after it the step is gone and there is
    // nothing left to pick a neighbour from. Outside everything that goes: the
    // next member of the same body goes too, and a phone, which shows one pane,
    // was left on an empty one.
    const staying = steps.filter((one) => !doomed.some((member) => member.id === one.id));
    const neighbour =
      staying.find((one) => one.position > step.position) ?? staying.at(-1) ?? null;
    const body = commissions.find((held) => held.id === step.commissionId);
    const data =
      step.commissionId === null
        ? await send(
            {
              type: "delete_step",
              stepId: step.id,
              seen: seenOf(step),
            },
            { onRefused },
          )
        : await send(
            {
              type: "delete_commission",
              commissionId: step.commissionId,
              seen: body && { chipId: chip.id, createdAt: body.createdAt },
            },
            { onRefused },
          );
    if (!data) return;
    for (const member of doomed) forgetEdit(member.id);
    setSelectedId(neighbour?.id ?? null);
  }

  /**
   * What the designer typed, kept and, when the server could store it, queued.
   *
   * The timer restarts here rather than in the control, so a run of keystrokes
   * is one write however many boxes it crossed. A new keystroke also clears a
   * refusal left over from the last attempt: the sentence was about an edit the
   * designer has now changed, and leaving it up would have them reading a
   * complaint about a value that is no longer on screen.
   *
   * WHETHER IT MAY BE SENT IS DECIDED HERE AND NOWHERE ELSE. An edit the server
   * would refuse waits marked unstorable, and both senders skip it on that mark:
   * the timer through flush, and the beacon on the way out of the document.
   * Neither can grow its own opinion about what is sendable. Keeping it in
   * `edits` is the other half: the boxes still hold what was typed, so the
   * designer finds their half-filled stage where they left it when they come
   * back to the row.
   *
   * It takes the place of the edit before it, which matters as much as not being
   * sent. An edit that was storable a keystroke ago is already waiting, and a
   * designer who empties a box to retype it would otherwise have the timer store
   * the value they had just taken off the screen.
   */
  function editDraft(step: StepView, draft: Draft, wire: Draft) {
    setEdits((previous) => ({ ...previous, [step.id]: { draft, wire, madeAt: step.createdAt } }));
    setSaves((previous) => forget(previous, step.id));
    cancelTimer();
    queue(step, wire);
  }

  function queue(step: StepView, wire: Draft) {
    const storable = storableEdit(step.stepType, wire);
    waitingRef.current = new Map([...waitingRef.current, [step.id, { wire, storable, seen: seenOf(step) }]]);
    if (storable) saveSoon();
  }

  /** Which row this page is showing, for the server to hold a write to: StepSeen in lib/beta/flows.ts has the case. */
  function seenOf(step: StepView): StepSeen {
    return { chipId: chip.id, stepType: step.stepType, createdAt: step.createdAt };
  }

  function saveSoon() {
    cancelTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flush();
    }, AUTOSAVE_AFTER_MS);
  }

  /** Everything this editor remembers about one step's edit, gone together: the boxes, the queue and the last word from the server. */
  function forgetEdit(stepId: number) {
    waitingRef.current = without(waitingRef.current, stepId);
    setEdits((previous) => {
      const next = { ...previous };
      delete next[stepId];
      return next;
    });
    setSaves((previous) => forget(previous, stepId));
  }

  /**
   * Puts what the closing popup wrote into the edits this page still holds.
   *
   * An edit outlives its own save, so without this the next keystroke on a step
   * edited before the closing would send the step's boxes as they were then, the
   * filled ones empty again. One still waiting after a refused save takes them
   * for the same reason.
   */
  function takeFills(fills: readonly CompletionFill[]) {
    const filledBy = (fill: CompletionFill) => ({
      ...(fill.equipmentId === undefined ? {} : { equipmentId: fill.equipmentId }),
      ...(fill.actualParams === undefined ? {} : { actual: fill.actualParams }),
      ...(fill.measuredEquipmentId === undefined
        ? {}
        : { measuredEquipmentId: fill.measuredEquipmentId }),
    });
    waitingRef.current = new Map(
      [...waitingRef.current].map(([stepId, edit]) => {
        const fill = fills.find((one) => one.stepId === stepId);
        return [
          stepId,
          fill === undefined ? edit : { ...edit, wire: { ...edit.wire, ...filledBy(fill) } },
        ] as const;
      }),
    );
    setEdits((previous) =>
      fills.reduce((held, fill) => {
        const edit = held[fill.stepId];
        if (edit === undefined) return held;
        const filled = filledBy(fill);
        return {
          ...held,
          [fill.stepId]: { ...edit, draft: { ...edit.draft, ...filled }, wire: { ...edit.wire, ...filled } },
        };
      }, previous),
    );
  }

  /**
   * Hands the waiting edits to the browser on the way out of the document.
   *
   * sendBeacon and not the fetch every other write here uses, because a fetch
   * started while the page is unloading is cancelled with the page and the
   * keystroke is gone with it. A beacon is the one request a browser promises
   * to deliver after the document is. It answers nothing, which is right: there
   * is nobody left to read a refusal.
   *
   * `pagehide` covers the tab closing and a load of another page. The cleanup
   * covers a navigation inside this app, where React unmounts and no page event
   * fires at all. Both can run for one edit and that costs nothing, because
   * set_step replaces the whole object and writing it twice is writing it once.
   *
   * It reads waitingRef and never the draft, which is what keeps it from being
   * a second sender with its own rules. An edit the server would refuse is
   * marked there, so the beacon skips it and the half-filled boxes go with the
   * document. There is nowhere else for them to go: the row would
   * refuse them, and a beacon answers nothing, so nobody would be told.
   */
  useEffect(() => {
    const leave = () => {
      const leaving = waitingRef.current;
      waitingRef.current = new Map();
      for (const [stepId, edit] of leaving) {
        if (!edit.storable) continue;
        navigator.sendBeacon(
          "/api/beta/flows",
          new Blob([JSON.stringify(setStepBody(stepId, edit))], { type: "application/json" }),
        );
      }
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);

  // The waiting edit goes with it. Without that, the x would put the boxes back
  // and the timer would then write the values the designer had just discarded.
  // The boxes go back to what the props hold. The row may not hold that, where a
  // save is out, got no answer or has landed ahead of its refresh, and only then is
  // it queued as well. Queued every time it was a write of this page's old row for
  // as long as the timer ran, and a tab closed inside that sent it over what
  // another tab had saved.
  function revert(step: StepView) {
    const shown = draftOf(step, steps, offeredResists);
    forgetEdit(step.id);
    if (inFlightRef.current === null && rowSays(step) === canonical(shown)) return;
    queue(step, shown);
  }

  // Flushed on the way out, so the row the designer is leaving holds what they
  // typed into it before the pane shows them another one. What could not be
  // saved goes on waiting, and the row stays marked for it.
  function pick(step: StepView) {
    void flush();
    setSelectedId(step.id);
    setPane("detail");
    setFailure(null);
  }

  return (
    /* ONE COLUMN BEFORE THERE IS A FLOW, WHICH IS D26 AND D27 AND HALF OF D102.
       The split pane's promise is that the whole flow stays visible while one
       step is edited, and on a chip with no steps there is no flow to keep
       visible and no step to edit, so the shape was serving nothing and costing
       two things. The rail said `아직 스텝이 없습니다.` and the detail pane said
       it again 370px to the right, measured, which is the same sentence twice on
       one screen; and the recommended-flow card, the one thing a new designer is
       meant to press, was folded into a 315px column while 1050px of pane beside
       it held that repeated sentence. Measured at 1440 by `drive frame`: 463px
       of ink in a 1440px window, 32%, all of it left of x=467.
       Neither sentence is replaced, because neither was carrying anything the
       page was not already saying: `.flow-head` prints `0 스텝` above both of
       them, which is where a step count belongs and where it was all along.
       design-system.css holds what the attribute moves. */
    <div
      /* Filtered rather than interpolated, because the window's measure
         contributes no class and a template would leave `class="flow-page "`
         in the DOM. The declaration belongs in the source, not as a space. */
      className={["flow-page", measureClass].filter((name) => name !== "").join(" ")}
      data-empty={steps.length === 0 ? "true" : undefined}
    >
      <div className="flow-head">
        {/* record-actions, not the inline run of two spans this was, because
            .icon-btn is display: grid and so takes a line of its own wherever
            inline content would have carried it. */}
        <div className="record-actions">
          <ChipName chipId={chip.id} name={chip.name} />
          {/* 의뢰 공정인지 직접 공정인지를 각 칩 페이지에서 바로 보이게 한다.
              제목 옆 공간을 쓴다.

              The answer governs what this whole page offers, and until now it
              was readable only by opening the add tray and noticing what was in
              it. The word is EBEAM_MODE_RULES' `badgeKey`, which the spine
              already uses for the commissioned half, so the badge cannot say a
              third thing. It is not the form's `labelKey`: that string answers
              a question, and in English it answered it in a whole sentence.
              D29 measured `The facility runs it` sitting in this badge beside
              a Korean `의뢰 공정`.

              It sits between the name and the step count rather than at the far
              end of the head, because .flow-head is space-between and a badge
              put last reads as a fact about the step count. The name can be 64
              characters, so the row wraps rather than squeezes; the badge's own
              text never wraps, which is what keeps it a badge at 400px. */}
          <span className="mode-badge" data-mode={chip.ebeamMode}>
            {t(EBEAM_MODE_RULES[chip.ebeamMode].badgeKey)}
          </span>
          {/* 제목 옆에 레이아웃 이름이 보여야 해. It took the layout out of the
              step count beside it, where the absence of one was said and the
              presence of one was not, so the filename was readable only from
              the listing. One fact, one place. */}
          <ChipLayout
            chipId={chip.id}
            layout={chip.layout}
            layouts={layouts}
            picking={pickingLayout}
            onPicking={setPickingLayout}
          />
          <span className="step-sum">
            {unbroken(countPhrase(steps.length, "betaChipsSteps", lang))}
          </span>
          <ChipTags chipId={chip.id} tags={chip.tags} offered={chip.tagsOffered} />
          {/* Unit 137, and it is a fact rather than an action, so it sits in the
              head's run of facts while the press that changes it sits with the
              head's actions. That is the division this head already has.

              AFTER THE STEP COUNT AND NOT BESIDE THE NAME, which is the
              opposite of where the mode badge went and is the same argument read
              the other way. The mode governs what this whole page offers, so it
              belongs against the title; this is the last thing that happened to
              the flow, so it belongs at the end of what the flow is. The two are
              never both tinted, because this one takes no tone at all. */}
          {chip.closed ? <span className="state-badge">{t("betaChipsCompleted")}</span> : null}
        </div>
        {/* Keep the three exports side by side even on a phone. */}
        <div className="record-actions flow-tools">
          <ChipCompletion
            chipId={chip.id}
            name={chip.name}
            closed={chip.closed}
            flowFinished={chip.flowFinished}
            review={chip.completionReview}
            onBeforeAsk={async () => {
              await flush();
            }}
            onFilled={takeFills}
          />
          <FlowPdfButton chipId={chip.id} hasJobs={steps.some((step) => (step.rehearsals?.length ?? 0) > 0)} flush={flush} />
          <FlowShare key={`${chip.id} ${chip.createdAt}`} chipId={chip.id} createdAt={chip.createdAt ?? ""} onBeforeAsk={flush} />
          <FlowFileDownload chipId={chip.id} name={chip.name} onBeforeDownload={flush} />
        </div>
      </div>

      <div
        className="flow-shell"
        data-pane={shownPane}
        ref={shellRef}
        style={railPx === null ? undefined : ({ "--size-rail": `${railPx}px` } as React.CSSProperties)}
      >
        <div className="flow-rail">
          <div className="rail-scroll" data-testid="rail-scroll" ref={railRef}>
            {rows.map((row, index) => {
              const step = row.step;
              const summary = railSummary(step, slotCurrentOf(step), lang, t);
              const owed = owedOf(step);
              const band = bands[index];
              const dragged = drag !== null && row.blockIndex === drag.from;
              const dropLine =
                drag === null
                  ? undefined
                  : dropBefore === row.blockIndex && row.startsBlock
                    ? "before"
                    : dropBefore === null && row === lastSettled
                      ? "after"
                      : undefined;
              return (
              /* A row is a plain element holding two buttons, not one button
                 holding the handle. A button inside a button is markup the HTML
                 parser splits, and the split DOM then fails to hydrate. */
              <div
                className="step-row"
                key={step.id}
                data-block={row.blockIndex}
                data-dragging={dragged ? "true" : undefined}
                data-drop={dropLine}
                data-band={band?.position}
                data-band-kind={band?.kind}
              >
                <button
                  type="button"
                  className="step-pick"
                  aria-current={step.id === selectedId}
                  onClick={() => pick(step)}
                >
                  <span className="step-pos">{step.position}</span>
                  {/* The tooltip is what the ellipsis cuts. On this span and not
                      the button, where it would be read out after a name that
                      already holds every word of it. */}
                  <span className="step-line" title={summary === "" ? undefined : summary}>
                    <span className="step-name">{t(STEP_REGISTRY[step.stepType].label)}</span>
                    {/* HOW MANY BOXES THIS STEP IS STILL ASKING FOR, which is
                        the question the rail could not answer and the designer
                        was opening every step to get at.

                        IMMEDIATELY AFTER THE NAME AND AHEAD OF EVERYTHING ELSE
                        ON THE LINE, which is the opposite of where the band went
                        and is forced by `.step-line`'s own ellipsis rather than
                        chosen. That line is `white-space: nowrap; overflow:
                        hidden; text-overflow: ellipsis`, so content past the
                        line's width is not a quieter badge, it is no badge, and
                        the document reports no overflow for it either. Measured
                        at 1440 on a four-step flow, the line's own box is 268px
                        inside the 340px rail, and the coating row's content is
                        422px: the 154px that is cut begins inside the run of
                        facts, which is where this badge would sit if it went
                        last. A marker the ellipsis eats answers nothing, and the
                        step's name is the only part of the line that outranks
                        it.

                        A COUNT AND NOT THE NAMES, and D146 is why. A rail of
                        nineteen rows has room for a figure per row and not for a
                        list per row. D323 is the other half of that sentence:
                        until it, the names were one press away from nowhere, so
                        a designer reading `3 칸 미입력` opened the step and was
                        told nothing more. StepDetail's header prints them now,
                        on the press this badge is asking for, and
                        `/slots/holdings/<id>`, which has no pane at all,
                        prints them under the row itself. Both say it in the one
                        sentence `owedSays` builds.

                        A PLAIN SPACE BETWEEN THE FIGURE AND THE WORD, BECAUSE THIS
                        LINE IS `white-space: nowrap` AND HAS NO BREAK TO PREVENT.
                        Measured at 400 on a nine-row rail, a `.step-line` box is 329
                        by 18 with every fact on one line, so `withUnit` here would
                        buy nothing.

                        THE SECOND REASON THIS PARAGRAPH GAVE WAS WRONG AND IS GONE,
                        which is why the separator beside it is the surface's own now.
                        It said a U+00A0 anywhere in this row put an untypeable
                        character into the row's accessible name and that `drive`
                        could then not reach it. It can. `playwright-core`'s
                        `normalizeWhiteSpace` is `.replace(/\s+/g, " ")` and
                        JavaScript's `\s` includes U+00A0, so both sides of a name
                        comparison are folded before they meet. Measured by unit 188
                        with every mark on this line spelled `FACT_SEPARATOR`, this
                        row still answers to the spelling with ordinary spaces that
                        `drive buttons` prints. What the original round actually hit
                        is recorded in the verification skill as a STALE name.
                        A row's name changes as its boxes fill, so a press
                        reusing a name read before the edit misses. */}
                    {owed.length === 0 ? null : (
                      <>
                        {FACT_SEPARATOR}
                        <span className="fact-warn">
                          {countPhrase(owed.length, "betaFlowOwedBoxes", lang)}
                        </span>
                      </>
                    )}
                    {/* After the name, not before it. The rail is scanned down
                        its names, and a variable-width label in front of them
                        pushed the names of exactly the marked rows out of that
                        column, so the band broke the rhythm of the rows it was
                        marking.

                        The separator is a real character and not a margin.
                        Measured in the browser: with the gap carried by
                        margin-inline-end alone, this row's accessible name came
                        out as `운영자 보장전자빔리소그래피`, which is the label
                        this band carried then, because a margin separates
                        glyphs and not words. The rest of this line
                        already separates its parts with a middle dot, so the
                        label joins that grammar rather than inventing one. */}
                    {band !== null && labelsBand(band.position) ? (
                      <>
                        {FACT_SEPARATOR}
                        <span className="band-label">
                          {t(band.kind === "guaranteed" ? "betaBookSlotted" : "betaBookUnslotted")}
                        </span>
                      </>
                    ) : null}
                    {/* The summary, or the sentence that says there is none,
                        and never both. `railSummary` above holds why the second
                        one is clipped rather than deleted. */}
                    <span className="step-sum">
                      {isDirty(step) ? `${FACT_SEPARATOR}${t("betaFlowUnsaved")}` : ""}
                      {summary === "" ? (
                        <span className="said-aloud">{`${FACT_SEPARATOR}${t("betaFlowNothingFilled")}`}</span>
                      ) : (
                        `${FACT_SEPARATOR}${summary}`
                      )}
                    </span>
                  </span>
                </button>
                {/* On every row, not only the selected one. A handle a reader
                    has to select a row to be given is a handle they have to
                    discover, and the arrows it replaced were discovered by
                    nobody.

                    Its accessible name carries the position, because two
                    handles with one name are two controls `drive click` cannot
                    tell apart, and the glyph is text content no screen reader
                    would read out. It is never disabled: disabling the focused
                    element mid-move drops focus, and the keyboard path is a run
                    of moves on one handle. */}
                <span className="step-grab">
                  <button
                    type="button"
                    className="step-grip"
                    data-grip={step.id}
                    aria-label={
                      step.commissionId === null
                        ? `${t("betaFlowReorderHandle")} ${step.position}`
                        : `${t("betaFlowReorderHandle")} ${step.position} · ${t("betaFlowCommissionTag")}`
                    }
                    onPointerDown={(event) => grab(row.blockIndex, event)}
                    onPointerMove={dragTo}
                    onPointerUp={(event) => drop(row.blockIndex, step, event)}
                    onPointerCancel={() => setDrag(null)}
                    onLostPointerCapture={() => setDrag(null)}
                    onKeyDown={(event) => nudge(step, row.blockIndex, event)}
                  >
                    {"\u283F"}
                  </button>
                </span>
              </div>
              );
            })}
          </div>

          {/* Empty until something moves, and never seen: it exists so the
              reader who cannot watch the rail is told the same thing the rows
              show. Inside the rail rather than at the page root, because what
              it reports is the rail's own order. */}
          <p className="said-aloud" role="status" aria-live="polite">
            {moved}
          </p>

          <div className="rail-foot">
            {/* THE ONLY PLACE A REFUSAL CAN LAND WHILE NOTHING IS SELECTED.
                StepDetail holds the failure line every other write on this page
                reports through, and StepDetail is only mounted once a step is
                open. The two writes a designer makes with nothing open are both
                here, the add tray's and the generator's, and the generator
                exists only on a flow with no steps, which is exactly the state
                with nothing to select. So flow_not_empty, a lapsed session and a
                500 all set a state that nothing drew, and the press read as the
                page ignoring it. Two tabs on one chip reach it with no race at
                all: the second tab's props still say zero steps, so its card is
                still drawn and its press is still refused. */}
            {selected === null && failure !== null ? (
              <p className="notice notice-error">{t(failure.key)}</p>
            ) : null}
            {/* ON AN EMPTY FLOW ONLY, which is the other half of the server's
                refusal. A designer who already has steps cannot press this and
                so cannot lose them, and the generator is in front of the one
                reader who needs it, somebody looking at an empty rail who would
                otherwise have to know the lab's eleven steps by heart.

                In the foot beside 스텝 추가 rather than in the empty rail above,
                because the two are the same decision (how does this flow get its
                first steps) and a reader should not have to find them in two
                places.

                AND NOT WHILE THE TRAY IS OPEN. A reader who has pressed 스텝
                추가 has chosen the other door, and leaving this card above the
                open tray put two filled primary pills in one foot. `스텝 추가
                닫기` brings the card straight back, so nothing is lost but the
                overlap. */}
            {steps.length === 0 && !adding ? (
              <div className="recipe-gen">
                <p className="body-strong">{t("betaFlowRecipeHeading")}</p>
                <label className={patterningsBox.className}>
                  <span>{t("betaFlowRecipePatternings")}</span>
                  <input
                    name="patternings"
                    type="number"
                    min={1}
                    max={MAX_PATTERNINGS}
                    step={1}
                    disabled={reordering}
                    value={patterningsDraft}
                    onChange={(event) => setPatterningsDraft(event.target.value)}
                    /* The draft catches up with the count when the reader
                       leaves, so a box left holding `13` or nothing does not
                       stay disagreeing with the line under the button. On blur
                       and not on a timer: the reader is still typing until they
                       are not. */
                    onBlur={() => setPatterningsDraft(String(patternings))}
                    {...patterningsBox.control}
                  />
                </label>
                <p className="step-sum">{t("betaFlowRecipePatterningsSays")}</p>
                {/* Its own class rather than .field, which is a grid and would
                    leave a 13px box alone on a line under its own caption. A
                    checkbox reads as a checkbox beside its words. */}
                <label className="recipe-check">
                  <input
                    name="metal"
                    type="checkbox"
                    disabled={reordering}
                    checked={metal}
                    onChange={(event) => setMetal(event.target.checked)}
                  />
                  <span>{t("betaFlowRecipeMetal")}</span>
                </label>
                {/* reordering and not busy, which is busy plus the refresh
                    after it. The write ends before the new steps arrive, and in
                    that window this card is still drawn over a flow the page
                    still reads as empty, so a second press would reach the
                    server and come back as the refusal rather than as nothing
                    happening. */}
                {/* PRIMARY, AND THIS CARD IS THE ONE PLACE ON THE SURFACE
                    WHERE THAT IS TRUE OF IT. `primary` is at most one per
                    section and is the thing the screen wants done; this card
                    is drawn only on a flow with no steps, and on that screen
                    laying down the lab's eleven is the thing. It was secondary
                    beside a stretched secondary 스텝 추가, which made the
                    largest control on a new designer's first screen the way to
                    add one step at a time. */}
                <button
                  type="button"
                  className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                  disabled={reordering}
                  onClick={() => void generate()}
                >
                  {t(reordering ? "betaFlowRecipeGenerating" : "betaFlowRecipeGenerate")}
                </button>
                <span className="step-sum">{recipeSays()}</span>
              </div>
            ) : null}
            {/* It says which of the two things it will do, in its own label and
                in a caret, because the list appearing was the only signal that
                the press had been taken and the label said `스텝 추가` in both
                states. The list opens under this button at every width, so the
                caret points down while it is shut. The caret is aria-hidden: aria-expanded
                already tells a screen reader the same thing, and the label
                beside it is what gets read. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {t(adding ? "betaFlowAddStepClose" : "betaFlowAddStep")}
              <span className="caret" aria-hidden="true">
                {adding ? "\u25B4" : "\u25BE"}
              </span>
            </button>
            {adding ? (
              /* 의뢰 공정 추가 버튼을 따로 두지 않는다. The twelfth control that
                 used to sit here is gone, and 전자빔리소그래피 in the list below
                 brings the coat and the etch with it on a commissioned chip. */
              <div className="type-list">
                {STEP_TYPES.map((stepType) => (
                  <button
                    type="button"
                    key={stepType}
                    disabled={busy}
                    onClick={() => void addStep(stepType)}
                  >
                    {t(STEP_REGISTRY[stepType].label)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* A separator the designer drags, and 16px of travel a press under
            ArrowLeft and ArrowRight. role="separator" with a tabindex is
            the window-splitter the ARIA pattern names, and the three value
            attributes are what make a screen reader able to say where it is.
            It is display: none under 860px, where the two panes are one pane at
            a time and there is nothing to divide. */}
        <div
          className="flow-split"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("betaFlowSplitHandle")}
          aria-valuenow={railPx ?? RAIL_DEFAULT}
          aria-valuemin={RAIL_MIN}
          aria-valuemax={RAIL_MAX}
          tabIndex={0}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={slide}
          onKeyDown={nudgeSplit}
        />

        <div className="flow-detail">
          {/* The prompt is for a flow that has rows and none of them open. An
              empty flow reaches neither arm: the pane is not drawn there at
              all, because there is nothing to pick and the shell has folded to
              one column over it. */}
          {selected === null ? (
            steps.length === 0 ? null : (
              <div className="flow-detail-inner">
                <p className="step-sum">{t("betaFlowSelectPrompt")}</p>
              </div>
            )
          ) : (
            <StepDetail
              // The row and not its id, so a delete that was being confirmed is
              // asked again when a refresh puts another row under the same id.
              key={`${selected.id} ${selected.createdAt}`}
              step={selected}
              offered={offered}
              detailsByOption={detailsByOption}
              // The same list the rail's own badge counts, named once. The pane
              // prints the names and the rail prints how many there are, which
              // is one fact at two densities rather than two facts.
              owed={owedOf(selected).map((box) => owedSays(box, t))}
              limitTo={limitTo}
              totalSteps={steps.length}
              commissionedChip={commissionedChip}
              fixedChipSizeMm={chip.fixedChipSizeMm}
              layoutLayers={layoutLayers}
              layoutPatternFileId={layoutPatternFileId}
              machines={machines[selected.stepType] ?? []}
              measuringMachines={machines.measurement ?? []}
              etchMeasurement={etchMeasurement}
              etchFit={etchFit}
              draft={
                editOf(selected)?.draft ??
                draftOf(selected, steps, offeredResists)
              }
              dirty={isDirty(selected)}
              save={saves[selected.id] ?? null}
              busy={busy}
              failure={failure}
              slots={slots}
              commission={selectedCommission}
              seatAsk={selectedSeatAsk}
              layoutId={layoutId}
              fixOf={(block) =>
                bookingFixOf(block, {
                  flow: steps,
                  body: selectedBlock?.members ?? [],
                  openStepId: selected.id,
                })
              }
              onFix={goFix}
              exposurePosition={exposureIn(selectedBlock?.members ?? [])?.position ?? null}
              bookingReads={bookingReadsOf(selectedBlock?.members ?? [])}
              // A booking prices its minutes off the values on the row, so the
              // waiting keystroke goes first and one that could not go is
              // answered with. Without this a designer who types a dose and
              // reaches straight for a window is quoted for the dose they
              // replaced. A step the booking reads nothing of does not hold it up.
              onBeforeBooking={async () => {
                const read = readByBooking(steps, selectedBlock?.members ?? []);
                return (await flush()).filter((held) => read.some((step) => step.id === held.id));
              }}
              onBookingChanged={() => router.refresh()}
              onEdit={(draft, wire) => editDraft(selected, draft, wire)}
              onRevert={() => revert(selected)}
              onDuplicate={() => void duplicate(selected)}
              deleteLosesValues={losesValues(selectedBlock?.members ?? [])}
              onDelete={() => void remove(selected)}
            />
          )}
        </div>
      </div>

      {/* THE OTHER PANE, WHICHEVER ONE THAT IS. It said 공정 순서 on both, so on
          the list, where the page opens, a press changed nothing. With no step
          open there is no other pane to go to and the bar is not drawn. */}
      {shownPane === "rail" && selected === null ? null : (
        <div className="flow-pager">
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
            onClick={() => {
              turnedRef.current = true;
              if (shownPane === "rail" && selected !== null) pick(selected);
              else setPane("rail");
            }}
          >
            {t(shownPane === "rail" ? "betaFlowOpenSelected" : "betaFlowRailHeading")}
          </button>
          <span className="step-sum">
            {selected ? `${t("betaFlowStepWord")} ${selected.position} / ${steps.length}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

import { getDb } from "@/lib/db";
import type { Lang } from "@/lib/i18n";
import { bookingsForEditor, type ChipBookings, type StepBooking } from "../bookings";
import { nameCatalogChoice } from "../catalog-details";
import { EBEAM_MODE_RULES } from "../commissions";
import { completionReviewOf } from "../completion-review";
import {
  EXPOSURE_STEP,
  listSlotLoadings,
  patternOwnersOf,
  readLoading,
  savedLoadingsForSteps,
  type BatchId,
  type Loading,
} from "../ebeam-jobs";
import { listEquipmentByGroup } from "../equipment";
import { AccountError } from "../errors";
import { etchResultLine } from "../etch-measurement";
import { measuredEtches } from "../etch-records";
import { alignmentOf } from "../exposure-alignment";
import { FACT_SEPARATOR, NBSP, withUnit } from "../fact-run";
import { paramReadout, summarize, yesNoAnswers } from "../flow-fields";
import { measuredValuesOf } from "../flow-readout";
import {
  exposurePlansOf,
  namedMaterials,
  ownChipSubstrate,
  readChipFlow,
  type ChipId,
  type FlowStep,
  type FlowStepId,
} from "../flows";
import { labToday } from "../lab-time";
import { materialName, materialViewsOf } from "../material-view";
import { displayNameFor, type PersonNames } from "../person-name";
import { plainNumber } from "../plain-number";
import type { ActiveCaller } from "../session";
import { exposuresOf } from "../slot-fit";
import { slotHeadingKey } from "../slot-naming";
import { asSlotRunner, readBookableSlot, type Slot, type SlotId } from "../slots";
import { fixedChipSizeOf, stepAsShown } from "../step-as-shown";
import { owedSays } from "../step-debt";
import {
  catalogLabelFor,
  labelFor,
  pickedCatalogsOf,
  STEP_REGISTRY,
  type CatalogOption,
  type CatalogOptionId,
} from "../step-registry";
import { listStepsHeldByMyRuns } from "../bookings";
import { resolveOptions } from "../step-catalog";
import type { BatchSheet } from "./batch-model";
import type { FlowSheet, FlowStepSheet } from "./flow-model";
import type { SlotRequest, SlotSheet } from "./slot-model";
import { voiceIn, type Voice } from "./voice";

/**
 * What the three documents are made from, read for one caller.
 *
 * EVERY PERMISSION HERE IS THE SCREEN'S OWN, asked by the function the screen
 * asks: `readChipFlow` for a flow, `readLoading` for a Batch and `asSlotRunner`
 * for a slot. A document adds no way to see something, so this file refuses
 * nothing itself and catches nothing either.
 *
 * A STEP IS PRINTED AS ITS PANE SHOWS IT and not as its row holds it, which is
 * `stepAsShown`'s to say.
 */

type SlotFacts = NonNullable<BatchSheet["slot"]>;

function slotFacts(slot: Slot, { t }: Voice): SlotFacts {
  return {
    process: t(slotHeadingKey(slot)),
    onDate: slot.schedule.onDate,
    currentNa: slot.beamCurrentNa,
    requirementSet: slot.requirementSet,
    requestedSteps: new Set(bookingRows(slot.id).map((row) => row.step_id)),
  };
}

export function batchSheetFor(caller: ActiveCaller, id: BatchId, voice: Voice): BatchSheet {
  return batchSheetsOf(caller, [readLoading(caller, id)], voice)[0];
}

function batchSheetsOf(caller: ActiveCaller, loadings: readonly Loading[], voice: Voice): readonly BatchSheet[] {
  const owners = patternOwnersOf(loadings);
  return loadings.map((loading) => ({
    loading,
    owners,
    slot:
      loading.slotId === null ? null : slotFacts(readBookableSlot(getDb(), caller, loading.slotId), voice),
  }));
}

// ---------------------------------------------------------------- one slot

interface RequestRow {
  readonly step_id: number;
  readonly reserved_minutes: number | null;
  readonly display_name: string;
  readonly display_name_en: string | null;
}

/** Who booked each exposure in a slot and for how long, in the order they asked, which is the holdings list's. */
function bookingRows(slotId: SlotId): readonly RequestRow[] {
  return getDb()
    .prepare(
      `SELECT s.id AS step_id, b.reserved_minutes, u.display_name, u.display_name_en
         FROM bookings b
         JOIN flow_steps s ON s.id = b.flow_step_id OR s.commission_id = b.commission_id
         JOIN users u ON u.id = b.booked_by
        WHERE b.slot_id = ? AND s.step_type = ?
        ORDER BY b.created_at, b.id, s.position`,
    )
    .all(slotId, EXPOSURE_STEP) as RequestRow[];
}

function requestsOf(caller: ActiveCaller, slotId: SlotId): readonly SlotRequest[] {
  const plans = new Map(
    exposurePlansOf(listStepsHeldByMyRuns(caller, EXPOSURE_STEP, slotId)).map(
      (plan) => [Number(plan.step.stepId), plan] as const,
    ),
  );
  return bookingRows(slotId).flatMap((row): readonly SlotRequest[] => {
    const plan = plans.get(row.step_id);
    if (plan === undefined) return [];
    const requester: PersonNames = { displayName: row.display_name, displayNameEn: row.display_name_en };
    return [
      {
        stepId: row.step_id,
        chipName: plan.step.chipName,
        position: plan.step.position,
        requester,
        reservedMinutes: row.reserved_minutes,
        kind: alignmentOf(plan.plannedParams).kind,
        layoutLayers: plan.step.layoutLayers,
        groups: exposuresOf(plan.plannedParams),
      },
    ];
  });
}

export function slotSheetFor(caller: ActiveCaller, slotId: SlotId, voice: Voice): SlotSheet {
  const slot = readBookableSlot(getDb(), caller, slotId);
  if (asSlotRunner(slot, caller) === null) throw new AccountError("not_found");
  const loadings = listSlotLoadings(caller, slotId);
  return {
    ...slotFacts(slot, voice),
    loadingCount: slot.ebeamLoadingCount,
    requests: requestsOf(caller, slotId),
    loadings,
    owners: patternOwnersOf(loadings),
  };
}

// ---------------------------------------------------------------- one flow

type Named = ReadonlyMap<CatalogOptionId, CatalogOption>;

/** What the whole flow is read against once, rather than once a step. */
interface FlowContext {
  readonly voice: Voice;
  readonly named: Named;
  readonly machines: ReadonlyMap<number, string>;
  readonly booked: ChipBookings;
  readonly etchLines: ReadonlyMap<number, string | null>;
  readonly owed: ReadonlyMap<number, readonly string[]>;
  readonly batchNames: ReadonlyMap<number, readonly string[]>;
}

/** A step as the editor shows it, beside the row it is stored as. */
interface ShownStep {
  readonly stored: FlowStep;
  readonly shown: FlowStep;
}

function bookingOf(step: FlowStep, booked: ChipBookings): StepBooking | null {
  const own = booked.steps.get(step.id);
  const body = step.commissionId === null ? undefined : booked.commissions.get(step.commissionId);
  return own ?? body ?? null;
}

function stepSheet({ stored, shown: step }: ShownStep, context: FlowContext): FlowStepSheet {
  const { named, voice, machines } = context;
  const { t, lang } = voice;
  const slot = bookingOf(step, context.booked)?.slot ?? null;
  const nameChoice = nameCatalogChoice([...named.values()], lang, t);
  const params = step.plannedParams;
  const machine = step.equipmentId === null ? null : (machines.get(step.equipmentId) ?? null);
  const materials = pickedCatalogsOf(step.stepType).flatMap((catalogKey) => {
    const [view] = materialViewsOf([catalogKey], step.plannedMaterials, named);
    return view === undefined
      ? []
      : [{ label: t(catalogLabelFor(step.stepType, catalogKey)), value: materialName(view, lang, t) }];
  });
  const values = summarize(step.stepType, params, t, nameChoice);
  const said = [machine ?? "", ...materials.map((one) => one.value), values].filter((part) => part !== "");
  const measured = measuredValuesOf(
    step,
    (id) => {
      const option = named.get(id as CatalogOptionId);
      return option === undefined ? undefined : labelFor(option, lang);
    },
    t,
  );
  const instrument =
    step.measuredEquipmentId === null ? undefined : machines.get(step.measuredEquipmentId);
  return {
    position: step.position,
    process: t(STEP_REGISTRY[step.stepType].label),
    summary: said.length === 0 ? yesNoAnswers(step.stepType, stored.plannedParams, t) : said.join(FACT_SEPARATOR),
    done: step.done,
    equipment: machine,
    materials,
    readout: paramReadout(step.stepType, params, t, nameChoice),
    measured:
      measured.length === 0 || instrument === undefined
        ? measured
        : [{ label: t("betaFlowMeasuringEquipment"), value: instrument }, ...measured],
    etchLine: context.etchLines.get(step.id) ?? null,
    note: step.note,
    slot: slot === null ? null : { process: t(slotHeadingKey(slot)), onDate: slot.schedule.onDate },
    owed: context.owed.get(step.id) ?? [],
    batchNames: context.batchNames.get(step.id) ?? [],
  };
}

/** Every size the flow's own cuts give, in order, or the one its slot settles where no step cuts it. */
function chipSizeText(steps: readonly ShownStep[], fixedMm: number | null): string {
  const text = (width: number, height: number) =>
    withUnit(`${plainNumber(width)}${NBSP}×${NBSP}${plainNumber(height)}`, "mm");
  const cuts = steps.flatMap(({ shown }) => {
    if (shown.stepType !== "chip_prep") return [];
    const { chipWidthMm, chipHeightMm } = shown.plannedParams;
    return typeof chipWidthMm === "number" && typeof chipHeightMm === "number"
      ? [text(chipWidthMm, chipHeightMm)]
      : [];
  });
  if (cuts.length === 0 && fixedMm !== null) return text(fixedMm, fixedMm);
  return [...new Set(cuts)].join(" → ");
}

function substrateText(caller: ActiveCaller, chipId: ChipId, { t, lang }: Voice): string | null {
  const substrate = ownChipSubstrate(caller, chipId);
  if (substrate === null) return null;
  const named = substrate.kind === "listed" ? resolveOptions([substrate.optionId]) : new Map();
  const [view] = materialViewsOf(["substrate"], { substrate }, named);
  return view === undefined ? null : materialName(view, lang, t);
}

function layoutNameOf(chipId: ChipId): string | null {
  const row = getDb()
    .prepare(
      `SELECT l.original_filename AS name FROM chips c
         JOIN layouts l ON l.id = c.layout_id AND l.deleted_at IS NULL
        WHERE c.id = ?`,
    )
    .get(chipId) as { name: string } | undefined;
  return row?.name ?? null;
}

export function flowSheetFor(
  caller: ActiveCaller,
  chipId: ChipId,
  lang: Lang,
  includeJobs: boolean,
): FlowSheet {
  const voice = voiceIn(lang);
  const { t } = voice;
  const { chip, steps } = readChipFlow(caller, chipId);
  const booked = bookingsForEditor(caller, chipId);
  const named = namedMaterials(steps);
  const commissionedChip = chip.ebeamMode === "commissioned";
  const fixedChipSizeMm = fixedChipSizeOf(chip.ebeamMode, booked);
  const shownSteps = steps.map(
    (step): ShownStep => ({
      stored: step,
      shown: stepAsShown(step, {
        commissionedChip,
        fixedChipSizeMm,
        slotBeamCurrentNa: bookingOf(step, booked)?.slot.beamCurrentNa ?? null,
        named,
        flow: steps,
      }),
    }),
  );
  const exposures = steps.filter((step) => step.stepType === EXPOSURE_STEP).map((step): FlowStepId => step.id);
  const saved = savedLoadingsForSteps(caller, exposures);
  // Off the steps as they are printed, or a figure on the page is also called an empty box.
  const review = completionReviewOf(shownSteps.map((step) => step.shown), {
    commissionedChip,
    named,
    machinesByGroup: {},
    lang,
  });
  const context: FlowContext = {
    voice,
    named,
    booked,
    machines: new Map(
      listEquipmentByGroup().flatMap((listing) =>
        listing.machines.map((machine) => [machine.id as number, machine.name] as const),
      ),
    ),
    etchLines: new Map(
      measuredEtches({ ownerUserId: caller.userId }).records.map(
        (record) => [record.stepId as number, etchResultLine(record.measurement, t)] as const,
      ),
    ),
    owed: new Map(review.owed.map((step) => [step.stepId as number, step.boxes.map((box) => owedSays(box, t))])),
    batchNames: new Map([...saved].map(([stepId, batches]) => [stepId, batches.map((batch) => batch.name)])),
  };
  const batchIds = [...new Set([...saved.values()].flatMap((batches) => batches.map((batch) => batch.id)))].sort(
    (a, b) => a - b,
  );
  return {
    name: chip.name,
    owner: displayNameFor(caller, lang),
    mode: t(EBEAM_MODE_RULES[chip.ebeamMode].badgeKey),
    substrate: substrateText(caller, chipId, voice),
    chipSize: chipSizeText(shownSteps, fixedChipSizeMm),
    layoutName: layoutNameOf(chipId),
    tags: chip.tags,
    closed: chip.completedAt !== null,
    madeOn: labToday(),
    steps: shownSteps.map((step) => stepSheet(step, context)),
    batches: includeJobs
      ? batchSheetsOf(
          caller,
          batchIds.map((id) => readLoading(caller, id)),
          voice,
        )
      : [],
  };
}

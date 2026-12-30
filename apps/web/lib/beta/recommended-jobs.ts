import { z } from "zod";
import { getDb } from "@/lib/db";
import { bookingsForEditor, listStepsHeldByMyRuns } from "./bookings";
import { BEAM_CURRENT_KEY, commissionChipSizeMm } from "./commissions";
import {
  addChip,
  addJob,
  addPattern,
  createLoading,
  DEFAULT_CHIP_WIDTH_UM,
  EXPOSURE_STEP,
  listLoadings,
  minScanStepFor,
  placePattern,
  type BatchId,
  type Loading,
} from "./ebeam-jobs";
import { AccountError } from "./errors";
import { alignmentOf } from "./exposure-alignment";
import {
  chipSlotsOf,
  exposurePlansOf,
  flowStepIdSchema,
  listOwnPlaceableSteps,
  readOwnStep,
  type FlowStepId,
} from "./flows";
import {
  patternRef,
  patternSourceSchema,
  sourceKey,
  type PatternRef,
} from "./loading-pattern-list";
import { nextName } from "./machine-names";
import {
  patternLineKey,
  recommendLoadings,
  SIZE_REASONS,
  type ChipSizeMm,
  type Recommendation,
  type RecommendedLoading,
  type WantedExposure,
} from "./recommended-loading";
import type { ActiveCaller } from "./session";
import { exposuresOf } from "./slot-fit";
import { asSlotRunner, readBookableSlot, slotIdSchema, type SlotId } from "./slots";
import { fixedChipSizeOf } from "./step-as-shown";

/**
 * 추천 Job 생성's server half: which steps are asked about, and the Batch the
 * press makes out of the answer.
 *
 * `공정 슬롯에서는 의뢰받은 공정들과 그 안의 레이어별 노광 정보를 기반으로, 그리고 각
 * 공정 플로우에서는 해당 공정 플로우에 명시된 노광 정보를 기반으로.` The two ways in
 * are one e-beam step of the person's own flow and one slot they run, and both
 * end in the same list for lib/beta/recommended-loading.ts to arrange.
 *
 * THE PREVIEW AND THE PRESS READ THE STEPS AGAIN, each for itself. The browser
 * sends where it came from and the sizes a person typed and never the
 * arrangement, so what is written is worked out from the rows as they stand.
 *
 * IT MAKES NEW BATCHES AND TOUCHES NONE THAT EXIST, through the builder's own
 * commands, so what a person gets is a Batch they could have built by hand and
 * can edit like one.
 */

const chipSideSchema = z.number().positive().max(200);

const typedSizeSchema = z.object({
  chipId: z.number().int().positive(),
  widthMm: chipSideSchema,
  heightMm: chipSideSchema,
});

export const recommendationCommandSchema = z.object({
  type: z.enum(["preview", "create"]),
  from: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("step"), stepId: flowStepIdSchema }),
    z.object({ kind: z.literal("slot"), slotId: slotIdSchema }),
  ]),
  /** Sizes for chips whose flow states none. A size the flow or the slot does state is not a person's to type here. */
  sizes: z.array(typedSizeSchema).max(200).default([]),
});
export type RecommendationCommand = z.infer<typeof recommendationCommandSchema>;
export type RecommendationSource = RecommendationCommand["from"];

/** A chip whose size nobody has recorded and would change this answer, with the one it assumed. */
export interface UnsizedChip {
  readonly chipId: number;
  readonly chipName: string;
  readonly sizeMm: ChipSizeMm;
}

/** One Batch of the answer, under the name it takes when it is made. */
export interface NamedLoading extends RecommendedLoading {
  readonly name: string;
}

export interface RecommendationResult {
  readonly recommendation: Omit<Recommendation, "loadings"> & {
    readonly loadings: readonly NamedLoading[];
  };
  readonly unsized: readonly UnsizedChip[];
  /** The first Batch the press made, which is the one to open. Null for a preview. */
  readonly batchId: BatchId | null;
}

const DEFAULT_SIZE: ChipSizeMm = {
  widthMm: DEFAULT_CHIP_WIDTH_UM / 1000,
  heightMm: DEFAULT_CHIP_WIDTH_UM / 1000,
};

/** A step before anybody has typed a size: null is a chip neither its flow nor its slot has sized. */
type AskedExposure = Omit<WantedExposure, "sizeMm"> & { readonly sizeMm: ChipSizeMm | null };

export function runRecommendationCommand(
  caller: ActiveCaller,
  command: RecommendationCommand,
): RecommendationResult {
  const db = getDb();
  const asked = askedExposures(caller, command.from);
  const typed = new Map(command.sizes.map(({ chipId, ...size }) => [chipId, size]));
  const wanted = asked.map((step) => ({
    ...step,
    sizeMm: step.sizeMm ?? typed.get(step.chipId) ?? DEFAULT_SIZE,
  }));
  const recommendation = recommendLoadings(wanted, (currentNa, doseUcCm2) =>
    minScanStepFor(db, currentNa, doseUcCm2),
  );
  const loadings = named(caller, recommendation.loadings);
  return {
    recommendation: { ...recommendation, loadings },
    unsized: unsizedAmong(asked, wanted, recommendation.leftOut),
    batchId: command.type === "create" ? createAll(caller, command.from, loadings) : null,
  };
}

function askedExposures(
  caller: ActiveCaller,
  from: RecommendationSource,
): readonly AskedExposure[] {
  return from.kind === "step" ? askedByStep(caller, from.stepId) : askedBySlot(caller, from.slotId);
}

/**
 * The one exposure a step pane is open on.
 *
 * A COMMISSIONED CHIP RUNS AT ITS SLOT'S CURRENT AND IS CUT TO ITS SLOT'S SIZE,
 * which is lib/beta/step-locks.ts's rule for the same two boxes. Until this step
 * is booked its current is not decided, so it reads as missing whatever the step
 * still holds. `exposuresOn` has the size.
 */
function askedByStep(caller: ActiveCaller, stepId: FlowStepId): readonly AskedExposure[] {
  const { chip, step } = readOwnStep(caller, stepId);
  const offered = listOwnPlaceableSteps(caller, EXPOSURE_STEP).filter((one) => one.stepId === stepId);
  if (offered.length === 0) throw new AccountError("not_found");
  if (chip.ebeamMode !== "commissioned") return exposuresOn(offered, null);

  const held = bookingsForEditor(caller, chip.id);
  const slot =
    (step.commissionId === null ? undefined : held.commissions.get(step.commissionId)?.slot) ??
    held.steps.get(stepId)?.slot;
  return exposuresOn(offered, {
    beamCurrentNa: slot?.beamCurrentNa ?? null,
    chipSquareMm: slot === undefined ? null : commissionChipSizeMm(slot.requirementSet),
  });
}

/** Every exposure a slot holds, for the person running it. Anybody else hears the not_found a missing slot answers. */
function askedBySlot(caller: ActiveCaller, slotId: SlotId): readonly AskedExposure[] {
  const slot = readBookableSlot(getDb(), caller, slotId);
  if (asSlotRunner(slot, caller) === null) throw new AccountError("not_found");
  return exposuresOn(listStepsHeldByMyRuns(caller, EXPOSURE_STEP, slotId), {
    beamCurrentNa: slot.beamCurrentNa,
    chipSquareMm: commissionChipSizeMm(slot.requirementSet),
  });
}

/**
 * What each step puts in a window. A commissioned chip is one piece, so the size
 * any of its slots settled holds in every slot it goes to: a second body in a
 * slot that states no size is still on the 22 mm chip its flow shows.
 */
function exposuresOn(
  steps: Parameters<typeof exposurePlansOf>[0],
  slot: { readonly beamCurrentNa: number | null; readonly chipSquareMm: number | null } | null,
): readonly AskedExposure[] {
  const booked = chipSlotsOf([...new Set(steps.map((step) => step.chipId))]);
  return exposurePlansOf(steps).map(({ step, plannedParams, chipSizeMm, substrateThicknessUm }) => {
    const held = booked.get(step.chipId);
    const settled = held === undefined ? null : fixedChipSizeOf(held.ebeamMode, held);
    const square = settled ?? slot?.chipSquareMm ?? null;
    return {
      stepId: step.stepId,
      chipId: step.chipId,
      chipName: step.chipName,
      sizeMm: square === null ? chipSizeMm : { widthMm: square, heightMm: square },
      thicknessUm: substrateThicknessUm,
      layoutLayers: step.layoutLayers,
      groups: exposuresOf(plannedParams),
      alignment: alignmentOf(plannedParams),
      currentNa: slot === null ? currentIn(plannedParams) : slot.beamCurrentNa,
    };
  });
}

function currentIn(plannedParams: Readonly<Record<string, unknown>>): number | null {
  const stored = plannedParams[BEAM_CURRENT_KEY];
  return typeof stored === "number" && stored > 0 ? stored : null;
}

/** The unsized chips whose size decides something. A step left out for want of a dose stays out at any size. */
function unsizedAmong(
  asking: readonly AskedExposure[],
  wanted: readonly WantedExposure[],
  leftOut: Recommendation["leftOut"],
): readonly UnsizedChip[] {
  const stuck = new Set(
    leftOut.filter((one) => !SIZE_REASONS.has(one.reason)).map((one) => one.stepId),
  );
  const unsized = asking.flatMap((step, index) =>
    step.sizeMm === null && !stuck.has(step.stepId)
      ? [{ chipId: step.chipId, chipName: step.chipName, sizeMm: wanted[index].sizeMm }]
      : [],
  );
  return [...new Map(unsized.map((chip) => [chip.chipId, chip])).values()];
}

/** The names `createLoading` will give these, in order, so the popup can say them before they exist. */
function named(
  caller: ActiveCaller,
  loadings: readonly RecommendedLoading[],
): readonly NamedLoading[] {
  const taken = listLoadings(caller).map((loading) => loading.name);
  return loadings.reduce<readonly NamedLoading[]>(
    (done, loading) => [
      ...done,
      { ...loading, name: nextName([...taken, ...done.map((one) => one.name)], "Batch") },
    ],
    [],
  );
}

/** Every Batch or none: a refusal halfway would leave a cassette with some of its chips. */
function createAll(
  caller: ActiveCaller,
  from: RecommendationSource,
  loadings: readonly NamedLoading[],
): BatchId {
  const [first] = getDb().transaction(() =>
    loadings.map((loading) => createOne(caller, from, loading)),
  )();
  if (first === undefined) throw new AccountError("invalid_input", { field: "from" });
  return first;
}

function createOne(
  caller: ActiveCaller,
  from: RecommendationSource,
  planned: NamedLoading,
): BatchId {
  const { id } = createLoading(
    caller,
    from.kind === "slot" ? from.slotId : null,
    from.kind === "step" ? from.stepId : null,
    { name: planned.name, cassetteType: planned.cassetteType },
  );
  for (const chip of planned.chips) {
    addChip(caller, id, chip.window.letter, {
      name: chip.name,
      widthUm: chip.widthUm,
      centerXUm: chip.centerXUm,
      chipId: chip.chipId,
    });
  }

  const placements = planned.jobs.flatMap((job) => job.placements);
  const lines = new Map<string, PatternRef>();
  for (const placement of placements) {
    const key = patternLineKey(placement);
    if (lines.has(key)) continue;
    const source = patternSourceSchema.parse({ kind: "step", stepId: placement.stepId });
    const loading = addPattern(caller, id, source, { layers: placement.layers, region: null });
    lines.set(key, newestLine(loading, sourceKey(source)));
  }

  for (const job of planned.jobs) {
    const made = addJob(caller, id, {
      currentNa: job.currentNa,
      doseUcCm2: job.doseUcCm2,
      scanStep: job.scanStep,
      windowKey: job.window.letter,
      markers: job.markers ?? undefined,
    }).jobs.at(-1);
    if (made === undefined) throw new AccountError("internal");
    for (const placement of job.placements) {
      const line = lines.get(patternLineKey(placement));
      if (line === undefined) throw new AccountError("internal");
      placePattern(caller, made.id, line, placement);
    }
  }
  return id;
}

/** The line `addPattern` just put in the list, which is the last one of its drawing. */
function newestLine(loading: Loading, source: string): PatternRef {
  const line = loading.patterns.findLast((pattern) => sourceKey(pattern) === source);
  if (line === undefined) throw new AccountError("internal");
  return patternRef(line);
}

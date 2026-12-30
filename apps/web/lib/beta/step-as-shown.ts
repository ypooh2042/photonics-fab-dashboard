import { fixedThicknessForStep, listedSubstrateForStep } from "./catalog-details";
import { listedIdOf } from "./choice";
import { commissionChipSizeMm, type EbeamMode } from "./commissions";
import { maskSeedForEtch, seededHardBakeForEtch, seededMaskThickness } from "./etch-prediction";
import { paramsAsRun } from "./exposure-current";
import { defaultedParams, offersCatalog, offersParam, stageFieldsOf } from "./flow-fields";
import { offeredMeasurement, RESIST_THICKNESSES_KEY, resistThicknessesIn } from "./measured-fields";
import { readStageMaterials } from "./step-debt";
import type { RequirementSetName } from "./slot-requirements";
import { forcedParams, stepLocks } from "./step-locks";
import {
  isProtectant,
  RECIPE_STAGES_KEY,
  stageVariantOf,
  type CatalogDetails,
  type CatalogKey,
  type CatalogOption,
  type CatalogOptionId,
  type StepMaterials,
  type StepType,
} from "./step-registry";

/**
 * A stored step as the editor shows it, for everything that reads one back
 * without the editor.
 *
 * WHAT A ROW HOLDS IS NOT WHAT ITS PANE SAYS. The pane shuts a box whose value
 * something else decides and shows that value; it hides a box a question above
 * has withdrawn; it opens an unanswered pick at its default; and it opens an
 * etch's empty boxes at the bake its resist states and the thickness the coat
 * above put down. None of the four reaches the row until the step's next save, so a reader of the bare row
 * prints a chip cut to 20 mm where the editor says 22.
 *
 * THE ORDER IS THE PANE'S OWN, `draftOf` in FlowEditor.tsx for what the steps
 * above fill, by the same two functions, and then `wireOf` in StepDetail.tsx: defaults, then
 * what is shut, then what is no longer offered is taken off. A default can so
 * never win over a lock. What is shut is `stepLocks`' decision and nothing here
 * decides one again. The slot's current comes last, over any booked exposure and
 * not only a shut one, which is exposure-current.ts's rule.
 */

export interface StoredStep {
  /** The step's place in its flow, which is what says which coat an etch is under. */
  readonly position: number;
  readonly stepType: StepType;
  readonly plannedParams: Readonly<Record<string, unknown>>;
  readonly plannedMaterials: StepMaterials;
  readonly actualParams: Readonly<Record<string, unknown>> | null;
}

/** What decides a box besides the step itself. */
export interface ShownFacts {
  readonly commissionedChip: boolean;
  /** `fixedChipSizeOf`'s answer. */
  readonly fixedChipSizeMm: number | null;
  /** The current of the slot the step is booked into, or null for none. */
  readonly slotBeamCurrentNa: number | null;
  /** Every catalog row the flow names, `namedMaterials`' answer. */
  readonly named: ReadonlyMap<CatalogOptionId, CatalogOption>;
  /** Every step of the flow as it is stored, this one among them. */
  readonly flow: readonly StoredStep[];
}

declare const asShown: unique symbol;

/**
 * A step `stepAsShown` answered. Marked in the type alone, so a page that prints
 * the bare row instead fails tsc.
 */
export type AsShown<T extends StoredStep> = T & { readonly [asShown]: true };

/** The slot each booked body of a chip is in, as `bookingsForEditor` and `chipSlotsOf` both answer it. */
export interface BookedBodies {
  readonly commissions: ReadonlyMap<
    unknown,
    { readonly slot: { readonly requirementSet: RequirementSetName | null } }
  >;
}

/** The chip size a commissioned chip's booked slot settles, which is the chip page's own reading of it. */
export function fixedChipSizeOf(mode: EbeamMode, booked: BookedBodies): number | null {
  if (mode !== "commissioned") return null;
  return (
    [...booked.commissions.values()]
      .map((held) => commissionChipSizeMm(held.slot.requirementSet))
      .find((size) => size !== null) ?? null
  );
}

/** Each stage without the figures its card draws no box for, given what the stage is made of. */
function shownStages(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): Readonly<Record<string, unknown>> {
  const stages = params[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return params;
  const variant = stageVariantOf(stepType, params);
  const every = stageFieldsOf(stepType, variant).map((field) => field.key);
  return {
    ...params,
    [RECIPE_STAGES_KEY]: stages.map((raw: unknown) => {
      const stage = (raw ?? {}) as Readonly<Record<string, unknown>>;
      const { details } = readStageMaterials(stepType, stage, detailsByOption);
      const drawn = new Set(stageFieldsOf(stepType, variant, details).map((field) => field.key));
      return Object.fromEntries(Object.entries(stage).filter(([key]) => !every.includes(key) || drawn.has(key)));
    }),
  };
}

/** The measured figures the pane still draws a row for: none the plan withdrew, and none on a protectant. */
function shownMeasurement(
  step: StoredStep,
  params: Readonly<Record<string, unknown>>,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): Readonly<Record<string, unknown>> {
  const offered = offeredMeasurement(step.stepType, params, step.actualParams);
  if (!(RESIST_THICKNESSES_KEY in offered)) return offered;
  return {
    ...offered,
    [RESIST_THICKNESSES_KEY]: resistThicknessesIn(offered).filter(
      ({ resist }) => resist.kind !== "listed" || !isProtectant(detailsByOption.get(resist.optionId) ?? {}),
    ),
  };
}

/** The parameters with an etch's empty boxes opened at what the resist it names and the coat above it say. */
export function filledOffTheFlow(step: StoredStep, { flow, named }: ShownFacts): Readonly<Record<string, unknown>> {
  const { stepType, plannedParams, plannedMaterials, position } = step;
  if (stepType !== "etch") return plannedParams;
  const seed = maskSeedForEtch(
    flow.map((one) => ({
      position: one.position,
      stepType: one.stepType,
      params: one.plannedParams,
      actual: one.actualParams,
    })),
    position,
  );
  // The list the resist is picked from, so a withdrawn one copies no bake here either.
  const resists = [...named.values()].filter((option) => option.catalogKey === "resist" && option.retiredAt === null);
  return seededHardBakeForEtch(
    seededMaskThickness(stepType, plannedParams, plannedMaterials, seed),
    stepType,
    resists,
    plannedMaterials,
  );
}

export function stepAsShown<T extends StoredStep>(step: T, facts: ShownFacts): AsShown<T> {
  const { stepType, plannedMaterials } = step;
  const options = [...facts.named.values()];
  const detailsByOption = new Map<number, CatalogDetails>(options.map((option) => [option.id, option.details]));
  const locks = stepLocks({
    stepType,
    commissionedChip: facts.commissionedChip,
    fixedChipSizeMm: facts.fixedChipSizeMm,
    fixedThicknessNm: fixedThicknessForStep(
      stepType,
      // The list the box is picked from, which a withdrawn film has left: the
      // pane opens the box over one, so the step's own figure stands.
      options.filter((option) => option.catalogKey === "film" && option.retiredAt === null),
      listedIdOf(plannedMaterials.film),
    ),
    listedSubstrateUm: listedSubstrateForStep(stepType, plannedMaterials.substrate, detailsByOption),
    slotBeamCurrentNa: facts.slotBeamCurrentNa,
  });
  const settled = { ...defaultedParams(stepType, filledOffTheFlow(step, facts)), ...forcedParams(locks) };
  const offered = Object.fromEntries(
    Object.entries(settled).filter(([key]) => offersParam(stepType, key, settled)),
  );
  const params = shownStages(stepType, paramsAsRun(stepType, offered, facts.slotBeamCurrentNa), detailsByOption);
  return {
    ...step,
    plannedParams: params,
    plannedMaterials: Object.fromEntries(
      Object.entries(plannedMaterials).filter(([key]) => offersCatalog(stepType, key as CatalogKey, params)),
    ) as StepMaterials,
    actualParams: step.actualParams === null ? null : shownMeasurement(step, params, detailsByOption),
  } as AsShown<T>;
}

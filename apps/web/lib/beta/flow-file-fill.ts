import { listedIdOf, type Choice } from "./choice";
import { defaultedParams, offersCatalog, offersParam, stageFieldsOf } from "./flow-fields";
import { pickListsFor, type FlowFileLists } from "./flow-file-names";
import { pickMaterial, type PickedStep } from "./material-pick";
import { holdsValue, recipeOwnershipOf, type RecipeSlot } from "./recipe-ownership";
import {
  CATALOG_ROLES,
  RECIPE_STAGES_KEY,
  catalogsOf,
  isCatalogKey,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogKey,
  type StepType,
} from "./step-registry";

/**
 * What a step written in a flow file ends up holding, once the recipe it names
 * has filled in what the file left out.
 *
 * The reader builds a step with this and the writer asks it what a blank would
 * turn into, so that a flow downloaded with an empty box comes back with the box
 * empty: where leaving a key out would fill it, the writer says `null`.
 */

const PREP_STEP: StepType = "chip_prep";

export const NOTHING_PICKED: PickedStep = { params: {}, materials: {}, equipmentId: null };

function recipesNamed(stepType: StepType, materials: PickedStep["materials"]): readonly (readonly [CatalogKey, Choice])[] {
  return catalogsOf(stepType).flatMap((catalogKey) => {
    const choice = materials[catalogKey];
    return CATALOG_ROLES[catalogKey] === "recipe" && choice?.kind === "listed" ? [[catalogKey, choice] as const] : [];
  });
}

/**
 * The step with every recipe it names picked as the editor picks it, and what
 * the file says itself put back on top: 파일에 적힌 값이 있으면 그것이 이긴다.
 *
 * A prep step that names no substrate takes the flow's own, which is what adding
 * one in the editor does (`chipSubstrate`, flows.ts). Beyond that only a recipe
 * fills; what a list fixes is put in afterwards (flow-file-locks.ts). The editor
 * also fills an etch's hard bake and mask thickness, off its resist and the coat
 * above, and does it as the page opens, so a step made here gets those there and
 * the preview says what they will be (`openedAt`, flow-file-preview.ts).
 */
export function filledStep(
  stepType: StepType,
  written: PickedStep,
  lists: FlowFileLists,
  substrate: Choice | null,
): PickedStep {
  const stated =
    stepType === PREP_STEP && substrate !== null && written.materials.substrate === undefined
      ? { ...written, materials: { ...written.materials, substrate } }
      : written;
  const picks = pickListsFor(lists, stepType);
  return recipesNamed(stepType, stated.materials).reduce<PickedStep>((held, [catalogKey, choice]) => {
    const next = pickMaterial(stepType, held, catalogKey, choice, picks);
    return {
      params: { ...next.params, ...stated.params },
      materials: { ...next.materials, ...stated.materials },
      equipmentId: stated.equipmentId ?? next.equipmentId,
    };
  }, stated);
}

export function detailsOf(choice: unknown, catalog: CatalogKey, lists: FlowFileLists) {
  const id = listedIdOf(choice as Choice | undefined);
  return lists.offered[catalog].find((option) => option.id === id)?.details ?? {};
}

type Stage = Readonly<Record<string, unknown>>;

/** The figures one stage has boxes for: a deposition's turn on its method, a coat's on whether the stage is a protectant. */
export function stageBoxesOf(
  stepType: StepType,
  params: PickedStep["params"],
  stage: Stage,
  lists: FlowFileLists,
): readonly string[] {
  const details = stageMaterialsOf(stepType).map((catalog) => [catalog, detailsOf(stage[catalog], catalog, lists)]);
  return stageFieldsOf(stepType, stageVariantOf(stepType, params), Object.fromEntries(details)).map((field) => field.key);
}

/** The parameters with every stage holding only what its card draws. */
function withDrawnStages(stepType: StepType, params: PickedStep["params"], lists: FlowFileLists): PickedStep["params"] {
  const stages = params[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return params;
  const materials: readonly string[] = stageMaterialsOf(stepType);
  return {
    ...params,
    [RECIPE_STAGES_KEY]: (stages as readonly Stage[]).map((stage) => {
      const drawn = stageBoxesOf(stepType, params, stage, lists);
      return Object.fromEntries(Object.entries(stage).filter(([key]) => materials.includes(key) || drawn.includes(key)));
    }),
  };
}

/**
 * The step as the editor would save it: its yes-or-no questions answered, and
 * nothing kept that their answers put away. A step that says nothing at all
 * stays saying nothing, which is what the editor leaves an untouched one as.
 *
 * ONLY WHAT THE SCREEN SHOWS IS IN A FLOW FILE, and the PDF is held to the same
 * rule. A row can still hold a hard bake from before its mask was changed, or a
 * sputter's power under an e-beam method. The editor draws neither, so neither
 * is written, and nothing is said about it: the coordinator decided this on
 * 2026-12-30, after a review asked for a notice. The other way round is refused
 * in flow-file-step.ts, since a file that writes such a box means it.
 *
 * WHAT IS SHOWN TURNS ON WHAT THE STEP NAMES AND NOT ON WHAT IS STILL OFFERED.
 * `lists` has to hold every entry the step names, the withdrawn ones with the
 * rest: a protectant the lab had withdrawn was a plain resist here, and the
 * thickness its stage had put away came back out in the file.
 */
export function settledStep(stepType: StepType, step: PickedStep, lists: FlowFileLists): PickedStep {
  const answered = defaultedParams(stepType, step.params);
  const params =
    Object.keys(step.params).length === 0
      ? {}
      : Object.fromEntries(Object.entries(answered).filter(([key]) => offersParam(stepType, key, answered)));
  return {
    params: withDrawnStages(stepType, params, lists),
    materials: Object.fromEntries(
      Object.entries(step.materials).filter(([key]) => isCatalogKey(key) && offersCatalog(stepType, key, answered)),
    ),
    equipmentId: step.equipmentId,
  };
}

/** A value with nothing in it that is only order or an absent answer. A typed name is not the list's entry of that name: only one of them has the entry's figures. */
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable);
  if (typeof value !== "object" || value === null) return value;
  return Object.entries(value)
    .filter(([, held]) => held !== undefined && held !== false)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([inner, held]) => [inner, comparable(held)]);
}

/**
 * The boxes a step's recipe fills whose value here is another one.
 *
 * 레시피 선택 후, 파라미터가 바뀌면 자동으로 레시피가 직접입력으로 변경되도록. The
 * editor drops a recipe's name the moment one of its figures is typed over
 * (recipe-ownership.ts), so a file that names a recipe beside other figures is
 * held to the same rule. A box the recipe publishes nothing for is not one of
 * its figures, and filling that contradicts nothing.
 */
export function slotsUnlikeRecipe(
  stepType: StepType,
  step: PickedStep,
  lists: FlowFileLists,
): readonly RecipeSlot[] {
  const ownership = recipeOwnershipOf(stepType);
  const recipe = ownership === null ? undefined : step.materials[ownership.catalogKey];
  if (ownership === null || recipe?.kind !== "listed") return [];
  const published = pickMaterial(
    stepType,
    NOTHING_PICKED,
    ownership.catalogKey,
    recipe,
    pickListsFor(lists, stepType),
  );
  const figures = withDrawnStages(stepType, published.params, lists);
  return ownership.owns.filter((slot) => {
    const [theirs, ours] =
      slot.kind === "param"
        ? [figures[slot.key], step.params[slot.key]]
        : [published.materials[slot.catalogKey], step.materials[slot.catalogKey]];
    return holdsValue(theirs) && JSON.stringify(comparable(theirs)) !== JSON.stringify(comparable(ours));
  });
}

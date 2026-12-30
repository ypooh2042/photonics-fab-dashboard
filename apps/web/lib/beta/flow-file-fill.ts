import { fixedThicknessForStep, CVD_THICKNESS_KEY } from "./catalog-details";
import { listedIdOf, type Choice } from "./choice";
import { defaultedParams, offersCatalog, offersParam } from "./flow-fields";
import { entryNamed, pickListsFor, type FlowFileLists } from "./flow-file-names";
import { pickMaterial, type PickedStep } from "./material-pick";
import { holdsValue, recipeOwnershipOf, type RecipeSlot } from "./recipe-ownership";
import { CATALOG_ROLES, catalogsOf, isCatalogKey, type CatalogKey, type StepType } from "./step-registry";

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
 * and a film of fixed thickness fill. The editor also fills a hard bake from the resist an etch
 * names, and does it as a box is drawn, so a step made here gets that one there.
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
  const picked = recipesNamed(stepType, stated.materials).reduce<PickedStep>((held, [catalogKey, choice]) => {
    const next = pickMaterial(stepType, held, catalogKey, choice, picks);
    return {
      params: { ...next.params, ...stated.params },
      materials: { ...next.materials, ...stated.materials },
      equipmentId: stated.equipmentId ?? next.equipmentId,
    };
  }, stated);
  const fixed = fixedThicknessForStep(stepType, lists.offered.film, listedIdOf(picked.materials.film));
  return fixed === null || holdsValue(picked.params[CVD_THICKNESS_KEY])
    ? picked
    : { ...picked, params: { ...picked.params, [CVD_THICKNESS_KEY]: fixed } };
}

/**
 * The step as the editor would save it: its yes-or-no questions answered, and
 * nothing kept that their answers put away. A step that says nothing at all
 * stays saying nothing, which is what the editor leaves an untouched one as.
 */
export function settledStep(stepType: StepType, step: PickedStep): PickedStep {
  const answered = defaultedParams(stepType, step.params);
  const params =
    Object.keys(step.params).length === 0
      ? {}
      : Object.fromEntries(Object.entries(answered).filter(([key]) => offersParam(stepType, key, answered)));
  return {
    params,
    materials: Object.fromEntries(
      Object.entries(step.materials).filter(([key]) => isCatalogKey(key) && offersCatalog(stepType, key, answered)),
    ),
    equipmentId: step.equipmentId,
  };
}

/** A value with its choices read as what they name, so a typed name and the list's own entry of that name are one answer. */
function comparable(value: unknown, key: string, lists: FlowFileLists): unknown {
  if (Array.isArray(value)) return value.map((entry) => comparable(entry, key, lists));
  if (typeof value !== "object" || value === null) return value;
  const choice = value as Partial<Record<"kind" | "text" | "optionId", unknown>>;
  if (choice.kind === "typed" && typeof choice.text === "string") {
    const listed = isCatalogKey(key) ? entryNamed(lists.offered[key], choice.text) : null;
    return listed === null ? choice.text : listed.id;
  }
  if (choice.kind === "listed") return choice.optionId;
  return Object.entries(value)
    .filter(([, held]) => held !== undefined && held !== false)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([inner, held]) => [inner, comparable(held, inner, lists)]);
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
  return ownership.owns.filter((slot) => {
    const [key, theirs, ours] =
      slot.kind === "param"
        ? [slot.key, published.params[slot.key], step.params[slot.key]]
        : [slot.catalogKey, published.materials[slot.catalogKey], step.materials[slot.catalogKey]];
    return (
      holdsValue(theirs) &&
      JSON.stringify(comparable(theirs, key, lists)) !== JSON.stringify(comparable(ours, key, lists))
    );
  });
}

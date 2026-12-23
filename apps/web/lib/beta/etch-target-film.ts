import { listedChoice, MAX_TYPED_CHOICE, readStoredChoice, typedChoice, type Choice } from "./choice";
import { etchMaterialCandidates, etchMaterialTicks, foldMaterial, sameName } from "./equipment-facts";
import { TARGET_FILM_KEY } from "./step-registry";

/**
 * 식각 대상 막 as the material an etch machine names it by.
 *
 * 식각 대상 막 이거 방식이 공정 장비에 표시되는 막이랑 안맞아. 공정 장비쪽에
 * 맞춰줘야지. So the box offers the names a machine's 식각 가능 물질 are ticked
 * from, and a picked one is stored as a typed answer holding that name: a
 * material is a word in the substrate catalog's entries and has no row an id
 * could point at. A step written before that may hold a film's catalog id, which
 * every reader still resolves.
 */

/**
 * Every material the box offers: the substrates', then what any etch machine
 * names beyond them, through the function the machine's own dialog draws its
 * boxes with. A machine that cannot etch one does not hide it, because the 장비
 * box warns instead (equipment-fit.ts). A name longer than a typed answer may
 * hold is left out, since the save would refuse it.
 */
export function etchTargetMaterials(
  substrates: readonly { readonly details: Readonly<Record<string, unknown>> }[],
  etchers: readonly { readonly capabilities: { readonly etchable: readonly string[] } }[],
): readonly string[] {
  const named = etchers.flatMap((machine) => machine.capabilities.etchable);
  return etchMaterialTicks(etchMaterialCandidates(substrates), named).filter((name) => name.length <= MAX_TYPED_CHOICE);
}

/**
 * The list's own name for the material these words say, the same spelling before
 * another spelling of it, or null when the list has none. A process in the words
 * has to be in the entry too, so no entry stands for a film it is not.
 */
export function materialOnList(words: string, materials: readonly string[]): string | null {
  const same = materials.filter((name) => sameName(name, words));
  return same.find((name) => foldMaterial(name) === foldMaterial(words)) ?? same.at(0) ?? null;
}

/**
 * The materials as entries of the shared choice box, which knows an entry by a
 * number. The numbers are places on the list, negative so that none is a catalog
 * id, and never leave the box: `storedTarget` turns one back into its name.
 */
export function targetEntries(
  materials: readonly string[],
): readonly { readonly id: number; readonly label: string; readonly labelEn: null }[] {
  return materials.map((label, at) => ({ id: -(at + 1), label, labelEn: null }));
}

/** A held answer as the box shows it: a material on the list as its entry, anything else as it is. */
export function shownTarget(held: Choice | undefined, materials: readonly string[]): Choice | undefined {
  if (held === undefined || held.kind === "listed") return held;
  const name = materialOnList(held.text, materials);
  return name === null ? held : listedChoice(-(materials.indexOf(name) + 1));
}

/** What the box answered as the step stores it: a material's entry as its name, anything else as it is. */
export function storedTarget(picked: Choice | undefined, materials: readonly string[]): Choice | undefined {
  if (picked === undefined || picked.kind === "typed" || picked.optionId > 0) return picked;
  const name = materials[-picked.optionId - 1];
  return name === undefined ? undefined : typedChoice(name);
}

/**
 * An etch step's parameters after its recipe is picked, with 식각 대상 막 filled
 * from the recipe's own 식각 대상 when the box is still empty.
 *
 * The recipe's words fill the list's name for the same material, so a recipe
 * that says SiN fills Si3N4; words the list has no material for are kept as they
 * are. A box the designer filled is never overwritten, and words longer than a
 * typed answer may hold fill nothing rather than a value the save would refuse.
 */
export function seededTargetFilm(
  params: Readonly<Record<string, unknown>>,
  recipes: readonly { readonly id: number; readonly details: Readonly<Record<string, unknown>> }[],
  recipeId: number | undefined,
  materials: readonly string[],
): Readonly<Record<string, unknown>> {
  if (readStoredChoice(params[TARGET_FILM_KEY]) !== null) return params;
  const etches = recipes.find((recipe) => recipe.id === recipeId)?.details.etches;
  if (typeof etches !== "string") return params;
  const words = etches.trim();
  if (words.length === 0) return params;
  const name = materialOnList(words, materials) ?? words;
  return name.length > MAX_TYPED_CHOICE ? params : { ...params, [TARGET_FILM_KEY]: typedChoice(name) };
}

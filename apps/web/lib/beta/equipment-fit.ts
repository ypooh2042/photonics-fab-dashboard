import type { DictKey } from "@/lib/i18n";
import { listedIdOf, readStoredChoice } from "./choice";
import { etchesTarget } from "./equipment-facts";
import type { EquipmentGroup } from "./equipment-groups";
import {
  CATALOG_ROLES,
  DEPOSITION_METHODS,
  paramChoicesOf,
  paramChoiceKeysOf,
  pickedCatalogsOf,
  stageVariantOf,
  TARGET_FILM_KEY,
  type CatalogKey,
  type DepositionMethod,
  type StepType,
} from "./step-registry";

/**
 * Whether a flow step's choices fit the machine it names (slice 2b, 0064).
 *
 * Pure and free of the database, so the pane, which is a client component, and
 * any later reader ask the same function. A mismatch only warns: nothing here
 * refuses a save, because the owner's rule is that a designer may pick the
 * machine or the recipe first and neither hides the other.
 */

/** What a machine says it can run: its links per catalog its group lists, its 증착 방식 and its 식각 가능 물질. */
export interface MachineCapabilities {
  /** An absent or empty catalog is one the machine states nothing about. */
  readonly links: Readonly<Partial<Record<CatalogKey, readonly number[]>>>;
  /** Null is "not stated", which fits every method. */
  readonly method: DepositionMethod | null;
  /** The materials an etch machine etches, by name; empty fits every film and every other machine's is empty. */
  readonly etchable: readonly string[];
}

export interface StepPick {
  readonly catalogKey: CatalogKey;
  readonly optionId: number;
}

/** The listed answers a step holds, its stages' included, the method it copied off its recipe and the film it etches. */
export interface StepChoices {
  readonly picks: readonly StepPick[];
  readonly method: string | null;
  /** 식각 대상 막 by name: the material, or the label of the film an older step names by id. Null on a step with none. */
  readonly target: string | null;
}

export type Mismatch =
  /** The step's recipe is 전용 to other machines of the group and not to this one. */
  | { readonly kind: "recipe_pinned_elsewhere"; readonly catalogKey: CatalogKey; readonly optionId: number }
  /** The machine lists materials in this catalog and this one is not among them. */
  | { readonly kind: "material_unsupported"; readonly catalogKey: CatalogKey; readonly optionId: number }
  | { readonly kind: "method_mismatch"; readonly machine: DepositionMethod; readonly step: DepositionMethod }
  /** The machine names the materials it etches and the step's 식각 대상 막 names none of them. */
  | { readonly kind: "target_not_etchable"; readonly target: string };

/** The words each method reads as, the ones the step's and the recipe's own 증착 방식 box show. */
export const DEPOSITION_METHOD_LABELS: Readonly<Record<DepositionMethod, DictKey>> = {
  ebeam: "betaFlowDepositionEvaporation",
  sputter: "betaFlowDepositionSputter",
};

export function isDepositionMethod(value: string | null): value is DepositionMethod {
  return value !== null && (DEPOSITION_METHODS as readonly string[]).includes(value);
}

/** Every recipe some machine of the group pins. A recipe outside the set is generic. */
export function pinnedRecipesOf(
  group: EquipmentGroup,
  machines: readonly MachineCapabilities[],
): ReadonlySet<number> {
  const recipeCatalogs = group.lists.filter((catalogKey) => CATALOG_ROLES[catalogKey] === "recipe");
  return new Set(machines.flatMap((machine) => recipeCatalogs.flatMap((catalogKey) => machine.links[catalogKey] ?? [])));
}

function mismatchOfPick(machine: MachineCapabilities, pinned: ReadonlySet<number>, pick: StepPick): Mismatch | null {
  const linked = machine.links[pick.catalogKey] ?? [];
  if (linked.includes(pick.optionId)) return null;
  switch (CATALOG_ROLES[pick.catalogKey]) {
    case "recipe":
      return pinned.has(pick.optionId) ? { kind: "recipe_pinned_elsewhere", ...pick } : null;
    case "material":
      return linked.length > 0 ? { kind: "material_unsupported", ...pick } : null;
    case "unit":
      return null;
  }
}

/** What does not fit, in the order the step holds its answers, each answer once, then the method, then the etch target. */
export function mismatchesOf(
  group: EquipmentGroup,
  machine: MachineCapabilities,
  pinned: ReadonlySet<number>,
  choices: StepChoices,
): readonly Mismatch[] {
  const seen = new Set<string>();
  const picks = choices.picks.filter((pick) => {
    const key = `${pick.catalogKey}:${pick.optionId}`;
    if (!group.lists.includes(pick.catalogKey) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const found = picks.flatMap((pick) => mismatchOfPick(machine, pinned, pick) ?? []);
  const method = group.statesMethod && isDepositionMethod(choices.method) ? choices.method : null;
  const methodMismatch: readonly Mismatch[] =
    machine.method !== null && method !== null && machine.method !== method
      ? [{ kind: "method_mismatch", machine: machine.method, step: method }]
      : [];
  const target = group.etchesMaterials ? choices.target : null;
  const targetMismatch: readonly Mismatch[] =
    target !== null && !etchesTarget(machine.etchable, target) ? [{ kind: "target_not_etchable", target }] : [];
  return [...found, ...methodMismatch, ...targetMismatch];
}

/**
 * The machine a 전용 recipe is pinned to when it is pinned to exactly one, which
 * is what an empty 장비 box fills with when the recipe is picked. Null for a
 * generic recipe, a recipe two machines share, and any box that is not a recipe.
 */
export function soleMachineForRecipe(
  group: EquipmentGroup,
  machines: readonly { readonly id: number; readonly capabilities: MachineCapabilities }[],
  catalogKey: CatalogKey,
  optionId: number,
): number | null {
  if (!group.lists.includes(catalogKey) || CATALOG_ROLES[catalogKey] !== "recipe") return null;
  const pinning = machines.filter((machine) => (machine.capabilities.links[catalogKey] ?? []).includes(optionId));
  return pinning.length === 1 ? pinning[0].id : null;
}

/**
 * The choices a step holds, read off its materials map and its parameters.
 *
 * A deposition's metals are not a box of the step: each stage names its metal,
 * and picking a recipe copies the recipe's stages onto the step, so the stages
 * are where the recipe's metals are read. A catalog the step answers in a
 * parameter of its own (`paramChoiceKeysOf`) is read there and its materials box
 * is left out, which is what keeps an etch's hard mask from being compared. The
 * method is the copy the pick made under `recipe.variantKey`. A typed answer
 * names no row and is left out of the picks.
 *
 * 식각 대상 막 is read by name, because an etch machine's materials are names
 * (0069) and the box offers those same names (etch-target-film.ts): the stored
 * words, or on an older step the listed film's label through `nameOf`.
 * A listed film `nameOf` does not know reads as no target.
 */
export function stepChoicesOf(
  stepType: StepType,
  materials: Readonly<Record<string, unknown>>,
  params: Readonly<Record<string, unknown>>,
  nameOf: (optionId: number) => string | undefined,
): StepChoices {
  const inParams = new Set(paramChoiceKeysOf(stepType).map(({ catalogKey }) => catalogKey));
  const boxes = pickedCatalogsOf(stepType)
    .filter((catalogKey) => !inParams.has(catalogKey))
    .map((catalogKey) => ({ catalogKey, value: materials[catalogKey] }));
  const picks = [...boxes, ...paramChoicesOf(stepType, params)].flatMap(({ catalogKey, value }) => {
    const optionId = listedIdOf(readStoredChoice(value) ?? undefined);
    return optionId === undefined ? [] : [{ catalogKey, optionId }];
  });
  const held = stepType === "etch" ? readStoredChoice(params[TARGET_FILM_KEY]) : null;
  const target = held === null ? null : held.kind === "typed" ? held.text : (nameOf(held.optionId) ?? null);
  return { picks, method: stageVariantOf(stepType, params), target };
}

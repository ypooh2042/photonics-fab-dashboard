import type Database from "better-sqlite3";
import { detailFieldsOf, resistSelectivitiesOf, SELECTIVITY_CATALOGS } from "./catalog-details";
import { readStoredChoice } from "./choice";
import { AccountError } from "./errors";
import { stageChoicesOf, stepTypeOfRecipe, type CatalogDetails, type CatalogKey } from "./step-registry";

/** One entry another one points at, with the catalogs the box that holds it draws on. */
export interface CatalogPick {
  readonly takes: readonly CatalogKey[];
  readonly id: number;
}

/**
 * Every listed entry these details name: in a box of the catalog's own, in a
 * recipe's stages, and in an etch recipe's selectivities. Which box draws on
 * which catalog is the field table's answer and the step registry's.
 */
export function picksOf(catalogKey: CatalogKey, details: CatalogDetails): readonly CatalogPick[] {
  const held = details as Readonly<Record<string, unknown>>;
  const recipeOf = stepTypeOfRecipe(catalogKey);
  const answers = [
    ...detailFieldsOf(catalogKey).flatMap((field): { takes: readonly CatalogKey[]; value: unknown }[] => {
      if (field.kind === "choice") return [{ takes: [field.catalog], value: held[field.key] }];
      if (field.kind !== "resistSelectivities") return [];
      return resistSelectivitiesOf(held[field.key]).map((entry) => ({ takes: SELECTIVITY_CATALOGS, value: entry.resist }));
    }),
    ...(recipeOf === null ? [] : stageChoicesOf(recipeOf, held)).map((answer) => ({
      takes: [answer.catalogKey],
      value: answer.value,
    })),
  ];
  return answers.flatMap(({ takes, value }) => {
    const choice = readStoredChoice(value);
    return choice?.kind === "listed" ? [{ takes, id: choice.optionId }] : [];
  });
}

/**
 * Refuses a pick that is not on the list its box draws on, unless the entry
 * already held it in such a box.
 *
 * Somebody can take an entry off the list while a form that picked it is open.
 * Called inside the transaction that writes, so the list cannot move between the
 * check and the write. What was already held passes whatever became of it, which
 * setDeveloperResists says why: otherwise a recipe over an archived bottle could
 * never be saved again. The refusal names every pick at fault and not the first,
 * so that a form lets go of all of them on the one refusal it shows.
 *
 * The catalog is checked and the narrowing inside it is not. A box offers an
 * exposure recipe only the resists ticked for that exposure, and a selectivity
 * only the films ticked as hard masks; those ticks narrow the offer and nothing
 * else, on a step as here.
 */
export function refuseUnlistedPicks(
  db: Database.Database,
  picks: readonly CatalogPick[],
  alreadyHeld: readonly CatalogPick[],
): void {
  const nameOf = (pick: CatalogPick) => `${pick.takes.join("|")} ${pick.id}`;
  const held = new Set(alreadyHeld.map(nameOf));
  const listing = db.prepare("SELECT catalog_key FROM step_catalog_options WHERE id = ? AND retired_at IS NULL").pluck();
  const unlisted = picks.filter((pick) => {
    if (held.has(nameOf(pick))) return false;
    const catalog = listing.get(pick.id) as CatalogKey | undefined;
    return catalog === undefined || !pick.takes.includes(catalog);
  });
  if (unlisted.length > 0) {
    throw new AccountError("catalog_choice_unlisted", { optionIds: [...new Set(unlisted.map((pick) => pick.id))] });
  }
}

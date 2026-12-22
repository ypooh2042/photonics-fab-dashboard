import { listedChoice, listedLikeTyped, MAX_TYPED_CHOICE, readStoredChoice, typedChoice, type NamedChoice } from "./choice";
import { TARGET_FILM_KEY } from "./step-registry";

/**
 * An etch step's parameters after its recipe is picked, with 식각 대상 막 filled
 * from the recipe's own 식각 대상 when the box is still empty.
 *
 * The film whose name folds equal to the recipe's words is a listed answer;
 * words no film is listed under are a typed one. A box the designer filled is
 * never overwritten, and words longer than a typed answer may hold fill nothing
 * rather than a value the save would refuse.
 */
export function seededTargetFilm(
  params: Readonly<Record<string, unknown>>,
  recipes: readonly { readonly id: number; readonly details: Readonly<Record<string, unknown>> }[],
  recipeId: number | undefined,
  films: readonly NamedChoice[],
): Readonly<Record<string, unknown>> {
  if (readStoredChoice(params[TARGET_FILM_KEY]) !== null) return params;
  const etches = recipes.find((recipe) => recipe.id === recipeId)?.details.etches;
  if (typeof etches !== "string") return params;
  const words = etches.trim();
  if (words.length === 0) return params;
  const film = listedLikeTyped(words, films);
  if (film !== null) return { ...params, [TARGET_FILM_KEY]: listedChoice(film.id) };
  return words.length > MAX_TYPED_CHOICE ? params : { ...params, [TARGET_FILM_KEY]: typedChoice(words) };
}

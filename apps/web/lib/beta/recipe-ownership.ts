import { detailFieldsOf } from "./catalog-details";
import type { Choice } from "./choice";
import { offersCatalog, offersParam } from "./flow-fields";
import {
  paramKeysOf,
  pickedCatalogsOf,
  recipeChoiceCatalogOf,
  type CatalogKey,
  type StepType,
} from "./step-registry";

/**
 * What a recipe box on a step answers for, and when an edit of the designer's
 * stops that answer being true.
 *
 * THE OWNER WROTE ONE RULE SIX TIMES, under 세정 and 도포 and 전자빔 and 포토 and
 * 증착 and CMP, and the sixth copy of a rule is where the first five drift from
 * it: 레시피 선택 후, 파라미터가 바뀌면 자동으로 레시피가 직접입력으로 변경되도록.
 * So the rule is written once here and the six processes read it. Which process
 * has a recipe box at all is `recipeChoiceCatalogOf`'s answer in
 * step-registry.ts, and the six are the six it answers for.
 *
 * WHY THIS IS A MODULE AND NOT A PREDICATE IN THE PANE. The pane is a 1346-line
 * client component, so a rule living inside it has no test, and this one decides
 * whether a stored step tells the truth about where its values came from. It
 * reads the same two tables the pick itself reads and holds no state.
 */

/**
 * Where a value a recipe publishes lands on the step that picked it.
 *
 * TWO ARMS BECAUSE A STEP KEEPS ITS ANSWERS IN TWO BAGS, which is
 * `RecipeSeed`'s own shape in catalog-details.ts and its reason: a catalog
 * answer goes in the materials map under its own catalog key and a figure goes
 * in the parameters under its own key. A slot is therefore addressable the same
 * way an edit is, which is what lets one predicate answer for every setter on
 * the pane instead of one per bag.
 */
export type RecipeSlot =
  | { readonly kind: "param"; readonly key: string }
  | { readonly kind: "material"; readonly catalogKey: CatalogKey };

/** Whether two slots are the same slot. */
function sameSlot(left: RecipeSlot, right: RecipeSlot): boolean {
  if (left.kind === "param" && right.kind === "param") return left.key === right.key;
  if (left.kind === "material" && right.kind === "material") {
    return left.catalogKey === right.catalogKey;
  }
  return false;
}

/**
 * What one step type's recipe answers for, split by whether the step has a slot
 * to hold it.
 *
 * SEEDING AND OWNING ARE TWO THINGS AND THE OWNER'S ONE EXCEPTION IS THE PROOF.
 * A recipe publishes a set of values; a step may or may not have a single box
 * for each of them. Where it does, that box is the recipe's answer, and typing
 * over it contradicts the recipe, which is what `owns` holds. Where it does not,
 * the recipe's value is a figure the step reaches for when it needs one more,
 * and nothing the designer types is a contradiction of it, which is what
 * `seedsOnly` holds.
 *
 * 전자빔에서 도즈의 경우는 여러 도즈를 지정할 수 있게 되어 있으므로, 도즈를
 * 바꾸는 것은 직접입력으로 바뀌지 않음. An e-beam step holds doses rather than a
 * dose, so `EXPOSURE_DOSE_KEY` is a key of a group inside `exposures` and not a
 * key of the step; `lithoDoseDefaultOf` is what reads it, at the moment the
 * designer presses +. Adding a second dose beside the recipe's standard one is
 * not a denial of the recipe, and the rule falls out of the step's own parameter
 * list rather than out of a test on a step type's name. A seventh process gets
 * the question asked for it.
 *
 * THE PHOTOLITHOGRAPHY DOSE IS NOT THE EXCEPTION AND DIVIDES HERE FOR THE SAME
 * REASON. One flood of light is one dose, so `PHOTO_DOSE_KEY` is a key of the
 * photolitho step and `exposureMjCm2` is a box the pick fills in. Typing over it
 * is typing over the recipe, so it flips. Two lithography types share one pane
 * and one seeding reader, and this is the one place they come apart.
 */
export interface RecipeOwnership {
  /** The catalog this step's recipe box draws on. */
  readonly catalogKey: CatalogKey;
  /** Every slot the recipe answers for. An edit reaching one of these drops the recipe's name. */
  readonly owns: readonly RecipeSlot[];
  /** Every key the recipe publishes that the step has no single slot for, which is seeded without being owned. */
  readonly seedsOnly: readonly string[];
}

/**
 * What this step type's recipe owns, or null for a type with no recipe box.
 *
 * Derived from the recipe catalog's own field table, which is the one thing it
 * could be derived from: the fields a recipe publishes are spelled with the
 * step's own keys, which is what makes a pick a spread rather than a mapping
 * table, and catalog-details.ts states that as its rule for a published value.
 * A hand-written key list here would be a second copy of that table and would
 * compile while it was out of date.
 *
 * The landing test is one test over both arms. A published field has a slot when
 * the step has a box for it: a `choice` field's box is the materials entry for
 * its own catalog, and the step has it when `pickedCatalogsOf` names that
 * catalog; any other field's box is the parameter of the same key, and the step
 * has it when `paramKeysOf` names it. Everything else the recipe publishes is
 * seeded somewhere other than a box of the step's own.
 */
export function recipeOwnershipOf(stepType: StepType): RecipeOwnership | null {
  const catalogKey = recipeChoiceCatalogOf(stepType);
  if (catalogKey === null) return null;
  const paramKeys = paramKeysOf(stepType);
  const catalogs = pickedCatalogsOf(stepType);
  const owns: RecipeSlot[] = [];
  const seedsOnly: string[] = [];
  for (const field of detailFieldsOf(catalogKey)) {
    if (field.kind === "choice") {
      if (catalogs.includes(field.catalog)) owns.push({ kind: "material", catalogKey: field.catalog });
      else seedsOnly.push(field.key);
      continue;
    }
    if (paramKeys.includes(field.key)) owns.push({ kind: "param", key: field.key });
    else seedsOnly.push(field.key);
  }
  return { catalogKey, owns, seedsOnly };
}

/**
 * Whether the designer editing this slot stops the step's recipe name being
 * true.
 *
 * THE OWNER'S TWO LINES ARE ONE RULE AND THIS IS IT. "선택 안 함" 상태에서
 * 단계를 입력하기 시작하면 자동으로 "직접입력"으로 바뀜 and 레시피 선택 후
 * 파라미터가 바뀌면 자동으로 레시피가 직접입력으로 변경되도록 differ only in what
 * the box held before the edit, and the answer does not depend on that: a value
 * the recipe owns, touched by the designer, is theirs now. Writing the two lines
 * as two conditions would be the code copying the owner's own repetition.
 *
 * The recipe box itself is never one of these slots, because no recipe publishes
 * a field keyed by its own catalog, so picking a recipe cannot clear the pick.
 * That falls out of the field tables rather than being guarded for, and
 * recipe-ownership.test.ts holds it for all six.
 */
export function editDropsRecipeChoice(stepType: StepType, slot: RecipeSlot): boolean {
  const ownership = recipeOwnershipOf(stepType);
  return ownership !== null && ownership.owns.some((owned) => sameSlot(owned, slot));
}

/**
 * Where a step's recipe box stands, as the one reader of the distinction this
 * unit created.
 *
 * 레시피가 있는 공정의 경우 -> "선택 안 함" 이면 안됨. 골라야 함. Three answers
 * where there used to be two behaviours, and the middle one is why the box can
 * stop lying:
 *
 * - `named` is a recipe the step holds. The step followed somebody's published
 *   procedure and says whose.
 * - `own` is 직접입력. Nobody's procedure is named and the designer has written
 *   values into boxes the recipe would have filled, so the step has answered the
 *   question without naming a recipe.
 * - `unanswered` is 선택 안 함. Nothing is named and nothing is written. This is
 *   the state that is not finished.
 *
 * TWO READERS AND NOT ONE, WHICH IS WHAT THE BOX AND ITS EMPTY OPTION NEEDED.
 * This one answers for the box, so it answers `named` first and the rest of this
 * docblock is about the three it falls through to. `unnamedRecipeAnswerOf` below
 * answers for the option, where a name is not an answer at all, and the three
 * paragraphs under it say why asking this one there renamed an option under a
 * designer's pointer.
 *
 * `own` IS DERIVED AND NOT STORED, AND THAT IS THE DECISION RATHER THAN A SHORT
 * CUT. A stored 직접입력 token would be a second place for the same fact to
 * live, and the two could then disagree: a step storing "the designer wrote
 * these values" with no values written would claim an answer it does not have,
 * which is the same class of untrue record this unit exists to remove, arriving
 * from the other end. Read this way the claim cannot be false, because the
 * values the claim is about are what the reader counts. It also costs no change
 * to what a row holds and no migration: the only stored difference a flip makes
 * is that the recipe's own key leaves the materials map.
 *
 * An empty list does not count as written, which is `wireOf`'s rule on the way
 * out and has to be this reader's too: an emptied stage list is sent as the
 * key's absence, so a step whose stages the designer deleted is a step with
 * nothing written and reads `unanswered` again.
 *
 * EVERY SLOT THE STEP IS STILL ASKING FOR, AND IT USED TO BE ANY ONE OF THEM.
 * That is this function's own defect and verification drove it: on a fresh
 * photolithography step, answering the PEB gate and nothing else made the box
 * read 직접입력 while every box the recipe would fill was blank. `peb` is one of
 * the seven slots the photo recipe owns, and it is also the first question the
 * step asks, because GATED_BY reads it to decide whether the two bake figures
 * exist: PEB 여부를 먼저 선택하고. So the owner's own order of work reached a
 * step that claimed to have answered a question it had not been asked yet. The
 * same held for a lone resist on a photolitho or an e-beam, and for a lone
 * method on a deposition.
 *
 * `every` AND NOT `some` IS WHAT 선택 안 함 HAS TO MEAN. `레시피가 있는 공정의
 * 경우 -> "선택 안 함" 이면 안됨. 골라야 함` makes this reader the one #156 asks
 * whether a recipe box is still owed an answer, so `own` has to be a finished
 * procedure rather than a started one. One box of seven is a started one.
 *
 * THE GATES DECIDE WHICH SLOTS COUNT, which is why `every` does not over-ask.
 * A photolitho saying 아니오 to the PEB is never asked for the two bake figures,
 * so requiring them would make that step unfinishable. flow-fields.ts's
 * `offersParam` and `offersCatalog` are already the authority on what a step is
 * asking for, and they are asked here rather than restated: a second statement
 * of a gate is a place for the two to disagree about what is on screen.
 *
 * The flip is unaffected and reads `owns` directly through
 * `editDropsRecipeChoice`. Changing the PEB answer away from the one a recipe
 * seeded does contradict that recipe, whatever else the step holds, so that
 * question stays `any` while this one is `every`.
 */
export type RecipeAnswer = "none" | "unanswered" | "own" | "named";

/**
 * The three readings left once no recipe is named, which is what the box's own
 * empty option means.
 *
 * `named` is absent from the type rather than guarded against, because a reader
 * answering for the empty option cannot be looking at a name: the question is
 * what this step says with the name gone.
 */
export type UnnamedRecipeAnswer = Exclude<RecipeAnswer, "named">;

/**
 * What a recipe box reads once nothing is named in it.
 *
 * THE EMPTY OPTION'S OWN MEANING, AND IT IS NOT A SUBSET OF THE BOX'S. The box
 * reads `named` while it holds a recipe, and the option under it does not: a
 * reader picking it is asking what this step is with the name taken off, and
 * the answer is this. 선택 안 함은 아무것도 복사하지 않고 아무것도 지우지 않는다,
 * so the values a recipe seeded stay, so a step holding a recipe over written
 * values reads `own` the moment the name goes and `unanswered` only when there
 * was nothing under it.
 *
 * THAT IS WHY IT IS A READER OF ITS OWN AND WAS `recipeAnswerOf` MINUS THE NAME.
 * MaterialPicker asked the whole box, and the whole box answers `named` for a
 * step that holds one, so the empty option fell through to 선택 안 함 whatever
 * the step had written in it. Then picking it dropped the name, this reading
 * took over, and the option a designer had just clicked renamed itself to
 * 직접입력 under the pointer. Measured on chip 5's cleaning step by unit 149 and
 * driven again here: one `<option>`, two meanings, and the pick was what moved
 * between them.
 *
 * Asked of the draft's two bags as they stand, name included. The recipe's own
 * catalog key is never one of the slots it owns, because no recipe publishes a
 * field keyed by its own catalog, which `recipeOwnershipOf` states and
 * recipe-ownership.test.ts holds for all six. So there is nothing here for a
 * name to disturb and no doctored copy of the materials map to build.
 */
export function unnamedRecipeAnswerOf(
  stepType: StepType,
  materials: Readonly<Record<string, Choice | undefined>>,
  params: Readonly<Record<string, unknown>>,
): UnnamedRecipeAnswer {
  const ownership = recipeOwnershipOf(stepType);
  if (ownership === null) return "none";
  const asked = ownership.owns.filter((slot) =>
    slot.kind === "material"
      ? offersCatalog(stepType, slot.catalogKey, params)
      : offersParam(stepType, slot.key, params),
  );
  const written =
    asked.length > 0 &&
    asked.every((slot) =>
      slot.kind === "material"
        ? materials[slot.catalogKey] !== undefined
        : holdsValue(params[slot.key]),
    );
  return written ? "own" : "unanswered";
}

/**
 * NO PRODUCTION CALLER SINCE D259, MEASURED. `MaterialPicker.tsx` was the only
 * one and it asks `unnamedRecipeAnswerOf` above now. The two remaining mentions
 * of this name in the app, at `step-registry.ts:2815` and `step-debt.ts:183`,
 * are prose citing the domain rather than calls.
 *
 * It stays because it is this repo's statement of the four-state domain and four
 * docblocks across three files name it as such, and because deleting it is a
 * test rewrite rather than a deletion. The next reader should take the function
 * above, not this one: this one answers for a BOX, which can say `named`, and an
 * option cannot. D356 holds the deletion.
 */
export function recipeAnswerOf(
  stepType: StepType,
  materials: Readonly<Record<string, Choice | undefined>>,
  params: Readonly<Record<string, unknown>>,
): RecipeAnswer {
  const ownership = recipeOwnershipOf(stepType);
  if (ownership === null) return "none";
  if (materials[ownership.catalogKey] !== undefined) return "named";
  return unnamedRecipeAnswerOf(stepType, materials, params);
}

/**
 * Whether a parameter holds something the designer wrote. An empty list is the
 * key's absence on the wire, so it is nothing written here too.
 *
 * Exported for step-debt.ts, which asks the same question of every box rather
 * than of the ones a recipe owns. A second copy of it there would be the place
 * the two readers come to disagree about whether an emptied stage list counts as
 * written, and that answer is load-bearing for both: it is what makes a cleaning
 * step whose stages the designer deleted read 선택 안 함 again and what makes the
 * same step owe its stage list.
 */
export function holdsValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  return Array.isArray(value) ? value.length > 0 : true;
}

import {
  recipeSeedOf,
  recipeStagesForStep,
  recipeVariantForStep,
} from "./catalog-details";
import { listedIdOf, type Choice } from "./choice";
import { soleMachineForRecipe, type MachineCapabilities } from "./equipment-fit";
import { machineGroupOfStep } from "./equipment-groups";
import { seededHardBakeForEtch } from "./etch-prediction";
import { seededTargetFilm } from "./etch-target-film";
import { editDropsRecipeChoice, type RecipeSlot } from "./recipe-ownership";
import {
  MASK_MATERIAL_CATALOGS,
  RECIPE_STAGES_KEY,
  recipeCatalogOf,
  recipeChoiceCatalogOf,
  type CatalogDetails,
  type CatalogKey,
  type StepType,
} from "./step-registry";
import { SUBSTRATE_THICKNESS_KEY } from "./substrate-thickness";

/**
 * What one pick in a step's materials boxes does to the step.
 *
 * It was the flow editor pane's own function until a flow could also be made
 * from a file (flow-file-read.ts). A file that names a recipe and no figures has
 * to land on the figures the pane would have filled in, so the two read one
 * function rather than two copies of it.
 */

/** The half of a step a pick can change. */
export interface PickedStep {
  readonly params: Readonly<Record<string, unknown>>;
  readonly materials: Readonly<Record<string, Choice>>;
  readonly equipmentId: number | null;
}

export interface PickLists {
  /** What the lab offers now, by catalog. */
  readonly offered: Readonly<
    Record<string, readonly { readonly id: number; readonly details: CatalogDetails }[]>
  >;
  /** Every machine of this step's group. */
  readonly machines: readonly { readonly id: number; readonly capabilities: MachineCapabilities }[];
  /** The materials 식각 대상 막 offers, `etchTargetMaterials`. */
  readonly targetMaterials: readonly string[];
}

function withKey<T>(
  held: Readonly<Record<string, T>>,
  key: string,
  value: T | undefined,
): Record<string, T> {
  const { [key]: _was, ...rest } = held;
  void _was;
  return value === undefined ? rest : { ...rest, [key]: value };
}

/**
 * The materials map after an edit of the designer's, which is the map it was
 * unless the edit stops the step's recipe name being true.
 *
 * THE OWNER'S RULE IS APPLIED HERE AND NOWHERE ELSE ON THE PANE, which is the
 * whole of what the unit is. He wrote it six times, once per process, and the
 * decision about which values it reaches is `recipeOwnershipOf`'s; this is the
 * one place a value a designer touched turns into the box dropping its name.
 * A second application would be the pane copying the owner's own repetition,
 * and the two copies would be free to disagree.
 *
 * DROPPING THE NAME IS THE WHOLE OF THE FLIP, and the box then reads 직접입력
 * rather than 선택 안 함 because the values the designer wrote are still there.
 * recipe-ownership.ts is where that reading lives and says why it is derived
 * rather than stored. Nothing else is cleared: 선택 안 함 COPIES NOTHING AND
 * CLEARS NOTHING is `pickMaterial`'s rule below and this keeps it, because a
 * control that wiped the work it was invoked over would destroy the reason it
 * exists.
 */
export function materialsAfterEdit(
  stepType: StepType,
  materials: Readonly<Record<string, Choice>>,
  slot: RecipeSlot,
): Readonly<Record<string, Choice>> {
  const recipe = recipeChoiceCatalogOf(stepType);
  if (recipe === null || !editDropsRecipeChoice(stepType, slot)) return materials;
  return withKey<Choice>(materials, recipe, undefined);
}

/**
 * One pick, which on a step that records stages is also the stages that
 * recipe publishes.
 *
 * ONE RESULT AND NOT TWO, because the pane sends it as one `edit`. The
 * editor's pending slot holds one edit and its timer restarts on each call, so
 * two calls would still post once; what two would get wrong is the draft,
 * because each computes its next state from the same draft the render closed
 * over and the last would land alone.
 *
 * A LISTED RECIPE REPLACES THE WHOLE LIST, deliberately. A piranha then a
 * rinse is not an SC-1 then a rinse, and a designer asking for the second
 * recipe is asking for its sequence. After the copy the stages are theirs:
 * the stored choice records where they came from and stops being
 * authoritative, which is what lets every figure in them be typed over.
 *
 * 선택 안 함 COPIES NOTHING AND CLEARS NOTHING, which is what makes it the
 * answer for 세정 단계와 세정 용액을 바닥부터 짤 수 있음. It is a statement
 * about what the designer may do and not an instruction to throw away what
 * they have already done: on a fresh step the list is empty already, and on a
 * step they have built by hand wiping it would be the control destroying the
 * work the control exists for.
 *
 * IT IS ALSO THE ONE OPTION THAT NOW READS TWO WAYS, and that is this unit
 * rather than a second behaviour. Clearing nothing is what lets a step keep
 * the values the designer wrote, and a recipe box holding no recipe over
 * values somebody wrote is 직접입력: `unnamedRecipeAnswerOf` reads it and
 * MaterialPicker names the option for it. It reads that way **before** this
 * function runs as well, which is what stops the option renaming itself as a
 * result of being picked, and its own docblock holds why. The six recipe boxes no longer offer
 * a free name at all, so a typed answer arrives here only from a material box
 * or from a row the lab published before the change, and either is handled the
 * same way it always was. `offersTypedChoice` is where that rule lives.
 *
 * A RECIPE THAT PUBLISHES NO STAGES ALSO COPIES NOTHING, for the reason
 * recipeStagesForStep gives: a manager puts the name on the list and fills
 * the sequence in as the lab writes it down, so a pick must not be able to
 * wipe a designer's stages with a list nobody has typed yet. The pane says so
 * out loud instead.
 */
export function pickMaterial(
  stepType: StepType,
  step: PickedStep,
  catalogKey: CatalogKey,
  choice: Choice | undefined,
  { offered, machines, targetMaterials }: PickLists,
): PickedStep {
  const recipeCatalog = recipeCatalogOf(stepType);
  const recipeChoiceCatalog = recipeChoiceCatalogOf(stepType);
  const picked = catalogKey === recipeCatalog ? (offered[catalogKey] ?? []) : [];
  const seeded =
    catalogKey === recipeCatalog
      ? recipeStagesForStep(stepType, picked, listedIdOf(choice))
      : null;
  /**
   * What the picked recipe fills in, which is the third thing a pick copies
   * and the first that reaches the materials map as well as the parameters.
   *
   * 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨, and
   * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터.
   * ASKED OF THE BOX THAT IS THIS STEP'S RECIPE BOX RATHER THAN OF THE EXPOSURE
   * ONE, which is the whole of what makes the second sentence true on screen:
   * keyed on `lithoRecipeCatalog` the coating pick skipped this line, so a step
   * naming a recipe that says 예 at 180 °C stored 아니오, and the designer who
   * typed the recipe's own answer into the box dropped the recipe's name by
   * doing it. `recipeChoiceCatalogOf` is the reader that answers for all six.
   *
   * It is computed before the two writes below so the resist this pick seeds
   * lands in the same result as the figures, which is what the comment over this
   * function says of the stages.
   *
   * THE SEED IS WRITTEN OVER THE DESIGNER'S OWN ANSWER WHERE THE RECIPE HAS
   * ONE, which `recipeSeedOf` is where the argument lives: asking for a
   * recipe is asking for its conditions. 하지만 사용자가 레시피 설정된 디폴트
   * 값을 수정할 수 있음 is what comes after, and it is every box on the pane
   * being ordinary again.
   *
   * Null copies nothing, which is the box holding no recipe, a recipe the lab
   * has withdrawn, and every box that is not this step's recipe box. Those
   * all leave the step saying what it already said, for the reason a pick that
   * copies no stages leaves the stages alone. The first of the three used to
   * read as two states here, 선택 안 함 and 기타(직접입력); they were one
   * absence then and the box no longer offers the second name at all.
   */
  const recipeSeed =
    catalogKey === recipeChoiceCatalog
      ? recipeSeedOf(stepType, offered[catalogKey] ?? [], listedIdOf(choice), offered)
      : null;
  /**
   * The method the recipe names, copied down beside its stages.
   *
   * A SECOND THING THE PICK COPIES, AND IT IS COPIED FOR THE SAME REASON THE
   * STAGES ARE. 증착 레시피 단에서 증착 방식을 지정해야 함, so the recipe is
   * where the manager says it; what makes the step keep a copy is that a
   * designer who names no recipe has none to ask and a recipe the lab
   * withdraws stops being readable, and `RecipeShape.variantKey` is where
   * that is written out in full.
   *
   * Absent copies nothing, which is the box holding no recipe and a recipe
   * whose method the manager has not picked. Those all leave the step saying
   * what it already said, for the reason a pick that copies no stages leaves
   * the stages alone: the control must not destroy the work the control exists
   * for.
   */
  const method = recipeVariantForStep(stepType, picked, listedIdOf(choice));
  const withStages =
    seeded === null || seeded.length === 0
      ? step.params
      : withKey<unknown>(step.params, RECIPE_STAGES_KEY, seeded);
  const withMethod =
    method === null ? withStages : withKey<unknown>(withStages, method.key, method.value);
  /* The box the designer actually used, which is what the recipe rule is asked
     about. The seeds below are consequences of a pick rather than edits of
     theirs, so they are deliberately not asked: a recipe seeds the slots it
     owns, the coating's eight among them, and treating those writes as edits
     would make every pick clear itself one line later. Picking the recipe box
     itself never drops the pick, because no recipe publishes a field keyed by
     its own catalog, which recipe-ownership.test.ts holds for all six. */
  const kept = materialsAfterEdit(stepType, step.materials, { kind: "material", catalogKey });
  /* Through `withKey` and last, for two reasons. 선택 안 함 is the absence
     of the value rather than a key holding undefined, which is that
     function's whole rule; and the pick landing after the seed is what stops
     a recipe that somehow published an answer for its own catalog from
     overwriting the box the designer just used. */
  const materials = withKey(
    { ...kept, ...recipeSeed?.materials },
    catalogKey,
    choice,
  );
  const params = { ...withMethod, ...recipeSeed?.params };
  /**
   * The standard bake of the resist this step now names, on the one box that
   * changes which resist that is.
   *
   * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로
   * 뜨게 하면 좋겠는데. The etch names the resist itself now, so the mask type
   * is no longer the only moment a standard becomes readable: a designer who
   * switches the mask from ZEP520A to ma-N 2403 has a different lab standard
   * from that keystroke on, and the seed in the pane's `setParam` cannot see
   * it.
   *
   * ON THIS ONE CATALOG AND NOT ON EVERY PICK, which keeps the rule of the pane's
   * `setParam` intact. A seed on any material pick would refill a bake box the designer
   * had cleared the next time they touched the recipe select, which is the
   * per-render behaviour that comment rules out.
   */
  const seededBake =
    catalogKey === MASK_MATERIAL_CATALOGS.resist
      ? seededHardBakeForEtch(
          params,
          stepType,
          offered.resist ?? [],
          materials,
        )
      : params;
  /* The etch recipe's 식각 대상 fills an empty 식각 대상 막. */
  const seededTarget =
    catalogKey === "etch_chemistry"
      ? seededTargetFilm(seededBake, offered[catalogKey] ?? [], listedIdOf(choice), targetMaterials)
      : seededBake;
  /* A substrate the lab lists fills the thickness through its lock, and any
     other one is a different piece whose thickness nobody has typed yet, so
     the last one's figure does not stay in the box. */
  const ownThickness =
    catalogKey === "substrate"
      ? withKey<unknown>(seededTarget, SUBSTRATE_THICKNESS_KEY, undefined)
      : seededTarget;
  /* 전용 레시피 linked to exactly one machine fills an empty 장비 box, and
     never replaces a machine already picked. */
  const group = machineGroupOfStep(stepType);
  const pickedId = listedIdOf(choice);
  const filled =
    step.equipmentId !== null || group === null || pickedId === undefined
      ? null
      : soleMachineForRecipe(group, machines, catalogKey, pickedId);
  return { materials, params: ownThickness, equipmentId: filled ?? step.equipmentId };
}

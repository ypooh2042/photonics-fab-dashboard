import { z, type ZodType } from "zod";
import type { DictKey, Lang } from "@/lib/i18n";
import { choiceSchema, readStoredChoice, typedChoice, type Choice } from "./choice";
import { FACT_SEPARATOR } from "./fact-run";
import { describe, labelled, offersParam, type ChoiceNamer, type RenderField } from "./flow-fields";
import { listedThicknessUm } from "./substrate-thickness";
import { nameListedChoice } from "./material-view";
import {
  SI_DIMENSIONS,
  SI_DIMENSION_KEY,
  SI_DIMENSION_VALUES,
  SI_FACTOR_KEY,
  SI_OFFSET_KEY,
  siConversionOf,
  siDimensionText,
  siFactorText,
} from "./units";
import {
  CATALOG_KEYS,
  DEHYDRATION_ANSWERS,
  DEHYDRATION_KEYS,
  DEPOSITION_METHODS,
  EXPOSURE_DOSE_KEY,
  HARD_BAKE_ANSWERS,
  HARD_BAKE_KEYS,
  HARD_MASK_KEY,
  LITHO_DEVELOP_KEY,
  MAX_LIST_ENTRIES,
  PEB_ANSWERS,
  PEB_KEYS,
  PHOTO_DOSE_KEY,
  PLANNED_STEP_PARAMS,
  RECIPE_STAGES_KEY,
  RESIST_CLASSES,
  RESIST_EXPOSURES,
  RESIST_EXPOSURE_KEYS,
  RESIST_TONES,
  RF_ASHING_ANSWERS,
  RF_ASHING_KEYS,
  cleaningStagesSchema,
  coatingStagesSchema,
  depositionStagesSchema,
  exposureOfStep,
  isHardMask,
  isProtectant,
  lithoRecipeCatalogOf,
  parseCatalogOptionId,
  polishStagesSchema,
  recipeCatalogOf,
  recipeChoiceCatalogOf,
  resistClassOf,
  resistExposuresOf,
  resistToneOf,
  stageChoicesOf,
  stageVariantKeyOf,
  stageVariantOf,
  stepTypeOfRecipe,
  storedCleaningStagesSchema,
  storedCoatingStagesSchema,
  storedDepositionStagesSchema,
  storedPolishStagesSchema,
  type CatalogDetails,
  type CatalogKey,
  type CatalogOptionId,
  type ResistExposure,
  type StepParams,
  type StepType,
} from "./step-registry";

/**
 * What an entry in each catalog carries besides its name.
 *
 * This is to a catalog entry what step-registry.ts is to a step: the structure
 * lives in code because a field with no schema is a value nothing can validate
 * and no form can draw, and the values live in rows because they change on a
 * lab timescale. 0017 says why they share one JSON column rather than taking a
 * column each.
 *
 * Four catalogs have fields and four do not, and the four are not an oversight.
 * A resist, a developer, a metal and a slurry are a name; a substrate is a
 * stack, an etch entry and a cleaning solution are each a recipe, and a film has
 * to be able to say whether its thickness is the designer's to type.
 *
 * Imports no database and no server module, so a client component can have it,
 * which is what lets the manager's form and the designer's page draw the same
 * fields from one table.
 */

/** The same shape a step's parameters come in, because these are the same controls. */
type DetailField = RenderField;

/**
 * Every field, per catalog, in the order the form asks for them.
 *
 * The order is the owner's. A substrate reads bottom-up the way the stack is
 * built, and an etch recipe leads with the three facts a designer picking one
 * is choosing between, with the four the tool is set to after them. The last of
 * those four is the gas list, which is where the one gas and the one flow were.
 *
 * 상부 필름 두께 is last because bottom-up is the order: each layer of the
 * stack names what it is made of and then how thick it is, and the top film is
 * the last layer there is.
 */
const FIELDS = {
  substrate: [
    { key: "subMaterial", label: "betaCatalogFieldSubMaterial", kind: "text" },
    { key: "subThicknessUm", label: "betaCatalogFieldSubThicknessUm", kind: "decimal" },
    { key: "lowerOxideThicknessUm", label: "betaCatalogFieldLowerOxideUm", kind: "decimal" },
    { key: "topMaterial", label: "betaCatalogFieldTopMaterial", kind: "text" },
    { key: "topThicknessNm", label: "betaCatalogFieldTopThicknessNm", kind: "decimal" },
  ],
  /**
   * The lab's standard cleaning sequences, each as its own list of stages.
   *
   * ONE FIELD, AND IT IS THE RECIPE. A recipe is a sequence and nothing else:
   * which bottle, mixed how, how hot, how long, with or without ultrasound, in
   * what order. etch_chemistry is the precedent for a recipe living in a
   * catalog entry's details_json, down to a structured list in the same column.
   *
   * ITS KEY IS THE CLEANING STEP'S OWN PARAMETER NAME and its schema is the
   * step's own schema, which is what makes picking a recipe one spread rather
   * than a mapping table. step-registry.ts's cleaningStagesSchema has two homes
   * and this is the second; RECIPE_STAGES_KEY is typed against the step so a
   * rename on either side fails tsc.
   */
  cleaning_recipe: [{ key: "stages", label: "betaFlowFieldCleaningStages", kind: "recipeStages" }],
  /**
   * A bottle's name and nothing else, and the empty list is the decision.
   *
   * 이제는 완전히 레시피를 분리를 했으니 굳이 세정 약품에 기본 온도, 기본 세정
   * 시간을 지정할 필요는 없어보임. 이거는 완전히 레시피 쪽에 위임하자. How hot
   * and how long is a fact about one stage of one sequence, which is where the
   * recipe says it; a figure on the bottle was a second place to say it and a
   * second thing to keep in step by hand.
   *
   * NO CATALOG COPIES ANYTHING ONTO A STEP NOW, which is the whole of what this
   * removal is. etch_chemistry's rfPowerW, icpPowerW and pressureMtorr were
   * spelled this way for this reason and unit E took those boxes off the etch
   * step. These two are that precedent's second half: the lab's rows already
   * carry the keys, so nothing migrates them away, and the stored reader below
   * drops them, which is what makes them unreadable rather than merely unused.
   */
  cleaning_chemistry: [],
  /**
   * The lab's standard coating sequences, and what the chip is put through
   * before the first coat.
   *
   * EVERY KEY IS THE COATING STEP'S OWN PARAMETER NAME and the stage list's
   * schema is the step's own schema, which is what makes picking a recipe one
   * spread. That was cleaning_recipe's shape for cleaning_recipe's reasons while
   * the sequence was the whole of the entry.
   *
   * THE EIGHT PRE-TREATMENT CONDITIONS ARE THE RECIPE'S AND NOT THE DESIGNER'S,
   * which is the owner's own sentence: 이 dehydration bake와 RF ashing 옵션은
   * 도포 레시피에 종속되는 파라미터. A bake and an ashing are conditions of the
   * procedure the manager publishes, and until they were here a coating step
   * asked each designer to invent them per chip. The etch's hard bake is the
   * contrast and sits one catalog away for it: 식각 레시피에 종속되는 값이 아님,
   * so no etch recipe publishes one and the step draws it above the recipe box.
   *
   * BEFORE THE SEQUENCE, BECAUSE THAT IS THE ORDER THE CHIP GOES THROUGH and
   * the order both forms draw. 도포 단계 위쪽, 도포 레시피 아래: the step's own
   * field table puts these eight in `aboveStages` and the stage card under
   * them, and the manager's form draws every box of this table before the stage
   * card whatever this order says, because `recipeStages` is drawn by the caller.
   * So a list with the sequence first would be the one order neither screen uses.
   *
   * EACH ANSWER IS PUBLISHED BESIDE ITS OWN FIGURES, which is `photo_recipe`'s
   * reason two entries down read forward rather than backward, and the pick is
   * what makes it load-bearing here as well: the step's gates withhold a figure
   * box until the step says 예, so a recipe publishing figures and no answer
   * seeds numbers into boxes the pane never draws, and one saying 아니오 shuts
   * them. `recipeSeedOf` below is the reader that walks this table into a step's
   * two bags, and it answers for all six recipe boxes rather than for the two
   * exposures alone; the stage list is the one key in this table it leaves
   * alone, because `recipeStagesForStep` copies that.
   *
   * ALL SIX FIGURE BOXES ARE DRAWN ON EVERY ENTRY INCLUDING ONE THAT SAYS 아니오,
   * and the write schema is what refuses that pair. That is `photo_recipe`'s own
   * answer, and `resist`'s hard bake is where the rule was written first: hiding
   * a box would need this table to branch on another field's value, which is a
   * mechanism no catalog has.
   *
   * NEITHER ANSWER CARRIES A `defaultsTo`, WHICH IS WHERE A RECIPE PARTS FROM A
   * STEP. The step's boxes each declare 아니오 as the answer silence stands for,
   * 기본은 "아니오", and `STORED_STEP_PARAMS` catches a silent row at it. A
   * published recipe has no such default on purpose: every coating recipe the
   * lab has already published carries neither key, and a default here would
   * turn all of them into recipes asserting that no chip is ever baked. Saying
   * nothing and saying 아니오 are two different things for a manager, and
   * `describeDetails` prints the second and omits the first.
   */
  coating_recipe: [
    {
      key: DEHYDRATION_KEYS.answer,
      label: "betaFlowFieldDehydrationBake",
      kind: "pick",
      picks: [
        { value: "yes", label: "betaFlowDehydrationYes" },
        { value: "no", label: "betaFlowDehydrationNo" },
      ],
    },
    { key: DEHYDRATION_KEYS.temperature, label: "betaFlowFieldDehydrationBakeC", kind: "decimal" },
    { key: DEHYDRATION_KEYS.duration, label: "betaFlowFieldDehydrationBakeS", kind: "integer" },
    {
      key: RF_ASHING_KEYS.answer,
      label: "betaFlowFieldRfAshing",
      kind: "pick",
      picks: [
        { value: "yes", label: "betaFlowRfAshingYes" },
        { value: "no", label: "betaFlowRfAshingNo" },
      ],
    },
    { key: RF_ASHING_KEYS.power, label: "betaFlowFieldRfAshingW", kind: "decimal" },
    { key: RF_ASHING_KEYS.oxygen, label: "betaFlowFieldRfAshingO2Sccm", kind: "decimal" },
    { key: RF_ASHING_KEYS.pressure, label: "betaFlowFieldRfAshingMtorr", kind: "decimal" },
    { key: RF_ASHING_KEYS.duration, label: "betaFlowFieldRfAshingS", kind: "integer" },
    { key: "stages", label: "betaFlowFieldCoatingStages", kind: "recipeStages" },
  ],
  /**
   * The lab's standard e-beam exposures, as the four conditions one is.
   *
   * 전자빔리소그래피 레시피에 포함될 항목: 레지스트/현상액/현상시간/노광도즈, in
   * the owner's own order, which is also the order the step's boxes are in: the
   * two vocabularies it names and then the figures about them.
   *
   * EVERY KEY IS THE EXPOSURE STEP'S OWN KEY, which is what makes picking a
   * recipe a spread rather than a mapping table and is this file's rule for a
   * published value. `LITHO_DEVELOP_KEY` and `EXPOSURE_DOSE_KEY` are held
   * against that step's schema by tsc, and the two choices are keyed by their
   * own catalog because a step's materials map is keyed that way.
   *
   * THE FIFTH AND SIXTH CATALOGS THAT PUT A VALUE ONTO A STEP, AND THEY ARE THE
   * LAYER `cleaning_chemistry` ABOVE DELEGATED TO. That entry lost its default
   * temperature and time, 이거는 완전히 레시피 쪽에 위임하자, because the figure
   * on the bottle was the same fact a cleaning RECIPE already says per stage.
   * The rule that came out of it is not "nothing copies": it is that a MATERIAL
   * does not and a RECIPE does, which is what the four recipes above have been
   * doing since they existed. 세정 레시피 fills a step's stages, 도포 레시피 fills
   * a coat's, and these two fill an exposure's resist, developer, develop time
   * and dose. `resist`'s hard bake one entry down is the same distinction read
   * from the material's side and says it in those words.
   *
   * THE DOSE IS THE ONE FIGURE THE PICK DOES NOT WRITE ONTO THE STEP. An e-beam
   * step holds doses rather than a dose, 전자빔리소그래피 스텝 하나에 도즈
   * 여러개 지정할 수 있고, and the owner's sentence about this field is 새로
   * 레이어를 추가할 때 디폴트로 설정되는 도즈값이 이 레시피에 속한 값으로 설정됨.
   * So it is what the NEXT dose a designer adds opens at, which
   * `lithoDoseDefaultOf` below is the whole of, and `EXPOSURE_DOSE_KEY`'s own
   * comment in step-registry.ts says why it is keyed one level deeper.
   */
  ebeam_recipe: [
    { key: "resist", label: "betaCatalogResistOnly", kind: "choice", catalog: "resist" },
    { key: "developer", label: "betaCatalogDeveloper", kind: "choice", catalog: "developer" },
    { key: LITHO_DEVELOP_KEY, label: "betaFlowFieldDevelopS", kind: "integer" },
    { key: EXPOSURE_DOSE_KEY, label: "betaFlowFieldDoseUcCm2", kind: "decimal" },
  ],
  /**
   * The lab's standard photolithography exposures, which is the e-beam recipe
   * above with the dose in the unit light is measured in and the bake a mask
   * aligner's resist is given.
   *
   * 포토리소그래피 레시피에 포함될 항목:
   * 레지스트/현상액/현상시간/노광량/PEB여부/PEB온도/PEB시간, in that order.
   *
   * THE THREE PEB KEYS ARE THE STEP'S OWN AND THE ANSWER IS ONE OF THEM, which
   * is `PEB_KEYS`' reason and the one thing about this entry worth reading
   * twice. PEB 여부를 먼저 선택하고, 예를 선택하면 온도와 시간을 설정할 수
   * 있도록: the step's gate withholds the two figures until the step says 함, so
   * a recipe that published the figures and not the answer would seed two
   * numbers into boxes the pane does not draw. Publishing all three means a
   * recipe that says 안 함 shuts those boxes on the step, which is the recipe
   * being obeyed rather than ignored.
   *
   * The two figure boxes are drawn on every entry including one that says 안 함,
   * and the write schema is what refuses that pair. That is `resist`'s own
   * answer for its hard bake and for its reason: hiding a box would need this
   * table to branch on another field's value, which is a mechanism no catalog
   * has.
   */
  photo_recipe: [
    { key: "resist", label: "betaCatalogResistOnly", kind: "choice", catalog: "resist" },
    { key: "developer", label: "betaCatalogDeveloper", kind: "choice", catalog: "developer" },
    { key: LITHO_DEVELOP_KEY, label: "betaFlowFieldDevelopS", kind: "integer" },
    { key: PHOTO_DOSE_KEY, label: "betaFlowFieldExposureMjCm2", kind: "decimal" },
    {
      key: PEB_KEYS.answer,
      label: "betaFlowFieldPeb",
      kind: "pick",
      picks: [
        { value: "yes", label: "betaFlowPebYes" },
        { value: "no", label: "betaFlowPebNo" },
      ],
    },
    { key: PEB_KEYS.temperature, label: "betaFlowFieldPebC", kind: "decimal" },
    { key: PEB_KEYS.duration, label: "betaFlowFieldPebS", kind: "integer" },
  ],
  /**
   * What this entry is, which way it develops, and what exposes it.
   *
   * THE FIRST CATALOG WHOSE FIELDS CHANGE WHAT A FORM DRAWS ELSEWHERE, which is
   * why they are here rather than being two more facts on a row. 레지스트와 기타
   * 보호제의 분리: a protectant has no target thickness, so a coating stage
   * naming one draws no target-thickness box, and a lithography step's resist
   * box does not offer one at all. step-registry.ts's resistClassOf is the one
   * reader of the first field and says what an unset class means.
   *
   * TWO PICKS AND THEN TWO TICKS, and the difference between the halves is the
   * whole of why this table has both kinds in it. Three states are real for the
   * class, which is what RESIST_CLASSES says, and the tone is a pair of named
   * answers with no default either way: an unticked box could not tell 포지티브
   * from nobody having said, and getting that wrong inverts the chip. The
   * exposures are not exclusive at all, 둘 다 속하는 경우도 있으니까, so each is
   * one claim about the entry and a tick is the control that says so.
   *
   * The tone's box is drawn on every entry including a protectant's, and the
   * write schema is what refuses the pair. Hiding it would need this table to
   * branch on another field's value, which is a mechanism no catalog has and
   * would buy a refusal the manager can already read. The two ticks are drawn
   * the same way and refused the same way, for the same reason: nothing exposes
   * a protectant.
   */
  resist: [
    {
      key: "coatClass",
      label: "betaCatalogFieldCoatClass",
      kind: "pick",
      picks: [
        { value: "resist", label: "betaCatalogCoatClassResist" },
        { value: "protectant", label: "betaCatalogCoatClassProtectant" },
      ],
    },
    {
      key: "tone",
      label: "betaCatalogFieldResistTone",
      kind: "pick",
      picks: [
        { value: "negative", label: "betaCatalogResistToneNegative" },
        { value: "positive", label: "betaCatalogResistTonePositive" },
      ],
    },
    /**
     * 전자빔 공정에 뜨도록 and 포토 공정에 뜨도록, one tick each, in the order
     * the owner names them.
     *
     * Their keys come from RESIST_EXPOSURE_KEYS rather than being written here,
     * so the box a manager ticks and `resistExposuresOf` cannot come apart.
     */
    { key: RESIST_EXPOSURE_KEYS.ebeam, label: "betaCatalogFieldEbeamResist", kind: "flag" },
    { key: RESIST_EXPOSURE_KEYS.photo, label: "betaCatalogFieldPhotoResist", kind: "flag" },
    /**
     * The hard bake this resist is given as standard, which is what an etch step
     * masked by it opens its two bake boxes with.
     *
     * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로
     * 뜨게 하면 좋겠는데 … 하드베이크여부/하드베이크온도/시간 을 디폴트
     * 표준조건을 설정할 수 있도록 하고싶어. Three boxes and the first is a pick,
     * which HARD_BAKE_ANSWERS says why.
     *
     * THE ONE MATERIAL THAT PUTS A VALUE ONTO A STEP, AND IT IS NOT A
     * REVERSAL OF THE FIRST ONE'S REMOVAL. `cleaning_chemistry` above lost its
     * default temperature and time, 이거는 완전히 레시피 쪽에 위임하자, because a
     * CLEANING RECIPE LAYER EXISTS and says how hot and how long each stage is:
     * the figure on the bottle was the same fact in a second place. A hard bake
     * is in no etch recipe at all. 식각 레시피에 종속되는 값이 아님, which is why
     * the step draws those boxes above the recipe box rather than under it, so
     * there is no recipe layer to delegate to and nothing this duplicates. What
     * knows the standard bake for a resist is the resist, so this is the only
     * place it can live.
     *
     * THE TWO EXPOSURE RECIPES ABOVE ARE THE OTHER SIDE OF THAT SAME LINE and
     * not a third reading of it. A material does not publish a figure some
     * recipe layer could say instead; a recipe does, because publishing
     * conditions is what a recipe is. This field is the one case where there is
     * no recipe layer to say it, which is the whole of the paragraph above.
     *
     * ITS TWO FIGURE KEYS ARE THE ETCH STEP'S OWN PARAMETER NAMES, which is what
     * makes the copy a spread rather than a mapping table. HARD_BAKE_KEYS holds
     * them against that step's schema, exactly as RECIPE_STAGES_KEY does for a
     * recipe's stages.
     *
     * The two figure boxes are drawn on every entry including one that says 안
     * 함, and the write schema is what refuses that pair. That is the tone's
     * answer and for the tone's reason: hiding a box would need this table to
     * branch on another field's value, which is a mechanism no catalog has.
     */
    {
      key: HARD_BAKE_KEYS.answer,
      label: "betaCatalogFieldHardBake",
      kind: "pick",
      picks: [
        { value: "yes", label: "betaCatalogHardBakeYes" },
        { value: "no", label: "betaCatalogHardBakeNo" },
      ],
    },
    { key: HARD_BAKE_KEYS.temperature, label: "betaFlowFieldHardBakeC", kind: "decimal" },
    { key: HARD_BAKE_KEYS.duration, label: "betaFlowFieldHardBakeS", kind: "integer" },
  ],
  developer: [],
  etch_chemistry: [
    { key: "etches", label: "betaCatalogFieldEtches", kind: "text" },
    /**
     * Selectivity, per resist, which is where the owner's correction landed:
     * 선택비가 레지스트별로 다름. 선택비 설정을 레지스트별로 하도록 해야함.
     *
     * In the place the scalar held, because the order of this table is the
     * owner's and selectivity is still one of the three facts a designer
     * picking a recipe is choosing between. It is a list rather than a value
     * now, so FieldBoxes leaves it to its caller the way it leaves the gases.
     */
    { key: "selectivities", label: "betaCatalogFieldSelectivities", kind: "resistSelectivities" },
    { key: "etchRateNmPerMin", label: "betaCatalogFieldEtchRate", kind: "decimal" },
    { key: "rfPowerW", label: "betaCatalogFieldRfPowerW", kind: "decimal" },
    { key: "icpPowerW", label: "betaCatalogFieldIcpPowerW", kind: "decimal" },
    { key: "pressureMtorr", label: "betaCatalogFieldPressureMtorr", kind: "decimal" },
    { key: "gases", label: "betaCatalogFieldEtchGases", kind: "gasFlows" },
  ],
  /**
   * Whether the designer types this film's thickness, and whether it is one of
   * the films that can mask an etch.
   *
   * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거
   * 설정하고. The second field is the designation, and `isHardMask` in
   * step-registry.ts is its one reader and says why it is a tick while a
   * resist's class and its bake are picks.
   *
   * THE SECOND CATALOG WHOSE FIELDS CHANGE WHAT A FORM DRAWS ELSEWHERE, which
   * `resist` above was the first of, and this one changes which options a box
   * offers rather than which boxes there are: an etch step's hard mask box is
   * narrowed to the ticked films, which `hardMasksForStep` below is the whole
   * of. The fixed thickness beside it already shapes the CVD step's own box.
   */
  film: [
    {
      key: "fixedThicknessNm",
      label: "betaCatalogFieldFixedThicknessNm",
      kind: "decimal",
      // D332. This sentence stood under the whole block and is about this box
      // alone: it says what writing a figure here does and what leaving it empty
      // does, and says nothing about the hard-mask flag below. On the field it
      // is pointed at by this box's own `aria-describedby`.
      hint: "betaCatalogFieldFixedThicknessHint",
    },
    { key: HARD_MASK_KEY, label: "betaCatalogFieldHardMask", kind: "flag" },
  ],
  /**
   * The lab's standard depositions, each as its sequence of metals, and the one
   * recipe kind that carries a fact of its own beside them.
   *
   * 증착 레시피 단에서 증착 방식을 지정해야 함. 전자빔 증착/스퍼터 중 고르게 함.
   * 1개 증착 레시피는 1개 증착 방식만 대응됨. The method leads because it is
   * what the stages under it are read against: an evaporation's stage takes a
   * rate and a sputter's takes five other figures, so a manager who picks the
   * method last has been typing into boxes that were about to change.
   *
   * BOTH KEYS ARE THE DEPOSITION STEP'S OWN PARAMETER NAMES and the stages'
   * schema is the step's own schema, which is what makes picking a recipe one
   * spread rather than a mapping table. That holds for the method as well as
   * for the stages, which is what lets one reader answer `stageVariantOf` for a
   * recipe and for a step.
   *
   * A PICK AND NOT A TICK, which is the line RESIST_CLASSES draws: three states
   * are real, and a tick could not tell 스퍼터 from nobody having said.
   */
  deposition_recipe: [
    {
      key: "method",
      label: "betaFlowFieldDepositionMethod",
      kind: "pick",
      picks: [
        { value: "ebeam", label: "betaFlowDepositionEvaporation" },
        { value: "sputter", label: "betaFlowDepositionSputter" },
      ],
    },
    { key: "stages", label: "betaFlowFieldDepositionStages", kind: "recipeStages" },
  ],
  metal: [],
  /**
   * The lab's standard polishes, one field and it is the recipe, which is
   * cleaning_recipe's shape for cleaning_recipe's reasons.
   *
   * ITS KEY IS THE CMP STEP'S OWN PARAMETER NAME and its schema is the step's
   * own schema, which is what makes picking a recipe one spread rather than a
   * mapping table. It carries no fact of its own beside the stages: the
   * deposition recipe is the only one of the four that does, because 증착 방식
   * decides which boxes a stage draws and a polish asks the same three figures
   * of every combination.
   */
  polish_recipe: [{ key: "stages", label: "betaFlowFieldPolishStages", kind: "recipeStages" }],
  slurry: [],
  /**
   * Nothing, and the empty list is the decision rather than an omission.
   *
   * 패드는 거칠기 기준으로 분류됨. (ex: 10um pad, 100um pad 등). The pad's
   * grain is in its NAME and must not also be a field here, because then the
   * row would carry the same figure twice and a manager would have to keep
   * `10um pad` and `10` in step by hand. The lab orders pads by that name and
   * an operator says it out loud, so the name is the classification.
   */
  polish_pad: [],
  /**
   * What this unit is a unit of, and the two numbers of the affine map to SI.
   *
   * 각 단위별 SI 단위계 변환식을 관리함, and then 예를 들어서 W라고 하면
   * kg*m^2/s^3 이잖음. THE DIMENSION LEADS, which is a change from the factor
   * leading and the reason is the order the questions are asked in: what this is
   * a unit of is answered before how many SI units one of them is, and a figure
   * whose quantity is unknown has nothing for the second number to be a factor
   * of. It is also the one box on the row a manager cannot get wrong, because it
   * is picked out of a closed list where the other two are typed; the live `W`
   * row's offset of 1 is what that distinction cost once already.
   *
   * NEITHER LABEL ENDS IN A PARENTHESIS, which is load-bearing rather than
   * stylistic, and that now holds for three captions rather than two.
   * `labelled` reads a trailing bracket as a unit and moves it behind the
   * figure, so a caption like `SI 변환 계수 (배)` would print as
   * `SI 변환 계수 1000 배`; flow-fields.test.ts sweeps every label that can reach
   * it against the list of units this surface writes. A conversion factor is a
   * ratio of two units and so has no unit of its own, which is also the honest
   * reason there is nothing to put in a bracket, and a dimension is not a figure
   * at all.
   *
   * NOR DOES ANY OF THE FIFTEEN ANSWERS, which the sweep would not have caught
   * either way and is a measurement rather than a rule. `labelsReachingLabelled`
   * in flow-fields.test.ts reads `field.label` and never `field.picks[].label`,
   * which is `labelled`'s own documented rule that a pick is left exactly as it
   * is, so the answers were free to carry their exponents. What stopped them is
   * the box: a pick is `code`-wide, and driven at 1440 the widest bracketed
   * option overran the select by 25px in Korean and 70px in English. The
   * exponents live in the note under these boxes instead. units.ts holds the
   * figures.
   *
   * ON THE RECORD THEY DO CARRY, through `longForm`, which the select ignores
   * and the row prints. A row reading `SI 차원 전력` alone asks its reader to
   * trust that they and this file agree about what 전력 means, and the owner
   * named the exponents as the thing he wanted to see. Same measurement, other
   * surface: a record line has no `code` ceiling to overrun.
   */
  unit: [
    {
      key: SI_DIMENSION_KEY,
      label: "betaCatalogFieldSiDimension",
      kind: "pick",
      picks: SI_DIMENSIONS.map((dimension) => ({
        value: dimension.canonical,
        label: dimension.label,
        // Derived rather than written a second time per quantity, so the
        // exponents exist in one place and it is the stored string.
        longForm: siDimensionText(dimension.canonical) ?? undefined,
      })),
    },
    { key: SI_FACTOR_KEY, label: "betaCatalogFieldSiFactor", kind: "decimal" },
    { key: SI_OFFSET_KEY, label: "betaCatalogFieldSiOffset", kind: "decimal" },
  ],
} as const satisfies Readonly<Record<CatalogKey, readonly DetailField[]>>;

export const CATALOG_DETAIL_FIELDS: Readonly<Record<CatalogKey, readonly RenderField[]>> = FIELDS;

export function detailFieldsOf(catalogKey: CatalogKey): readonly RenderField[] {
  return FIELDS[catalogKey];
}

/**
 * The one sentence under a catalog's own boxes, or null for the twelve that need
 * none.
 *
 * A TABLE BECAUSE THERE ARE TWO AND THE FORM IS DRAWN TWICE. The admin page
 * renders these boxes once for a new entry and once behind the pen, so a
 * `catalogKey === "film"` ternary at each site was the same fact in two places
 * and a second entry would have made it four. A unit is what asked for the
 * second: SI = 계수 × 값 + 오프셋 is arithmetic a manager has to be told rather
 * than guess from two captions, and getting the factor's direction backwards is
 * silent.
 *
 * Partial rather than total, which is the opposite of `CATALOG_ROLES`'s shape
 * and right for the opposite reason. A role is a question every catalog has to
 * answer; a sentence under the boxes is one most catalogs have nothing to say
 * in, and a total record would be twelve `null`s saying so.
 */
const FIELD_HINTS: Readonly<Partial<Record<CatalogKey, DictKey>>> = {
  unit: "betaCatalogSiConversionHint",
};

/**
 * The sentence under a catalog's own boxes, for a catalog whose sentence is
 * about the BLOCK and not about one box.
 *
 * D332 ASKED WHICH BOX THESE DESCRIBE AND THE ANSWER SPLIT. The row read both
 * entries as block-level prose standing unpointed. One of them was not.
 * `film`'s sentence, 값을 적으면 화학기상증착 단계에서 두께가 이 값으로
 * 고정됩니다, is about `fixedThicknessNm` and says nothing about the hard-mask
 * flag beside it, so it moved onto that field as a `hint` and is now pointed at
 * by that box's own `aria-describedby` through `FieldBoxes`. It was never a
 * block sentence; it was a field's sentence in the wrong place.
 *
 * `unit`'s STAYS UNPOINTED AND THAT IS THE RIGHT ANSWER FOR IT. It covers all
 * three of that catalog's boxes and then keeps going: the SI exponent model, two
 * worked conversions, which units need an offset, and what sccm's dimension does
 * not record. Four hundred characters. A control's accessible description is
 * read out on every focus, so pointing any box at this would be D234's measured
 * defect at ten times the size, and pointing all three at it would be that three
 * times over. Reference prose in document order is what it is, and a reader
 * reaching it after the boxes reaches it once.
 *
 * So the table is now one entry rather than two, and the kept one is the kind
 * the name describes.
 */
export function detailsHintOf(catalogKey: CatalogKey): DictKey | null {
  return FIELD_HINTS[catalogKey] ?? null;
}

/**
 * One gas of an etch recipe, and how much of it flows.
 *
 * An empty name is a row the manager has added and not yet typed into, which is
 * the one state the write schema refuses: a gas with no name is not a gas. It
 * is the empty string rather than an absent key so there is one spelling of
 * "nobody has typed this" for the form and the reader to agree on.
 */
export interface GasFlow {
  readonly gas: string;
  readonly flowSccm?: number;
}

/**
 * A stored or half-typed value read as gases.
 *
 * The column guarantees only that details_json is an object, so this checks the
 * shape rather than trusting it, exactly as layersOf and stagesOf do for the
 * two lists a step carries. A row this cannot read reads as no gases rather
 * than as a throw, which is the rule every stored reader on this surface keeps.
 */
export function gasFlowsOf(value: unknown): readonly GasFlow[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const held = (entry ?? {}) as { gas?: unknown; flowSccm?: unknown };
    return {
      gas: typeof held.gas === "string" ? held.gas : "",
      flowSccm: typeof held.flowSccm === "number" ? held.flowSccm : undefined,
    };
  });
}

/**
 * Whether a row names no gas. The server refuses such a recipe and can only
 * answer that the values are wrong, so this is read in the browser to say which
 * thing is missing. It is a convenience and not the check.
 */
export function gasFlowsIncomplete(gases: readonly GasFlow[]): boolean {
  return gases.some((entry) => entry.gas.trim() === "");
}

/**
 * One resist's selectivity in one etch recipe.
 *
 * 선택비가 레지스트별로 다름. A plasma does not etch a film and its mask at one
 * ratio: the ratio is a fact about the pair, so the resist is half of the
 * entry rather than context around a number the recipe carried alone.
 *
 * NOT EVERY RESIST GETS A ROW, which is the owner's explicit scope: 모든
 * 레지스트에 대한 정보를 적도록 하진 말고, +버튼 눌러서 레지스트 추가해서 선택비
 * 정보를 입력하게. An absent resist is therefore a reachable, ordinary state
 * rather than a gap, and it is the state the etch step has to put a sentence on
 * rather than guess through.
 *
 * `ratio` is optional for the reason `flowSccm` is: the manager adds the resist
 * when they know the pair matters and types the figure when the lab has
 * measured it, which is what the whole of this table being partial is for.
 *
 * The resist is a Choice rather than an id, because that is how every box on
 * this surface is answered and 기타(직접입력) is on every box that picks a
 * material, this one included. lib/beta/choice.ts says why that is a union, and
 * `offersTypedChoice` says which boxes are not that question.
 *
 * THE MEMBER IS STILL CALLED `resist` AND THE BOX IS NOT. 하드마스크 물질도 따로
 * 공정항목 관리에 넣어주면 좋을듯 … 식각 레시피에서 선택비도 설정할 수 있도록
 * widened what may answer it, so the form now offers `maskMaterialsOf` and calls
 * the box 마스크 물질. The member keeps its name because it is the key on disk,
 * and the rows carrying it are the lab's own measured figures: renaming it would
 * be a migration over real measurements to change a word no screen prints.
 * `selectivityFor` takes a mask and reads this member, which is the one place
 * the two names meet, and it says so there.
 */
export interface ResistSelectivity {
  readonly resist: Choice;
  readonly ratio?: number;
}

/**
 * A stored or half-typed value read as per-resist selectivities.
 *
 * Same contract as gasFlowsOf, including the part that matters most: a row this
 * cannot read reads as nothing rather than as a throw.
 *
 * AN UNREADABLE RESIST BECOMES A BLANK TYPED ANSWER rather than being dropped,
 * which is gasFlowsOf's answer to a gas with no name and not
 * metal_deposition.layers' answer to a layer with no metal. The difference is
 * which side the form is on. The pen renders this reader's output on every
 * keystroke, so a row the + has just added and nobody has picked a resist for
 * has to survive the round trip or the control cannot be used at all. A blank
 * typed answer is exactly the state hasBlankTypedChoice exists to name: a form
 * may hold it and a row may not, choiceSchema refuses it, and
 * selectivityProblemOf below is what says so before the save is sent.
 */
export function resistSelectivitiesOf(value: unknown): readonly ResistSelectivity[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const held = (entry ?? {}) as { resist?: unknown; ratio?: unknown };
    const resist = readStoredChoice(held.resist) ?? typedChoice("");
    const ratio = held.ratio;
    return { resist, ...(typeof ratio === "number" ? { ratio } : {}) };
  });
}

/**
 * A stored gas list as one line, or the empty string for a recipe that names
 * none.
 *
 * ITS UNIT IS ON THE LINE AND NOT IN ITS LABEL, which describeDetails' own
 * comment explains and which is why this is one function rather than two
 * formatters. The etch step reads the same list back as a condition the recipe
 * fixes, and a second copy of this is how the manager's listing and the
 * designer's pane would come to spell one recipe's gases two ways.
 *
 * The empty string rather than null, because the one thing it must never be is a
 * label with nothing after it, and both callers test for exactly that.
 */
export function gasFlowsLine(value: unknown, t: (key: DictKey) => string): string {
  const gases = gasFlowsOf(value);
  if (gases.length === 0) return "";
  const written = gases
    .map((entry) => (entry.flowSccm === undefined ? entry.gas : `${entry.gas} ${entry.flowSccm}`))
    .join(" + ");
  const unit = gases.some((entry) => entry.flowSccm !== undefined) ? ` ${t("betaCatalogSccm")}` : "";
  return `${written}${unit}`;
}

/**
 * What is wrong with a selectivity list, as the one answer the browser can give
 * before the server sees it.
 *
 * Two problems rather than one boolean, because they need different sentences:
 * an unnamed row is a row nobody finished, and a resist named twice is two
 * answers to one question. gasFlowsIncomplete is the single-problem shape and
 * this is the same job where the list has two ways to be wrong.
 *
 * REPEATS ARE REFUSED FOR THE REASON spinCurveSchema REFUSES A REPEATED RPM:
 * selectivity is a function of the resist, and two answers for one input is not
 * a function. The etch step's mask check would otherwise read whichever row
 * came first and tell a designer their chip survives on a figure the manager
 * had replaced.
 */
export type SelectivityProblem = "unnamed" | "repeated";

export function selectivityProblemOf(
  entries: readonly ResistSelectivity[],
): SelectivityProblem | null {
  if (entries.some((entry) => entry.resist.kind === "typed" && entry.resist.text.trim() === "")) {
    return "unnamed";
  }
  const named = entries.map((entry) =>
    entry.resist.kind === "listed"
      ? `listed:${entry.resist.optionId}`
      : `typed:${entry.resist.text.trim().toLowerCase()}`,
  );
  return new Set(named).size === named.length ? null : "repeated";
}

// 80 to match the box the shared control renders, so a value that types in is
// a value that saves. A cap below it refuses with the generic invalid-input
// message after the manager has already typed past it.
const material = z.string().trim().min(1).max(80);

/**
 * The write guard, one schema per catalog.
 *
 * Every field is optional for the reason PlannedParams is partial: the manager
 * puts the name on the list and fills the numbers in as the lab measures them,
 * which the pen beside each entry is what makes possible. A page that demanded
 * the complete recipe before the name could exist would be a form rather than a
 * list. Unknown keys are still refused, so a field this table does not name
 * cannot be written through either route.
 *
 * The bounds are generous on purpose, the way step-registry.ts says a step's
 * are: they exist to catch a mistyped order of magnitude, not to encode this
 * lab's recipes, which are the manager's business.
 */
const WRITE = {
  substrate: z
    .strictObject({
      subMaterial: material,
      subThicknessUm: z.number().positive().max(100_000),
      // 1 mm of oxide, which is the same physical cap the 1_000_000 nm bound
      // meant before 0021 restated it in microns. A buried oxide is 1 to 10 µm,
      // so this still refuses only an order of magnitude somebody mistyped.
      lowerOxideThicknessUm: z.number().nonnegative().max(1_000),
      topMaterial: material,
      // positive, the way subThicknessUm is. A 0 nm top film is a substrate
      // with no film on it, which an empty box already says, so zero would be
      // a second spelling of nothing.
      topThicknessNm: z.number().positive().max(1_000_000),
    })
    .partial(),
  /**
   * The published sequence, under the same schema the step stores.
   *
   * `cleaningStagesSchema` ITSELF AND NOT A COPY OF IT, which is what makes a
   * pick a spread. A second declaration that happened to agree would still be a
   * second declaration, and these stages are written onto a step the moment a
   * designer picks the recipe: a default this accepted and the step refused
   * would seed boxes whose save answers a generic refusal with nothing on
   * screen to say which figure is the problem. Sharing the object makes that
   * unrepresentable rather than tested.
   */
  cleaning_recipe: z.strictObject({ stages: cleaningStagesSchema }).partial(),
  /** A name and nothing else, which is `developer`'s shape and now a bottle's. */
  cleaning_chemistry: z.strictObject({}),
  /**
   * The published sequence and the eight conditions the chip meets before it,
   * under the same bounds the coating step holds its own boxes to.
   *
   * `coatingStagesSchema` ITSELF AND NOT A COPY OF IT, which cleaning_recipe
   * above explains: these stages are written onto a step the moment a designer
   * picks the recipe, so sharing the object makes a default the recipe accepts
   * and the step refuses unrepresentable rather than tested.
   *
   * The eight are literals rather than references, because the step's schema is
   * a `strictObject` whose members are not reachable as parts, which is
   * `ebeam_recipe`'s own note below. catalog-details.test.ts holds every one of
   * them against the step's own bound, so the two cannot drift silently.
   *
   * 아니오 CARRIES NO FIGURES, refused here rather than ignored on read, which is
   * `photo_recipe`'s rule below, written first on `resist`'s hard bake: an entry
   * saying the operation does not happen and carrying 180 °C is two answers to
   * one question, and the row would read back asserting both. A figure with no
   * answer beside it is accepted, because the manager writes the name down and
   * fills the numbers in as the lab measures them, which is what every entry in
   * this table is partial for.
   *
   * TWO REFINEMENTS AND NOT ONE, because the two questions are not answers to
   * each other: a procedure may bake and not ash, ash and not bake, both or
   * neither, which is the same independence that makes `GATED_BY` hold a list of
   * gates for this step rather than one. A single refinement over both would
   * refuse a pair no process forbids.
   */
  coating_recipe: z
    .strictObject({
      stages: coatingStagesSchema,
      [DEHYDRATION_KEYS.answer]: z.enum(DEHYDRATION_ANSWERS),
      [DEHYDRATION_KEYS.temperature]: z.number().min(20).max(400),
      [DEHYDRATION_KEYS.duration]: z.number().int().positive().max(3_600),
      [RF_ASHING_KEYS.answer]: z.enum(RF_ASHING_ANSWERS),
      [RF_ASHING_KEYS.power]: z.number().positive().max(1_000),
      [RF_ASHING_KEYS.oxygen]: z.number().positive().max(1_000),
      [RF_ASHING_KEYS.pressure]: z.number().positive().max(10_000),
      [RF_ASHING_KEYS.duration]: z.number().int().positive().max(3_600),
    })
    .partial()
    .refine(
      (details) =>
        details[DEHYDRATION_KEYS.answer] !== "no" ||
        (details[DEHYDRATION_KEYS.temperature] === undefined &&
          details[DEHYDRATION_KEYS.duration] === undefined),
      { error: "a recipe whose chip is not dehydration baked has no bake figures" },
    )
    .refine(
      (details) =>
        details[RF_ASHING_KEYS.answer] !== "no" ||
        (details[RF_ASHING_KEYS.power] === undefined &&
          details[RF_ASHING_KEYS.oxygen] === undefined &&
          details[RF_ASHING_KEYS.pressure] === undefined &&
          details[RF_ASHING_KEYS.duration] === undefined),
      { error: "a recipe whose chip is not RF ashed has no ashing figures" },
    ),
  /**
   * The four conditions an e-beam exposure recipe publishes, under the EXPOSURE
   * STEP'S OWN BOUNDS and not under bounds of their own.
   *
   * Sharing them is what makes a default the recipe accepts and the step refuses
   * unrepresentable rather than tested, which is `cleaning_recipe` above sharing
   * `cleaningStagesSchema` with the step that stores it and `resist`'s hard bake
   * sharing the etch's. A figure this took and the exposure rejected would seed a
   * box whose every save answers a generic refusal with nothing on screen saying
   * which number is the problem.
   *
   * Literals rather than references, because the step's schema is a
   * `strictObject` whose members are not reachable as parts, and the dose's
   * lives one level deeper still inside the group schema. catalog-details.test.ts
   * holds every one of them against the step's own, so the two cannot drift
   * silently.
   *
   * A CHOICE IS CHECKED AGAINST NOTHING BUT ITS SHAPE, AND THAT IS THE STATE
   * EVERY RECIPE ON THIS SURFACE IS ALREADY IN. `choiceSchema` proves a positive
   * integer and nothing about whether it names a row, which is exactly what a
   * cleaning recipe's stage solution and an etch recipe's selectivity resist get
   * through this same door; `readStackedChoices` in step-catalog.ts closed the
   * hole for a STEP's stages and says so, and nothing validates a catalog
   * entry's own details against the rows. The form offers only the live
   * narrowed list, so reaching it means posting by hand, and the cost is bounded
   * by what the designer's pane does with such an answer: `readStepMaterials`
   * refuses a seeded id that names no live row of that catalog, so the step
   * cannot store it. Closing it for the manager's door is its own unit.
   */
  ebeam_recipe: z
    .strictObject({
      resist: choiceSchema,
      developer: choiceSchema,
      [LITHO_DEVELOP_KEY]: z.number().int().positive().max(3_600),
      [EXPOSURE_DOSE_KEY]: z.number().positive().max(10_000),
    })
    .partial(),
  /**
   * The photolithography recipe's seven, under the photolitho step's own bounds
   * for `ebeam_recipe`'s reason one entry up.
   *
   * 안 함 CARRIES NO FIGURES, refused here rather than ignored on read, which is
   * `resist`'s hard bake rule word for word: an entry that says the bake does
   * not happen and carries 110 °C is two answers to one question, and the step
   * would read the first one and shut the boxes over the second. A figure with
   * no answer beside it is accepted, because the manager writes the name down
   * and fills the numbers in as the lab measures them, which is what every entry
   * in this table is partial for.
   */
  photo_recipe: z
    .strictObject({
      resist: choiceSchema,
      developer: choiceSchema,
      [LITHO_DEVELOP_KEY]: z.number().int().positive().max(3_600),
      [PHOTO_DOSE_KEY]: z.number().positive().max(100_000),
      [PEB_KEYS.answer]: z.enum(PEB_ANSWERS),
      [PEB_KEYS.temperature]: z.number().min(20).max(400),
      [PEB_KEYS.duration]: z.number().int().positive().max(3_600),
    })
    .partial()
    .refine(
      (details) =>
        details[PEB_KEYS.answer] !== "no" ||
        (details[PEB_KEYS.temperature] === undefined && details[PEB_KEYS.duration] === undefined),
      { error: "a recipe whose resist is not post-exposure baked has no bake figures" },
    ),
  /**
   * What this entry is, and the answers a protectant cannot give.
   *
   * A PROTECTANT MAY NOT CARRY A TONE, refused here rather than ignored on
   * read. Negative and positive are about what develops, and 실제 패턴이
   * 현상되지 않으므로: nothing develops in an adhesion prime, so a tone on one is
   * not a fact anybody measured. Refusing it is the only way the pair stays
   * unrepresentable, because a row that held both would read back as a
   * protectant whose box says 포지티브.
   *
   * A PROTECTANT IS NOT EXPOSED BY EITHER, refused for that same reason one
   * step along. 전자빔 레지스트 and 포토레지스트 are answers about what writes a
   * pattern into the entry, and nothing writes one into an adhesion prime: both
   * lithography steps' boxes already leave every protectant out, so a tick on
   * one would be a claim no screen could act on and a row reading back as a
   * protectant whose box says 전자빔.
   *
   * A resist with no class and either answer is accepted, because an unset class
   * reads as a resist, which resistClassOf says why.
   *
   * EACH TICK IS TRUE OR ABSENT AND NEVER FALSE, which is the rule FieldBoxes
   * states for every checkbox on this surface: a tick records a claim, so
   * absence is the whole of "no" and a stored `false` would be a second
   * spelling of it. Refusing it here is what keeps the second spelling off the
   * row rather than merely unwritten by the form.
   */
  resist: z
    .strictObject({
      coatClass: z.enum(RESIST_CLASSES),
      tone: z.enum(RESIST_TONES),
      [RESIST_EXPOSURE_KEYS.ebeam]: z.literal(true),
      [RESIST_EXPOSURE_KEYS.photo]: z.literal(true),
      [HARD_BAKE_KEYS.answer]: z.enum(HARD_BAKE_ANSWERS),
      /**
       * The standard bake's two figures, under the ETCH STEP'S OWN BOUNDS and
       * not under bounds of their own.
       *
       * Sharing them is what makes a default the resist accepts and the step
       * refuses unrepresentable rather than tested, which is the reason
       * `cleaningStagesSchema` is shared by the recipe that publishes stages and
       * the step that stores them. A figure this took and the etch rejected
       * would seed a box whose every save answers a generic refusal with nothing
       * on screen saying which number is the problem.
       *
       * A literal rather than a reference, because the step's schema is a
       * `strictObject` whose members are not reachable as parts. The bound is
       * one line each and step-registry.test.ts holds the pair against the
       * step's own, so the two cannot drift silently.
       */
      [HARD_BAKE_KEYS.temperature]: z.number().min(20).max(400),
      [HARD_BAKE_KEYS.duration]: z.number().int().positive().max(86_400),
    })
    .partial()
    /**
     * 안 함 CARRIES NO FIGURES, refused here rather than ignored on read, which
     * is the tone's rule one field along. ZEP520A는 하드베이크를 안하고: an entry
     * that says it is not baked and carries 150 °C is two answers to one
     * question, and the etch step would read the second one. A figure with no
     * answer beside it is accepted, because the manager writes the name down and
     * fills the numbers in as the lab measures them, which is what every entry
     * in this table is partial for.
     */
    .refine(
      (details) =>
        details[HARD_BAKE_KEYS.answer] !== "no" ||
        (details[HARD_BAKE_KEYS.temperature] === undefined &&
          details[HARD_BAKE_KEYS.duration] === undefined),
      { error: "a resist that is not hard baked has no bake figures" },
    )
    .refine((details) => details.coatClass !== "protectant" || details.tone === undefined, {
      error: "a protectant has no tone",
    })
    .refine(
      (details) =>
        details.coatClass !== "protectant" ||
        RESIST_EXPOSURES.every((exposure) => details[RESIST_EXPOSURE_KEYS[exposure]] !== true),
      { error: "a protectant is exposed by nothing" },
    ),
  developer: z.strictObject({}),
  etch_chemistry: z
    .strictObject({
      etches: material,
      /**
       * The selectivity against each resist the manager has measured one for.
       *
       * The bound is the scalar's own, because it is the same quantity. This
       * lab's one measured figure is below 1, which is a resist going faster
       * than the film it masks, so nothing here may hold the ratio to 1 or
       * above: a bound that did would refuse the only real recipe the lab has.
       *
       * The resist half is required and the ratio is not, for the reason a gas
       * is required and its flow is not. Zero entries is legal and is a recipe
       * nobody has measured a mask against, which is the state that makes the
       * etch step's 선택비 정보가 없습니다 sentence reachable.
       *
       * The repeat refusal is spinCurveSchema's, for its reason: selectivity is
       * a function of the resist. It compares a listed answer by id and a typed
       * one by its folded text, which is what listedLikeTyped already treats as
       * the same name.
       */
      selectivities: z
        .array(
          z.strictObject({
            resist: choiceSchema,
            ratio: z.number().positive().max(10_000).optional(),
          }),
        )
        .max(MAX_LIST_ENTRIES)
        .refine((entries) => selectivityProblemOf(entries) === null, {
          error: "each resist may appear once",
        }),
      etchRateNmPerMin: z.number().positive().max(1_000_000),
      rfPowerW: z.number().nonnegative().max(5_000),
      icpPowerW: z.number().nonnegative().max(5_000),
      pressureMtorr: z.number().positive().max(10_000),
      /**
       * The gases of the recipe, each with its own flow.
       *
       * A gas with no name is not a gas, so that half is required; a flow
       * nobody has measured yet is the ordinary half-filled entry this whole
       * table is partial for. Eight is the cap every list on this surface
       * takes, to catch a paste gone wrong rather than to hold the lab to a
       * recipe. Zero entries is legal and is a recipe nobody has typed the
       * gases of; one is the single-gas etch the two boxes used to be.
       */
      gases: z
        .array(
          z.strictObject({
            gas: material,
            flowSccm: z.number().nonnegative().max(10_000).optional(),
          }),
        )
        .max(MAX_LIST_ENTRIES),
    })
    .partial(),
  /**
   * The fixed thickness, and the hard mask designation.
   *
   * THE TICK IS TRUE OR ABSENT AND NEVER FALSE, which is the rule every checkbox
   * on this surface keeps and which `resist`'s two exposure ticks state in full:
   * a tick records a claim, so absence is the whole of "no" and a stored `false`
   * would be a second spelling of it.
   */
  film: z
    .strictObject({
      fixedThicknessNm: z.number().positive().max(1_000_000),
      [HARD_MASK_KEY]: z.literal(true),
    })
    .partial(),
  /**
   * The method, and the published sequence under the same schema the step
   * stores.
   *
   * `depositionStagesSchema` ITSELF AND NOT A COPY OF IT, which cleaning_recipe
   * above explains: these stages are written onto a step the moment a designer
   * picks the recipe, so sharing the object makes a default the recipe accepts
   * and the step refuses unrepresentable rather than tested. The method travels
   * with them for the same reason, under the same key the step records it
   * under.
   *
   * A recipe with stages and no method is accepted, because a manager publishes
   * the sequence and fills the facts in as the lab writes them down, which is
   * what every entry in this table is partial for. The card then draws no
   * figure box and says so.
   */
  deposition_recipe: z
    .strictObject({ method: z.enum(DEPOSITION_METHODS), stages: depositionStagesSchema })
    .partial(),
  metal: z.strictObject({}),
  /**
   * The published sequence under the same schema the step stores.
   *
   * `polishStagesSchema` ITSELF AND NOT A COPY OF IT, which cleaning_recipe
   * above explains: these stages are written onto a step the moment a designer
   * picks the recipe, so sharing the object makes a default the recipe accepts
   * and the step refuses unrepresentable rather than tested.
   *
   * A stage of it names BOTH a slurry and a pad, because that schema demands
   * both, and the manager publishing one gets the same held form the designer
   * does until the pair is complete. That is the one way this recipe is stricter
   * than the other three and polishStageSchema is where the reason is written
   * down: 1가지 슬러리/패드 조합 is a pair, and half a pair identifies no stage.
   */
  polish_recipe: z.strictObject({ stages: polishStagesSchema }).partial(),
  slurry: z.strictObject({}),
  // A name and nothing else, which is the pad's whole classification: 패드는
  // 거칠기 기준으로 분류됨. (ex: 10um pad, 100um pad 등).
  polish_pad: z.strictObject({}),
  /**
   * Which quantity this unit measures, and the arithmetic that takes a figure in
   * it to SI.
   *
   * THE DIMENSION IS AN ENUM AND NOT A STRING, which is the choice
   * `deposition_recipe.method` above makes and for its reason: a manager can only
   * ever send a value the select offered, so anything else is a request this
   * surface did not draw. It is also the whole answer to the three spellings one
   * dimension would otherwise have. `kg·m²/s³`, `m^2 kg s^-3` and `W` all name a
   * watt's dimension, and two units are comparable only when their stored
   * strings are equal, so one spelling is the feature and the refusal is how it
   * stays one.
   *
   * THE FACTOR IS POSITIVE AND THAT IS NOT A STYLE OF BOUND. Zero maps every
   * figure to the offset and a negative factor inverts the quantity, so neither
   * describes a unit; `siConversionOf` refuses both again on read, because a row
   * on disk is history and that reader keeps no other bound. The span is thirty
   * orders either side of one, which covers a femtometre against a metre with
   * room to spare and still catches an exponent somebody mistyped.
   *
   * The offset is signed, because that is what an offset is: Celsius is +273.15
   * and Fahrenheit is -459.67 after its factor. Optional, because almost no unit
   * has one, and a required box would ask every manager publishing `mm` for a
   * zero. `units.ts` reads an absent offset as zero, so there is one spelling of
   * "no shift" rather than two.
   *
   * Both partial, which is this whole table's rule: the manager puts the symbol
   * on the list and fills the arithmetic in after, and
   * `needsSiConversionNotice` is the line on the row that says a unit which
   * converts to nothing still converts to nothing.
   */
  unit: z
    .strictObject({
      [SI_DIMENSION_KEY]: z.enum(SI_DIMENSION_VALUES),
      [SI_FACTOR_KEY]: z.number().positive().min(1e-30).max(1e30),
      [SI_OFFSET_KEY]: z.number().min(-1e30).max(1e30),
    })
    .partial(),
} as const satisfies Readonly<Record<CatalogKey, ZodType>>;

/**
 * The read side: the shape enforced and none of the bounds, which is the line
 * STORED_STEP_PARAMS draws and for the same reason. A row on disk is history,
 * and narrowing a bound later must not turn stored rows into a page that throws
 * for every reader with no migration having run.
 *
 * Non-strict, so a key a later version writes and an older reader does not know
 * is dropped rather than fatal.
 */
const STORED: Readonly<Record<CatalogKey, ZodType<CatalogDetails>>> = {
  substrate: z
    .object({
      subMaterial: z.string(),
      subThicknessUm: z.number(),
      lowerOxideThicknessUm: z.number(),
      topMaterial: z.string(),
      topThicknessNm: z.number(),
    })
    .partial(),
  cleaning_recipe: z.object({ stages: storedCleaningStagesSchema }).partial(),
  /**
   * Nothing, which is how the two figures a bottle used to carry stop being
   * read. `z.object` strips what it does not name, so a live row still holding
   * durationMin and temperatureC reads back as a bare name and no migration has
   * to touch it. It is the rule this record keeps for `resist`'s third class,
   * one step further: a value no field draws is a value nothing can show.
   */
  cleaning_chemistry: z.object({}),
  /**
   * The sequence and the eight pre-treatment conditions, with the shape
   * enforced and none of the bounds, which is this record's whole rule.
   *
   * Each answer is a string with an unlisted value dropped, which is
   * `resist.coatClass`'s shape below and for its reason: a `z.enum` here would
   * make a row carrying a third answer a page that throws with no migration
   * having run. Neither pair the write guard refuses is refused here, because
   * this record exists to show the manager what their row says rather than to
   * hide it.
   *
   * NO `.catch` AND THAT IS THE DIFFERENCE FROM THE STEP'S OWN READER.
   * `STORED_STEP_PARAMS.resist_coating` catches a silent coating STEP at 아니오,
   * because 기본은 "아니오" is the answer the step's box opens showing, so a
   * reader that never opens the form still reads a stored coat as not baked. A
   * published RECIPE has made no such claim. Defaulting here would read every
   * coating recipe the lab published before this shipped as a procedure
   * asserting the chip is never baked and never ashed, which is a backfill
   * written as a parse, and the owner has not asked for one. An absent key
   * therefore means 안 적혀 있다, and `describeDetails` says so by printing
   * nothing where an answer of 아니오 prints one.
   */
  coating_recipe: z
    .object({
      stages: storedCoatingStagesSchema,
      [DEHYDRATION_KEYS.answer]: z
        .string()
        .transform((value) =>
          (DEHYDRATION_ANSWERS as readonly string[]).includes(value) ? value : undefined,
        ),
      [DEHYDRATION_KEYS.temperature]: z.number(),
      [DEHYDRATION_KEYS.duration]: z.number(),
      [RF_ASHING_KEYS.answer]: z
        .string()
        .transform((value) =>
          (RF_ASHING_ANSWERS as readonly string[]).includes(value) ? value : undefined,
        ),
      [RF_ASHING_KEYS.power]: z.number(),
      [RF_ASHING_KEYS.oxygen]: z.number(),
      [RF_ASHING_KEYS.pressure]: z.number(),
      [RF_ASHING_KEYS.duration]: z.number(),
    })
    .partial(),
  /**
   * The four conditions with the shape enforced and none of the bounds, which
   * is this record's whole rule.
   *
   * A CHOICE THAT CANNOT BE READ IS DROPPED RATHER THAN CARRIED, which is where
   * this parts from `etch_chemistry.selectivities` below and takes
   * `metal_deposition.layers`' answer instead. The difference is which side the
   * form is on: a selectivity row is one the manager has just added with the +
   * and not yet picked a resist for, so dropping it would delete the row they
   * are typing into, and this is a box that either holds an answer or is empty.
   * An unreadable one is a box the form cannot show either way, and
   * `readStoredChoice` is the one reader of what a stored answer is.
   */
  ebeam_recipe: z
    .object({
      resist: z.unknown().transform((value) => readStoredChoice(value) ?? undefined),
      developer: z.unknown().transform((value) => readStoredChoice(value) ?? undefined),
      [LITHO_DEVELOP_KEY]: z.number(),
      [EXPOSURE_DOSE_KEY]: z.number(),
    })
    .partial(),
  /**
   * The same, with the light's dose and the bake's three.
   *
   * The answer is a string with an unlisted value dropped, which is
   * `resist.coatClass`'s shape and for its reason: a `z.enum` here would make
   * every row carrying a third answer a page that throws with no migration
   * having run. Neither pair the write guard refuses is refused here, because
   * this record exists to show the manager what their row says rather than to
   * hide it, which is the call `resist`'s own hard bake gets one entry down.
   */
  photo_recipe: z
    .object({
      resist: z.unknown().transform((value) => readStoredChoice(value) ?? undefined),
      developer: z.unknown().transform((value) => readStoredChoice(value) ?? undefined),
      [LITHO_DEVELOP_KEY]: z.number(),
      [PHOTO_DOSE_KEY]: z.number(),
      [PEB_KEYS.answer]: z
        .string()
        .transform((value) => ((PEB_ANSWERS as readonly string[]).includes(value) ? value : undefined)),
      [PEB_KEYS.temperature]: z.number(),
      [PEB_KEYS.duration]: z.number(),
    })
    .partial(),
  /**
   * Two strings, with an unlisted answer dropped rather than refused, which is
   * `metal_deposition.kind`'s shape and for its reason: `z.enum` here would make
   * every row carrying a third class a page that throws with no migration
   * having run, and this record exists not to keep a bound.
   *
   * Dropped and not carried, because both boxes draw from a closed list and a
   * value that is not on it is a box the form cannot show. resistClassOf reads a
   * dropped class as a resist, which is the same answer it gives an absent one.
   *
   * Neither pair the write guard refuses is refused here. A protectant that
   * somehow holds a tone or a tick reads back with both, so the manager can see
   * what the row says and fix it; dropping it would hide a row the form would
   * then silently rewrite.
   *
   * A TICK IS DROPPED UNLESS IT IS TRUE, rather than being the one value that
   * could make a whole row unreadable. `safeParse` failing here returns an
   * empty bag, so a hand-edited `ebeamResist: "yes"` under a stricter schema
   * would take the entry's class and tone down with it. Anything but true means
   * unticked to resistExposuresOf either way, so dropping it loses nothing a
   * screen could have shown.
   */
  resist: z
    .object({
      coatClass: z
        .string()
        .transform((value) =>
          (RESIST_CLASSES as readonly string[]).includes(value) ? value : undefined,
        ),
      [RESIST_EXPOSURE_KEYS.ebeam]: z.unknown().transform((value) => (value === true ? true : undefined)),
      [RESIST_EXPOSURE_KEYS.photo]: z.unknown().transform((value) => (value === true ? true : undefined)),
      tone: z
        .string()
        .transform((value) =>
          (RESIST_TONES as readonly string[]).includes(value) ? value : undefined,
        ),
      /**
       * The standard bake, with an unlisted answer dropped and the two figures
       * under no bound, which is this record's whole rule and `coatClass`'s
       * shape above.
       *
       * Neither 안 함 with figures nor a figure with no answer is refused here.
       * The first is what the write guard refuses and this record exists to show
       * the manager what their row says rather than to hide it, which is the
       * same call the protectant's tone gets one field up.
       */
      [HARD_BAKE_KEYS.answer]: z
        .string()
        .transform((value) =>
          (HARD_BAKE_ANSWERS as readonly string[]).includes(value) ? value : undefined,
        ),
      [HARD_BAKE_KEYS.temperature]: z.number(),
      [HARD_BAKE_KEYS.duration]: z.number(),
    })
    .partial(),
  developer: z.object({}),
  etch_chemistry: z
    .object({
      etches: z.string(),
      /**
       * The shape and none of the bounds, which is this record's whole rule, and
       * the resist read through the stored reader rather than the write guard so
       * a row written before 0031 is still legible.
       *
       * An entry whose resist cannot be read is NOT dropped here, which is the
       * one place this record departs from metal_deposition.layers. The pen
       * renders what this returns, so dropping a row would delete the one the
       * manager has just added and not yet picked a resist for.
       * resistSelectivitiesOf is the reader that decides it and says why.
       */
      selectivities: z
        .array(z.object({ resist: z.unknown().optional(), ratio: z.number().optional() }))
        .transform((rows) => resistSelectivitiesOf(rows)),
      etchRateNmPerMin: z.number(),
      rfPowerW: z.number(),
      icpPowerW: z.number(),
      pressureMtorr: z.number(),
      gases: z.array(z.object({ gas: z.string(), flowSccm: z.number().optional() })),
    })
    .partial(),
  /**
   * The thickness under no bound, and the tick dropped unless it is true, which
   * is `resist`'s own answer for its two ticks and for its reason: anything but
   * true means unticked to `isHardMask` either way, so a hand-edited
   * `hardMask: "yes"` under a stricter schema would take the entry's thickness
   * down with it.
   */
  film: z
    .object({
      fixedThicknessNm: z.number(),
      [HARD_MASK_KEY]: z.unknown().transform((value) => (value === true ? true : undefined)),
    })
    .partial(),
  /**
   * A string for the method, with an unlisted answer dropped rather than
   * refused, which is the shape `resist.coatClass` above takes and for its
   * reason. A `z.enum` here would make every row carrying a third method a page
   * that throws with no migration having run.
   */
  deposition_recipe: z
    .object({
      method: z
        .string()
        .transform((value) =>
          (DEPOSITION_METHODS as readonly string[]).includes(value) ? value : undefined,
        ),
      stages: storedDepositionStagesSchema,
    })
    .partial(),
  metal: z.object({}),
  polish_recipe: z.object({ stages: storedPolishStagesSchema }).partial(),
  slurry: z.object({}),
  polish_pad: z.object({}),
  /**
   * A string for the dimension, with an unlisted answer dropped rather than
   * refused, which is `deposition_recipe.method`'s shape above and for its
   * reason: a `z.enum` here would make every row carrying a sixteenth quantity a
   * page that throws with no migration having run. The two numbers keep their
   * shape and lose their bounds, which is this record's rule.
   */
  unit: z
    .object({
      [SI_DIMENSION_KEY]: z
        .string()
        .transform((value) =>
          (SI_DIMENSION_VALUES as readonly string[]).includes(value) ? value : undefined,
        ),
      [SI_FACTOR_KEY]: z.number(),
      [SI_OFFSET_KEY]: z.number(),
    })
    .partial(),
};

/** What the add route accepts for this catalog's entry. */
export function detailsWriteSchema(catalogKey: CatalogKey): ZodType {
  return WRITE[catalogKey];
}

/** What a stored details_json reads back as. A row that does not parse is a row nothing wrote through this surface. */
export function readStoredDetails(catalogKey: CatalogKey, raw: unknown): CatalogDetails {
  const parsed = STORED[catalogKey].safeParse(raw);
  return parsed.success ? parsed.data : {};
}

/** The least of a catalog row naming it takes, so the manager's narrowed view of one and a resolved row both fit. */
export interface CatalogRowName {
  readonly id: number;
  readonly label: string;
  readonly labelEn: string | null;
}

/**
 * What an option a catalog entry names is called, in this reader's language: a
 * resist in a selectivity row, a material in one of a recipe's stages.
 *
 * ONE FUNCTION BECAUSE THE PAGES THAT ASK IT HAVE TO AGREE. The manager's
 * listing and the designer's reference page read the same row, and the day they
 * each had their own answer for a listed resist the one printed `ZEP520A` and
 * the other printed `?`. The naming rule is the surface's and not any page's,
 * so it lives once beside `describeDetails`, which is the function all of them
 * hand it to.
 *
 * Given every option the page holds rather than one catalog's, because a stage
 * names a catalog its own section is not and ids are unique across the table,
 * so the widening cannot resolve to the wrong row.
 *
 * The three sentences themselves are `nameListedChoice`'s, which every surface
 * that prints a listed answer shares. This is the lookup a page with the rows
 * in a list has, and the chip page, holding views keyed by id, has the other.
 */
export function nameCatalogChoice(
  options: readonly CatalogRowName[],
  lang: Lang,
  t: (key: DictKey) => string,
): ChoiceNamer {
  return nameListedChoice((optionId) => options.find((option) => option.id === optionId), lang, t);
}

/**
 * Everything the manager filled in, each value with its own name in front of
 * it, which is the form flow-fields.ts calls `describe`.
 *
 * Labelled rather than bare, because a catalog entry's facts are numbers from
 * different quantities: `525 · 2000 · SiN` is three facts whose names are
 * nowhere on the row. Every one of them goes through `labelled`, so the unit
 * the label carries lands after the figure and not in front of it.
 *
 * The gas list joins with ` + ` and not the ` → ` a step's metal layers take,
 * because the arrow there says bottom to top and these flow together. An empty
 * list contributes nothing rather than a label with nothing after it.
 *
 * ITS UNIT IS ON THE LINE AND NOT IN ITS LABEL, which is the one label on this
 * surface with no parenthesis for `labelled` to move. The label names the list
 * and the number belongs to the flow inside it, so `식각 가스 (sccm)` would read
 * as though the gas names were a flow. Written once at the end rather than
 * after each figure, because every one of them is sccm, and only when some
 * figure is there to carry it.
 */
export function describeDetails(
  catalogKey: CatalogKey,
  details: CatalogDetails,
  t: (key: DictKey) => string,
  /**
   * What an option this entry names is called: a resist in a selectivity row,
   * a material in one of a recipe's stages.
   *
   * A parameter for the reason `ChoiceNamer` exists: naming a listed answer
   * means resolving an id to a row in the reader's own language, which is the
   * caller's job. Required rather than defaulted, which that type's own comment
   * says why: the omitted argument is exactly how this surface printed one
   * row's resist two ways. (This cited `summarizeWithMaterials`, which unit 189
   * deleted as a dead export; the argument was never that function's.)
   */
  nameChoice: ChoiceNamer,
): string {
  /**
   * A RECIPE READS AS THE STEP IT SEEDS, through that step's own walk rather
   * than through this one.
   *
   * It is a delegation and not a special case, because a recipe's keys ARE the
   * step's keys: that is the property picking one relies on, so the bag this is
   * handed is already a parameter bag for the step type the registry names. The
   * line therefore comes out identical to the one the rail gives a step that
   * has just copied this recipe, which is what a manager publishing it needs to
   * be able to check.
   *
   * It also settles a question this walk could not answer alone. A deposition
   * stage's figures depend on the recipe's own method, and the stages and the
   * method are two fields of this bag: walking them one field at a time would
   * hand the stages to `describe` without the method beside them and print a
   * sequence of metals with no figures at all, while handing it both would
   * print the method twice, once from this walk's `pick` arm and once from the
   * step's. One walk over the whole bag has neither problem.
   */
  const seeds = stepTypeOfRecipe(catalogKey);
  if (seeds !== null) return describe(seeds, details, t, nameChoice);
  return detailFieldsOf(catalogKey)
    .flatMap((field) => {
      const value = details[field.key];
      if (value === undefined || value === null) return [];
      if (field.kind === "resistSelectivities") {
        const entries = resistSelectivitiesOf(value);
        if (entries.length === 0) return [];
        // Each pair joined by `/`, and the pairs by ` + `, because the gases'
        // own separator is already ` + ` and these are the same kind of list:
        // several answers that hold at once rather than a sequence. A row with
        // no measured ratio prints the resist alone, which is the honest
        // reading of a pair the manager has named and not yet measured.
        return [
          labelled(
            t(field.label),
            entries
              .map((entry) =>
                entry.ratio === undefined
                  ? nameChoice(entry.resist)
                  : `${nameChoice(entry.resist)} ${entry.ratio}`,
              )
              .join(" + "),
          ),
        ];
      }
      if (field.kind === "gasFlows") {
        const said = gasFlowsLine(value, t);
        return said === "" ? [] : [labelled(t(field.label), said)];
      }
      if (field.kind === "choice") {
        /* The entry's own name and not the stored object, through the namer
           every surface that prints a listed answer shares. Without it an
           exposure recipe's row read `레지스트 [object Object]`: a `Choice` is a
           tagged union and `String()` of one is not a reading of anything.

           `readStoredChoice` answering null is the whole of "nobody filled this
           box in": it reads a blank 기타 that way as well as an unreadable
           value, so there is no second test for the empty case. */
        const named = readStoredChoice(value);
        return named === null ? [] : [labelled(t(field.label), nameChoice(named))];
      }
      if (field.kind === "pick") {
        /* The answer's own name and not the stored token, which is the arm
           flow-fields.ts's `written` already has and this walk did not until a
           catalog carried a pick. Without it the resist's row read
           `분류 protectant`: the value is a code constant and the label beside
           it is the only thing that translates. An answer no longer on the list
           contributes nothing, which is what the stored reader already decided
           by dropping it. */
        const chosen = field.picks.find((pick) => pick.value === value);
        if (chosen === undefined) return [];
        /* `longForm` IS THE ANSWER SPELLED OUT, and only this walk prints it.
           A unit's row would otherwise read `SI 차원 전력`, which asks a reader
           to trust that they and the field table agree about what 전력 means.
           The select cannot carry it: a pick renders at the `code` measure and
           the bracketed options overran it. flow-fields.ts's own pick arm
           carries the same clause, because the two walks have to print one
           field the same way. */
        return [
          labelled(
            t(field.label),
            chosen.longForm === undefined ? t(chosen.label) : `${t(chosen.label)} (${chosen.longForm})`,
          ),
        ];
      }
      if (field.kind === "flag") {
        /* ITS OWN LABEL IS THE WHOLE ENTRY, which is the one kind this walk
           does not put a name in front of, exactly as flow-fields.ts's
           `describe` does not: 전자빔 레지스트 전자빔 레지스트 is the row saying
           it twice. An untick contributes nothing, because a tick is a claim
           and there is no sentence in the absence of one. */
        return value === true ? [t(field.label)] : [];
      }
      if (field.key === SI_FACTOR_KEY && typeof value === "number") {
        /* THE ONE FIGURE ON THIS SURFACE THAT IS NOT A MEASUREMENT, which is
           why it is the one keyed by field rather than by kind. Every other
           `decimal` here is a quantity somebody measured in a named unit, over
           a range `String` prints the way a person writes it: 525, 3000, 240.
           This one is a pure ratio over the lab's own thirteen decades, from
           sccm's 1.67e-8 to bar's 1e5, and `String` splits that range into two
           notations at 1e-6. `siFactorText` holds the form and D242. A `kind`
           of its own would say the control differs, and the control is the same
           number box: what differs is the row. */
        return [labelled(t(field.label), siFactorText(value))];
      }
      return [labelled(t(field.label), String(value))];
    })
    .join(FACT_SEPARATOR);
}

/**
 * The thickness a film fixes, or null for one a designer types.
 *
 * One reader rather than every caller reaching into the bag, because the CVD
 * form's whole shape turns on this value and a second place that read the key
 * by hand is a second place to get the catalog wrong. The parse is here too,
 * so a caller holding a plain view of an option gets a number or nothing.
 */
export function fixedThicknessOf(option: {
  readonly catalogKey?: CatalogKey;
  readonly details: CatalogDetails;
}): number | null {
  if (option.catalogKey !== undefined && option.catalogKey !== "film") return null;
  const thickness = option.details.fixedThicknessNm;
  return typeof thickness === "number" && Number.isFinite(thickness) && thickness > 0 ? thickness : null;
}

/**
 * The standard hard bake one resist publishes, as the etch step's own three
 * parameter names, or null for an entry that says nothing about one.
 *
 * ALREADY SPELLED THE WAY THE STEP SPELLS IT, which is what makes seeding a
 * spread. HARD_BAKE_KEYS holds all three names against the etch's schema, so
 * this returns a partial parameter bag rather than a shape a caller has to
 * translate.
 *
 * THE ANSWER IS IN THE BAG NOW AND 안 함 IS NO LONGER NULL, which the etch's own
 * 하드 베이크 여부 box forced and which is the correction rather than an
 * addition. The etch step gates its two figures behind that question, so an
 * entry's figures seeded without its answer would land in boxes the pane does
 * not draw and `wireOf` would drop them again on the next save. 예를 들어서
 * ZEP520A는 하드베이크를 안하고, ma-N 2403은 하드베이크를 하거든: both halves are
 * what the manager designated, and the second half is exactly as much worth
 * copying onto the step as the first.
 *
 * NULL ONLY FOR AN ENTRY THAT SAYS NOTHING, which is what is left of the three
 * cases this used to collapse. 함 with no figures now copies 예, because the
 * answer is the thing that opens the boxes and an empty box under an answered
 * question is the honest state; `fixedThicknessOf` answers its own question the
 * same way for an entry with no figure at all.
 *
 * A row that says 안 함 and carries figures copies 아니오 and no figures. The
 * write guard refuses that pair, so such a row is hand-edited history, and the
 * answer is the one the manager wrote in the box that decides.
 */
export function hardBakeStandardOf(
  details: CatalogDetails,
): Readonly<Record<string, unknown>> | null {
  const said = details[HARD_BAKE_KEYS.answer];
  if (!(HARD_BAKE_ANSWERS as readonly unknown[]).includes(said)) return null;
  if (said === "no") return { [HARD_BAKE_KEYS.answer]: said };
  const temperature = details[HARD_BAKE_KEYS.temperature];
  const duration = details[HARD_BAKE_KEYS.duration];
  return {
    [HARD_BAKE_KEYS.answer]: said,
    ...(typeof temperature === "number" && Number.isFinite(temperature)
      ? { [HARD_BAKE_KEYS.temperature]: temperature }
      : {}),
    ...(typeof duration === "number" && Number.isFinite(duration)
      ? { [HARD_BAKE_KEYS.duration]: duration }
      : {}),
  };
}

/**
 * The catalogs whose entries carry anything past a name, which is ten of the
 * fourteen.
 *
 * NOT A READING OF WHETHER A CATALOG IS A RECIPE, and the two have never lined
 * up. A substrate carries five fields and is a material; a slurry and a pad
 * carry none and are materials too. `CATALOG_ROLES` in step-registry.ts is the
 * one place that answers the other question.
 */
export const DETAILED_CATALOG_KEYS: readonly CatalogKey[] = CATALOG_KEYS.filter(
  (key) => FIELDS[key].length > 0,
);

/**
 * The thickness a chemical vapour deposition step is fixed at, or null when the
 * designer types their own.
 *
 * The owner's rule for a film is 두께를 고정할지 여부를 설정할 수 있게 한다,
 * and 이 값이 화학기상증착 폼의 두께 입력 방식을 결정한다. So the film decides
 * the shape of one box on one step type, and this is the one place that says
 * which box and which step type.
 *
 * The step type is checked here rather than by the caller because the answer is
 * meaningless for the other ten: a metal deposition also records a thicknessNm
 * and names no film, and a rule that forgot to ask would lock a box nothing
 * had fixed.
 */
export function fixedThicknessForStep(
  stepType: StepType,
  films: readonly { readonly id: number; readonly details: CatalogDetails }[],
  chosenFilmId: number | undefined,
): number | null {
  if (stepType !== "cvd" || chosenFilmId === undefined) return null;
  const film = films.find((option) => option.id === chosenFilmId);
  return film === undefined ? null : fixedThicknessOf({ catalogKey: "film", details: film.details });
}

/** The thickness a prep step's listed substrate states, by fixedThicknessForStep's rule, or null when the designer types it. */
export function listedSubstrateForStep(
  stepType: StepType,
  substrate: Choice | undefined,
  detailsByOption: ReadonlyMap<number, CatalogDetails>,
): number | null {
  return stepType === "chip_prep" && substrate?.kind === "listed"
    ? listedThicknessUm(detailsByOption.get(substrate.optionId) ?? null)
    : null;
}

/**
 * The parameter a fixed film writes, named once so the form and the save agree
 * on which box is locked.
 *
 * Typed as a key of the step's own parameters, so renaming that parameter in
 * step-registry.ts fails tsc here rather than leaving a lock pointed at a box
 * that no longer exists.
 */
export const CVD_THICKNESS_KEY: keyof StepParams<"cvd"> & string = "thicknessNm";

/**
 * What a box says about one of its own options beside the name, or null.
 *
 * 이 레지스트를 레지스트 도포 스텝에서 선택했을 때 타입이 무엇인지 공정 설계자가
 * 알 수 있도록 명시해주는게 필요함. A positive and a negative resist take the
 * same layout to opposite chips, and the designer picking one out of a select
 * had nowhere to read which it was: the tone lives on the manager's page and the
 * option is a bare name everywhere else.
 *
 * IN THE OPTION'S OWN LABEL RATHER THAN IN A LINE UNDER THE BOX, which is the
 * choice worth stating. A line can only describe the answer already given, and
 * the moment the designer most needs the tone is while they are reading the list
 * deciding. Both screens that offer a resist read this, so the manager's list
 * and the designer's box name an entry the same way.
 *
 * A protectant says what it is instead of a tone, because that is the whole of
 * what the owner's first sentence asks for, and a designer who has just picked
 * one out of the resist box is owed that on the row. An unclassified entry says nothing, which is the same silence
 * every other catalog's options keep, and resistClassOf is what decides it is
 * read as a resist.
 *
 * ` · ` AND NEVER A COMMA, because an option label lands inside a select whose
 * accessible name every drive verb in the verification harness computes, and
 * those verbs split a run of controls on commas.
 */
export function optionNoteOf(catalogKey: CatalogKey, details: CatalogDetails): DictKey | null {
  if (catalogKey !== "resist") return null;
  if (resistClassOf(details) === "protectant") return "betaCatalogCoatClassProtectant";
  const tone = resistToneOf(details);
  if (tone === null) return null;
  return tone === "positive" ? "betaCatalogResistTonePositive" : "betaCatalogResistToneNegative";
}

/**
 * Whether to tell the manager that nobody has said what this entry is.
 *
 * needsSpinCurveNotice is the precedent and this is its shape for the same job:
 * a sentence on the row about a fact the row is missing, said only where the
 * fact could exist. Only a resist entry can carry a class, so only a resist
 * entry is told it has none.
 *
 * It is here rather than beside that function because resistClassOf reads the
 * details bag and step-registry.ts does not declare this catalog's fields. What
 * it exists for is that the unset state is READ as a resist, which is the safe
 * default and is also silent: without a line on the row a manager would never
 * learn that an adhesion prime is still being offered to every exposure step.
 */
export function needsResistClassNotice(option: {
  readonly catalogKey: CatalogKey;
  readonly details: CatalogDetails;
}): boolean {
  return option.catalogKey === "resist" && option.details.coatClass === undefined;
}

/**
 * Whether to tell the manager that nobody has said what exposes this entry.
 *
 * THE SAME SHAPE AS THE CLASS NOTICE AND FOR THE SAME CAUSE, which is that the
 * silent reading is the generous one. An entry with neither tick is offered to
 * the e-beam step and to the photolithography step both, because that is the
 * only reading that does not empty two boxes over a catalog nobody has ticked
 * yet, and a generous default is exactly the kind a manager never discovers.
 * The row is where it stops being silent.
 *
 * SAID ONLY WHERE THE FACT COULD EXIST, which is this pair's one departure from
 * the class notice. Nothing exposes a protectant, so a protectant is owed no
 * sentence about what exposes it; the class notice could not make that
 * distinction, because an entry with no class is the entry it is talking about.
 *
 * It reads resistExposuresOf rather than the two keys, so unticking both says
 * the same thing as never having ticked and the sentence comes back. That is
 * the whole reason neither tick is a third state: a resist that had quietly
 * fallen out of both boxes would be a row the manager has no way to notice.
 */
export function needsResistExposureNotice(option: {
  readonly catalogKey: CatalogKey;
  readonly details: CatalogDetails;
}): boolean {
  return (
    option.catalogKey === "resist" &&
    !isProtectant(option.details) &&
    resistExposuresOf(option.details) === null
  );
}

/**
 * Whether to tell the manager that nobody has said whether this resist is hard
 * baked.
 *
 * THE THIRD SENTENCE OF THIS SHAPE AND THE SAME CAUSE AGAIN. The silent reading
 * is that an etch step masked by this resist opens its two bake boxes empty,
 * which is indistinguishable on the designer's screen from a resist the lab
 * knows is not baked. ZEP520A는 하드베이크를 안하고, ma-N 2403은 하드베이크를
 * 하거든: the owner has an answer for both, so an entry with neither is a row
 * somebody has not got to.
 *
 * SAID ONLY WHERE THE FACT COULD EXIST, which is the exposure notice's own
 * departure and the same one. Nothing writes a pattern into a protectant and so
 * nothing masks an etch with one, so a protectant is owed no sentence about its
 * bake.
 */
export function needsHardBakeNotice(option: {
  readonly catalogKey: CatalogKey;
  readonly details: CatalogDetails;
}): boolean {
  return (
    option.catalogKey === "resist" &&
    !isProtectant(option.details) &&
    option.details[HARD_BAKE_KEYS.answer] === undefined
  );
}

/**
 * Which entries of the one coating vocabulary a step's own resist box may
 * offer.
 *
 * 전자빔 레지스트로 설정된 레지스트들만 전자빔 공정에 뜨도록 함. 마찬가지로
 * 포토레지스트로 설정된 레지스트들만 포토 공정에 뜨도록 함. Both halves are one
 * narrowing with the step type as its only input, so it is one function rather
 * than a condition at the one call site.
 *
 * TWO NARROWINGS IN ONE READING, because they answer the same question about
 * the same box and a caller that applied one and forgot the other would be a
 * box offering a protectant again. A protectant is not a thing an exposure
 * exposes, 실제 패턴이 현상되지 않으므로, and a photoresist is not a thing an
 * electron beam writes in.
 *
 * AN ENTRY NOBODY HAS TICKED STAYS ON OFFER, which resistExposuresOf says why:
 * every resist row the lab holds carries neither tick, so the other reading
 * would empty both lithography steps' boxes on the day this shipped.
 * `developersFor` makes the same call about a developer nobody has paired.
 *
 * IT NARROWS THE OFFER AND NOTHING ELSE. A step keeps naming the resist it
 * named, which is MaterialPicker's `keptId` on the designer's side and
 * `readStepMaterials` on the server's: neither asks what an entry is, so a
 * manager unticking an exposure cannot cost a stored step its resist. That is
 * what makes it safe to narrow a box over a catalog the lab is already using.
 *
 * Takes the step type as `null` for no step selected, because the caller
 * assembles one narrowing for whichever step is open and there need not be one.
 * A type that exposes nothing is narrowed by the class alone.
 */
export function resistsForStep<T extends { readonly details: CatalogDetails }>(
  stepType: StepType | null,
  resists: readonly T[],
): readonly T[] {
  return resistsForExposure(stepType === null ? null : exposureOfStep(stepType), resists);
}

/**
 * The same narrowing with the exposure asked for directly, which is what an
 * exposure RECIPE's own resist box needs.
 *
 * EXTRACTED RATHER THAN COPIED, AND THE STEP TYPE WAS NEVER THE SUBJECT. 전자빔
 * 레지스트로 설정된 레지스트들만 전자빔 공정에 뜨도록 함 is a rule about what an
 * electron beam writes in, and `resistsForStep` above is that rule with the
 * step type translated to an exposure first. A recipe is a condition of the same
 * 공정: an e-beam recipe that names a photoresist is a recipe no e-beam step
 * could be run with, so the box that publishes it has to offer the same list
 * the step's own box does. Written twice, a manager's list and a designer's
 * would be two answers to one question.
 *
 * The caller holds a catalog key rather than a step type, which
 * `stepTypeOfRecipeChoice` and then `exposureOfStep` answer between them; the
 * manager's form does exactly that, so the recipe's box and the step's box are
 * narrowed by one reading.
 *
 * Null narrows by the class alone, which is `resistsForStep`'s own reading of a
 * step that exposes nothing.
 */
export function resistsForExposure<T extends { readonly details: CatalogDetails }>(
  exposure: ResistExposure | null,
  resists: readonly T[],
): readonly T[] {
  return resists.filter((option) => {
    if (resistClassOf(option.details) !== "resist") return false;
    if (exposure === null) return true;
    const stated = resistExposuresOf(option.details);
    return stated === null || stated.includes(exposure);
  });
}

/**
 * Which films a step's own film box may offer.
 *
 * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯. The etch step's box is
 * narrowed to the films somebody has designated, and every other step type that
 * names a film is offered the whole list. One function with the step type as its
 * only input, which is `resistsForStep`'s shape beside it and for its reason.
 *
 * NARROWED ON THE ETCH AND GENEROUS EVERYWHERE ELSE, which is the one thing here
 * worth stating out loud, because the CVD step draws on the same catalog. A film
 * being usable as a hard mask says nothing about whether the lab deposits it, so
 * narrowing the CVD's box by this tick would take away the list that step exists
 * to pick from. `isHardMask` is where the asymmetric reading of an unticked entry
 * is written down.
 *
 * IT NARROWS THE OFFER AND NOTHING ELSE, which is `resistsForStep`'s own
 * property: a step keeps naming the film it named, so a manager unticking an
 * entry cannot cost a stored step its hard mask. MaterialPicker's `keptId` is
 * what shows such an answer on the row.
 *
 * Takes the step type as `null` for no step selected, because the caller
 * assembles one narrowing for whichever step is open and there need not be one.
 */
export function hardMasksForStep<T extends { readonly details: CatalogDetails }>(
  stepType: StepType | null,
  films: readonly T[],
): readonly T[] {
  return stepType === "etch" ? films.filter((option) => isHardMask(option.details)) : films;
}

/**
 * Every entry an etch recipe may state a selectivity against, which is every
 * resist and the films somebody has designated as hard masks.
 *
 * ONE LIST BECAUSE A SELECTIVITY IS ONE FACT. 선택비가 레지스트별로 다름 was the
 * owner's correction that made the figure per-mask at all, and 하드마스크 물질도
 * … 식각 레시피에서 선택비도 설정할 수 있도록 is the same figure asked for one
 * more kind of mask. A ratio is a fact about the pair of a chemistry and
 * whatever is over the chip, and whether that entry came out of the resist
 * vocabulary or the film one does not enter it. Two lists would be the same fact
 * in two tables, and `selectivityFor` would have to ask which table to look in
 * before it could answer a question whose input is a `Choice`.
 *
 * The ids stay unique across the whole catalog table, which is what makes one
 * list safe to offer out of two vocabularies: `nameCatalogChoice` resolves a
 * listed answer against every option a page holds for that reason, and a
 * selectivity row's answer cannot resolve to the wrong entry.
 *
 * THE FILMS ARE NARROWED AND THE RESISTS ARE NOT, which is each vocabulary's own
 * reading of silence and both are stated where they are decided. Every resist
 * can mask a litho-patterned etch; only a designated film can mask one, which
 * `isHardMask` says why.
 */
export function maskMaterialsOf<T extends { readonly details: CatalogDetails }>(
  resists: readonly T[],
  films: readonly T[],
): readonly T[] {
  return [...resists, ...films.filter((option) => isHardMask(option.details))];
}

/**
 * Whether to tell the manager that this unit converts to nothing.
 *
 * `needsResistClassNotice` above is the shape and the reason: a sentence on the
 * row about a fact the row is missing, said only where the fact could exist. A
 * unit with no factor is a symbol the lab offers and the site cannot read, which
 * is the one state 각 단위별 SI 단위계 변환식을 관리함 is asking to be closed, and
 * it is silent without a line because the row still shows a perfectly good
 * `mTorr` beside it.
 *
 * It asks `siConversionOf` rather than reading the key, so what the notice says
 * and what any later conversion does cannot disagree: a row carrying a zero or a
 * negative factor reads as unconvertible there and is told so here.
 */
export function needsSiConversionNotice(option: {
  readonly catalogKey: CatalogKey;
  readonly details: CatalogDetails;
}): boolean {
  return option.catalogKey === "unit" && siConversionOf(option.details) === null;
}

/**
 * The conditions an etch recipe fixes, which the designer checks and does not
 * type.
 *
 * 식각 가스 등의 조건은 레시피 선택에 따라서 그냥 고정되는 수정불가능한 란으로
 * 사용자가 확인만 할 수 있도록 하는게 맞을 듯함. The tool runs at what the
 * recipe was written for, so asking a designer for these was asking for numbers
 * they cannot choose, which is the same deletion the exposure step made when its
 * accelerating voltage and aperture went.
 *
 * A list of keys here rather than a flag per field, because the answer is a
 * property of the etch recipe as a whole and the order they are read in is this
 * table's order, which is the owner's. etch-prediction.ts turns it into the
 * reading the pane shows, and catalog-details.test.ts holds every key in it
 * against the fields etch_chemistry actually has, which is the check tsc cannot
 * make over a string key of a details bag.
 *
 * `etches`, `selectivities` and `etchRateNmPerMin` are deliberately not here.
 * They are the three facts a designer picking a recipe is choosing between
 * rather than settings the tool was left at, and two of them are read by the
 * depth and the mask check instead of being listed as conditions.
 */
export const ETCH_FIXED_CONDITION_KEYS: readonly string[] = [
  "rfPowerW",
  "icpPowerW",
  "pressureMtorr",
  "gases",
];

/**
 * A stored or half-typed value read as recipe stages.
 *
 * The column guarantees only that details_json is an object and a parameter bag
 * is no better, so this checks the shape rather than trusting it, exactly as
 * gasFlowsOf does for the one list a catalog entry already carried. A value
 * this cannot read reads as no stages rather than as a throw, which is the rule
 * every stored reader on this surface keeps.
 *
 * A stage is a bag of named values and not a typed shape here, deliberately.
 * The control that draws it holds the step type as a value and so cannot narrow
 * the fields, which is how every form on this surface reads a step's
 * parameters; the field table says what each one is called and the write guard
 * says what is legal. A half-typed stage is the ordinary state of the card.
 */
export function recipeStagesOf(value: unknown): readonly Readonly<Record<string, unknown>>[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) =>
    typeof entry === "object" && entry !== null ? (entry as Readonly<Record<string, unknown>>) : {},
  );
}

/**
 * Every catalog row this listing's own recipes name inside a stage and does not
 * itself offer.
 *
 * D341. THE ADMIN CATALOG'S OTHER HALF OF D324, AND IT IS A DATA ANSWER. A
 * stage card's boxes turn on what that stage is made of, and deleting an entry
 * a recipe's stage names ARCHIVES it rather than erasing it, because
 * `OPTION_REFERENCE_SOURCES` counts `step_catalog_options.details_json`. So the
 * offered lists are the one source that page had and not the source the
 * question has an answer in: measured on the recipe tab, the stage dialog over
 * a recipe naming a withdrawn 기타 보호제 drew seven controls against six over
 * a recipe naming a listed one, 목표 두께 being the seventh, while the chip
 * page's dialog over that same entry drew six.
 *
 * `namedMaterials` IS THE SAME WALK OVER A FLOW and this is it over the
 * catalog, which is the symmetry worth keeping: `stageChoicesOf` reads a step's
 * parameters, a recipe publishes its stages under the step's own key, and one
 * key in two homes is what makes picking a recipe a spread. So the registry
 * answers for a published recipe with nothing translated.
 *
 * OFF THE LIST RATHER THAN EVERY ID NAMED, which is what makes the answer mean
 * one thing. An id the listing offers is already resolvable from `offered`, so
 * including it would put live rows in the half of the page's read that is about
 * rows nobody may pick any more, and the card's `kept` and `recorded` arms only
 * ever consult that half. What is left is an entry the lab has withdrawn, or an
 * id naming no row at all, and the second resolves to nothing and stays the one
 * case `unreadable` is honest about.
 *
 * A set, because one protectant is named by every recipe that coats it, and the
 * caller feeds this to `resolveOptions` under a cap.
 *
 * THE LISTING ARRIVES STRUCTURALLY AND ITS IDS ARRIVE PLAIN, both for this
 * module's own rule. `CatalogListing` lives in the module that reads the
 * database and this file may import no such module, which is what lets a client
 * component hold the field table; a structural parameter takes that listing
 * with nothing converted. The id is a plain `number` because the only thing
 * done with an id read off the listing is to compare it against the other ids
 * on it, and the branded one in the answer is `parseCatalogOptionId`'s to hand
 * back.
 */
export function unofferedStageIds(
  listing: Readonly<
    Record<CatalogKey, readonly { readonly id: number; readonly details: CatalogDetails }[]>
  >,
): readonly CatalogOptionId[] {
  const offered = new Set<number>(
    CATALOG_KEYS.flatMap((catalogKey) => listing[catalogKey].map((entry) => entry.id)),
  );
  const named = new Set<CatalogOptionId>();
  for (const catalogKey of CATALOG_KEYS) {
    const stepType = stepTypeOfRecipe(catalogKey);
    if (stepType === null) continue;
    for (const entry of listing[catalogKey]) {
      for (const answer of stageChoicesOf(stepType, entry.details)) {
        const choice = readStoredChoice(answer.value);
        if (choice === null || choice.kind !== "listed") continue;
        const id = parseCatalogOptionId(choice.optionId);
        if (id === null || offered.has(id)) continue;
        named.add(id);
      }
    }
  }
  return [...named];
}

/**
 * Every catalog row this listing's own entries name in one of their OWN
 * vocabulary boxes and the listing does not offer.
 *
 * D347. THE SAME HOLE ONE LAYER UP, AND IT IS THE SAME DATA ANSWER. An exposure
 * recipe publishes its resist and its developer as top-level `choice` fields of
 * the table at the head of this file, not inside a stage, so `unofferedStageIds`
 * above walks straight past them. Measured on the recipe tab before this read:
 * an e-beam recipe naming a resist the lab had just withdrawn drew that box
 * holding `이름을 찾을 수 없음` and printed `레지스트 이름을 찾을 수 없음` on
 * its own row, about a row the page itself holds, while the stage card two
 * presses away over the same kind of withdrawal read `· 지금은 제공 안 함`.
 *
 * TWO FUNCTIONS AND NOT ONE WALK OVER BOTH, because the two consult different
 * tables for the one question "which key here holds a choice". A stage's keys
 * are the step registry's answer, through `stageChoicesOf`, and these are the
 * field table's in this file. One function would hold both sources behind one
 * name, and a reader would have to read the body to learn there were two. The
 * caller feeds both into `resolveOptions`, whose Map is where an id both of them
 * name collapses to one row.
 *
 * Driven off the field table rather than naming `resist` and `developer`, so the
 * next recipe kind that publishes a material is covered with nothing added here,
 * and asked of every catalog rather than of the recipes alone, because which
 * catalogs have such a box is that table's answer and not this function's.
 *
 * OFF THE LIST RATHER THAN EVERY ID NAMED, which is `unofferedStageIds`' own
 * rule and makes the answer mean one thing: an id the listing offers is already
 * resolvable from `offered`, and what is left is a row the lab has withdrawn or
 * an id naming no row at all. A set, because one withdrawn resist is named by
 * every recipe that exposes it.
 */
export function unofferedChoiceIds(
  listing: Readonly<
    Record<CatalogKey, readonly { readonly id: number; readonly details: CatalogDetails }[]>
  >,
): readonly CatalogOptionId[] {
  const offered = new Set<number>(
    CATALOG_KEYS.flatMap((catalogKey) => listing[catalogKey].map((entry) => entry.id)),
  );
  const named = new Set<CatalogOptionId>();
  for (const catalogKey of CATALOG_KEYS) {
    const keys = detailFieldsOf(catalogKey).flatMap((field) =>
      field.kind === "choice" ? [field.key] : [],
    );
    if (keys.length === 0) continue;
    for (const entry of listing[catalogKey]) {
      for (const key of keys) {
        const choice = readStoredChoice(entry.details[key]);
        if (choice === null || choice.kind !== "listed") continue;
        const id = parseCatalogOptionId(choice.optionId);
        if (id === null || offered.has(id)) continue;
        named.add(id);
      }
    }
  }
  return [...named];
}

/**
 * Whether a stage names nothing out of one of the catalogs it has to name.
 *
 * The server refuses such a recipe and can only answer that the values are
 * wrong, so this is read in the browser to say which thing is missing. It is a
 * convenience and not the check, which is what gasFlowsIncomplete and
 * layersIncomplete each say for their own list.
 */
export function recipeStagesIncomplete(
  stages: readonly Readonly<Record<string, unknown>>[],
  materialKeys: readonly string[],
): boolean {
  return stages.some((stage) =>
    materialKeys.some((key) => {
      const held = stage[key] as { kind?: unknown } | undefined;
      return held?.kind !== "listed" && held?.kind !== "typed";
    }),
  );
}

/**
 * The stages a picked recipe seeds a step with, or null when nothing here seeds
 * anything.
 *
 * Null and an empty list are different answers and both are needed. Null is "no
 * recipe is in play", which is a step nobody has picked for and the state a
 * fresh flow sits in; an empty list is "this recipe publishes no stages", which
 * is the one case the pane has to put a sentence on, because a pick that
 * visibly filled nothing in otherwise reads as the feature being broken. It is
 * also why the caller does not simply write back what comes out: replacing a
 * designer's stages with an empty list would let a recipe nobody has filled in
 * yet destroy their work.
 *
 * The step type is asked here for the reason fixedThicknessForStep asks it. It
 * answers null for every type that records no stages, so nothing can write a
 * stage list onto a step that has no field for one.
 */
export function recipeStagesForStep(
  stepType: StepType,
  recipes: readonly { readonly id: number; readonly details: CatalogDetails }[],
  chosenRecipeId: number | undefined,
): readonly Readonly<Record<string, unknown>>[] | null {
  if (recipeCatalogOf(stepType) === null || chosenRecipeId === undefined) return null;
  const recipe = recipes.find((option) => option.id === chosenRecipeId);
  return recipe === undefined ? null : recipeStagesOf(recipe.details[RECIPE_STAGES_KEY]);
}

/**
 * The other thing a picked recipe seeds, which is the answer that decides what
 * its stages draw, with the key it is written under.
 *
 * 증착 레시피 단에서 증착 방식을 지정해야 함. The manager answers it on the
 * recipe and the step records a copy, which `RecipeShape.variantKey` is where
 * the reason lives. Both halves come back together so the caller writes one
 * key and does not have to ask the registry a second question.
 *
 * Null means nothing is seeded, which covers every case the stages' own null
 * and empty cover between them: a step type with no variant, a box holding no
 * recipe, a recipe the offered list cannot resolve, and a recipe whose method
 * the manager has not picked yet. All of them leave the step saying what it
 * already said, for the reason a pick that publishes no stages leaves the
 * stages alone.
 */
export function recipeVariantForStep(
  stepType: StepType,
  recipes: readonly { readonly id: number; readonly details: CatalogDetails }[],
  chosenRecipeId: number | undefined,
): { readonly key: string; readonly value: string } | null {
  const key = stageVariantKeyOf(stepType);
  if (key === null || chosenRecipeId === undefined) return null;
  const recipe = recipes.find((option) => option.id === chosenRecipeId);
  if (recipe === undefined) return null;
  const value = stageVariantOf(stepType, recipe.details);
  return value === null ? null : { key, value };
}

/**
 * What a picked recipe fills in, as the two bags a step keeps its answers in.
 *
 * 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨. The keys are
 * already the step's own, which is the property the field table is written for,
 * so this reads the recipe's details once and files each value under the bag
 * that holds it: a catalog answer goes in the materials map under its own
 * catalog key, and a figure goes in the parameters.
 *
 * ALL SIX RECIPE BOXES AND NOT THE TWO EXPOSURES, which is `recipeChoiceCatalogOf`'s
 * own reading of what a recipe box is. It answered the two while the exposures
 * were the only recipes publishing a condition a step has a box for, and
 * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터 ended
 * that: a coating recipe publishes eight. Keyed on the narrower table the pane
 * skipped the copy for them and the step then said 아니오 under a recipe that
 * says 예, while `recipeOwnershipOf` reported the eight as the recipe's, so an
 * edit to agree with the named recipe dropped that name. One reader over the
 * six is also what keeps the seventh process from needing a line here.
 *
 * TWO BAGS AND NOT ONE, because a step stores its materials in a column of its
 * own. `readStepMaterials` guards that map and `PLANNED_STEP_PARAMS` guards the
 * other, so a seed that put a resist among the parameters would be refused as
 * an unknown key. The `choice` field's own `catalog` is what says which map an
 * answer belongs in, so nothing here names a resist or a developer.
 *
 * ONLY THE KEYS THE RECIPE PUBLISHES, which is the rule a picked recipe's stages
 * already keep: 기본값 is a value the box opens with and not an instruction to
 * blank the boxes the manager left empty. A recipe whose develop time nobody has
 * typed leaves the step's develop time exactly as it was, for the reason a
 * recipe that publishes no stages leaves the stages alone.
 *
 * WHAT IT DOES PUBLISH IT REPLACES, which is the other half and is the stages'
 * rule rather than the hard bake's. `seededHardBake` fills an empty box and
 * never overwrites, because a resist's standard bake is a fact about the
 * material that happens to be readable; asking for a recipe is asking for its
 * conditions, exactly as asking for a second cleaning recipe replaces the
 * sequence, and a pick that left every figure the designer had typed in place
 * would be a control that visibly does nothing. After the copy the values are
 * theirs: 사용자가 레시피 설정된 디폴트 값을 수정할 수 있음, which is the stored
 * choice recording where they came from and then stopping being authoritative.
 *
 * A KEY ANOTHER READER OF THE SAME PICK ANSWERS FOR IS NOT THIS WALK'S TO
 * WRITE, which is one rule over the three keys it skips. The stage list is
 * `recipeStagesForStep`'s, which tells a recipe publishing no stages from a step
 * nobody has picked for and so cannot wipe a designer's sequence with a list
 * nobody has typed; the deposition method is `recipeVariantForStep`'s, which
 * draws that line in its own words; and the e-beam dose is `lithoDoseDefaultOf`'s.
 * Two writers for one value is the arrangement every table in this file exists
 * instead of, and here it would also be two rules about what a published silence
 * means.
 *
 * THE E-BEAM DOSE IS THE ONE OF THE THREE THAT NO PICK WRITES AT ALL.
 * `EXPOSURE_DOSE_KEY` in step-registry.ts says why a dose on that step is not a
 * value a pick can write, and it is also the one key `recipeOwnershipOf` reports
 * as seeded without being owned, which is the same fact read from the designer's
 * end: a figure the step has no single box for is a figure no edit of theirs can
 * contradict, so changing a dose leaves the recipe named. 도즈를 바꾸는 것은
 * 직접입력으로 바뀌지 않음.
 *
 * Null is "nothing is in play", which covers every step type with no recipe box,
 * a box holding no recipe, and a recipe the offered list cannot resolve. An
 * empty pair of bags is this walk having nothing to copy, which on an exposure
 * is a recipe the manager has published and not yet filled in and is the one
 * case the pane puts a sentence on, because a pick that visibly filled nothing
 * in otherwise reads as the feature being broken. On the four stage recipes it
 * is also what a recipe publishing stages and nothing else reads as, so the
 * pane's sentence for those is `recipeStagesForStep`'s own empty list rather
 * than this; `publishedDefaults` in StepDetail.tsx is where that split is
 * written down. `recipeStagesForStep` draws the same line between null and empty
 * and says it in its own words.
 */
export interface RecipeSeed {
  readonly params: Readonly<Record<string, unknown>>;
  readonly materials: Readonly<Record<string, Choice>>;
}

export function recipeSeedOf(
  stepType: StepType,
  recipes: readonly { readonly id: number; readonly details: CatalogDetails }[],
  chosenRecipeId: number | undefined,
  /**
   * What the lab offers right now, per catalog key, for the two boxes this seed
   * fills. A missing catalog reads as offering nothing, which drops its answer.
   *
   * A DEFAULT THAT CANNOT BE SAVED IS WORSE THAN NO DEFAULT, which is
   * `readStepMaterials`' own sentence about exactly this value. That guard
   * refuses an id naming no live row and does not drop it, so a recipe still
   * naming a resist the lab has withdrawn would seed an id the designer's every
   * later save answers 400 to, with the box showing nothing they can clear: the
   * step never named it, so it is not `kept` either. Dropped here instead, which
   * is the half of that guard's two answers this caller is.
   */
  offered: Readonly<Record<string, readonly { readonly id: number }[]>>,
): RecipeSeed | null {
  const catalogKey = recipeChoiceCatalogOf(stepType);
  if (catalogKey === null || chosenRecipeId === undefined) return null;
  const recipe = recipes.find((option) => option.id === chosenRecipeId);
  if (recipe === undefined) return null;

  const draft = PLANNED_STEP_PARAMS[stepType];
  const copiedElsewhere = new Set(
    [RECIPE_STAGES_KEY, stageVariantKeyOf(stepType), EXPOSURE_DOSE_KEY].filter(
      (key) => key !== null,
    ),
  );
  const params: Record<string, unknown> = {};
  const materials: Record<string, Choice> = {};
  for (const field of detailFieldsOf(catalogKey)) {
    if (copiedElsewhere.has(field.key)) continue;
    const value = recipe.details[field.key];
    if (value === undefined || value === null) continue;
    if (field.kind === "choice") {
      // `readStoredChoice` is the whole guard. It answers null for a blank 기타
      // as well as for an unreadable value, so there is no second test here.
      const named = readStoredChoice(value);
      if (named === null) continue;
      if (named.kind === "listed" && !(offered[field.catalog] ?? []).some((o) => o.id === named.optionId)) {
        continue;
      }
      materials[field.catalog] = named;
      continue;
    }
    // Held to the step's own draft guard, for the materials' reason one arm up.
    // A stored figure carries no bound, which is what `STORED` is for, so a
    // hand-edited row or a bound narrowed since could otherwise seed a number
    // the save refuses. It replaces rather than fills, so such a figure would
    // type over a good one and then block every save.
    if (!draft.safeParse({ [field.key]: value }).success) continue;
    params[field.key] = value;
  }
  /**
   * A FIGURE THE STEP WOULD NOT DRAW IS DROPPED, WHICH IS D311, AND IT IS READ
   * HERE RATHER THAN REFUSED AT THE WRITE.
   *
   * `WRITE.coating_recipe` accepts a bake temperature with no bake answer and
   * says why in as many words: a manager writes the name down and fills the
   * numbers in as the lab measures them, which is what every entry in this
   * table is partial for. So the permissiveness is the decision and the defect
   * is downstream of it. Such a figure used to land in the draft, where
   * `GATED_BY` draws no box for it until the chip is answered as baked: the
   * designer saw nothing, could clear nothing, and `wireOf` filtered it out of
   * the row. A value nobody can see and nobody stores is not a default.
   *
   * ASKED OF THE SEED AND NOT OF ONE KEY, which is why it cannot be the guard
   * one line up. `draft.safeParse({ [key]: value })` holds one figure to the
   * step's bounds, and a gate refinement needs the answer in the same object to
   * fire at all, so a lone figure passes its own bound and the gate never looks.
   * The whole seed is what the step would be handed, so the whole seed is what
   * the gate reads.
   *
   * ONE PASS AND NOT A LOOP TO A FIXED POINT. A gate on this surface reads an
   * answer the field table declares, and `flow-field-places.test.ts` and
   * `GATED_BY`'s own shape keep an answer from being gated by a figure, so
   * dropping a figure cannot close a gate that was open. The day a gate's own
   * answer is itself gated, that test is where it fails.
   *
   * The same reading is what `photo_recipe`'s PEB needed, which the row filed
   * beside this one: both relied on a manager publishing the answer with the
   * figures and nothing made them.
   */
  const drawn = Object.fromEntries(
    Object.entries(params).filter(([key]) => offersParam(stepType, key, params)),
  );
  return { params: drawn, materials };
}

/**
 * The dose a newly added e-beam exposure opens at, or null.
 *
 * 새로 레이어를 추가할 때 디폴트로 설정되는 도즈값이 이 레시피에 속한 값으로
 * 설정됨. READ AT THE MOMENT THE DESIGNER PRESSES +, rather than written onto the
 * step when the recipe was picked, and the owner's sentence is why: a step holds
 * several doses and the recipe holds one, so there is no single box on the step
 * for it to land in. A pick that wrote it into the first dose would also be a
 * pick that typed over a figure somebody had measured.
 *
 * It is therefore not a default that outlives the choice. A recipe the lab
 * withdraws stops answering this and every dose already on the step keeps its
 * own figure, which is the same direction every other reading of a withdrawn
 * recipe takes: what was copied stays and what was not is no longer offered.
 *
 * Null for the photolithography step as well as for the other nine, which falls
 * out of the field table rather than being tested here: one flood of light is
 * one dose, so that recipe publishes `exposureMjCm2` and the step records it,
 * and `recipeSeedOf` above writes it like any other figure.
 */
export function lithoDoseDefaultOf(
  stepType: StepType,
  recipes: readonly { readonly id: number; readonly details: CatalogDetails }[],
  chosenRecipeId: number | undefined,
): number | null {
  const catalogKey = lithoRecipeCatalogOf(stepType);
  if (catalogKey === null || chosenRecipeId === undefined) return null;
  if (!detailFieldsOf(catalogKey).some((field) => field.key === EXPOSURE_DOSE_KEY)) return null;
  const recipe = recipes.find((option) => option.id === chosenRecipeId);
  if (recipe === undefined) return null;
  const dose = recipe.details[EXPOSURE_DOSE_KEY];
  if (typeof dose !== "number") return null;
  /**
   * Held to the bound the exposure's own box takes rather than to a bound of
   * its own, which is `recipeSeedOf`'s rule for a seeded figure and for
   * its reason: a stored figure carries no bound, and a dose this offered and
   * the save refused would make the designer's own add gesture unsaveable.
   *
   * Asked as a one-group list through the step's own draft guard, because the
   * group's schema is a member of `exposuresSchema` and not reachable as a
   * part. One group naming a dose and no layers is exactly what the add makes,
   * so this is the shape being checked rather than a proxy for it.
   */
  return PLANNED_STEP_PARAMS[stepType].safeParse({ exposures: [{ [EXPOSURE_DOSE_KEY]: dose }] }).success
    ? dose
    : null;
}

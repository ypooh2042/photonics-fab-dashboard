import { z, type ZodType } from "zod";
import type { DictKey, Lang } from "@/lib/i18n";
import { choiceSchema, readStoredChoice, type Choice } from "./choice";
import {
  alignMarksSchema,
  exposureKindSchema,
  storedAlignMarksSchema,
  storedExposureKindSchema,
} from "./exposure-alignment";
import { displayNameFor } from "./person-name";
import { SI_PREFIX_SYMBOLS, type SiPrefix } from "./units";

/**
 * What a fabrication step can be, and what a step of each kind records.
 *
 * This module is the code half of one split: code owns the structure, rows own
 * the vocabulary. Nothing here reads the database, so a client component can
 * import it, and lib/beta/step-catalog.ts is the only module that issues SQL
 * against the option rows.
 *
 * A step type is in code because its parameter schema is code. An admin cannot
 * add a twelfth type from inside the site, and that is the point: a type with no
 * parameter schema is a step nothing can validate and no page can draw. The
 * vocabulary inside a step, which cleaning chemistries the lab stocks and which
 * resists it spins, is rows, because that list changes on a lab timescale and
 * changing it should not be a deploy.
 */

export const STEP_TYPES = [
  "chip_prep",
  "cleaning",
  "resist_coating",
  "ebeam_litho",
  "etch",
  "cvd",
  "photolitho",
  "metal_deposition",
  "cmp",
  "dicing",
  "custom",
] as const;

export type StepType = (typeof STEP_TYPES)[number];

/**
 * A named vocabulary, not a step type. 0005_step_registry.sql says why the two
 * are separate; the short of it is that several step types draw on one list.
 *
 * A key is a code constant because STEP_REGISTRY names which catalogs a type
 * draws from. The options inside a catalog are rows.
 *
 * CONSTRAINT: a key is never removed from this list, only left unnamed by every
 * step type. Rows carry the key and rows are kept forever, so deleting a key
 * here would orphan the vocabulary a past step used, which is the same loss that
 * deleting an option row would cause. A catalog the lab stops using becomes a
 * catalog no step type lists, and its options stay readable.
 */
export const CATALOG_KEYS = [
  "substrate",
  /**
   * A recipe, which is a sequence of stages rather than a material.
   *
   * It is a catalog kind and not a table of its own because a recipe needs
   * every single thing step_catalog_options already carries: two names, dedup,
   * the 제공 중단 lifecycle, the admin form and the i18n for all of it. And
   * details_json already holds a structured list, which is `etch_chemistry`'s
   * gases. `etch_chemistry` is in fact already a recipe stored this way, down
   * to its label reading 식각 레시피.
   *
   * It sits directly above the solutions its stages name, which was the order
   * the admin page rendered all thirteen sections in.
   *
   * THAT ADJACENCY IS NOW WITHIN A TAB RATHER THAN DOWN ONE PAGE. 공정 항목
   * 관리 탭과 공정 레시피 관리 탭을 분리하는게 어떨까 싶음. The two tabs render
   * `catalogKeysOfRole`, which filters this list, so what survives the split is
   * the relative order inside each tab and not the pairing across it. The
   * order still earns its place: it is how a reader of this list sees which
   * vocabularies a recipe draws on, and CATALOG_ROLES is the only thing that
   * now decides which tab each of them lands on.
   */
  "cleaning_recipe",
  "cleaning_chemistry",
  /**
   * A coating recipe, which is a sequence of coats rather than a material, and
   * the second catalog kind to be one. `cleaning_recipe` above says why a
   * recipe is a catalog kind at all.
   *
   * Directly above the resists and protectants its stages name, for the reason
   * the cleaning pair is in that order, which `cleaning_recipe` states once.
   */
  "coating_recipe",
  /**
   * An e-beam lithography recipe, and the first recipe kind that is a set of
   * conditions rather than a sequence of stages. `cleaning_recipe` above says
   * why a recipe is a catalog kind at all.
   *
   * 전자빔리소그래피 레시피에 포함될 항목: 레지스트/현상액/현상시간/노광도즈.
   * 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨.
   *
   * IT NAMES TWO VOCABULARIES AND HAS NO STAGES, which is what keeps it off
   * `RecipeShape`. A clean, a coat, a deposition and a polish each record a
   * `stages` parameter and pick their recipe through `recipe.catalog`; an
   * exposure records no stage list at all, so this one is picked through
   * `catalogs` exactly as `etch_chemistry` is. `CATALOG_ROLES` below is what
   * files it under the recipes anyway, and that record's own comment already
   * carries the argument for the etch recipe word for word.
   *
   * It sits above the two vocabularies it names, which is the order every
   * recipe in this list takes and which `cleaning_recipe` states once. THREE
   * RECIPES NOW SHARE THE RESIST, so the strict one-above-one adjacency the
   * cleaning pair has cannot hold for all of them: 도포 레시피 keeps its place
   * directly above 레지스트 because its stages are the resist's own sequence,
   * and the two lithography recipes stand in the block above the pair rather
   * than between it.
   */
  "ebeam_recipe",
  /**
   * A photolithography recipe, which is `ebeam_recipe` above with the bake a
   * mask aligner's resist gets and the dose in the unit light is measured in.
   *
   * 포토리소그래피 레시피에 포함될 항목:
   * 레지스트/현상액/현상시간/노광량/PEB여부/PEB온도/PEB시간.
   *
   * A SECOND CATALOG AND NOT ONE WITH AN EXPOSURE FIELD ON IT. The two differ
   * in what they publish, which is what `catalog-details.ts` declares: a dose
   * in µC/cm² of charge is not a dose in mJ/cm² of light and never folds into
   * it, and a PEB is not a thing an e-beam resist is given. One catalog would
   * offer every manager every box and leave the entry saying which half to
   * read. It is also what makes each box's list the right list: an e-beam
   * recipe may only name a resist an electron beam writes in, which
   * `resistsForExposure` is the whole of.
   */
  "photo_recipe",
  "resist",
  "developer",
  "etch_chemistry",
  "film",
  /**
   * A deposition recipe, which is a sequence of layers put down rather than a
   * material, and the third catalog kind to be one. `cleaning_recipe` above
   * says why a recipe is a catalog kind at all.
   *
   * It is the first recipe that carries a fact of its own beside its stages.
   * 증착 레시피 단에서 증착 방식을 지정해야 함. 전자빔 증착/스퍼터 중 고르게 함.
   * 1개 증착 레시피는 1개 증착 방식만 대응됨, and that one answer is what
   * decides which boxes each of its stages draws.
   *
   * Directly above the metals its stages name, for the reason the other two
   * pairs are in that order, which `cleaning_recipe` states once.
   */
  "deposition_recipe",
  "metal",
  /**
   * A polish recipe, which is a sequence of polish stages rather than a
   * material, and the fourth and last catalog kind to be one. `cleaning_recipe`
   * above says why a recipe is a catalog kind at all.
   *
   * 이친구도 마찬가지로 연마 레시피/연마 단계/슬러리&패드 항목을 분리. 1개 CMP
   * 스텝에는 1개 연마 레시피 대응 … 1개 연마 레시피에는 여러 개의 연마 단계가
   * 있을 수 있고.
   *
   * Directly above the two catalogs its stages name, for the reason the other
   * three pairs are in that order, which `cleaning_recipe` states once. It is
   * the only recipe with two vocabularies under it.
   */
  "polish_recipe",
  "slurry",
  /**
   * The pad the slurry is pressed through, and the one catalog whose entries are
   * a measurement spelled as a name.
   *
   * 패드는 거칠기 기준으로 분류됨. (ex: 10um pad, 100um pad 등). The number in
   * `10um pad` is the pad's own grain and it is NOT A FIELD ON THE ROW, because
   * the lab buys and asks for pads by that name: it is how the box is labelled
   * on the shelf and what an operator says out loud. A roughness column would be
   * a second place for the same figure to live and a manager would have to keep
   * the two in step, and the name is what a designer picking one recognises.
   * `slurry` beside it carries nothing either, for the reason a metal does: a
   * material is a name, and the figures belong to the recipe that used it.
   *
   * Under `slurry` rather than above it, which is the order the owner names the
   * pair in twice: 1가지 슬러리/패드 조합 and 슬러리&패드 항목을 분리. His one
   * sentence about the form writes the other order, 패드와 슬러리를 선택하고,
   * and what that sentence fixes is the three figures after it: 그 아래에는
   * 왼쪽부터 차례대로 … So the figures' order is stated and the pair's is named
   * two ways, and this takes the spelling he used for the thing itself.
   * `recipe.stageMaterials` is what puts them on screen in this order and is one
   * array literal to flip if he meant the pad first.
   */
  "polish_pad",
  /**
   * A unit a figure can be written in, with the arithmetic that takes it to SI.
   *
   * The owner asked for 각 단위별 SI 단위계 변환식을 관리함, and the operators keep
   * the list as well as the site admin: 아냐 단위 관리는 열어줘도 되긴할듯.
   *
   * A CATALOG KIND AND NOT A TABLE OF ITS OWN, which is `cleaning_recipe`'s
   * reason word for word: a unit needs every single thing step_catalog_options
   * already carries. Two names, because the lab writes `분` and a reader in
   * English wants `min`. Dedup, because two rows reading `mm` are two answers to
   * what a millimetre is. The 제공 중단 lifecycle, because a unit the lab stops
   * writing must stay legible on every step that already used it. The admin form
   * and the i18n for all of it. And `details_json` already holds a structured
   * bag, which is where the two conversion numbers go.
   *
   * IT NAMES NO STEP TYPE AND NO STEP TYPE NAMES IT, which is what makes it the
   * first catalog of a third role. `catalogs` on a step type is the boxes that
   * step draws, and no step picks a unit the way it picks a resist: the custom
   * step's own parameter list records the symbol a designer wrote, and this list
   * is the vocabulary that gives that symbol a meaning. `CATALOG_ROLES` below is
   * where that third answer lives.
   *
   * THE SIXTEEN UNITS ALREADY ON THIS SURFACE ARE NOT IN HERE AND MUST NOT BE.
   * `온도 (°C)`, `식각률 (nm/min)` and the fourteen others are written inside the
   * dictionary entry of a field the registry declares, which is what keeps a
   * box's caption and the line a page prints from drifting apart;
   * flow-fields.test.ts sweeps every one of them. Those are units of code-fixed
   * figures on the other ten step types. This list is what a designer picks for
   * a figure the schema has never heard of, so the two never meet, and nothing
   * here changes a single one of those captions.
   */
  "unit",
] as const;

export type CatalogKey = (typeof CATALOG_KEYS)[number];

/**
 * The two things a metal deposition can be.
 *
 * Values rather than a boolean, which is the owner's call: 리프트오프를
 * 체크박스가 아니라 "리프트오프"/"단순증착" 선택으로. A liftoff patterned the
 * metal by stripping a resist out from under it; a plain deposition put metal
 * over everything. Both are facts about the step, and an unticked checkbox
 * could only ever be the absence of the first.
 *
 * Exported so flow-fields.ts can offer exactly these and step-registry.test.ts
 * can hold the two lists against each other.
 */
export const DEPOSITION_KINDS = ["liftoff", "plain"] as const;

/**
 * The two ways this lab puts metal down.
 *
 * 증착 레시피 단에서 증착 방식을 지정해야 함. 전자빔 증착/스퍼터 중 고르게 함.
 * 1개 증착 레시피는 1개 증착 방식만 대응됨. An evaporator boils a crucible and
 * the operator sets a rate; a sputter strikes an argon plasma and the operator
 * sets a power, a pressure, a flow and a time. Those are different machines with
 * different dials, which is why 증착 방식별로 파라미터 필드가 서로 다르게
 * 나타나도록 설정되어 있어야 함.
 *
 * `ebeam` IS THE STORED TOKEN AND ITS LABEL COVERS TWO MACHINES, AND THE GAP IS
 * DELIBERATE. The lab runs a thermal evaporator beside two electron-beam ones,
 * and the owner decided the two evaporators are one answer here: `thermal
 * evaporator의 경우는 사실 e-beam이랑 크게 다를 게 없어서 말야. 그냥 e-beam에
 * 통합해서 관리하면 어떨까 싶은데.` They are right about the dials. Both boil a
 * crucible under a rate controller, so a thermal stage answers exactly the three
 * boxes `EBEAM_STAGE_FIELDS` asks and a sputter's five do not fit either of
 * them. So `betaFlowDepositionEvaporation` is what a reader picks, and this list
 * is unchanged. **DO NOT "FIX" THIS BY ADDING A THIRD MEMBER.** A third member
 * is a third stage-field arm, a third admin pick and a third `z.enum` value, all
 * of them drawing the same three boxes as the first.
 *
 * THE TOKEN STAYED `ebeam` BECAUSE RENAMING IT IS A MIGRATION. Live rows and
 * published deposition recipes carry the string, `catalog-details.ts`'s
 * `deposition_recipe` schema reads it, and `recipe.variantKey` is `method`, so a
 * rename would have to rewrite stored parameters and catalog details together
 * for a word no reader ever sees. Nobody asked for that. A token is an id here
 * and the label is the sentence.
 *
 * WHAT IS LOST IS WHICH EVAPORATOR RAN THE STEP, and that is the price of the
 * decision rather than a defect to be worked around. A stored `ebeam` no longer
 * distinguishes the thermal evaporator from an electron-beam one, and no stored
 * column anywhere recovers it. A run that needs the distinction writes it in the
 * step's own 이 스텝 메모 (`flow_steps.note`), which is free text and is where a
 * fact nothing models belongs.
 * The day somebody has to query by machine, the honest fix is a field naming the
 * tool rather than a third method, because the method decides which boxes a
 * stage draws and the tool does not.
 *
 * NOT THE SAME QUESTION AS DEPOSITION_KINDS ABOVE, and the two were one word in
 * the dictionary until this arrived. 리프트오프 여부 is how the pattern was
 * made and 증착 방식 is which machine made it, so a liftoff can be sputtered
 * and an evaporation can be blanket. The label above is now 리프트오프 여부 for
 * exactly that reason.
 *
 * A CLOSED SET OF NAMED ANSWERS, which is what `pick` is for in
 * flow-fields.ts: there is no third thing a designer could type, and code
 * branches on the two.
 */
export const DEPOSITION_METHODS = ["ebeam", "sputter"] as const;

export type DepositionMethod = (typeof DEPOSITION_METHODS)[number];

/**
 * Whether a photolithography step baked the resist after exposing it.
 *
 * 소프트 베이크가 아니라 Post Exposure Bake야. PEB 여부를 먼저 선택하고, 예를
 * 선택하면 온도와 시간을 설정할 수 있도록 하는걸로. A post-exposure bake is a
 * different operation from the soft bake the coating step records: the soft bake
 * drives solvent out of a freshly spun film, and the PEB is after the light has
 * been through the mask. On a chemically amplified resist it is what lets the
 * acid the exposure made diffuse and deprotect, and on an i-line resist it
 * smooths the standing wave the reflected light left in the sidewall. Some
 * resists want none at all, which is why the question comes first.
 *
 * A CLOSED PAIR OF NAMED ANSWERS, AND THE THIRD STATE IS GONE. PEB 여부 예/아니오
 * 2가지 선택지만. 기본은 아니오. It used to be three, with "nobody has said yet"
 * beside the two, on the reading that 여부 was a question somebody had to answer.
 * The owner's own answer is that a step either bakes after exposing or it does
 * not, so silence was never a state of the process, and `STORED_STEP_PARAMS`
 * below is where silence is read as 아니오 for every row.
 *
 * STILL A PICK AND NOT A TICK, although it is two answers with a default, which
 * is what a checkbox is. 여부 is the owner's own word and the two answers are
 * what a resist datasheet states; a tick reading `PEB` would make the designer
 * work out that unticked is 아니오 rather than read it. DEPOSITION_KINDS draws
 * the line the other way round and for the opposite reason: it kept three
 * states.
 *
 * Exported so flow-fields.ts can offer exactly these two and flow-fields.test.ts
 * can hold the two lists against each other.
 */
export const PEB_ANSWERS = ["yes", "no"] as const;

export type PebAnswer = (typeof PEB_ANSWERS)[number];

/**
 * 기본은 아니오, written once.
 *
 * `MASK_TYPE_DEFAULT` is the shape and the reason, one process along: the box
 * declares it as its `defaultsTo`, `defaultedParams` writes it onto a draft that
 * says nothing so the gate reads an answer, and `STORED_STEP_PARAMS` below
 * catches an unreadable answer on it. Three readers and one spelling.
 *
 * IT REPLACES `FieldPick.assumed`, WHICH WAS HALF A MECHANISM. That flag marked
 * which answer silence meant inside the field table, and the answer itself was
 * spelled a second time in the `.catch` below, in another module, with nothing
 * holding the two together. A step type that declared the flag and forgot the
 * catch would have shown 아니오 in the box and nothing at all to every reader
 * that never opens the form.
 */
export const PEB_DEFAULT: PebAnswer = "no";

/**
 * Whether the chip was dried before the resist went on.
 *
 * A dehydration bake drives adsorbed water off the surface, because water
 * between the chip and the resist is what a film lifts at later. The lab does it
 * on an oven or a hotplate and sometimes not at all, which is why the question
 * comes before the figures.
 *
 * ITS OWN CONSTANT AND NOT `PEB_ANSWERS`, although the members are the same two
 * strings, which is the line `HARD_BAKE_ANSWERS` already draws beside that one.
 * A question's answers are the question's, so a third answer added to one must
 * not arrive in the others.
 */
export const DEHYDRATION_ANSWERS = ["yes", "no"] as const;

export type DehydrationAnswer = (typeof DEHYDRATION_ANSWERS)[number];

/** 기본은 "아니오", for `PEB_DEFAULT`'s reason and read by the same three. */
export const DEHYDRATION_DEFAULT: DehydrationAnswer = "no";

/**
 * Whether the surface was treated with an oxygen plasma before the resist went
 * on.
 *
 * An RF ashing strips organic residue and raises the surface energy, so the
 * resist wets the chip instead of beading on it. It is a separate decision from
 * the bake above and the lab makes it separately: either, both or neither, which
 * is why the two are two questions and not one with four answers.
 *
 * ITS OWN CONSTANT FOR `DEHYDRATION_ANSWERS`' REASON, one question along.
 */
export const RF_ASHING_ANSWERS = ["yes", "no"] as const;

export type RfAshingAnswer = (typeof RF_ASHING_ANSWERS)[number];

/** 기본은 "아니오", for `PEB_DEFAULT`'s reason and read by the same three. */
export const RF_ASHING_DEFAULT: RfAshingAnswer = "no";

/**
 * The two things an entry in the resist catalog can be.
 *
 * 레지스트와 기타 보호제의 분리 … 별도로 목표 두께가 없고, 실제 패턴이
 * 현상되지 않으므로 분리해 주는게 맞을 듯. A
 * protectant is spun on and soft-baked exactly as a resist is, which is why it
 * belongs in the coating step's vocabulary; what it is not is a thing a pattern
 * develops in, so it has no target thickness and nothing exposes it.
 *
 * ONE CATALOG AND A PROPERTY ON IT, NOT TWO CATALOGS, which is the owner's own
 * scope: 공정 항목 관리에서는 도포 레시피와 레지스트&기타 보호제만이 관리됨. One
 * combined vocabulary, with the distinction stated per entry.
 *
 * A CLOSED SET OF NAMED ANSWERS AND NOT A TICK, which is the line `pick` draws
 * against `flag` in flow-fields.ts and the correction unit 45 made to the
 * deposition kind. Three states are real here: a resist, a protectant, and
 * nobody having said yet, and a tick could not tell the last two apart. The
 * manager is being asked to designate: 공정 항목 관리 단에서 지정해 줘야 하고.
 */
export const RESIST_CLASSES = ["resist", "protectant"] as const;

export type ResistClass = (typeof RESIST_CLASSES)[number];

/**
 * Which way a resist's exposed area goes when it is developed.
 *
 * 레지스트가 Negative / Positive 타입 중 어느 것인지를 공정 항목 관리 단에서
 * 지정해 줘야 하고. A positive resist's exposed area dissolves and a negative
 * one's crosslinks, so the same layout drawn with the wrong tone is the inverse
 * of the chip somebody meant, and the designer reads it nowhere else.
 *
 * Only a resist has one, because the tone is about what develops and nothing
 * develops in a protectant. WRITE.resist in catalog-details.ts is what refuses
 * the pair, so `{class: protectant, tone: positive}` is unrepresentable rather
 * than ignored.
 */
export const RESIST_TONES = ["negative", "positive"] as const;

export type ResistTone = (typeof RESIST_TONES)[number];

/**
 * The two kinds of exposure a resist can be meant for.
 *
 * 전자빔 레지스트와 포토레지스트의 분류 추가 … 전자빔 레지스트로 설정된
 * 레지스트들만 전자빔 공정에 뜨도록 함. A resist is formulated for the thing
 * that writes in it, and the two things this lab writes with are an electron
 * beam and light, so a resist meant for one is not a resist the other exposes.
 *
 * TWO TICKS AND NOT A PICK, which is the line the class and the tone draw the
 * other way: 아무래도 전자빔 레지스트와 포토레지스트 둘 다 속하는 경우도 있으니까,
 * 체크박스로 고르게 하는 게 나을 듯. The answers are not exclusive, so a closed
 * list of named answers would need a third answer meaning both, and the owner
 * says plainly that an entry can be both. Each tick is one claim about the
 * entry and they stand on their own.
 */
export const RESIST_EXPOSURES = ["ebeam", "photo"] as const;

export type ResistExposure = (typeof RESIST_EXPOSURES)[number];

/**
 * What is over the chip while an etch runs.
 *
 * 식각에 마스크 타입 (레지스트 or 하드마스크)를 설정하게 하고. The two are
 * different objects rather than two states of one: a resist is spun on and
 * stripped off, a hard mask is a deposited film patterned by an earlier etch, and
 * the figures that decide whether either survives are read from different places.
 *
 * TWO ANSWERS AND NO THIRD, WHICH IS THE OWNER'S OWN CORRECTION. 마스크 타입은
 * "선택 안 함" 옵션이 없음. 기본은 레지스트. This list read as three states for a
 * while, with silence the third, and the argument for it was that a reading
 * taking silence for 레지스트 would put a hard bake on an etch nobody had
 * answered. He has ruled the other way, and the reason is the feature: an etch
 * succeeds only if its mask survives, and a step allowed to say nothing about
 * its mask is a step this surface cannot answer that for. Almost every etch in
 * this lab is masked by the resist that was just patterned, so 레지스트 is the
 * answer silence meant anyway.
 *
 * So `maskTypeOf` below is total and `MASK_TYPE_DEFAULT` is the one place the
 * default is written. Measured read-only against the live database on
 * 2026-11-24: of the three stored etch steps, two already say `resist` and one
 * says nothing, so the default renames one row's silence rather than claiming
 * anything about a row that disagrees.
 */
export const MASK_TYPES = ["resist", "hardmask"] as const;

/**
 * Whether a resist entry is hard baked, as the lab's standard for it.
 *
 * 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리 적어두고 이게 디폴트로 뜨게
 * 하면 좋겠는데. 예를 들어서 ZEP520A는 하드베이크를 안하고, ma-N 2403은
 * 하드베이크를 하거든? Both halves of that are positive claims about an entry,
 * which is why this is a named answer rather than a tick: three states are real
 * and an unticked box could not tell 안 함 from nobody having written it down
 * yet. RESIST_CLASSES draws the same line for the same reason, and the manager
 * is being asked to designate.
 */
export const HARD_BAKE_ANSWERS = ["yes", "no"] as const;

export type HardBakeAnswer = (typeof HARD_BAKE_ANSWERS)[number];

export type MaskType = (typeof MASK_TYPES)[number];

/**
 * 기본은 레지스트, written once.
 *
 * Three readers need it and they are in two layers, which is why it is a
 * constant rather than a literal in each. `maskTypeOf` below answers it for a
 * row that says nothing; the etch's mask-type field in flow-fields.ts declares
 * it as that box's `defaultsTo`, which is what takes 선택 안 함 off the select
 * and what `defaultedParams` writes onto a draft so the gate reads an answer;
 * and the gate reads that draft. A second spelling of 레지스트 anywhere in that
 * chain is a form whose box and whose gate could come to disagree.
 */
export const MASK_TYPE_DEFAULT: MaskType = "resist";

/** The etch parameter the answer is stored under, typed against the step so a rename fails tsc rather than leaving the gate pointed at nothing. */
export const MASK_TYPE_KEY: keyof StepParams<"etch"> & string = "maskType";

/** The etch parameter naming the material the etch removes, 식각 대상 막. */
export const TARGET_FILM_KEY: keyof StepParams<"etch"> & string = "targetFilm";

/**
 * How thick the mask is, one key per answer.
 *
 * 레지스트 두께 (nm) and 하드마스크 두께 (nm), and THE REASON THERE ARE TWO KEYS
 * IS THE SWITCH. The owner asks for a box on each arm, and one shared key would
 * carry a spun resist's 300 nm over onto a deposited oxide the moment a designer
 * changed their mind about the mask. The thickness is a fact about the film, and
 * the two arms are two films; `EtchMask` in etch-prediction.ts is where the same
 * point is made about the material beside it.
 *
 * Keyed by the answer rather than listed, so the gate, the seed and the reading
 * all index the one record with the mask type they already hold.
 */
export const MASK_THICKNESS_KEYS = {
  resist: "resistThicknessNm",
  hardmask: "hardMaskThicknessNm",
} as const satisfies Readonly<
  Record<MaskType, keyof StepParams<"etch"> & string>
>;

/**
 * Which of the lab's vocabularies each answer's material comes out of.
 *
 * The companion of `MASK_THICKNESS_KEYS` above and keyed the same way, because
 * an answer reaches a pair of boxes and both halves of the pair are read with
 * the one mask type the caller holds. The gate names the same two catalogs, the
 * picker draws whichever it offers, and `etchMaskFor` reads the answer out of it.
 *
 * `satisfies` over `CatalogKey` is what makes a renamed catalog fail tsc here
 * rather than leaving the mask reading pointed at a vocabulary nothing offers.
 */
export const MASK_MATERIAL_CATALOGS = {
  resist: "resist",
  hardmask: "film",
} as const satisfies Readonly<Record<MaskType, CatalogKey>>;

/**
 * The three keys a hard bake is, named once.
 *
 * THEY ARE THE ETCH STEP'S PARAMETER NAMES AND ALSO THE RESIST ENTRY'S DETAIL
 * KEYS, which is what makes the standard condition a spread rather than a
 * mapping table. `RECIPE_STAGES_KEY` is the precedent and says it in full: a
 * catalog entry that publishes a value a step records spells it the step's way.
 *
 * THE ANSWER IS ONE OF THE THREE AND USED TO BE A CONSTANT OF ITS OWN, spelled
 * `HARD_BAKE_ANSWER_KEY` and called a detail key rather than a step parameter.
 * That is false now, which is why it is gone: 하드 베이크 여부 is a box on the
 * etch step, `PEB_KEYS` is the shape it takes, and the gate reads the answer to
 * decide whether the two figures below it exist at all. A resist entry that
 * published the figures and not the answer would seed 110 °C into boxes the pane
 * does not draw.
 *
 * Typed against the step, so renaming any of the three fails tsc here rather
 * than leaving the copy writing keys no box draws.
 */
export const HARD_BAKE_KEYS = {
  answer: "hardBake",
  temperature: "hardBakeC",
  duration: "hardBakeS",
} as const satisfies Readonly<Record<string, keyof StepParams<"etch"> & string>>;

/**
 * The develop time, which both lithography steps record and both lithography
 * recipes publish.
 *
 * `HARD_BAKE_KEYS` ABOVE IS THE SHAPE AND THE REASON, one catalog along: a
 * catalog entry that publishes a value a step records spells it the step's way,
 * which is what makes seeding a spread rather than a mapping table. The
 * intersection of the two step types' keys is what ties it, so renaming
 * `developS` on either one fails tsc here rather than leaving an exposure
 * recipe publishing a key no box draws.
 */
export const LITHO_DEVELOP_KEY: keyof StepParams<"ebeam_litho"> &
  keyof StepParams<"photolitho"> &
  string = "developS";

/**
 * The dose one of an e-beam step's exposures carries, which is the key an
 * e-beam recipe publishes its standard dose under.
 *
 * ONE LEVEL DEEPER THAN EVERY OTHER SEEDED KEY, and that is the owner's own
 * sentence rather than an accident of storage. 새로 레이어를 추가할 때 디폴트로
 * 설정되는 도즈값이 이 레시피에 속한 값으로 설정됨: an e-beam step holds doses
 * rather than a dose, so the recipe's figure is not a value the pick writes
 * onto the step at all. It is what the next dose a designer adds starts at, and
 * `lithoDoseDefaultOf` in catalog-details.ts is the one reader of it.
 *
 * Typed against the group inside the step's own schema, which is what
 * `EXPOSURE_GROUP_FIELDS` in flow-fields.ts already does for the box that types
 * it.
 */
export const EXPOSURE_DOSE_KEY: keyof StepParams<"ebeam_litho">["exposures"][number] & string =
  "doseUcCm2";

/** The dose a photolithography step records, in mJ/cm² of light. One per step, which is why it is a key of the step and not of a group: 포토리소그래피의 경우 단일 dose만 선택되므로. */
export const PHOTO_DOSE_KEY: keyof StepParams<"photolitho"> & string = "exposureMjCm2";

/**
 * The three keys a post-exposure bake is, named once.
 *
 * THEY ARE THE PHOTOLITHO STEP'S PARAMETER NAMES AND ALSO THE RECIPE'S DETAIL
 * KEYS, which is `HARD_BAKE_KEYS`' property and for its reason. The answer is
 * one of them rather than being left implicit, because it is the one the gate
 * reads: GATED_BY in flow-fields.ts withholds the two figures until the step
 * says 함, so a recipe publishing the figures and not the answer would seed two
 * values into boxes the pane does not draw and `wireOf` would drop them again.
 */
export const PEB_KEYS = {
  answer: "peb",
  temperature: "pebC",
  duration: "pebS",
} as const satisfies Readonly<Record<string, keyof StepParams<"photolitho"> & string>>;

/**
 * The three keys a dehydration bake is, named once.
 *
 * `PEB_KEYS` ABOVE IS THE SHAPE AND THE REASON, one process back: the answer is
 * one of the three because it is the one a gate reads, and spelling them the
 * step's way is what would make a recipe's published condition a spread rather
 * than a mapping table.
 */
export const DEHYDRATION_KEYS = {
  answer: "dehydrationBake",
  temperature: "dehydrationBakeC",
  duration: "dehydrationBakeS",
} as const satisfies Readonly<Record<string, keyof StepParams<"resist_coating"> & string>>;

/**
 * The five keys an RF ashing is, named once, for `DEHYDRATION_KEYS`' reason.
 *
 * 예를 골랐을 경우, "RF 파워", "O2 유량", "압력", "시간" 입력란이 아래에 뜸, in
 * the owner's own order, which is also the order the plasma is set up in: the
 * power, the gas, the pressure, and then how long it ran.
 */
export const RF_ASHING_KEYS = {
  answer: "rfAshing",
  power: "rfAshingW",
  oxygen: "rfAshingO2Sccm",
  pressure: "rfAshingMtorr",
  duration: "rfAshingS",
} as const satisfies Readonly<Record<string, keyof StepParams<"resist_coating"> & string>>;

/**
 * What an etch step says is over it, which is 레지스트 for one that says nothing.
 *
 * TOTAL, AND THAT IS THE OWNER'S CALL RATHER THAN A CONVENIENCE. 마스크 타입은
 * "선택 안 함" 옵션이 없음. 기본은 레지스트. It answered `MaskType | null` while
 * silence was a third state, and every caller then carried a branch for a mask
 * nothing could be said about; the branch is gone here instead of eleven times
 * over, and the type is what stops it coming back.
 *
 * A stored value no version of this code wrote reads as the default too, which
 * is the same reading `stageVariantOf` gives such a value one layer down: a JSON
 * column promises nothing about what is in it, and an answer this build cannot
 * name is an answer nobody on this build gave.
 */
export function maskTypeOf(
  params: Readonly<Record<string, unknown>>,
): MaskType {
  const said = params[MASK_TYPE_KEY];
  return (MASK_TYPES as readonly unknown[]).includes(said)
    ? (said as MaskType)
    : MASK_TYPE_DEFAULT;
}

/**
 * The details key each tick is stored under, so the field table and the reader
 * cannot disagree about which box is which.
 *
 * Two keys and not one list, because a tick on this surface writes true or
 * nothing and never false, which is what FieldBoxes enforces and what
 * `ultrasonic` already relies on. That rule is exactly what makes "nobody has
 * said" representable here: with one list, an untick would have to write an
 * empty list, and an empty list and an absent one would be the same row saying
 * two different things.
 */
export const RESIST_EXPOSURE_KEYS = {
  ebeam: "ebeamResist",
  photo: "photoResist",
} as const satisfies Readonly<Record<ResistExposure, string>>;

/**
 * Which exposures this entry is meant for, or null for one nobody has ticked.
 *
 * NULL AND NOT BOTH, which is resistToneOf's shape and is the decision rather
 * than a convenience. Every resist row the lab already holds carries neither
 * tick, because the pair is new, so the caller has to be able to tell silence
 * from an answer: the narrowing reads null as "every exposure may offer it",
 * which is the only non-destructive reading, and the manager's row reads the
 * same null as a sentence saying nobody has said. Reading silence as "neither"
 * would empty both lithography steps' resist boxes on the day this shipped, and
 * returning both would leave the manager no way to learn they had not answered.
 * resistClassOf makes the same call in its own words, and `developersFor` made
 * it before either.
 *
 * NEITHER TICK IS ALSO SILENCE and not a third state. Unticking both says no
 * more than never having ticked, and the row says so again, which is what keeps
 * an entry from quietly falling out of every box a manager can see.
 */
export function resistExposuresOf(details: CatalogDetails): readonly ResistExposure[] | null {
  const ticked = RESIST_EXPOSURES.filter((exposure) => details[RESIST_EXPOSURE_KEYS[exposure]] === true);
  return ticked.length === 0 ? null : ticked;
}

/**
 * What each step type writes a pattern with, for the two types that write one.
 *
 * A TABLE AND NOT A NAME TEST, which is CATALOG_LABEL_ON_STEP's reason beside
 * it: the two facts about these step types that nothing else can derive are
 * what their resist box is called and what writes in the resist, and both are
 * better read off one record than off a condition on a step type's name.
 * `satisfies` is what makes a renamed step type fail tsc here rather than
 * leaving an entry pointed at a step that no longer exists.
 *
 * Every other step type answers null, and that is the honest answer rather than
 * a default. A coat exposes nothing, which is why its own stages pick out of the
 * whole vocabulary, 레지스트&기타 보호제, and an etch names the resist masking it
 * rather than one it is exposing.
 */
const EXPOSURE_OF_STEP: Readonly<Partial<Record<StepType, ResistExposure>>> = {
  ebeam_litho: "ebeam",
  photolitho: "photo",
} satisfies Readonly<Partial<Record<StepType, ResistExposure>>>;

/** What a step of this type writes its pattern with, or null for one that writes none. The one reader, so a step type and the resists its box offers cannot come apart. */
export function exposureOfStep(stepType: StepType): ResistExposure | null {
  return EXPOSURE_OF_STEP[stepType] ?? null;
}

/**
 * Which catalog holds the recipe each lithography step picks.
 *
 * `EXPOSURE_OF_STEP` ABOVE IS THE SHAPE, THE FILE AND THE REASON, about the
 * same two step types. The fact nothing can derive is which of a step's
 * catalogs is its recipe, and the derived reader `recipeCatalogOf` cannot
 * answer it here: that one reads `recipe.catalog`, which only a step type with
 * a stage list has, and an exposure records no stages. So the pair is declared,
 * and step-registry.test.ts holds every entry against the catalogs its step
 * type actually draws on.
 *
 * ONE READER NOW, AND IT IS THE DESIGNER'S PANE. It holds a step type and
 * needs the catalog for the two things only an exposure recipe has: the dose a
 * newly added exposure opens at, and the sentence a recipe with nothing
 * published gets, which on the four stage recipes an empty stage list already
 * says. The inverse used to be exported beside it as `stepTypeOfLithoRecipe`,
 * for the manager's form to narrow a recipe's resist box with. That form asks
 * `stepTypeOfRecipeChoice` instead, because the narrowing is by exposure rather
 * than by step and widening it to all six costs nothing, so there is no second
 * reader left and nothing derives this table backwards.
 *
 * WHICH BOX ON A STEP IS ITS RECIPE BOX IS NO LONGER ONE OF THE TWO, and that
 * is `recipeChoiceCatalogOf`'s whole reason for existing. Reading it off this
 * table answered for the two exposures and silently left the other four out,
 * which is what made a coating pick copy no conditions while the recipe owned
 * eight of them. Anything about a recipe BOX asks that reader; this one answers
 * only about an exposure.
 */
const LITHO_RECIPE_OF_STEP = {
  ebeam_litho: "ebeam_recipe",
  photolitho: "photo_recipe",
} as const satisfies Readonly<Partial<Record<StepType, CatalogKey>>>;

/** Which catalog this step's exposure recipe box draws on, or null for the nine step types that expose nothing. */
export function lithoRecipeCatalogOf(stepType: StepType): CatalogKey | null {
  return (LITHO_RECIPE_OF_STEP as Readonly<Partial<Record<StepType, CatalogKey>>>)[stepType] ?? null;
}

/**
 * Which of the two an entry in the resist catalog is.
 *
 * AN UNSET CLASS READS AS A RESIST, and that is the decision rather than a
 * fallback. Every row the lab already holds has no class on it, because this
 * field is new, so the other reading would do two destructive things on the day
 * it shipped: every lithography step's resist box would go empty until a
 * manager had classified all four entries, and every coating stage would lose
 * its target-thickness box including the one row that already holds a
 * thickness. `developersFor` makes the same call for the same cause, in its own
 * words: reading an empty set as "pairs with nothing" would empty every
 * exposure step's developer box the moment it shipped.
 *
 * It also matches how the owner states it. He names the two entries that are
 * 레지스트가 아님 and says nothing about the rest, so being a protectant is the
 * positive claim and its absence is not one. That is what lets 0034 move the
 * rows without guessing which of them is which, and the admin row says out loud
 * that nobody has classified an entry yet.
 *
 * HERE RATHER THAN IN catalog-details.ts, WHERE THE FIELD ITSELF IS DECLARED,
 * because lib/beta/flow-fields.ts has to ask it to decide which boxes a coating
 * stage draws, and catalog-details.ts imports flow-fields.ts. The shared root is
 * the only module both can reach, which is the same reason `cleaningStagesSchema`
 * is declared here and imported there.
 */
export function resistClassOf(details: CatalogDetails): ResistClass {
  return details.coatClass === "protectant" ? "protectant" : "resist";
}

/** Whether this entry is one of the things a coat puts down that no pattern develops in. The inverse reading of resistClassOf, named because that is the question every caller actually asks. */
export function isProtectant(details: CatalogDetails): boolean {
  return resistClassOf(details) === "protectant";
}

/**
 * The film entry's key for being usable as a hard mask.
 *
 * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거 설정하고.
 * A PROPERTY ON THE FILM CATALOG AND NOT A CATALOG OF ITS OWN, which is
 * RESIST_CLASSES' own line and the owner's scope read the same way: a hard mask
 * is a film the lab deposits with the CVD step that already picks out of that
 * list, and a second vocabulary holding SiO2 would be two rows a manager had to
 * keep in step by hand.
 */
export const HARD_MASK_KEY = "hardMask";

/**
 * Whether this film entry may be named as a hard mask.
 *
 * A TICK AND NOT A PICK, which is where this parts from the resist's class and
 * its bake. Those have three real states because the owner has an answer for
 * both sides; this one does not. 하드마스크 물질도 … SiO2 같은거 설정하고 asks
 * the manager to designate the films that can mask, so a tick is one claim about
 * an entry and the absence of one is the whole of "no". Every other film is a
 * film, which is what it already was.
 *
 * SILENCE IS NOT GENEROUS HERE, which is the opposite call to
 * `resistExposuresOf` and the reason is that the readings are not symmetric. An
 * unticked resist exposure reads as "offer it to both", because the alternative
 * emptied two boxes over a vocabulary the lab was already using. Reading an
 * unticked film as a hard mask would offer the etch step every film the lab
 * deposits, which is the list the owner asked to narrow. So the etch's box is
 * empty until somebody ticks a film, and the ticking is what he asked to do.
 */
export function isHardMask(details: CatalogDetails): boolean {
  return details[HARD_MASK_KEY] === true;
}

/** The tone a resist develops in, or null for one nobody has stated and for every protectant. Read through one function because an unlisted stored value is dropped rather than shown. */
export function resistToneOf(details: CatalogDetails): ResistTone | null {
  const tone = details.tone;
  return (RESIST_TONES as readonly unknown[]).includes(tone) ? (tone as ResistTone) : null;
}

/**
 * How many entries each list control may hold.
 *
 * Exported because the control that offers the add button and the schema that
 * refuses the ninth are two places, and they were wrong in opposite directions
 * on the two hand-written editors this surface used to have: one wrote 8 as a
 * literal, so raising the schema would have left the button refusing, and the
 * other had no cap at all, so a designer could build a ninth entry the server
 * then rejects with a generic message. Both are gone and the shared control
 * reads this.
 *
 * The figure is a cap to catch a paste gone wrong rather than a recipe the lab
 * is held to, which is what every bound in this file is for.
 */
export const MAX_LIST_ENTRIES = 8;

/**
 * One of the layout's layers, which is how every exposure on this surface names
 * a layer.
 *
 * AN ENTRY IS A LAYER AND A DATATYPE AND CARRIES NO DOSE. 노광 레이어 선택 시의
 * dose와 바깥에 있는 dose가 분리되어 있는 이유를 모르겠음. The dose is named
 * outside the list it writes: once per step on a photolitho, and once per
 * exposure group on an e-beam.
 *
 * NOT VALIDATED AGAINST THE LAYOUT HERE, deliberately. A step is storable before
 * the chip names a GDS at all, and a designer who re-uploads is allowed to leave
 * a stored choice naming a layer the new file does not draw. slot-fit.ts
 * intersects the choice with what the file measures and what the slot allows, so
 * a stale entry costs nothing and the booking gate is where a choice that now
 * selects nothing is refused.
 */
const exposureLayerSchema = z.strictObject({
  layer: z.number().int().min(0).max(255),
  datatype: z.number().int().min(0).max(255),
});

/**
 * Which of the layout's layers a PHOTOLITHO step writes.
 *
 * ONE DOSE PER STEP, AND THAT IS THIS LITHOGRAPHY'S OWN RULE RATHER THAN A
 * SHARED ONE. 포토리소그래피의 경우 단일 dose만 선택되므로 여러 레이어를 선택할
 * 수 있도록 하되 1개 도즈만이 단일 스텝에 적용되도록 함. A mask aligner delivers
 * one flood of light through one mask, so the step's own `exposureMjCm2` writes
 * every layer this list names. The e-beam's groups are below and are not this:
 * a column can be stopped, the dose changed and the next pattern written in the
 * same session, which is what makes several doses one step there and not here.
 *
 * OPTIONAL, AND ITS ABSENCE IS A MEANING RATHER THAN A GAP. No list is every
 * layer the slot's requirement set allows, at the step's own dose, which is what
 * every row written before this field means and what a new exposure starts as. A
 * designer who wants the default writes nothing.
 *
 * One entry is legal and is the ordinary single-layer write. Zero is not, which
 * is what makes "I unticked everything" the absent state rather than an empty
 * list that would price an exposure of nothing. An emptied stage list is
 * dropped on the way out for the same reason.
 */
const exposedLayersSchema = z.array(exposureLayerSchema).min(1).max(MAX_LIST_ENTRIES).optional();

/**
 * The doses one E-BEAM step writes, each with the layers it writes.
 *
 * 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어
 * 지정해주는 식으로, and before that 1개 dose에 여러 개 레이어를 지정하는 식으로
 * 가야 함. The owner's sentence is about the DIRECTION of the relation: a dose
 * owns layers rather than a layer owning a dose. It was once read as a step
 * owning one dose, which is a different claim and a false one, and the shape
 * that shipped from it could not say what one e-beam session ordinarily does,
 * which is write fine gratings at one dose and coarse pads at another. Forcing
 * that into two steps makes the lab book two slots and pay two reservations for
 * one loading.
 *
 * `beamCurrentNa` and `developS` stay on the step and are deliberately not in
 * here. The column runs at one current, which the slot fixes anyway, and the
 * develop is one bath the whole chip goes into once.
 *
 * AT LEAST ONE GROUP, because a step with no group is not an exposure: there
 * would be no dose to price it from. The cap is MAX_LIST_ENTRIES, for the reason
 * every list on this surface is capped. A step nobody has costed yet carries the
 * key not at all, which is what PLANNED_STEP_PARAMS relaxes and what a flow laid
 * out before it is priced needs.
 *
 * ONE LAYER MAY BE IN SEVERAL GROUPS, AND THE BEAM WRITES IT ONCE PER GROUP. The
 * owner, 2026-12-22: 똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록 해줄 수
 * 있어? 그니까 여러 레이어 중복으로 노광 스텝에 둘 수 있도록. That is a dose test,
 * and it replaced the rule this schema refused such a step by, 같은 레이어는
 * 동일한 도즈로 노광됩니다.
 *
 * AN OMITTED `layers` IS EVERY PATTERN LAYER, WHATEVER THE OTHER GROUPS NAME, so
 * a group's layers are read off that group alone and any number of groups may
 * leave them off. It used to be the layers no other group claimed. Under that
 * reading a second dose naming the layer of a one-layer layout took it away from
 * the first, which had named none, so the very step the owner asked for would
 * have been priced and written at one dose.
 *
 * Absence and not a stored list of every layer, because a stored list goes stale
 * the moment the layout is re-uploaded with a layer more.
 */
const exposuresSchema = z
  .array(
    z.strictObject({
      // µC/cm² of charge, which is the e-beam's own unit and never the mask
      // aligner's mJ/cm². The bound is the step's old one, because it is a bound
      // on a dose and the dose has only moved.
      doseUcCm2: z.number().positive().max(10_000),
      layers: z.array(exposureLayerSchema).min(1).max(MAX_LIST_ENTRIES).optional(),
    }),
  )
  .min(1)
  .max(MAX_LIST_ENTRIES);

/**
 * The same field read off a row, with the shape enforced and none of the
 * bounds, which is STORED_STEP_PARAMS's whole rule.
 *
 * A layer number outside 0..255 is history rather than a page that throws, and
 * an entry whose layer or datatype cannot be read is dropped rather than
 * carried. Only the write path makes one and it demands both, so such an entry
 * is a row nothing wrote through this surface, and carrying it would put a box
 * on the form that no save could accept. That is the answer every stage list
 * gives a stage naming no material, for the same reason.
 *
 * A per-layer `doseUcCm2` is dropped here by having no key for it, which is the
 * same door `accelKv` and `apertureUm` left through. 0032 takes it off the rows.
 */
const storedExposedLayersSchema = z
  .array(z.object({ layer: z.number().optional(), datatype: z.number().optional() }))
  .transform((rows) =>
    rows.flatMap(({ layer, datatype }) =>
      Number.isInteger(layer) && Number.isInteger(datatype)
        ? [{ layer: layer as number, datatype: datatype as number }]
        : [],
    ),
  );

/**
 * The e-beam's exposure groups read off a row, with the shape enforced and none
 * of the bounds, which is STORED_STEP_PARAMS's whole rule.
 *
 * A dose outside 0..10000 is history rather than a page that throws, and an
 * omitted `layers` stays omitted, because absence is the meaning `exposuresSchema`
 * gives it rather than a gap to fill in.
 *
 * A GROUP WHOSE DOSE CANNOT BE READ IS DROPPED, which is the same answer the
 * layer list above gives an entry missing its datatype and for the same reason.
 * Only the write path makes a group and it demands a dose, so such a group is
 * one nothing wrote through this surface, and carrying it would put a card on
 * the form with a dose box no save could fill. The cost is that a hand-edited
 * row loses that group's layers on its next save, which every stored reader in
 * this file pays the same way.
 */
const storedExposuresSchema = z
  .array(
    z.object({
      doseUcCm2: z.number().optional(),
      layers: storedExposedLayersSchema.optional(),
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ doseUcCm2, layers }) =>
      typeof doseUcCm2 === "number" && Number.isFinite(doseUcCm2)
        ? [layers === undefined ? { doseUcCm2 } : { doseUcCm2, layers }]
        : [],
    ),
  );

export type DepositionKind = (typeof DEPOSITION_KINDS)[number];

/**
 * The one parameter name a stage list ever takes.
 *
 * ONE SPELLING ACROSS EVERY STEP TYPE THAT HAS STAGES, deliberately, because
 * every reader that walks a stage list holds the step type as a value and
 * would otherwise need a per-type lookup to find the list at all. A clean, a
 * coat, a deposition and a polish are all a sequence of stages, so they are all
 * `stages`.
 *
 * Typed against every step type that records them, so renaming the parameter on
 * any one of them fails tsc here rather than leaving every walker reading a key
 * nothing writes. The intersection is complete at four: every step type the
 * owner gave a recipe is named below, so the shared spelling is now a
 * compile-time fact about the whole surface rather than about three of it.
 */
export const RECIPE_STAGES_KEY: keyof StepParams<"cleaning"> &
  keyof StepParams<"resist_coating"> &
  keyof StepParams<"metal_deposition"> &
  keyof StepParams<"cmp"> &
  string = "stages";

/**
 * What one stage of a cleaning recipe records.
 *
 * THE SOLUTION IS KEYED BY ITS OWN CATALOG KEY, which is the rule every stage
 * list keeps: a stage names one option out of each catalog its step type lists
 * in `recipe.stageMaterials`, under that catalog's own key. That is what lets
 * one walker collect every option id a step's stages name without a table
 * saying which key holds which catalog, and it is why a deposition's layers
 * became stages with their `metal` key unmoved.
 *
 * ONLY THE SOLUTION IS REQUIRED. The numbers are optional for the reason every
 * field on a catalog entry is: the manager publishes the sequence and fills the
 * figures in as the lab measures them, so a recipe whose second stage has no
 * time yet has to be publishable. That matters more here than anywhere else,
 * because these same stages are copied onto a step the moment a designer picks
 * the recipe, and a default this schema accepted and the step refused would
 * seed a form that can never save.
 *
 * `ratioText` IS A STRING AND NOT TWO NUMBERS, at the owner's word: 구성비율에
 * 관해서 구체적인 수치를 적는 게 아니라 텍스트로 (ex: 황산(98%):과산화수소수(30%)=3:1)
 * 적어는게 좋을것같음. A piranha is 3:1 by volume of two things that each carry
 * their own concentration, and the lab writes that as one line. 80 characters
 * to match the box the shared control renders, which is the rule
 * catalog-details.ts states for every material field: a value that types in is
 * a value that saves.
 *
 * `ultrasonic` IS ABSENT OR TRUE AND NEVER FALSE, which the control enforces by
 * dropping the key when the box is unticked. 초음파 처리 여부 is a thing that
 * either happened or did not, so absence is the whole of "no" and a stored
 * `false` would be a second spelling of it. It is read as a boolean rather than
 * as `true` so a hand-edited row carrying `false` still reads.
 */
const cleaningStageSchema = z.strictObject({
  cleaning_chemistry: choiceSchema,
  ratioText: z.string().trim().min(1).max(80).optional(),
  temperatureC: z.number().min(-200).max(1_500).optional(),
  durationMin: z.number().positive().max(1_440).optional(),
  ultrasonic: z.boolean().optional(),
});

export type CleaningStage = z.infer<typeof cleaningStageSchema>;

/**
 * ONE SCHEMA WITH TWO HOMES, and that is the whole of Decision 2.
 *
 * A cleaning recipe's published stages and a cleaning step's own stages are the
 * same shape, because picking the recipe copies the first into the second. They
 * share one object rather than two declarations that happen to agree, so the
 * copy is a spread that cannot be wrong and there is no second list of keys to
 * keep in step. catalog-details.ts imports this for the recipe's details_json.
 *
 * One stage is legal and is the ordinary single-soak clean. Zero is not,
 * because a clean with no stage is not a clean, which is the same line
 * resist_coating's spin stages draw. Eight is the cap every list on this
 * surface takes, to catch a paste gone wrong rather than to hold the lab to a
 * recipe.
 */
export const cleaningStagesSchema = z.array(cleaningStageSchema).min(1).max(MAX_LIST_ENTRIES);

/**
 * The read side of a stored stage list: the shape enforced and none of the
 * bounds, which is the line STORED_STEP_PARAMS draws for every parameter.
 *
 * A stage whose solution cannot be read is dropped rather than carried, which
 * is the answer every stage list on this surface gives and is the same
 * reasoning: only the write path makes a stage and it demands a
 * solution, so such a stage is a row nothing wrote through this surface, and
 * carrying it would put a card on the form that no save could ever accept.
 * 0033 therefore declines to build one, and says in its own comment what it
 * leaves on the row instead.
 *
 * `.optional()` ON THE CHOICE IS LOAD-BEARING. In zod 4 a bare `z.unknown()` is
 * not optional for key presence, so a stored stage of `{"durationMin":10}`
 * would fail with `invalid_type` and `stepFrom`, which parses rather than
 * safeParses, would turn that into a 500 on the chip page for every reader.
 * storedDepositionStagesSchema's own comment records the round that cost.
 */
export const storedCleaningStagesSchema = z
  .array(
    z.object({
      cleaning_chemistry: z.unknown().optional(),
      ratioText: z.string().optional(),
      temperatureC: z.number().optional(),
      durationMin: z.number().optional(),
      ultrasonic: z.boolean().optional(),
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ cleaning_chemistry, ...rest }) => {
      const solution = readStoredChoice(cleaning_chemistry);
      return solution === null ? [] : [{ cleaning_chemistry: solution, ...rest }];
    }),
  );

/**
 * What one stage of a coating recipe records.
 *
 * ONE STAGE IS ONE COAT, which is the correction. The spin stages this replaces
 * were the rpm steps inside a single coat and the bake sat outside the list, so
 * two coats shared one temperature: 현재의 여러 번 코팅에 대응하는 스핀 단계는
 * 폐기. 여러 번 도포하는데 소프트 베이크 온도가 1개만 대응되는 이상한 형태임. A
 * stage now carries its own material, its own spin, its own bake and its own
 * target thickness, so an adhesion prime at 150 °C followed by a resist at
 * 180 °C is one step that says what it is.
 *
 * THE MATERIAL IS KEYED BY ITS OWN CATALOG KEY, which is the rule
 * cleaningStageSchema states and the reason stageChoicesOf needs no table.
 * 1개 도포 단계에는 1개 레지스트 or 기타 보호제만이 대응됨.
 *
 * ONLY THE MATERIAL IS REQUIRED, INCLUDING THE SPEED, for cleaningStageSchema's
 * reason and it matters here for the same one: a manager publishes the sequence
 * and fills the figures in as the lab measures them, and these stages are copied
 * onto a step the moment a designer picks the recipe, so a default this accepted
 * and the step refused would seed a form that can never save. An rpm is what a
 * coat is most obviously made of and it is optional anyway, because the
 * alternative is a designer who has just picked a resist being told their step
 * is unsaveable until they type a speed.
 *
 * `thicknessNm` IS IN THE SCHEMA FOR EVERY STAGE AND ON SCREEN FOR A RESIST'S,
 * which is the one place the box and the bound part company. 기타 보호제가 아닌
 * 레지스트는 목표 두께도 설정이 가능함. Whether a stage's material is a resist is
 * a fact about a row in step_catalog_options, and a Zod schema over a parameter
 * bag cannot read one, so the card is what withholds the box and
 * STAGE_CARDS.resist_coating is where that is written down. The schema keeping
 * the key is also what lets the row a designer wrote before they switched a
 * stage to a protectant still parse.
 *
 * `durationS` IS HERE ALTHOUGH HIS LIST DOES NOT NAME IT, and its own comment
 * below says why: the lab records one and the structural defect he named is not
 * about it. 0034 carries it across.
 */
const coatingStageSchema = z.strictObject({
  resist: choiceSchema,
  rpm: z.number().int().positive().max(12_000).optional(),
  /**
   * How long the chip was held at that speed.
   *
   * 600 s, which is the bound the spin stage this replaces carried, because it
   * is the same quantity about the same machine.
   *
   * IT IS HERE AGAINST THE OWNER'S OWN LIST, which names 스핀 속도(rpm)와
   * 가속도(rpm/s), 소프트 베이크 온도와 시간 and no spin time. His data is the
   * reason: the one filled coating row the lab holds records a duration beside
   * its rpm, so the lab does write one down. He was describing a change of
   * STRUCTURE, which is that one bake served two coats, rather than auditing
   * which fields exist, and retiring a measured figure is not part of that fix.
   * The old schema required this one, so dropping it would have been a
   * regression his sentence did not ask for.
   */
  durationS: z.number().int().positive().max(600).optional(),
  /**
   * rpm per second. A spinner ramps, and 500 rpm/s to 5000 rpm is a different
   * film from 5000 rpm/s to the same speed: the ramp is where the solvent thins
   * and the edge bead forms.
   *
   * 30000 is a cap to catch a mistyped order of magnitude, which is what every
   * bound in this file is for, and the figure has a second reason the others do
   * not. It is five digits, and the shared `digits` box shows five: `drive
   * fields` measures 54px of room against 59px for a six-digit figure, so a cap
   * that admitted one would be the schema promising a value the form clips. No
   * spinner ramps faster than a few thousand rpm/s either way.
   */
  accelRpmPerS: z.number().int().positive().max(30_000).optional(),
  softBakeC: z.number().min(20).max(400).optional(),
  // Seconds beside the temperature it belongs to, because a resist datasheet
  // quotes a bake as 180 °C for 90 s rather than for 1.5 min.
  softBakeS: z.number().int().positive().max(3_600).optional(),
  thicknessNm: z.number().positive().max(100_000).optional(),
});

export type CoatingStage = z.infer<typeof coatingStageSchema>;

/**
 * ONE SCHEMA WITH TWO HOMES, which cleaningStagesSchema explains and this is the
 * second instance of. catalog-details.ts imports this for coating_recipe's
 * details_json, so a default the recipe accepts and the step refuses is
 * unrepresentable rather than tested.
 *
 * One stage is legal and is the ordinary single-coat step. Zero is not, because
 * a coating with no coat is not a coating. Eight is the cap every list on this
 * surface takes.
 */
export const coatingStagesSchema = z.array(coatingStageSchema).min(1).max(MAX_LIST_ENTRIES);

/**
 * The one box a coating stage draws only for a resist, named once and typed
 * against the stage.
 *
 * 기타 보호제가 아닌 레지스트는 목표 두께도 설정이 가능함. The reason is the
 * owner's and it is about the process rather than about the form: no pattern is
 * developed in a protectant, so there is no thickness it was coated to hit. An
 * adhesion prime is a monolayer and a conductive top coat is washed off.
 *
 * catalog-details.ts's CVD_THICKNESS_KEY does the same job for the one box a
 * film locks, and this is that guard one level down: renaming the field above
 * fails tsc here rather than leaving a card withholding a box that no longer
 * exists. It is here rather than beside that one because flow-fields.ts is what
 * withholds the box and catalog-details.ts imports flow-fields.ts, which is
 * resistClassOf's reason for living here too.
 */
export const COATING_THICKNESS_KEY: keyof CoatingStage & string = "thicknessNm";

/**
 * The read side of a stored coating stage list: the shape enforced and none of
 * the bounds, which is STORED_STEP_PARAMS's whole rule.
 *
 * A stage whose material cannot be read is dropped, which is
 * storedCleaningStagesSchema's answer and is the same reasoning.
 *
 * `.optional()` ON THE CHOICE IS LOAD-BEARING, for the reason the cleaning
 * reader records: in zod 4 a bare `z.unknown()` is not optional for key
 * presence, so a stored stage of `{"rpm":3000}` would fail with `invalid_type`
 * and `stepFrom`, which parses rather than safeParses, would turn that into a
 * 500 on the chip page for every reader.
 */
export const storedCoatingStagesSchema = z
  .array(
    z.object({
      resist: z.unknown().optional(),
      rpm: z.number().optional(),
      durationS: z.number().optional(),
      accelRpmPerS: z.number().optional(),
      softBakeC: z.number().optional(),
      softBakeS: z.number().optional(),
      thicknessNm: z.number().optional(),
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ resist, ...rest }) => {
      const material = readStoredChoice(resist);
      return material === null ? [] : [{ resist: material, ...rest }];
    }),
  );

/**
 * What one stage of a deposition recipe records.
 *
 * ONE STAGE IS ONE METAL, which is the correction. 현재의 여러 번 증착에
 * 대응하는 증착 단계는 폐기. 여러 번 증착하는데 증착 속도 1개만 대응되는 이상한
 * 형태임. The layers this replaces each named a metal and a thickness and the
 * rate sat OUTSIDE the list, so a Ti adhesion layer and the Au over it shared
 * one rate, which is not a thing that can be true: an adhesion layer is laid
 * down slowly on purpose. A stage now carries its own metal and its own
 * figures.
 *
 * THE METAL IS KEYED BY ITS OWN CATALOG KEY, which is the rule
 * cleaningStageSchema states, and here the key did not have to move at all: a
 * layer already named its metal under `metal`, which is what makes this
 * reshape key-preserving. 1개 증착 단계에는 1개 증착 물질만이 대응됨.
 *
 * EVERY FIGURE OF BOTH METHODS IS IN ONE SCHEMA AND ONLY ONE METHOD'S ARE ON
 * SCREEN, which is the line coatingStageSchema's `thicknessNm` already draws and
 * this is the wider case of it. 증착 방식별로 파라미터 필드가 서로 다르게
 * 나타나도록 설정되어 있어야 함: an evaporation records
 * `rateAPerS` and nothing else, and a sputter records the four below it. Which
 * it is is a fact about the RECIPE rather than about the stage, so a schema over
 * one stage's bag cannot read it; STAGE_CARDS.metal_deposition is what withholds
 * the boxes and `recipe.variantKey` is what tells it where to look.
 *
 * The schema keeping both sets is also what lets a stage survive its method
 * changing. The method is one control for up to eight stages and five figures
 * each, so a switch that dropped what the new method does not draw would let one
 * select destroy forty values; it is reversible by re-answering the same select
 * instead, and `written` below prints exactly the figures the step's own method
 * draws. That is the opposite call from the one a coating stage makes when its
 * MATERIAL changes, and the two differ in both blast radius and subject: a
 * stage's material is what that stage puts down, so a figure measured against
 * the old one is a fact about a different coat.
 *
 * ONLY THE METAL IS REQUIRED, for cleaningStageSchema's reason. These stages are
 * copied onto a step the moment a designer picks the recipe, so a default this
 * accepted and the step refused would seed a form that can never save.
 *
 * THERE IS NO rateAPerS ON A SPUTTER STAGE AND NO powerW ON AN EVAPORATION, and
 * that is the owner's own split rather than this file's. Nothing is retired by
 * it: `rateAPerS` is still here, as the one figure an evaporation records, and
 * no live or backup row carries one at all, which 0035 measured.
 */
const depositionStageSchema = z.strictObject({
  metal: choiceSchema,
  /**
   * Ångström per second, which is the one dial an evaporation has, by either
   * machine. The crucible's power is swept by the controller to hold this rate, so
   * the rate is what the operator sets and the power is what the tool does.
   *
   * The bound is the step-level field's own, unchanged, because it is the same
   * quantity measured by the same quartz monitor. 1000 Å/s is 100 nm/s, two
   * orders past anything a lab evaporator runs.
   */
  rateAPerS: z.number().positive().max(1_000).optional(),
  /**
   * Watts into the target. The etch recipe's RF and ICP powers take the same
   * cap for the same reason, which is that it catches a mistyped order of
   * magnitude and nothing else; a magnetron on a 2-inch target runs tens to
   * hundreds of watts.
   *
   * positive and not nonnegative, unlike those two: a sputter at 0 W is not a
   * sputter, and an empty box already says nobody has set one.
   */
  powerW: z.number().positive().max(5_000).optional(),
  /** Millitorr of argon in the chamber. The etch recipe's own pressure takes this bound, and it is the same quantity on the same kind of gauge. */
  pressureMtorr: z.number().positive().max(10_000).optional(),
  /** Standard cubic centimetres a minute, bounded the way an etch recipe's gas flows are. nonnegative, because a flow of zero is a thing a sheet can state. */
  argonSccm: z.number().nonnegative().max(10_000).optional(),
  /**
   * Nanometres the stage is meant to reach, and the one outcome a stage
   * records. 금속 증착에 증착 시간 파라미터는 제외. 목표 두께만(어차피 증착
   * 과정에서 quartz 진동자가 두께를 잼): the monitor closes the shutter at the
   * thickness, so the time is whatever that took and nobody sets it.
   *
   * 10 µm, which is five digits, and the figure is the one `accelRpmPerS`
   * already chose for its own reason: the shared `digits` box shows five.
   * Measured on this card through the page, `drive fields` gives it 54px of
   * room against 59px for a six-digit figure, so a cap admitting one would be
   * the schema promising a value the form clips, and at `max(100_000)` it did,
   * by 5px. The layer thickness this replaces was `max(1_000_000)` and drew its
   * own box.
   *
   * It is also the honest cap for the quantity. A thick bond pad is about a
   * micron of evaporated gold, so 10 µm is already an order past anything a
   * crucible holds, and the bound is here to catch a mistyped order of
   * magnitude rather than to encode a recipe. No stored row anywhere carries a
   * metal thickness at all, which 0035 measured, so nothing on disk is narrowed
   * by it.
   */
  thicknessNm: z.number().positive().max(10_000).optional(),
});

export type DepositionStage = z.infer<typeof depositionStageSchema>;

/**
 * ONE SCHEMA WITH TWO HOMES, which cleaningStagesSchema explains and this is the
 * third instance of. catalog-details.ts imports this for deposition_recipe's
 * details_json, so a default the recipe accepts and the step refuses is
 * unrepresentable rather than tested.
 *
 * One stage is legal and is the ordinary single-metal deposit. Zero is not,
 * because a deposition with no metal is not a deposition. Eight is the cap
 * every list on this surface takes.
 */
export const depositionStagesSchema = z.array(depositionStageSchema).min(1).max(MAX_LIST_ENTRIES);

/**
 * The read side of a stored deposition stage list: the shape enforced and none
 * of the bounds, which is STORED_STEP_PARAMS's whole rule.
 *
 * A stage whose metal cannot be read is dropped, which is the answer the layers
 * this replaces already gave and for the same reason: only the write path makes
 * a stage and it demands a metal, so such a stage is a row nothing wrote through
 * this surface and carrying it would put a card on the form that no save could
 * accept.
 *
 * `.optional()` ON THE CHOICE IS LOAD-BEARING, and the layers' own comment is
 * where that was measured: in zod 4 a bare `z.unknown()` is not optional for key
 * presence, so a stored stage of `{"thicknessNm":50}` failed with
 * `invalid_type`, and `stepFrom` parses rather than safeParses, which turned it
 * into a 500 on the chip page for every reader.
 *
 * A STORED `durationS` IS DROPPED ON READ, which is STORED_STEP_PARAMS' ordinary
 * answer for a key a later version does not know, and the next save writes the
 * stage without it. The deposition time went on the owner's word (목표 두께만).
 * Measured read-only against the live database: no flow step and no
 * deposition recipe's details carry one, so there is nothing to move and no
 * migration to run.
 */
export const storedDepositionStagesSchema = z
  .array(
    z.object({
      metal: z.unknown().optional(),
      rateAPerS: z.number().optional(),
      powerW: z.number().optional(),
      pressureMtorr: z.number().optional(),
      argonSccm: z.number().optional(),
      thicknessNm: z.number().optional(),
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ metal, ...rest }) => {
      const material = readStoredChoice(metal);
      return material === null ? [] : [{ metal: material, ...rest }];
    }),
  );

/**
 * What one stage of a polish recipe records.
 *
 * ONE STAGE IS ONE SLURRY AND ONE PAD, which is the owner's own unit: 1개 연마
 * 단계에는 1가지 슬러리/패드 조합이 대응되어야 함. A CMP is a chemistry pressed
 * through a mechanism, and a stock removal through a 10 µm pad is a different
 * operation from the same slurry through a 100 µm one, so neither half names the
 * stage alone.
 *
 * BOTH HALVES ARE REQUIRED, which is the one place this schema departs from the
 * three stage schemas above, and the departure is in their rule rather than
 * against it. Each of those says ONLY THE MATERIAL IS REQUIRED, and here the
 * material is a pair: a 조합 missing one half is not a combination, it is half of
 * one, and the figures under it are measured against a stage nothing can
 * identify. A slurry alone would make the stage's own 목표 거칠기 unreadable,
 * because what reaches that roughness is the pad.
 *
 * It costs nothing on disk and it is not a guess that it costs nothing: no
 * database file anywhere, live or in sixty-eight backups, holds a cmp row with
 * any parameter key at all, which 0036 measured. And it costs the designer
 * nothing they cannot see, because a half-named stage is HELD rather than
 * refused. `storableEdit` asks this schema before anything is posted, so the
 * pane reads 저장 보류 and the card names the box that is empty, and nothing is
 * sent. That is already what a stage naming no material at all does on the
 * other three types, so the pair needs no mechanism of its own.
 *
 * HIS THREE FIGURES ARE THE WHOLE SET AND IN HIS ORDER: 그 아래에는 왼쪽부터
 * 차례대로 "연마 시간", "목표 제거 두께", "목표 거칠기". They are also exactly
 * the three the cmp step already recorded, so this reshape retires nothing. A
 * down force, a platen speed and a slurry flow are each a thing a CMP tool
 * sets and not one of them is named by his sentence or carried by a stored row,
 * so none is here: where he did not say, the field is absent rather than
 * invented.
 *
 * EVERY FIGURE IS OPTIONAL, which cleaningStageSchema's own comment reasons out
 * and which the owner states for two of the three himself: "목표 제거 두께"
 * (필수입력 항목아님) and "목표 거칠기" (필수입력 아님). The time is optional for
 * the reason the other two are rather than by his word, because these stages are
 * copied onto a step the moment a designer picks the recipe and a default this
 * accepted and the step refused would seed a form that can never save.
 */
const polishStageSchema = z.strictObject({
  slurry: choiceSchema,
  polish_pad: choiceSchema,
  /**
   * Seconds at the platen. The step's own bound, unchanged, because it is the
   * same quantity on the same tool, which is the call F2's spin time records:
   * a figure moving into a stage keeps the bound it had.
   */
  durationS: z.number().int().positive().max(86_400).optional(),
  /**
   * Nanometres this stage is meant to take off.
   *
   * 1 mm at the step's own bound, and it is narrowed to 10 µm here, which is
   * five digits. MEASURED ON THIS CARD, not inherited: `drive fields` gives this
   * box 54px of room, and the old cap's own widest value `1000000` wants 69px,
   * so at `max(1_000_000)` the schema promised a figure the form clipped by
   * 15px. `9999.9` wants 51px and leaves 3px. depositionStageSchema's
   * thicknessNm found the same wall in the same box.
   *
   * It is also the honest cap for the quantity. A CMP planarises a film, and
   * 10 µm is already several times the thickest film this lab deposits, so the
   * bound catches a mistyped order of magnitude rather than encoding a recipe.
   * No row anywhere carries a removal at all, which 0036 measured, so nothing
   * on disk is narrowed by it.
   */
  removedNm: z.number().positive().max(10_000).optional(),
  /**
   * Arithmetic-mean roughness the stage is meant to reach, in nanometres.
   *
   * nonnegative and not positive, which the step's own field already was: a
   * sheet quoting Ra 0 is a sheet saying the surface is as smooth as the
   * measurement resolves, and an empty box already says nobody has set one.
   *
   * 100 µm at the step's own bound, narrowed to 10 µm for removedNm's reason
   * and on the same measurement: `100000` wants 59px of this box's 54px, so the
   * old cap clipped by 5px, and `1234.5` wants 50px and leaves 4px. A polish
   * this lab gates wafer bonding on is sub-nanometre, so the cap is four orders
   * past anything the number can honestly be.
   */
  roughnessRaNm: z.number().nonnegative().max(10_000).optional(),
});

export type PolishStage = z.infer<typeof polishStageSchema>;

/**
 * ONE SCHEMA WITH TWO HOMES, which cleaningStagesSchema explains and this is the
 * fourth and last instance of. catalog-details.ts imports this for
 * polish_recipe's details_json, so a default the recipe accepts and the step
 * refuses is unrepresentable rather than tested.
 *
 * One stage is legal and is the ordinary single-slurry polish. Zero is not,
 * because a polish with no stage is not a polish. Eight is the cap every list
 * on this surface takes.
 */
export const polishStagesSchema = z.array(polishStageSchema).min(1).max(MAX_LIST_ENTRIES);

/**
 * The read side of a stored polish stage list: the shape enforced and none of
 * the bounds, which is STORED_STEP_PARAMS's whole rule.
 *
 * A STAGE IS DROPPED WHEN EITHER HALF CANNOT BE READ, not when both cannot, and
 * that follows from the write side demanding both. The three readers above drop
 * a stage whose one material is unreadable for a stated reason: only the write
 * path makes a stage and it demands the material, so such a stage is a row
 * nothing wrote through this surface and carrying it would put a card on the
 * form that no save could ever accept. A stage holding a slurry and no pad is
 * exactly that row, so keeping it would be keeping the one thing that reasoning
 * rules out.
 *
 * `.optional()` ON BOTH CHOICES IS LOAD-BEARING, for the reason the three
 * readers above each record: in zod 4 a bare `z.unknown()` is not optional for
 * key presence, so a stored stage of `{"durationS":120}` would fail with
 * `invalid_type` and `stepFrom`, which parses rather than safeParses, would turn
 * that into a 500 on the chip page for every reader.
 */
export const storedPolishStagesSchema = z
  .array(
    z.object({
      slurry: z.unknown().optional(),
      polish_pad: z.unknown().optional(),
      durationS: z.number().optional(),
      removedNm: z.number().optional(),
      roughnessRaNm: z.number().optional(),
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ slurry, polish_pad, ...rest }) => {
      const abrasive = readStoredChoice(slurry);
      const pad = readStoredChoice(polish_pad);
      return abrasive === null || pad === null ? [] : [{ slurry: abrasive, polish_pad: pad, ...rest }];
    }),
  );

/**
 * One figure a custom step records, under a name its designer chose.
 *
 * 기타 공정에 보면 온도/시간 파라미터가 있는데, 기타 공정은 아예 이런거 없애고 …
 * 파라미터 추가/삭제를 넣어서 파라미터를 직접 지정하게 하고, 파라미터 값을 넣을
 * 수 있도록 하기. 단위도 직접 입력. 단위 앞에 붙는 micro/mili/kilo/mega ... 도
 * 선택하게 함.
 *
 * THE WHOLE POINT IS THAT THE REGISTRY DOES NOT KNOW WHAT THIS IS. The other ten
 * step types record figures this file names: a dose, an rpm, a hard bake. A
 * custom step is the one that carries what the lab does and the registry has no
 * word for, and 온도 and 시간 were an answer to "which two of those figures shall
 * we guess". An anneal has a ramp rate, a soak and a cooldown; an implant has an
 * energy, a dose and a tilt; neither fits two boxes. So the NAME is data here
 * and only the shape of a named figure is code.
 *
 * THE UNIT IS A STRING AND NOT A `Choice`, which is the one decision worth
 * reading twice. 단위도 직접 입력 is the owner's own word for it, and the unit
 * catalog beside it is a dictionary rather than a foreign key: the manager
 * publishes `Torr` with its factor, the designer writes `Torr`, and the symbol is
 * what joins them. `listedLikeTyped` already matches a typed answer to a
 * published row by its folded label and deliberately refuses to promote it to an
 * id, which is the same relation one step further on.
 *
 * Three things follow and all three are why a `Choice` would have been wrong.
 * A unit symbol is not a thing the lab stocks one of, so retiring `Torr` must
 * not blank out every step that wrote it, where retiring a resist leaving its
 * id readable is exactly right. A step would otherwise hold an option id in a
 * third place, which `readStackedChoices` says is a hole until something
 * validates it against the rows. And `mm` means the same thing forever, so there
 * is nothing an id buys that the word does not.
 *
 * WHAT THAT COSTS, SAID OUT LOUD: a designer can write `Tor` and nothing will
 * tell them. The catalog is offered to the box as a datalist, so the published
 * symbols are one keystroke away, and a figure whose unit matches no row simply
 * converts to nothing, which is the same answer a unit the manager has not given
 * a factor gets. A select would have bought the spelling and cost 직접 입력.
 *
 * THE PREFIX IS A PICK AND IS SEPARATE FROM THE SYMBOL, so the admin publishes
 * one row per base unit rather than one per magnitude. Nothing stops a designer
 * writing `nm` with no prefix either, and nothing should: lib/beta/units.ts holds
 * the one rule both spellings obey, which is that the prefix's power of ten
 * multiplies whatever the box says.
 *
 * `name` IS THE EMPTY STRING FOR A ROW THE + HAS JUST ADDED, which is
 * `GasFlow.gas`'s own spelling and reason: one agreed way to say "nobody has
 * typed this" that the form may hold and the write guard refuses.
 */
export interface CustomQuantity {
  readonly name: string;
  readonly value?: number;
  readonly unit?: string;
  readonly prefix?: SiPrefix;
}

/**
 * The write guard for one of them.
 *
 * The name is required and nothing else is, which is the line every list on this
 * surface draws: a gas with no name is not a gas and a parameter with no name is
 * not a parameter, while a figure the designer has not measured yet is the
 * ordinary half-filled row. 80 characters to match the box the shared control
 * renders, which is the rule a material field already states.
 *
 * NO BOUND ON THE FIGURE BEYOND BEING A FINITE NUMBER, and that is forced rather
 * than lazy. Every other bound in this file catches a mistyped order of
 * magnitude, which it can do because the file knows what the quantity is. Here
 * the designer chose both the quantity and the unit, so 1e-15 and 1e9 are both
 * real figures and any range this picked would refuse somebody's measurement.
 *
 * A PREFIX WITH NO UNIT IS REFUSED. A prefix is the power of ten in front of a
 * unit, and in front of nothing it says nothing: `µ` alone names no quantity, and
 * a row holding one would render as a select with an answer the line cannot
 * print. A figure with no unit at all is legal and is the dimensionless case, a
 * count or a ratio.
 */
const customQuantitySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    value: z.number().optional(),
    // 16 against the six of `nm/min` and `mJ/cm²`, which is room for a compound
    // unit nobody has written yet and still refuses a sentence pasted in.
    unit: z.string().trim().min(1).max(16).optional(),
    prefix: z.enum(SI_PREFIX_SYMBOLS).optional(),
  })
  .refine((quantity) => quantity.prefix === undefined || quantity.unit !== undefined, {
    error: "a prefix needs a unit to go in front of",
  });

/**
 * The parameters one custom step records.
 *
 * One is legal and is the ordinary case of a step with a single figure. Zero is
 * not, for the reason a clean's stage list refuses it: an empty array stored
 * would be a second spelling of a step nobody has filled in, which is the key's
 * absence. Eight is the cap every list on this surface takes.
 */
export const customQuantitiesSchema = z
  .array(customQuantitySchema)
  .min(1)
  .max(MAX_LIST_ENTRIES)
  .refine((quantities) => quantityProblemOf(quantities) === null, {
    error: "each parameter may be named once",
  });

/**
 * A stored or half-typed value read as a custom step's parameters.
 *
 * Same contract as `resistSelectivitiesOf`, including the part that matters
 * most: a row this cannot read reads as a blank rather than being dropped. The
 * control renders this reader's output on every keystroke, so a row the + has
 * just added and nobody has named has to survive the round trip or the card
 * cannot be used at all. That is the opposite of what every stage list does, and
 * the difference is which side the form is on: a stage demands a material that
 * only the write path can create, so an unreadable stage is a row nothing wrote
 * through this surface, while a nameless parameter is the ordinary state of a
 * card somebody is working on.
 *
 * An unlisted prefix is dropped rather than carried, which is
 * `metal_deposition.kind`'s shape and reason: the box draws from a closed list
 * and a value that is not on it is a select the form cannot show.
 *
 * The array it hands back is mutable, which every stored stage reader on this
 * surface also does and which is forced here: STORED_STEP_PARAMS is held against
 * the write schema's own output by `satisfies`, and a `readonly` array is not
 * assignable to the mutable one zod infers. It is a fresh array either way, so
 * nothing is shared with a caller that could write to it.
 */
export function customQuantitiesOf(value: unknown): CustomQuantity[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const held = (entry ?? {}) as {
      name?: unknown;
      value?: unknown;
      unit?: unknown;
      prefix?: unknown;
    };
    const prefix =
      typeof held.prefix === "string" && (SI_PREFIX_SYMBOLS as readonly string[]).includes(held.prefix)
        ? (held.prefix as SiPrefix)
        : undefined;
    return {
      name: typeof held.name === "string" ? held.name : "",
      ...(typeof held.value === "number" ? { value: held.value } : {}),
      ...(typeof held.unit === "string" && held.unit.trim() !== "" ? { unit: held.unit } : {}),
      ...(prefix === undefined ? {} : { prefix }),
    };
  });
}

/**
 * The read side of a stored parameter list: the shape enforced and none of the
 * bounds, which is STORED_STEP_PARAMS' rule.
 *
 * `.optional()` on every key is load-bearing for `storedCleaningStagesSchema`'s
 * measured reason: in zod 4 a missing key fails with `invalid_type`, and
 * `stepFrom` parses rather than safeParses, so a stored row carrying only a name
 * would be a 500 on the chip page for every reader.
 */
export const storedCustomQuantitiesSchema = z
  .array(
    z.object({
      name: z.string().optional(),
      value: z.number().optional(),
      unit: z.string().optional(),
      prefix: z.string().optional(),
    }),
  )
  .transform((rows) => customQuantitiesOf(rows));

/**
 * What is wrong with a custom step's parameter list, as the one answer the
 * browser can give before the server sees it.
 *
 * `selectivityProblemOf` is the shape and the two problems are the same two, for
 * the same reasons. An unnamed row is a row nobody finished. A name used twice is
 * two answers to one question: the name is the whole of what identifies a figure
 * here, so a step recording 온도 400 and 온도 650 says nothing about which was
 * which, and no reader of the step afterwards can tell them apart. Both are
 * refused by `customQuantitiesSchema` too, so `storableEdit` holds an edit
 * carrying either and the save is never sent; this exists so the pane can name
 * which of the two is holding it rather than leaving a 저장 보류 line to be the
 * whole explanation.
 *
 * THE TWO VALUES ARE NOT ONE VERDICT ON SCREEN, which is D217 and is worth
 * saying here because this return type is where a caller forms the opposite
 * belief. A nameless row is what the + makes and the designer is about to fill;
 * a repeated name is a conflict they have to resolve. `CustomQuantitiesField`
 * holds the grades and says what each one costs.
 *
 * Trimmed and case-folded, which is how `listedLikeTyped` already decides two
 * names are one name.
 */
export type QuantityProblem = "unnamed" | "repeated";

export function quantityProblemOf(
  quantities: readonly { readonly name?: string }[],
): QuantityProblem | null {
  const named = quantities.map((quantity) => (quantity.name ?? "").trim().toLowerCase());
  if (named.some((name) => name === "")) return "unnamed";
  return new Set(named).size === named.length ? null : "repeated";
}

/**
 * Which recipe a step type picks, and which catalogs each of its stages names.
 *
 * ONE OPTIONAL MEMBER AND NOT TWO, because the two facts only exist together: a
 * step type that records no stage list has no recipe to pick either, and a
 * `stageMaterials` with no recipe beside it is a state worth being unable to
 * write down.
 *
 * `stageMaterials` holds one catalog per answer a stage gives, so a polish
 * naming one slurry and one pad passes two. Each is keyed inside the stage by
 * its own catalog key, which cleaningStageSchema says why.
 */
export interface RecipeShape {
  readonly catalog: CatalogKey;
  readonly stageMaterials: readonly CatalogKey[];
  /**
   * The key holding the recipe-level answer that decides which boxes a stage
   * draws, or absent for a recipe whose stages draw the same boxes whatever.
   *
   * ONE KEY READ OUT OF TWO BAGS, which is what makes this a key rather than
   * two readers. 증착 레시피 단에서 증착 방식을 지정해야 함: the manager answers
   * it on the recipe, where it is a field of `details_json`, and picking that
   * recipe copies the answer onto the step, where it is a parameter of the same
   * name. `stageVariantOf` therefore reads a recipe and a step through one
   * walk, exactly as `stageChoicesOf` reads a stage's materials through one.
   *
   * THE STEP KEEPS ITS OWN COPY RATHER THAN ASKING THE RECIPE, and that is the
   * decision rather than a convenience. Two things forced it. A step naming no
   * recipe has none to ask, and 바닥부터 has to mean a designer can build the
   * sequence AND say which machine runs it, or the card draws no figure box
   * ever. That state is 직접입력 now rather than 기타(직접입력), which is a
   * different name for the same absence and not a different state: this member
   * is why the method survives it either way. And a recipe the lab withdraws
   * leaves every step
   * that named it unable to read its own method, so a deposition filled in last
   * year would lose every box the day the manager retires the recipe. Decision 2
   * of the stage design already says a picked recipe stops being authoritative
   * the moment it is copied; the method is part of what is copied.
   */
  readonly variantKey?: string;
}

/**
 * What a catalog kind is, which is the one fact about a catalog that nothing
 * could derive.
 *
 * A `recipe` is a sequence or a set of conditions somebody composes out of
 * other entries. A `material` is a name the lab stocks, which a recipe or a
 * step then names. A `unit` is neither: it is a scale a figure is written in,
 * and what it carries is arithmetic rather than a process or a bottle. Fourteen
 * catalogs split five, eight and one.
 *
 * THE THIRD ROLE IS WHY A UNIT IS NOT FILED UNDER THE MATERIALS, and the
 * argument is this record's own. A material is something the lab stocks and a
 * step or a recipe then names; nothing stocks a millimetre and no step picks one
 * out of a box. Both process tabs are 공정 something, and a unit belongs to no
 * process at all. Rather than bend one of the two words, the question this record
 * asks gets its third answer, and the admin menu puts it where the owner did:
 * 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯.
 *
 * DECLARED FOR ALL THIRTEEN RATHER THAN DERIVED, and the reason is one catalog.
 * `stepTypeOfRecipe` answers for the four recipes a step type picks by name,
 * and `etch_chemistry` is not one of those: an etch step has no stages, so it
 * picks its recipe through `catalogs` and no `recipe.catalog` names it. It is a
 * recipe all the same, which its own label says out loud, 식각 레시피, and which
 * its seven fields say again: an etch rate, a selectivity per resist, two
 * powers, a pressure and a gas list are conditions the recipe fixes rather than
 * boxes a designer fills. A grouping built on `recipeCatalogOf` therefore files
 * the lab's oldest recipe under its materials. Nor does "carries fields" work:
 * a substrate carries five, a cleaning solution two, a resist two and a film
 * one, and all four are materials.
 *
 * A TOTAL RECORD RATHER THAN A SECOND LIST, which is the whole point of the
 * shape. `Readonly<Record<CatalogKey, CatalogRole>>` cannot be written without
 * an answer for every key, so a fourteenth catalog is a type error here and
 * nowhere else, and the next person is asked the question rather than left to
 * guess it. A `RECIPE_CATALOG_KEYS` array beside CATALOG_KEYS would instead be
 * a list that compiles while it is out of date. `catalogKeysOfRole` reads the
 * two lists back off CATALOG_KEYS, so their order is CATALOG_KEYS' order and
 * nothing holds a second copy of it.
 *
 * step-registry.test.ts holds the derivable half honest: every catalog some
 * step type names as its recipe has to be marked a recipe here.
 */
export type CatalogRole = "recipe" | "material" | "unit";

export const CATALOG_ROLES: Readonly<Record<CatalogKey, CatalogRole>> = {
  substrate: "material",
  cleaning_recipe: "recipe",
  cleaning_chemistry: "material",
  coating_recipe: "recipe",
  /**
   * Recipes, and neither is named by any step type's `recipe.catalog`, which is
   * exactly `etch_chemistry`'s position two lines down. This record's own
   * comment above makes that argument in full: a recipe is a sequence or a set
   * of conditions somebody composes out of other entries, and an exposure
   * recipe is the second kind. 레지스트/현상액/현상시간/노광도즈 are conditions
   * the recipe fixes and the step opens its boxes with.
   */
  ebeam_recipe: "recipe",
  photo_recipe: "recipe",
  resist: "material",
  developer: "material",
  etch_chemistry: "recipe",
  film: "material",
  deposition_recipe: "recipe",
  metal: "material",
  polish_recipe: "recipe",
  slurry: "material",
  polish_pad: "material",
  unit: "unit",
};

/** The catalogs of one kind, in CATALOG_KEYS order. The three answers partition the fourteen, which is what stops a vocabulary falling off every admin tab. */
export function catalogKeysOfRole(role: CatalogRole): readonly CatalogKey[] {
  return CATALOG_KEYS.filter((key) => CATALOG_ROLES[key] === role);
}

export const CATALOG_LABELS: Readonly<Record<CatalogKey, DictKey>> = {
  substrate: "betaCatalogSubstrate",
  cleaning_recipe: "betaCatalogCleaningRecipe",
  cleaning_chemistry: "betaCatalogCleaningChemistry",
  coating_recipe: "betaCatalogCoatingRecipe",
  ebeam_recipe: "betaCatalogEbeamRecipe",
  photo_recipe: "betaCatalogPhotoRecipe",
  resist: "betaCatalogResist",
  developer: "betaCatalogDeveloper",
  etch_chemistry: "betaCatalogEtchRecipe",
  film: "betaCatalogFilm",
  deposition_recipe: "betaCatalogDepositionRecipe",
  metal: "betaCatalogMetal",
  polish_recipe: "betaCatalogPolishRecipe",
  slurry: "betaCatalogSlurry",
  polish_pad: "betaCatalogPolishPad",
  unit: "betaCatalogUnit",
};

/**
 * What a catalog's box is called on the one step type that gives it a different
 * job, where the catalog's own name would be wrong on the page.
 *
 * One catalog, two jobs. The owner's words are 세정. "세정 약품" -> "세정
 * 용액" and, under 금속 증착, "세정 약품" -> "리프트오프 용액". Both boxes draw
 * on cleaning_chemistry, because liftoff is a metal deposition rather than a
 * type of its own and strips its resist with the same solvents a clean uses.
 * The bottle is the same bottle; what it is doing on the step is not the same
 * thing, and a box labelled 세정 약품 on a liftoff is the form telling the
 * designer something false about the step they are filling in.
 *
 * The resist is the second catalog with two jobs, and here the two differ by
 * what the box offers rather than by what the bottle is doing. The managed list
 * is 레지스트&기타 보호제, one vocabulary, which is what the manager publishes
 * and what a coating stage picks out of. A lithography step's box is narrowed to
 * the resists, because 실제 패턴이 현상되지 않으므로 a protectant is not a thing
 * an exposure exposes, so on those two types the box is 레지스트 and the longer
 * name would be the form promising an answer the select does not carry. The etch
 * is the third type with that box and takes the same label for the same reason:
 * 보호제는 아님, nothing patterns in one and nothing bakes one, and
 * `resistsForStep` narrows the offer there without a rule of its own.
 *
 * The film is the third, and here the box is doing a third thing again. A CVD
 * step names the film it puts down; an etch step names the film that is ALREADY
 * on the chip and is masking this etch, so on the etch the box is 하드마스크
 * 물질 and the catalog's own 필름 would say nothing about which film is meant.
 *
 * A table rather than a per-catalog label computed from the step, because there
 * are six entries in it across eleven step types and ten catalogs. The
 * catalog's own name stays what CATALOG_LABELS says, which is what the manager
 * sees on the list they publish.
 */
const CATALOG_LABEL_ON_STEP: Readonly<Partial<Record<StepType, Partial<Record<CatalogKey, DictKey>>>>> = {
  cleaning: { cleaning_chemistry: "betaCatalogCleaningSolution" },
  metal_deposition: { cleaning_chemistry: "betaCatalogLiftoffSolvent" },
  ebeam_litho: { resist: "betaCatalogResistOnly" },
  photolitho: { resist: "betaCatalogResistOnly" },
  etch: { film: "betaCatalogHardMaskFilm", resist: "betaCatalogResistOnly" },
};

/** What to call a catalog's box on one step type. Every form and every reference page asks this rather than CATALOG_LABELS, so the two cannot disagree. */
export function catalogLabelFor(stepType: StepType, catalogKey: CatalogKey): DictKey {
  return CATALOG_LABEL_ON_STEP[stepType]?.[catalogKey] ?? CATALOG_LABELS[catalogKey];
}

export interface StepTypeSpec {
  readonly label: DictKey;
  readonly help: DictKey;
  /**
   * The long form of `help`: a paragraph explaining the step to a designer who
   * has not run it.
   *
   * A second key rather than a longer `help`, because the two have different
   * jobs and different room. `help` is the one sentence that fits beside a step
   * in the add tray and on a card; this is what /steps/<type> is for. Both
   * are DictKeys and both ship with the code, because a step type is code and a
   * sentence about it in one language only is half a page.
   */
  readonly about: DictKey;
  readonly params: ZodType;
  /**
   * The catalogs this step names once, which is what the material picker draws
   * a box for and what a stored materials map may hold a key from.
   */
  readonly catalogs: readonly CatalogKey[];
  /**
   * The recipe this step picks and what each of its stages names, or absent.
   *
   * OPTIONAL RATHER THAN NULL ON THE EIGHT THAT HAVE NONE. It is a nested
   * shape, and spelling it out as absent on every type with no stages would be
   * eight lines saying nothing the type system does not already say. The
   * `stacked` member that used to sit here was one field answered by one type,
   * and it is gone: a metal is named inside a stage now, so `stageMaterials`
   * says it and `allCatalogsOf` reads it off the same member every other
   * per-stage catalog comes through.
   *
   * It is a catalog relation and so belongs here rather than in the field
   * table, because allCatalogsOf has to see a stage's materials. Without it
   * stepTypesUsing would stop naming the cleaning step as a user of the
   * cleaning solutions and /steps/cleaning would list the recipes without
   * the solutions a stage picks from. What a stage's boxes are CALLED is the
   * field table's half of the same split, in lib/beta/flow-fields.ts.
   */
  readonly recipe?: RecipeShape;
}

/**
 * The eleven types, each with the parameters a step of that kind records and the
 * catalogs it draws its materials from.
 *
 * Three of the owner's foldings are why the list is eleven rather than fourteen.
 * Resist strip is cleaning, so it needs no type of its own and reaches for the
 * same chemistries. Liftoff is metal deposition, which is why that type draws on
 * cleaning_chemistry for its solvent. Anneal is a custom step, which is why
 * custom carries a name of its own.
 *
 * There is no measurement type, deliberately. Each person tracks their own
 * measurements outside the process, so a measurement step here would be a row
 * nobody fills in.
 *
 * The bounds in each schema are generous on purpose. They exist to catch a
 * mistyped order of magnitude, not to encode this lab's recipes, which are the
 * admin's business and not the schema's.
 */
const REGISTRY = {
  chip_prep: {
    label: "betaStepChipPrep",
    help: "betaStepChipPrepHelp",
    about: "betaStepChipPrepAbout",
    params: z.strictObject({
      // Two numbers, because a diced piece is rectangular as often as it is
      // square. 칩 크기를 가로 세로 따로 받는다.
      chipWidthMm: z.number().positive().max(300),
      chipHeightMm: z.number().positive().max(300),
      /** 칩 두께를 칩 준비에 입력받게 하고: the bound is the substrate catalog's own subThicknessUm. */
      substrateThicknessUm: z.number().positive().max(100_000),
      // The note is gone, and the owner's words are 이 스텝 메모란이 있는데 왜
      // 메모란이 또 있지? 그럴 필요가 없을것같아. A step already carries one:
      // `flow_steps.note` is a column of its own and StepDetail draws it as 이
      // 스텝 메모, so a parameter of the same name was a second box on the same
      // form asking the same question. A stored one is dropped on read by
      // STORED_STEP_PARAMS, which says what that costs.
    }),
    catalogs: ["substrate"],
  },

  cleaning: {
    label: "betaStepCleaning",
    help: "betaStepCleaningHelp",
    about: "betaStepCleaningAbout",
    params: z.strictObject({
      /**
       * The clean, as the sequence it is.
       *
       * One time, one temperature and one solution could only ever say a
       * single-soak clean, and a real clean is a piranha, then a rinse, then an
       * SC-1, each with its own bottle and its own figures. The owner's words:
       * 세정 단계는 세정 레시피 안에 있는 개별 단계로, 세정 레시피에는 여러
       * 단계가 포함될 수 있음. … 1개 세정 단계에는 1개 세정 용액만이 대응됨.
       *
       * So the step's own `durationMin`, its `temperatureC` and its one
       * `cleaning_chemistry` are gone, into the stage where they belong, and
       * 0033 moved what the rows already held. The solution being per stage is
       * also why this type's `catalogs` names the recipe rather than the
       * chemistry: the box at the top of the pane picks a sequence and the box
       * inside each stage picks a bottle.
       */
      stages: cleaningStagesSchema,
    }),
    catalogs: ["cleaning_recipe"],
    recipe: { catalog: "cleaning_recipe", stageMaterials: ["cleaning_chemistry"] },
  },

  resist_coating: {
    label: "betaStepResistCoating",
    help: "betaStepResistCoatingHelp",
    about: "betaStepResistCoatingAbout",
    params: z.strictObject({
      /**
       * The coat, as the sequence of coats it is.
       *
       * ONE STAGE IS ONE COAT AND CARRIES ITS OWN BAKE, which is the defect the
       * owner named: 현재의 여러 번 코팅에 대응하는 스핀 단계는 폐기. 여러 번
       * 도포하는데 소프트 베이크 온도가 1개만 대응되는 이상한 형태임. The
       * step's own softBakeC, softBakeS and thicknessNm were outside the list,
       * so an adhesion prime and the resist over it shared one temperature and
       * one target thickness, which is not a thing that can be true.
       *
       * The resist is picked inside a stage now, which is why this type's
       * `catalogs` names the recipe rather than the resist: the box at the top
       * of the pane picks a sequence and the box inside each stage picks what
       * that coat puts down. 0034 moved what the rows already held.
       */
      stages: coatingStagesSchema,
      /**
       * What was done to the chip before the first coat, as two questions and
       * the figures each one opens.
       *
       * 도포 단계 위쪽, 도포 레시피 아래 섹션에 다음 옵션 추가. Until this the
       * step had nowhere at all to record either, so a coat could not say what
       * the surface it went onto had been through.
       *
       * THE TWO ARE INDEPENDENT AND THE SCHEMA SAYS SO BY SAYING NOTHING. A
       * chip can be baked and not ashed, ashed and not baked, both or neither,
       * so there is no pair here for a `refine` to refuse. What each one
       * withholds is two entries in flow-fields.ts's `GATED_BY`, which is why
       * that table holds a list of gates per step type rather than one.
       *
       * EVERY ONE OF THEM OPTIONAL, THE TWO ANSWERS INCLUDED, which is `peb`'s
       * own asymmetry one process along and has its reason: 기본은 "아니오" is
       * what the box opens showing, and `STORED_STEP_PARAMS` below is where a
       * row that says nothing is read as having said it. Required here would
       * make each of the four coating steps the lab already holds an incomplete
       * step on the day this shipped.
       */
      dehydrationBake: z.enum(DEHYDRATION_ANSWERS).optional(),
      /* The soft bake's own bounds one operation earlier, because it is the same
         quantity on the same hotplate. A dehydration bake runs hotter than a
         soft bake on most processes, 150 to 200 °C, and the span is wide for the
         reason every bound in this file is wide. */
      dehydrationBakeC: z.number().min(20).max(400).optional(),
      /* Seconds beside the temperature, as every bake pair on this surface is
         written: a process sheet quotes a dehydration bake as 180 °C for 5 min
         rather than as 0.083 h. The hour cap is the soft bake's. */
      dehydrationBakeS: z.number().int().positive().max(3_600).optional(),
      rfAshing: z.enum(RF_ASHING_ANSWERS).optional(),
      /* A barrel asher or a plasma cleaner runs tens of watts and an RIE chamber
         a few hundred, so the cap is the sputter stage's own 1_000 W: one
         quantity, one bound, and an order of magnitude mistyped is still
         refused. */
      rfAshingW: z.number().positive().max(1_000).optional(),
      /* sccm, as the sputter stage's argon is, because it is the same kind of
         figure read off the same kind of controller. */
      rfAshingO2Sccm: z.number().positive().max(1_000).optional(),
      /* mTorr, as the sputter stage's pressure is. An ashing runs at a few
         hundred mTorr where a sputter runs at a few, which is why the cap is the
         etch recipe's 10_000 rather than that stage's. */
      rfAshingMtorr: z.number().positive().max(10_000).optional(),
      /* The hour cap the bake above takes, for its reason: an ashing is a minute
         or two and the bound is there to catch a mistyped order of magnitude. */
      rfAshingS: z.number().int().positive().max(3_600).optional(),
    }),
    catalogs: ["coating_recipe"],
    recipe: { catalog: "coating_recipe", stageMaterials: ["resist"] },
  },

  ebeam_litho: {
    label: "betaStepEbeamLitho",
    help: "betaStepEbeamLithoHelp",
    about: "betaStepEbeamLithoAbout",
    params: z.strictObject({
      // The doses this step writes and the layers each one writes. 전자빔리소그래피
      // 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어 지정해주는 식으로.
      // exposuresSchema holds the three rules and says what an omitted layer
      // list means.
      exposures: exposuresSchema,
      // On the step and not in a group, because the column runs at one current
      // for the whole session and a commissioned exposure does not even choose
      // it: the slot fixes it and reserveExposure prices against the slot's.
      beamCurrentNa: z.number().positive().max(1_000),
      // The accelerating voltage and the aperture are gone. 가속 전압과
      // 애퍼처는 조절이 안 되므로 뺀다: the column runs at what the facility
      // set it to, so asking a designer was asking for a number they cannot
      // choose. A stored value for either is dropped on read by
      // STORED_STEP_PARAMS, which is the same door a key a later version
      // writes comes in through, and 0019 took them off the rows.
      //
      // The develop time is the one that arrived. 현상액에 현상시간 옵션 추가,
      // and it belongs on this step because this step names the developer.
      developS: z.number().int().positive().max(3_600).optional(),
      // 정렬 노광 or 일반 노광, chosen per step with 일반 노광 the default, and
      // the mark centres an aligned step was given by hand.
      // lib/beta/exposure-alignment.ts says why both are on the step.
      alignment: exposureKindSchema.optional(),
      alignMarks: alignMarksSchema.optional(),
    }),
    /**
     * The recipe, then the two vocabularies it publishes answers for.
     *
     * The resist is here because the dose that works is a property of the
     * resist being exposed, which is why this lab's recipe names are
     * <process>_<resist>.
     *
     * THE RECIPE IS FIRST AND THAT IS THE ORDER RATHER THAN A LIST. The picker
     * draws these boxes in this order, and picking the recipe fills in the two
     * under it: 선택 시 레지스트, 현상액, 현상시간, 노광도즈의 기본값이 설정됨. A
     * box drawn above the answer that fills it is the deposition method's own
     * defect, which `QUALIFIES` in flow-fields.ts was changed to fix.
     *
     * THE PHOTOLITHO STEP HAS ONE SEEDED BOX ABOVE ITS RECIPE AND IT CANNOT NOT.
     * `peb` declares the place `aboveCatalogs`, so it is drawn ahead of every
     * catalog box, because GATED_BY reads it to decide whether the two bake
     * figures exist at all:
     * PEB 여부를 먼저 선택하고. So the photolithography recipe seeds an answer
     * whose box is above the box that seeded it. The gate's need is the stronger
     * claim, and nothing is misread by it, because a seeded answer arrives in
     * the same edit as the pick rather than being typed afterwards.
     */
    catalogs: ["ebeam_recipe", "resist", "developer"],
  },

  etch: {
    label: "betaStepEtch",
    help: "betaStepEtchHelp",
    about: "betaStepEtchAbout",
    params: z.strictObject({
      /**
       * What is over the chip while this etch runs. 식각에 마스크 타입
       * (레지스트 or 하드마스크)를 설정하게 하고.
       *
       * THE FIRST QUESTION ON THE STEP, and the boxes below it are what it
       * decides: 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데. MASK_TYPES says
       * why there are two answers and no third.
       *
       * STILL OPTIONAL HERE WHILE `maskTypeOf` IS TOTAL, and the two are not in
       * disagreement. 기본은 레지스트 is a rule about what a form shows and what a
       * reader concludes; this schema guards a write, and a row stored before the
       * question existed carries no answer. Requiring one would make each of
       * those rows an incomplete step on the day this shipped. The form writes
       * the answer on the next save of the step, because `defaultedParams` puts
       * it on the wire.
       */
      maskType: z.enum(MASK_TYPES).optional(),
      /**
       * How thick the mask over this etch is, one box per answer.
       *
       * THIS IS WHAT THE WHOLE CARD WAS MISSING. 여기서 설정한 레지스트와
       * 레지스트 두께를 기반으로 예상 식각 깊이와 마스크가 충분히 버티는지 여부를
       * 계산함. The surface asked what the mask was made of and never how thick
       * it was, so the one answer a designer needs before an etch could not be
       * computed at all. A selectivity turns the predicted depth into consumed
       * mask; only a thickness turns consumed mask into a verdict.
       *
       * ON THE STEP AND NO LONGER WALKED OUT OF THE COAT ABOVE, which is the
       * other half of the owner's sentence: 여기에서 레지스트와 레지스트 두께를
       * 입력함. The walk is still what the box opens at, and it was the only
       * answer before, which made three honest defects unfixable from the form.
       * A flow that coats, etches, strips and etches again reads one coat as
       * masking both etches and no cleaning step records that it stripped
       * anything. A bilayer's thicknesses are deliberately not added, so the
       * walked figure understates a stack. And a hard mask has no coat above it
       * to walk to at all. Each of those is now a number the designer can
       * correct in the box the verdict is computed from.
       *
       * Both optional, because a thickness is not something a flow being laid
       * out has yet. A required one would make every etch step the lab holds an
       * incomplete step, and the pane says what is missing instead.
       *
       * THE TWO CAPS DIFFER AND EACH IS ITS OWN FILM'S. The resist's is the
       * coating stage's 100_000, because that stage's target is what seeds this
       * box and a seed that would not fit is a default that cannot be saved. The
       * hard mask's is the CVD step's 1_000_000, because a hard mask is a film
       * that step put down and the same reasoning applies from the other side.
       */
      resistThicknessNm: z.number().positive().max(100_000).optional(),
      hardMaskThicknessNm: z.number().positive().max(1_000_000).optional(),
      /**
       * The hard bake, which is the owner's own addition. 식각에 하드 베이크
       * 추가. 하드 베이크 온도와 시간 지정 가능. 식각 레시피 위쪽에 위치함. 즉,
       * 식각 레시피에 종속되는 값이 아님.
       *
       * THE MASK TYPE ABOVE IS WHAT OFFERS THEM, AND NO LONGER ON ITS OWN. A
       * hard bake hardens a resist; nothing bakes a deposited oxide. So the
       * question below is drawn once the step says a resist is over it, and the
       * two figures once that question says 예. Both are GATED_BY in
       * flow-fields.ts, as two entries read together, and the standard answer
       * and figures come off that resist's own catalog entry.
       *
       * NOT AN EXCEPTION TO THE RULE BELOW, which is the thing to read these
       * two keys against. 수정가능한 파라미터는 식각 시간 외에는 없어야 함 is a
       * sentence about the conditions a recipe fixes. An RF power is written
       * into the recipe and the tool is set to it, so a box for it asked a
       * designer for a number they cannot choose. A hard bake is in no recipe
       * at all: 식각 레시피에 종속되는 값이 아님 says so, and the form draws it
       * above the recipe box rather than under it for the same reason. The rule
       * and these two agree. What the recipe answers is the recipe's, and what
       * no recipe answers is still the designer's.
       *
       * Both optional, because 지정 가능 is something a designer may do rather
       * than something a step must carry. Plenty of etches are not baked, and a
       * required temperature would make every one of them an incomplete step.
       *
       * The soft bake inside a coating stage is the shape these two copy, down
       * to the seconds: a datasheet quotes a bake as a temperature for a time.
       * The cap on the time is this step's own 86_400 rather than that one's
       * hour, so the two times on one form share a cap and an oven bake
       * measured in hours is not a mistake the schema invents.
       *
       * THE PAIR IS NOW UNDER A QUESTION OF ITS OWN, which is the key above
       * them. 하드 베이크 여부, asked only once the mask type says 레지스트, and
       * the figures only once it says 예. Two conditions on one box is why
       * `GATED_BY` holds a list of gates: the mask type's `resist` arm names
       * these three and this answer's `yes` arm names the two figures, so the
       * figures are offered when both arms allow them.
       */
      hardBake: z.enum(HARD_BAKE_ANSWERS).optional(),
      hardBakeC: z.number().min(20).max(400).optional(),
      hardBakeS: z.number().int().positive().max(86_400).optional(),
      // The time, which is the one condition of the etch itself that stays the
      // designer's, and the reason the other four left is the owner's:
      // 식각 레시피에 이미 조건들이 다 고정되어 있기 때문에,
      // 수정가능한 파라미터는 식각 시간 외에는 없어야 함.
      //
      // The RF power, the ICP power and the pressure are the recipe's, and
      // 식각 가스 등의 조건은 레시피 선택에 따라서 그냥 고정되는 수정불가능한
      // 란으로 사용자가 확인만 할 수 있도록 하는게 맞을 듯함. They are still
      // every bit a fact about the step; what changed is who answers. The etch
      // recipe in step_catalog_options carries them and the pane reads them
      // back, which is the same deletion this registry already made twice:
      // ebeam_litho lost its accelerating voltage and aperture and dicing its
      // feed rate, both because the facility had already set them.
      //
      // The depth left for a different reason and it is worth keeping apart. It
      // was never a setting; it is what the etch does.
      // lib/beta/etch-prediction.ts computes it from the recipe's own
      // etchRateNmPerMin and this duration, so the page answers it rather than
      // asking. A box for it would be a second answer to a question with one
      // arithmetic answer, and a figure typed into it could not be told from
      // the prediction once stored. A depth somebody MEASURED after the etch is
      // a different fact again and belongs in actual_params, as strip 후 단차
      // (measured-fields.ts), which etch-measurement.ts divides by this
      // duration; unit E's report names the one live row that
      // carries a planned depthNm so the owner can decide, rather than this
      // schema guessing which of the two it was.
      durationS: z.number().int().positive().max(86_400),
      /**
       * The material this etch removes, 식각 대상 막. 식각 스텝에 식각 대상 막 칸
       * 두는건 맞는것같아.
       *
       * A PARAMETER AND NOT A MATERIALS BOX, because the materials map holds one
       * answer per catalog and this step's `film` box is already its hard mask.
       * What is offered is the materials the etch machines name, stored by name
       * in the typed arm (etch-target-film.ts), because an etch machine's list
       * is names too. The listed arm is a film's catalog id, which a step written
       * before that may hold. `PARAM_CHOICES` below is what makes this, and
       * never the hard mask, what that machine list is checked against.
       *
       * Optional and not owed: an etch step converted before the box existed
       * carries none.
       */
      targetFilm: choiceSchema.optional(),
    }),
    /**
     * The recipe, and the two vocabularies the two masks come out of.
     *
     * 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거
     * 설정하고. The film catalog rather than a vocabulary of its own, because
     * the lab deposits its hard masks with the CVD step that already picks out
     * of it, and a second list holding SiO2 would be two rows the manager had
     * to keep in step by hand.
     *
     * EXACTLY ONE OF THE TWO IS EVER DRAWN, which is GATED_BY in flow-fields.ts:
     * 레지스트를 골랐을 경우, "레지스트" 콤보박스와 … 하드마스크를 골랐을 경우,
     * "하드마스크 물질" 콤보박스와.
     *
     * THE RESIST IS THE ARRIVAL AND IT BUYS TWO THINGS FOR FREE. 여기에서
     * 레지스트와 레지스트 두께를 입력함: the mask used to be walked out of the
     * coat above and nothing on the step named it. Naming the catalog here is
     * what gives the etch its own box, and `inheritedResist` in lib/beta/flows.ts
     * is keyed on `catalogsOf(stepType).includes("resist")`, so a newly added
     * etch step starts at the nearest preceding coat's topmost non-protectant
     * resist with no code of its own. `resistsForStep` narrows the box to the
     * entries that are resists for the same reason, 보호제는 아님, because
     * nothing is patterned in a protectant and nothing bakes one.
     *
     * THE MASK'S TWO VOCABULARIES COME BEFORE THE RECIPE, which is this list's
     * order and so the order the picker draws them in. The mask type is the
     * step's first question, which is why `MASK_TYPE_KEY` is first in its field
     * table, and a box answering that question drawn under the recipe select
     * would be the same subject-far-from-its-box defect `QUALIFIES` exists to
     * fix, one level up. The one box the recipe seeds is 식각 대상 막, filled
     * from its 식각 대상 when empty, and that box is drawn right after the
     * recipe; `ETCH_FIXED_CONDITION_KEYS` is the rest of what the recipe
     * publishes and this step draws none of it.
     */
    catalogs: ["resist", "film", "etch_chemistry"],
  },

  cvd: {
    label: "betaStepCvd",
    help: "betaStepCvdHelp",
    about: "betaStepCvdAbout",
    params: z.strictObject({
      // The thickness, and whether it is the designer's to type is the film's
      // answer: catalog-details.ts reads 고정 두께 off the chosen entry and the
      // form locks this box to it. 온도 옵션과 증착 시간은 지금 조정이 안 되므로
      // 뺀다, so the two that went are the two the tool fixes.
      thicknessNm: z.number().positive().max(1_000_000),
    }),
    catalogs: ["film"],
  },

  photolitho: {
    label: "betaStepPhotolitho",
    help: "betaStepPhotolithoHelp",
    about: "betaStepPhotolithoAbout",
    params: z.strictObject({
      // Millijoules of light per square centimetre, which is not the e-beam's
      // microcoulombs of charge and never folds into it. One number per step
      // either way, which is what lets the two types share the layer list below.
      exposureMjCm2: z.number().positive().max(100_000),
      exposedLayers: exposedLayersSchema,
      /**
       * Whether the resist was baked after the exposure, and the first question
       * the pane asks.
       *
       * THIS BOX IS THE SOFT BAKE THAT USED TO BE HERE, RENAMED TO WHAT IT WAS.
       * 소프트 베이크가 아니라 Post Exposure Bake야. The soft bake is the
       * coating step's and is still there, one per coat inside
       * `coatingStageSchema`, because that is where a bake after a spin belongs.
       * One box on a photolitho step cannot be the same operation.
       *
       * The stored key changed with the name, which cost nothing: measured
       * read-only against the live database, the one photolitho row the lab
       * holds carries `exposureMjCm2`, `exposedLayers` and `developS` and no
       * bake temperature at all. Every stored `softBakeC` on this surface is
       * inside a coating stage, which this change does not reach. So there is
       * nothing to move and no migration to run.
       *
       * IT DECIDES THE TWO BOXES BELOW IT. PEB 여부를 먼저 선택하고, 예를
       * 선택하면 온도와 시간을 설정할 수 있도록 하는걸로, which is
       * flow-fields.ts's GATED_BY table reading `shownOn` rather than
       * `hiddenOn`: silence withholds the pair here, where 단순증착's silence
       * still offers the deposition's solvent box. That table's own comment
       * carries the difference, and no stored figure is hidden by it because no
       * stored row carries one.
       *
       * OPTIONAL HERE AND ANSWERED ON THE WAY BACK IN, which is the one asymmetry
       * this key has and it is not a hedge. 기본은 아니오 makes silence mean 아니오,
       * and `STORED_STEP_PARAMS.photolitho` below is the single place that says so,
       * so the pane's draft carries an answer before the designer has touched the
       * box and every save writes one. Required here would break the seeding
       * instead: `recipeSeedOf` and `lithoDoseDefaultOf` hold one key at a
       * time against this schema, so a required field would refuse every
       * single-key probe and no recipe could fill a box in.
       */
      peb: z.enum(PEB_ANSWERS).optional(),
      /* The same bounds the box this replaces had. A PEB runs where a soft bake
         runs, 90 to 130 °C on most resists, and the span is wide for the reason
         every bound in this file is wide: it is there to catch a mistyped order
         of magnitude rather than to tell a designer their process is wrong. */
      pebC: z.number().min(20).max(400).optional(),
      /* Seconds beside the temperature, as the coating stage's own bake pair is
         written and for its reason: a resist datasheet quotes a PEB as 110 °C
         for 90 s rather than for 1.5 min. The hour cap is that pair's too. */
      pebS: z.number().int().positive().max(3_600).optional(),
      developS: z.number().int().positive().max(3_600).optional(),
    }),
    /** The recipe first and then the two vocabularies it fills in, which is the e-beam step's own order and is argued there. */
    catalogs: ["photo_recipe", "resist", "developer"],
  },

  metal_deposition: {
    label: "betaStepMetalDeposition",
    help: "betaStepMetalDepositionHelp",
    about: "betaStepMetalDepositionAbout",
    params: z.strictObject({
      /**
       * Whether the pattern was lifted off, as one of two named answers rather
       * than a checkbox. 리프트오프를 체크박스가 아니라 "리프트오프"/"단순증착"
       * 선택으로.
       *
       * Optional, so three states are sayable and not two: lifted off,
       * deposited plain, and nobody has said yet. That third one is what an
       * unticked checkbox could never tell apart from the second, which is the
       * whole reason the owner asked for the change.
       *
       * IT IS THE FIRST QUESTION THE PANE ASKS AND IT DECIDES A BOX. 맨 처음부터
       * 물어봐야 하는 것은 리프트오프 여부. 리프트오프가 아닌 단순증착이면
       * 리프트오프 용액 자체를 선택하지 않음. A plain deposition strips nothing,
       * so the solvent box is not merely empty on one but absent, which is
       * flow-fields.ts's GATED_BY table and the reason this type draws on
       * cleaning_chemistry at all. Unanswered still offers the box, because
       * 단순증착 is the positive claim that there is no solvent and silence is
       * not one.
       */
      kind: z.enum(DEPOSITION_KINDS).optional(),
      /**
       * Which machine put the metal down, copied off the recipe that was picked.
       *
       * 증착 레시피 단에서 증착 방식을 지정해야 함 … 증착 방식별로 파라미터
       * 필드가 서로 다르게 나타나도록 설정되어 있어야 함. It is the recipe's
       * answer, and `recipe.variantKey` below is what says this key holds it on
       * both sides; that member's own comment is where the reason the step keeps
       * a copy is written down.
       *
       * Optional, for `kind`'s reason and with the same three states. An unset
       * method draws no figure box on any stage and the card says so out loud,
       * which is the honest answer rather than guessing a machine or drawing
       * both sets of dials at once.
       */
      method: z.enum(DEPOSITION_METHODS).optional(),
      /**
       * The deposition, as the sequence of metals it is.
       *
       * ONE STAGE IS ONE METAL AND CARRIES ITS OWN FIGURES, which is the defect
       * the owner named: 현재의 여러 번 증착에 대응하는 증착 단계는 폐기. 여러 번
       * 증착하는데 증착 속도 1개만 대응되는 이상한 형태임. The `layers` this
       * replaces held a metal and a thickness each with `rateAPerS` outside the
       * list, so a Ti adhesion layer laid down at 0.5 Å/s and the Au over it at
       * 5 Å/s could not both be said.
       *
       * The metal is picked inside a stage, which is why this type's `catalogs`
       * names the recipe rather than the metal and why the metal catalog is no
       * longer a `stacked` entry: that member is gone with this type, which was
       * the only one that had it. 0035 moved what the rows already held.
       */
      stages: depositionStagesSchema,
    }),
    catalogs: ["cleaning_chemistry", "deposition_recipe"],
    recipe: {
      catalog: "deposition_recipe",
      stageMaterials: ["metal"],
      /* The literal and not a typed constant, which is forced rather than
         lazy: a `keyof StepParams<"metal_deposition">` annotation on something
         this object reads makes the registry's own inferred type depend on
         itself, and tsc answers that with an implicit any. So the tie is a test
         instead, and step-registry.test.ts holds every variant key against the
         parameters its step type records, for every type rather than for this
         one. COATING_THICKNESS_KEY gets its annotation for free because it
         names a key of a standalone stage schema and nothing in here reads it. */
      variantKey: "method",
    },
  },

  cmp: {
    label: "betaStepCmp",
    help: "betaStepCmpHelp",
    about: "betaStepCmpAbout",
    params: z.strictObject({
      /**
       * The polish, as the sequence of slurry-and-pad combinations it is.
       *
       * ONE STAGE IS ONE COMBINATION, which is the owner's unit: 1개 CMP
       * 스텝에는 1개 연마 레시피 대응, 연마 단계에는 앞서 말한 파라미터들 조정,
       * 1개 연마 레시피에는 여러 개의 연마 단계가 있을 수 있고, 1개 연마
       * 단계에는 1가지 슬러리/패드 조합이 대응되어야 함. The step's own
       * `durationS`, `removedNm` and `roughnessRaNm` were outside any list with
       * one slurry beside them, so a stock-removal pass through a coarse pad
       * followed by a buff through a fine one could not be said at all: three
       * figures and one slurry can only ever describe a single-pass polish.
       *
       * The slurry is picked inside a stage now, which is why this type's
       * `catalogs` names the recipe rather than the slurry, and the pad is the
       * catalog this unit added beside it. 0036 moves what the rows held, which
       * on this lab's data is nothing at all.
       */
      stages: polishStagesSchema,
    }),
    catalogs: ["polish_recipe"],
    /**
     * THE ONLY TYPE WHOSE STAGE NAMES TWO MATERIALS, which is what
     * `stageMaterials` being a list was for from the start: 1개 연마 단계에는
     * 1가지 슬러리/패드 조합이 대응되어야 함. The other three pass one each, and
     * nothing downstream needed changing to take two, because every reader walks
     * the list rather than reaching for the first entry.
     */
    recipe: { catalog: "polish_recipe", stageMaterials: ["slurry", "polish_pad"] },
  },

  dicing: {
    label: "betaStepDicing",
    help: "betaStepDicingHelp",
    about: "betaStepDicingAbout",
    // A DICING RECORDS NOTHING OF ITS OWN, which is what is left after both of
    // its parameters went for the owner's own reasons.
    //
    // 이송 속도는 조절이 안 되므로 뺀다 took the blade speed, because it is the
    // facility's setting; a stored feedMmPerS is dropped on read and 0019 took
    // it off the rows. 메모를 굳이 적을 필요가? 이 스텝 메모 란으로 충분 took the
    // note, because `flow_steps.note` is a column of its own and StepDetail
    // draws it as 이 스텝 메모 on the same form.
    //
    // An empty schema rather than a type deleted. "A dicing goes here" is a
    // real fact about a flow being laid out, and it is the whole of what this
    // step says; step-registry.test.ts already names dicing as the one type
    // that demands nothing.
    params: z.strictObject({}),
    // A dicing step names no material the lab stocks a list of.
    catalogs: [],
  },

  custom: {
    label: "betaStepCustom",
    help: "betaStepCustomHelp",
    about: "betaStepCustomAbout",
    params: z.strictObject({
      // Required, because this type's whole job is to carry a step the other ten
      // do not name, and an unnamed one reads as nothing at all. Anneal lives
      // here.
      name: z.string().trim().min(1).max(80),
      /**
       * Whatever figures this step is, each under a name its designer chose.
       *
       * THREE KEYS LEFT AND THIS ONE ARRIVED, which is the owner's own
       * replacement: 기타 공정은 아예 이런거 없애고 … 파라미터 추가/삭제를 넣어서
       * 파라미터를 직접 지정하게 하고. `temperatureC` and `durationS` were the
       * registry guessing which two figures an unknown process has, and an
       * anneal's ramp rate, an implant's tilt and a bond's force are all outside
       * them. A step type whose job is to carry what this file has no word for
       * cannot have its figures named here, so the names are data.
       *
       * `note` went for chip prep and dicing's reason, which the owner states
       * again: 메모란도 삭제(메모는 이 스텝 메모로 충분). `flow_steps.note` is a
       * column of its own and StepDetail draws it as 이 스텝 메모 on the same
       * form, so a parameter of the same name was a second box asking one
       * question. It was also the one key that made the pane's own memo box
       * answer to `stepNote` rather than to `note`.
       *
       * ALL THREE ARE DROPPED ON READ AND THERE IS NO MIGRATION. That dropping
       * is STORED_STEP_PARAMS' ordinary behaviour for a key a later version does
       * not know, and it is the one thing about this change that could have
       * destroyed something. Measured read-only against the live database: the
       * lab holds exactly one custom step and its planned_params is `{}`, with no
       * note on the row and no actual_params. So there is nothing to move, which
       * is why 0040 was not written.
       *
       * `name` STAYS AND IS NOT ONE OF THE PARAMETERS. It is what the step IS
       * rather than a figure about it, which is why it is required where every
       * quantity in the list is the designer's to add, and 어닐링 is the answer
       * to a different question from 온도 400 °C.
       *
       * OPTIONAL, AND ITS ABSENCE IS A COMPLETE STEP RATHER THAN A GAP. The two
       * figures it replaces were optional and so is the list: `어닐링 여기` with
       * no numbers at all is a real thing to record, the way a dicing records
       * nothing but that it happens. The field table says the same thing in the
       * place that is now read for it, `need: "optional"` in
       * lib/beta/flow-fields.ts, so /steps/custom marks the name 필수 and
       * the parameters 선택 and the judge in lib/beta/step-debt.ts never owes
       * them. This schema's own `.optional()` is what step-debt.test.ts holds
       * that declaration against.
       */
      quantities: customQuantitiesSchema.optional(),
    }),
    catalogs: [],
  },
} as const satisfies Record<StepType, StepTypeSpec>;

/**
 * `satisfies Record<StepType, StepTypeSpec>` above is the exhaustiveness check,
 * and it fires in both directions: a twelfth union member with no entry here
 * fails tsc, and an entry naming a type the union does not have fails too. That
 * is stricter and earlier than a test walking the keys at run time.
 *
 * This is deliberately NOT annotated as Readonly<Record<StepType, StepTypeSpec>>.
 * The annotation would be the weaker half of the same check and it would widen
 * every `params` from its own object schema to ZodType, so the unit that stores
 * steps would get `unknown` back from params.parse and reach for the cast that
 * StepParams exists to avoid. Measured: with the annotation,
 * `const p: StepParams<"cleaning"> = STEP_REGISTRY.cleaning.params.parse(json)`
 * fails with TS2322.
 */
export const STEP_REGISTRY = REGISTRY;

/** The parameters one step type records, inferred from its own schema so there is no second declaration to keep in step. */
export type StepParams<T extends StepType> = z.infer<(typeof STEP_REGISTRY)[T]["params"]>;

/**
 * What a designer has filled in so far, which is any subset of the above.
 *
 * A flow is laid out before it is costed. Somebody decides an etch goes between
 * the exposure and the strip long before they know how many seconds, so "an
 * etch goes here" has to be a storable fact and a complete recipe cannot be the
 * price of adding a step. StepParams stays the complete recipe and is what a
 * later gate will demand before work is booked into a slot.
 */
export type PlannedParams<T extends StepType> = Partial<StepParams<T>>;

/**
 * The write guard for a draft: every bound each type's own schema states, with
 * presence relaxed and unknown keys still refused.
 *
 * Derived from the schemas above rather than restated, so a bound changes in
 * one place. It is a record rather than a function because indexing
 * STEP_REGISTRY by a StepType *value* yields a union of object schemas, and
 * .partial() has no shared signature across that union.
 */
export const PLANNED_STEP_PARAMS = {
  chip_prep: REGISTRY.chip_prep.params.partial(),
  cleaning: REGISTRY.cleaning.params.partial(),
  resist_coating: REGISTRY.resist_coating.params.partial(),
  ebeam_litho: REGISTRY.ebeam_litho.params.partial(),
  etch: REGISTRY.etch.params.partial(),
  cvd: REGISTRY.cvd.params.partial(),
  photolitho: REGISTRY.photolitho.params.partial(),
  metal_deposition: REGISTRY.metal_deposition.params.partial(),
  cmp: REGISTRY.cmp.params.partial(),
  dicing: REGISTRY.dicing.params.partial(),
  custom: REGISTRY.custom.params.partial(),
} as const satisfies { readonly [T in StepType]: ZodType<PlannedParams<T>> };

/**
 * The read side of a stored parameter object: the shape enforced and none of
 * the bounds. step-catalog.ts draws the same line for a stored spin curve, and
 * layouts.ts for a stored layer array.
 *
 * The two jobs pull opposite ways. The schemas above guard the write and hold
 * an rpm under 12000 because that is a sane thing to type. A row already on
 * disk is history, and narrowing a bound later must not turn stored rows into a
 * page that throws for every reader with no migration having run. So this
 * states that an rpm is a number and says nothing about how large.
 *
 * Non-strict, so a key a later version writes and an older reader does not know
 * is dropped rather than fatal. Every key optional, because presence is as much
 * a bound as a range: a field this registry makes required tomorrow is a field
 * today's rows do not carry.
 *
 * ONE KEY ANSWERS FOR ITSELF AND IT IS `photolitho.peb`. The rule above holds
 * wherever absence is an honest reading of the row, and that is every key here
 * but one: PEB 여부 예/아니오 2가지 선택지만. 기본은 아니오 says the question has
 * two answers and no silence, so a row saying nothing about it is a row saying
 * 아니오 rather than a row with a gap. Reading it as a gap is what would make a
 * bound of presence here, because every reader downstream would then have to
 * carry its own default. That entry states the rest.
 *
 * The `satisfies` is what keeps the two in step by type. It fails the moment a
 * stored schema answers a different type for a key than the write schema does.
 * It cannot see a key left out entirely, because a missing key is what Partial
 * permits, so step-registry.test.ts compares the two key sets per step type.
 */
export const STORED_STEP_PARAMS = {
  /**
   * The chip's figures, and a stored note is dropped on read.
   *
   * That dropping is this record's ordinary behaviour for a key a later version
   * does not know, and it is the one thing about this change that destroys
   * something: a stored `note` in planned_params stops being read, and the next
   * save of that step writes the row without it. Measured read-only against the
   * live database, every chip prep and every dicing row: none carries one, and
   * nor does any actual_params. So there is nothing to move and no migration to
   * run, which is why this change has none. `flow_steps.note` is where a note
   * on a step was always going to end up and it is untouched.
   */
  chip_prep: z
    .object({ chipWidthMm: z.number(), chipHeightMm: z.number(), substrateThicknessUm: z.number() })
    .partial(),
  cleaning: z.object({ stages: storedCleaningStagesSchema }).partial(),
  /**
   * The stages, and the three keys a row may still carry are dropped on read.
   *
   * That dropping is this record's ordinary behaviour and is the one thing about
   * this change that destroys something: a stored softBakeC, softBakeS or
   * thicknessNm outside the stage list stops being read, and the next save of
   * that step writes the row without it. 0034 moves all three into a stage
   * first, which is why there is a migration at all.
   *
   * THE TWO PRE-TREATMENT ANSWERS ARE THE KEYS THIS ENTRY FILLS IN RATHER THAN
   * READS, and the `.extend` below is where, which is `photolitho.peb`'s own
   * shape and for its reason: `.partial()` wraps every member in an optional and
   * an optional answers undefined for an absent key without ever reaching the
   * `catch` inside it, measured against zod 4.4.3. Declared inside the object
   * the answer is gone again; extended on after it the key comes back answered.
   *
   * 기본은 "아니오" is what they are caught at, so a reader that never opens the
   * form reads a stored coat as not baked and not ashed rather than as silent on
   * both. No migration, and that is measured rather than assumed: read-only
   * against the live database, all four stored coating rows carry `stages` and
   * nothing else, so there is no row for a backfill to reach and neither gate
   * hides a stored figure.
   */
  resist_coating: z
    .object({
      stages: storedCoatingStagesSchema,
      dehydrationBakeC: z.number(),
      dehydrationBakeS: z.number(),
      rfAshingW: z.number(),
      rfAshingO2Sccm: z.number(),
      rfAshingMtorr: z.number(),
      rfAshingS: z.number(),
    })
    .partial()
    .extend({
      dehydrationBake: z.enum(DEHYDRATION_ANSWERS).catch(DEHYDRATION_DEFAULT),
      rfAshing: z.enum(RF_ASHING_ANSWERS).catch(RF_ASHING_DEFAULT),
    }),
  /**
   * The groups, the current, the develop time and the alignment, and the two
   * keys a row may still carry are dropped on read.
   *
   * THE ALIGNMENT IS THE KEY THIS ENTRY FILLS IN RATHER THAN READS, which is
   * `photolitho.peb`'s shape and its reason: 기본은 일반 노광, so a row saying
   * nothing is a plain exposure and every seat reader gets an answer.
   *
   * That dropping is this record's ordinary behaviour and is the one thing about
   * this change that destroys something: a stored `doseUcCm2` on the step and a
   * stored `exposedLayers` beside it stop being read, and the next save of that
   * step writes the row without either. 0037 turns the pair into one group
   * first, which is why there is a migration at all, and it measured the two
   * live rows that carry them.
   */
  ebeam_litho: z
    .object({
      exposures: storedExposuresSchema,
      beamCurrentNa: z.number(),
      developS: z.number(),
      alignMarks: storedAlignMarksSchema,
    })
    .partial()
    .extend({ alignment: storedExposureKindSchema }),
  /**
   * The mask type, the bake and the time, and the four keys a row may still
   * carry are dropped on read.
   *
   * THE MASK TYPE IS A STRING WITH AN UNLISTED ANSWER DROPPED rather than a
   * `z.enum`, which is `resist.coatClass`'s shape in catalog-details.ts and for
   * its reason: an enum here would make every row carrying a third mask type a
   * page that throws with no migration having run. A dropped answer reads as the
   * default, which is what `maskTypeOf` decides and 기본은 레지스트 is.
   *
   * That dropping is this record's ordinary behaviour for a key a later version
   * does not know, and it is the one thing about this change that destroys
   * something: a stored rfPowerW, icpPowerW, pressureMtorr or depthNm stops
   * being read, and the next save of that step writes the row without it. The
   * three conditions are no loss, because the recipe is the authority on them
   * and the designer could not choose them anyway. The depth is not the same
   * case, and unit E's report hands the owner the one live row that carries one
   * with the arithmetic beside it rather than letting this line decide.
   */
  etch: z
    .object({
      maskType: z
        .string()
        .transform((value) =>
          (MASK_TYPES as readonly string[]).includes(value) ? (value as MaskType) : undefined,
        ),
      resistThicknessNm: z.number(),
      hardMaskThicknessNm: z.number(),
      /**
       * A string with an unlisted answer dropped, which is the mask type's shape
       * above and NOT the two coat answers' `.catch` one entry up.
       *
       * The difference is which of the three kinds of question this is. 기본은
       * 레지스트 and 기본은 아니오 are answers the owner named, so silence is read
       * as them. Nobody has named a default hard bake, and nobody can: ZEP520A는
       * 하드베이크를 안하고, ma-N 2403은 하드베이크를 하거든. The answer belongs to
       * the resist masking this etch, so silence here is a row nobody has
       * answered and `hardBakeStandardOf` is what fills the box in once a resist
       * is named.
       */
      hardBake: z
        .string()
        .transform((value) =>
          (HARD_BAKE_ANSWERS as readonly string[]).includes(value)
            ? (value as HardBakeAnswer)
            : undefined,
        ),
      hardBakeC: z.number(),
      hardBakeS: z.number(),
      durationS: z.number(),
      targetFilm: z.unknown().transform((value) => readStoredChoice(value) ?? undefined),
    })
    .partial(),
  cvd: z.object({ thicknessNm: z.number() }).partial(),
  /**
   * The dose, the layers, the bake and the develop time, and a stored
   * `softBakeC` is dropped on read.
   *
   * That dropping is this record's ordinary behaviour for a key a later version
   * does not know, and it is the one thing about this change that could have
   * destroyed something. 소프트 베이크가 아니라 Post Exposure Bake야 renamed the
   * box and its key with it, so a row carrying the old spelling would stop being
   * read and the next save would write the row without it. Measured read-only
   * against the live database, the one photolitho row the lab holds carries no
   * bake at all, and every stored `softBakeC` is inside a coating stage this
   * change does not touch. So there is nothing to move and no migration to run.
   *
   * THE BAKE ANSWER IS THE ONE KEY THIS RECORD FILLS IN RATHER THAN READS, and
   * the `.extend` below is where. The record's own comment says why it is the
   * exception; what the shape says is that `.partial()` would take the answer
   * back, because it wraps every member in an optional and an optional returns
   * undefined for an absent key without ever reaching the `catch` inside it.
   * Measured against zod 4.4.3: declared inside the object the answer is gone
   * again, and extended on after it the key comes back answered.
   */
  photolitho: z
    .object({
      exposureMjCm2: z.number(),
      exposedLayers: storedExposedLayersSchema,
      pebC: z.number(),
      pebS: z.number(),
      developS: z.number(),
    })
    .partial()
    .extend({
      /**
       * 아니오 for a row that says nothing, and for a row whose answer this
       * version cannot read.
       *
       * 기본은 아니오. A photolitho step either bakes after exposing or it does
       * not, so a silent row is not a row with a gap and every reader downstream
       * is spared a default of its own: the pane opens the box on an answer, the
       * gate reads one, and `recipeAnswerOf` counts the slot as filled, which is
       * what lets a step somebody filled in by hand read 직접입력 at all.
       *
       * No migration, and that is measured rather than assumed. The lab holds
       * one photolitho row and it already stores `"no"`, read-only against the
       * live database, so there is no row for a backfill to reach. What needed
       * answering was the row `addStep` writes, which is `{}`.
       *
       * `.catch` AND NOT A TRANSFORM TO undefined, which is the widening
       * `metal_deposition.kind` below keeps and this key can no longer have: a
       * third answer added later must still not make every row carrying it a
       * page that throws, and dropping it is no longer available because
       * undefined is not a state of this question. It lands on 아니오, which
       * costs the reader nothing the old dropping did not: the gate withheld the
       * two bake figures for an unreadable answer and withholds them for 아니오.
       *
       * `PEB_DEFAULT` AND NOT THE LITERAL, which is what the `assumed`/`defaultsTo`
       * collapse bought here. The answer used to be spelled 아니오 twice, once as
       * this catch and once as `FieldPick.assumed` on the box, in two modules with
       * nothing holding them together. One constant now, read by the box, by
       * `defaultedParams` and by this.
       */
      peb: z.enum(PEB_ANSWERS).catch(PEB_DEFAULT),
    }),
  metal_deposition: z
    .object({
      /**
       * A string, with an unlisted answer dropped rather than refused.
       *
       * `z.enum(DEPOSITION_KINDS)` here was the one place this record kept a
       * bound, which is the thing it exists not to do: a third kind added later
       * would make every row carrying it a page that throws, with no migration
       * having run. Every other field in this record widens the same way, and
       * `custom.name` is the precedent, widened from the write schema's 80
       * characters to a bare string.
       *
       * Dropped and not carried, because the form draws this box from a closed
       * list of answers and a value that is not one of them is a box it cannot
       * show. The field table's picks and this list are held against each other
       * by step-registry.test.ts.
       */
      kind: z
        .string()
        .transform((value) =>
          (DEPOSITION_KINDS as readonly string[]).includes(value)
            ? (value as DepositionKind)
            : undefined,
        ),
      /**
       * The same widening for the machine, which is the key `kind` above is the
       * precedent for and the comment there carries the reason.
       */
      method: z
        .string()
        .transform((value) =>
          (DEPOSITION_METHODS as readonly string[]).includes(value)
            ? (value as DepositionMethod)
            : undefined,
        ),
      /**
       * The stages, and the two keys a row may still carry are dropped on read.
       *
       * That dropping is this record's ordinary behaviour and is the one thing
       * about this change that destroys something: a stored `layers` list stops
       * being read, and so does a `rateAPerS` sitting outside a stage, and the
       * next save of that step writes the row without either. 0035 moves both
       * into the stages first, which is why there is a migration at all. It
       * measured no live or backup row carrying either, so on this lab's data
       * the move converts nothing and the guard is what makes it idempotent.
       */
      stages: storedDepositionStagesSchema,
    })
    .partial(),
  /**
   * The stages, and the three keys a row may still carry are dropped on read.
   *
   * That dropping is this record's ordinary behaviour and is the one thing about
   * this change that destroys something: a stored removedNm, roughnessRaNm or
   * durationS sitting outside a stage stops being read, and the next save of
   * that step writes the row without it. 0036 moves all three into a stage
   * first, which is why there is a migration at all. It measured no live row and
   * no backup row carrying any of them, so on this lab's data the move converts
   * nothing and the guard is what makes it idempotent.
   */
  cmp: z.object({ stages: storedPolishStagesSchema }).partial(),
  /** Nothing of its own, and a stored note is dropped on read for the reason chip_prep's entry above holds. */
  dicing: z.object({}).partial(),
  /**
   * The name and the parameters, and the three keys a row may still carry are
   * dropped on read.
   *
   * That dropping is this record's ordinary behaviour for a key a later version
   * does not know, and it is the one thing about this change that destroys
   * something: a stored `temperatureC`, `durationS` or `note` stops being read,
   * and the next save of that step writes the row without it. Measured read-only
   * against the live database, the lab's one custom step holds `{}` in
   * planned_params, nothing in actual_params and no note, so on this data the
   * removal takes nothing and there is no migration to run.
   *
   * `name` STAYS A BARE STRING, which is the widening this record is the
   * precedent for: the write schema holds it to 80 characters and a row on disk
   * is history.
   */
  custom: z.object({ name: z.string(), quantities: storedCustomQuantitiesSchema }).partial(),
} as const satisfies { readonly [T in StepType]: ZodType<PlannedParams<T>> };

/**
 * Which catalogs one step type draws on, widened for a reader holding the step
 * type as a value.
 *
 * Keeping each entry's own tuple type is what makes StepParams precise, and the
 * cost is that indexing by a StepType value answers a union of tuples whose
 * shared includes() and find() parameters narrow to never. So the widening cast
 * lives here once, and nothing that reads this registry's catalogs writes one of
 * its own.
 */
export function catalogsOf(stepType: StepType): readonly CatalogKey[] {
  return STEP_REGISTRY[stepType].catalogs as readonly CatalogKey[];
}

/**
 * The catalogs a step answers once, which is every box the material picker
 * draws and every key a stored materials map may hold.
 *
 * The same list as `catalogs` today, and a separate name on purpose. The two
 * questions are "which catalogs does this step name once" and "which catalogs
 * does this step draw on at all", and they stopped having one answer when a
 * metal deposition started naming a metal per layer. Every caller that means
 * the first asks this, so the day a second type stacks something, nothing has
 * to be found and changed.
 */
export function pickedCatalogsOf(stepType: StepType): readonly CatalogKey[] {
  return catalogsOf(stepType);
}

/**
 * The recipe this step type picks and what its stages name, or null.
 *
 * One reader for all three questions a caller has about it, so nothing reaches
 * into the spec for a member that is absent on seven of the eleven types. The
 * widening cast is the one catalogsOf documents, for the same cause.
 */
export function recipeShapeOf(stepType: StepType): RecipeShape | null {
  return (STEP_REGISTRY[stepType] as StepTypeSpec).recipe ?? null;
}

/** Which catalog this step's recipe box draws on, or null for a step type with no stages. */
export function recipeCatalogOf(stepType: StepType): CatalogKey | null {
  return recipeShapeOf(stepType)?.catalog ?? null;
}

/** The catalogs one of this step's stages names, one answer each. Empty for a step type with no stages. */
export function stageMaterialsOf(stepType: StepType): readonly CatalogKey[] {
  return recipeShapeOf(stepType)?.stageMaterials ?? [];
}

/** Which key holds the answer that decides this step type's stage boxes, or null for a recipe whose stages draw the same boxes whatever. */
export function stageVariantKeyOf(stepType: StepType): string | null {
  return recipeShapeOf(stepType)?.variantKey ?? null;
}

/**
 * That answer, read out of a recipe's details or a step's parameters.
 *
 * ONE READER FOR BOTH BAGS, which is the whole point of the key being one key:
 * the manager answers 증착 방식 on the recipe and the pick copies it onto the
 * step under the same name, so the card asking "which boxes does a stage draw"
 * gets one answer whichever screen is asking. Three callers had reached for
 * `method` by hand otherwise, and three copies of a shape assumption is how the
 * fourth reader gets it wrong, which is `stageChoicesOf`'s own reason for
 * living.
 *
 * Null for a step type with no variant and for an answer nobody has given, and
 * those two are the same answer to the card deliberately: both mean there is
 * nothing to branch on, and the card is what decides what to draw for it.
 * Anything stored that is not a string is null too, because a JSON column
 * promises nothing about what is in it and a card cannot branch on a number.
 */
export function stageVariantOf(
  stepType: StepType,
  held: Readonly<Record<string, unknown>>,
): string | null {
  const key = stageVariantKeyOf(stepType);
  if (key === null) return null;
  const value = held[key];
  return typeof value === "string" ? value : null;
}

/**
 * Every answer this step's stages name, unparsed, with the catalog each one
 * belongs to.
 *
 * ONE WALK FOR THE THREE READERS THAT NEED IT, which is the whole reason it is
 * here rather than written out at each. `setStep` validates these against the
 * rows a designer may pick, `namedMaterials` resolves their ids so a withdrawn
 * solution still reads on the step that used it, and the chip page builds the
 * names those boxes show. Each of those used to be a hand-written reach into a
 * deposition's `params.layers[].metal`, and three copies of a shape assumption
 * is how the fourth reader gets it wrong.
 *
 * It answers nothing for a step type with no stages, which is what keeps it off
 * a parameter called `stages` that is not one.
 *
 * Unparsed, because the caller decides what an unreadable answer means. The
 * write guard refuses one, the resolvers skip it.
 */
export function stageChoicesOf(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): readonly { readonly catalogKey: CatalogKey; readonly value: unknown }[] {
  const catalogs = stageMaterialsOf(stepType);
  if (catalogs.length === 0) return [];
  const stages = params[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return [];
  return stages.flatMap((stage) => {
    const held = (stage ?? {}) as Readonly<Record<string, unknown>>;
    return catalogs.map((catalogKey) => ({ catalogKey, value: held[catalogKey] }));
  });
}

/**
 * The catalog answers a step holds in a parameter of its own rather than in its
 * materials map or inside a stage, keyed by catalog.
 *
 * Where a step type names one, that parameter IS the step's answer in that
 * catalog for every reader that compares the step against something, and the
 * materials box under the same catalog key is never compared. The etch is the
 * case: its materials `film` is the hard mask, and an etch machine's 식각 가능
 * 물질 checked against a hard mask warns about the wrong film (26649b6). Its 식각
 * 대상 막 is a material's name today, and the film catalog filed here is where an
 * id an older step holds is checked and named.
 */
const PARAM_CHOICES: {
  readonly [T in StepType]?: Readonly<Partial<Record<CatalogKey, keyof StepParams<T> & string>>>;
} = {
  etch: { film: TARGET_FILM_KEY },
};

/** Each catalog this step type answers in a parameter of its own, and the parameter. */
export function paramChoiceKeysOf(
  stepType: StepType,
): readonly { readonly catalogKey: CatalogKey; readonly key: string }[] {
  const held: Readonly<Partial<Record<CatalogKey, string>>> = PARAM_CHOICES[stepType] ?? {};
  return CATALOG_KEYS.flatMap((catalogKey) => {
    const key = held[catalogKey];
    return key === undefined ? [] : [{ catalogKey, key }];
  });
}

/**
 * Every catalog answer a step holds among its parameters, its stages' and its
 * own, unparsed. An own parameter left unanswered is absent rather than an
 * undefined answer the write guard would refuse. The write guard, the name resolver and the pane's kept names
 * walk this rather than `stageChoicesOf`, so an etch's target film is checked,
 * named and kept like a stage's material.
 */
export function paramChoicesOf(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): readonly { readonly catalogKey: CatalogKey; readonly value: unknown }[] {
  return [
    ...stageChoicesOf(stepType, params),
    ...paramChoiceKeysOf(stepType).flatMap(({ catalogKey, key }) =>
      params[key] === undefined ? [] : [{ catalogKey, value: params[key] }],
    ),
  ];
}

/** The catalogs `paramChoicesOf` can answer in, each once. */
export function paramChoiceCatalogsOf(stepType: StepType): readonly CatalogKey[] {
  return [
    ...new Set([...stageMaterialsOf(stepType), ...paramChoiceKeysOf(stepType).map(({ catalogKey }) => catalogKey)]),
  ];
}

/**
 * Which catalog holds the recipe box on a step whose own boxes that recipe
 * fills in, or null for the five types that pick no such recipe.
 *
 * ONE READER OVER TWO DECLARATIONS, which is what nothing here answered. A step
 * names its recipe through one of two mechanisms: a type with a stage list
 * names it in `recipe.catalog`, and an exposure, which records no stages, names
 * it in `LITHO_RECIPE_OF_STEP`. So "which box on this step is its recipe" had
 * two answers and every caller had to know which to ask, while the owner's
 * rules about a recipe box are one rule over all six: 레시피 파라미터가 바뀌면
 * 자동으로 레시피가 직접입력으로 변경되도록, written out once per process under
 * six headings.
 *
 * `etch_chemistry` IS A RECIPE AND IS DELIBERATELY NOT ONE OF THE SIX. An etch
 * step names it through `catalogs`, the way an exposure names its own, so a
 * reader keyed on the mechanism would take it in. What it does not do is own
 * boxes the designer can then type over: `ETCH_FIXED_CONDITION_KEYS` is what
 * that recipe publishes and the etch step draws none of them. Its 식각 대상
 * only fills an empty 식각 대상 막 once, a default rather than the recipe's
 * value, so there is still no edit of the designer's that could contradict it,
 * and this reader exists to decide exactly that. `CATALOG_ROLES` still files it under the recipes, because
 * it is one, and the two questions are different questions.
 */
export function recipeChoiceCatalogOf(stepType: StepType): CatalogKey | null {
  return recipeCatalogOf(stepType) ?? lithoRecipeCatalogOf(stepType);
}

/** Which step type's recipe box draws on this catalog, or null for every catalog that is not one of the six. Derived rather than written down again, which is `stepTypeOfRecipe`'s own arrangement. */
export function stepTypeOfRecipeChoice(catalogKey: CatalogKey): StepType | null {
  return STEP_TYPES.find((type) => recipeChoiceCatalogOf(type) === catalogKey) ?? null;
}

/**
 * Whether a box over this catalog offers a free name somebody types.
 *
 * NOW A RULE OVER THE SIX RECIPE BOXES AND NO LONGER ONE CATALOG NAMED. What
 * stood here was `catalogKey !== "cleaning_recipe"`, and the argument for it was
 * that 선택 안 함 and 기타(직접입력) were the same behaviour on that box:
 * 세정 레시피에 선택 안함/기타(직접입력) 이 기능이 겹치네 … 그니까
 * 기타(직접입력)을 굳이 둘 필요가 없다는 얘기. The argument was sound and it has
 * expired, because the two answers are no longer the same thing anywhere:
 * 레시피가 있는 공정의 경우 -> "선택 안 함" 이면 안됨. 골라야 함. 선택 안 함 is
 * now "nobody has answered" and 직접입력 is "the designer wrote the values
 * themselves", and `recipeAnswerOf` in recipe-ownership.ts is what tells them
 * apart. That reader needs no stored token to do it, which is why the right
 * answer here went the other way from the one the narrowing implied.
 *
 * A FREE NAME IS A MATERIAL'S ANSWER AND NOT A RECIPE'S, which is the whole of
 * the rule. 기타(직접입력) on a bottle means the lab has not published this
 * solution and here is what it is called, and the name is the answer: without it
 * the step records nothing about what went on the chip. A recipe box asks a
 * different question, which is whose procedure this is, and 직접입력 answers it
 * completely with no name at all. A free box there would ask the designer to
 * invent a title for a sequence they have already written out in full below, and
 * `choiceSchema` would refuse the save until they did.
 *
 * It is the offer and not the storage. A row holding a typed recipe still reads
 * and still shows, which is the rule every reader on this surface keeps, and
 * ChoiceField draws a value it holds whether or not the box offers it. Measured
 * read-only against the live database: no stored step names a typed answer in
 * any box at all, so nothing on this data loses a name it had.
 */
export function offersTypedChoice(catalogKey: CatalogKey): boolean {
  return stepTypeOfRecipeChoice(catalogKey) === null;
}

/**
 * Whether a box over this catalog offers 선택 안 함 as something a reader can
 * pick.
 *
 * ONE CATALOG NAMED, AND THE REASON IS PHYSICS RATHER THAN A FORM RULE. 기판에
 * "선택 안함" 옵션은 없어야 함, because 기판 없는 칩은 없다: a chip is a piece of
 * something from the moment it exists, so "this chip has no substrate" is not an
 * unanswered question, it is a false statement. Every other catalog here names
 * something the designer decides as part of planning the step that names it, and
 * a resist nobody has chosen yet is an ordinary state of a flow being written.
 *
 * It is the offer and not the storage, which is the line `offersTypedChoice`
 * above draws and the line this repository draws every time a column stops
 * taking a value it used to: 0024's `in_charge_user_id` and 0025's
 * `ebeam_loading_count` both refuse to backfill because "nobody has answered
 * yet" has to stay representable. A prep step stored with no substrate still
 * reads 선택 안 함 and still saves; what it cannot do is reach that state from an
 * answer. ChoiceField draws the option disabled while it is the value and drops
 * it once anything else is, so the box can leave the blank but never return to
 * it.
 *
 * ON ITS OWN THIS ONLY CLOSED THE BACK DOOR, AND THE FRONT ONE IS NOW SHUT TOO.
 * A `chip_prep` step used to be born with an empty materials bag by both
 * `addStep` and `generateFlow`, so a blank was still reachable by making one.
 * 0046 put the answer where it belongs, on the chip, and the owner's other half
 * -- 맨 처음 공정 플로우 생성 시에 기판을 고르도록 해서 해당 기판이 디폴트 값으로
 * 선택된 채로 공정이 생성되어야 함 -- is `flowCommandSchema`'s `create_chip` arm
 * asking for it with no default, plus `chipSubstrate` seeding it into every prep
 * step either route can write. So a blank in this box is now only ever a chip
 * created before anybody was asked, which is what the paragraph above keeps
 * representable.
 */
export function offersBlankChoice(catalogKey: CatalogKey): boolean {
  return catalogKey !== "substrate";
}

/**
 * Which step type a recipe catalog belongs to, or null.
 *
 * The inverse of `recipe.catalog`, derived rather than written down a second
 * time. The admin page that publishes a recipe holds a catalog key and no step
 * type, and it still has to call a stage's solution box 세정 용액 rather than
 * 세정 약품, which is catalogLabelFor's answer and needs the step type to ask
 * for. One recipe catalog belongs to exactly one step type, which
 * step-registry.test.ts holds.
 */
export function stepTypeOfRecipe(catalogKey: CatalogKey): StepType | null {
  return STEP_TYPES.find((type) => recipeCatalogOf(type) === catalogKey) ?? null;
}

/**
 * Every catalog a step draws on, however many times it names one.
 *
 * What /steps/<type> loops to list the lab's options, and what
 * stepTypesUsing reads to answer the admin page's "where is this used". Both
 * are the reference question; the picker and the write guard ask
 * pickedCatalogsOf instead, which is the narrower one.
 *
 * A stage's materials are in here for exactly that reason. A clean names its
 * recipe once and a solution once per stage, so a reader asking what a clean is
 * made of has to be told about the solutions, and the narrow reader would list
 * only the recipes.
 */
export function allCatalogsOf(stepType: StepType): readonly CatalogKey[] {
  return [...catalogsOf(stepType), ...stageMaterialsOf(stepType)];
}

/**
 * Every parameter a step of this type records, required or not.
 *
 * This is what says whether a step has a box for a value at all, which is how
 * `recipeOwnershipOf` decides that an e-beam recipe's dose lands nowhere on the
 * step: `exposures` is the only list it has and the dose is a key inside a group
 * in it. A key test against this list is the structural form of that fact, so a
 * seventh process arrives with the question already asked rather than with a
 * name test to copy.
 *
 * `requiredParamsOf` STOOD ABOVE THIS AND HELD THE CAST'S OWN REASON, which is
 * why that paragraph is now here. It asked the narrower half of one question,
 * answering which of these keys a schema accepts nothing for, and
 * `/steps/<type>` published the answer as 필수 입력. That is what gave this
 * surface two voices about one question: the schema takes an etch with no mask
 * type and the owner's own sentence makes it the first thing a designer answers,
 * while the editing form read none of it. `FieldNeed` in lib/beta/flow-fields.ts
 * holds the verdict now and lib/beta/step-debt.ts applies it, so the schema read
 * survives as one direction of an invariant in step-debt.test.ts rather than as
 * a function a page can publish from.
 *
 * The widening cast is the one catalogsOf documents, for the same cause:
 * indexing STEP_REGISTRY by a StepType *value* answers a union of object
 * schemas, and `.shape` has no shared signature across that union. It lives here
 * once, so nothing in the app that reads a schema writes one of its own.
 */
export function paramKeysOf(stepType: StepType): readonly string[] {
  const { shape } = STEP_REGISTRY[stepType].params as unknown as {
    readonly shape: Readonly<Record<string, ZodType>>;
  };
  return Object.keys(shape);
}

/**
 * Which step types carry a document the facility is asked for, which is dicing
 * and nothing else.
 *
 * Here rather than in lib/beta/step-files.ts, and the reason is measured: that
 * module reads the database, so a client component importing this predicate
 * from it pulled better-sqlite3 into the browser bundle and `next build` failed
 * with `Can't resolve 'fs'`. Neither tsc nor the test suite sees that. This
 * module imports no database and no server module, which is the property that
 * makes it safe for a form to ask.
 *
 * A function over a list rather than a field on StepTypeSpec, because one type
 * answers true and a field would be ten `false`s to keep in step.
 * anySlotRunsStepType is the same idiom for the same kind of question.
 */
const CARRIES_A_REQUEST_DOCUMENT: readonly StepType[] = ["dicing"];

export function carriesRequestDocument(stepType: StepType): boolean {
  return CARRIES_A_REQUEST_DOCUMENT.includes(stepType);
}

/** Which step types draw on a catalog. The registry already says it the other way round; this reads it back for a page that lists a catalog and wants to say where it is used. */
export function stepTypesUsing(catalogKey: CatalogKey): readonly StepType[] {
  return STEP_TYPES.filter((type) => allCatalogsOf(type).includes(catalogKey));
}

const spinCurvePointSchema = z.strictObject({
  rpm: z.number().int().positive().max(12_000),
  thicknessNm: z.number().positive().max(100_000),
});

export type SpinCurvePoint = z.infer<typeof spinCurvePointSchema>;

/**
 * A resist's measured rpm-to-thickness points.
 *
 * Sorted here rather than at render time, so the stored order is canonical and
 * no reader has to know to sort before drawing a line through them. Two equal
 * rpm values are refused because thickness is a function of rpm, and two answers
 * for one input is not a curve.
 *
 * This is the write guard. It also carries the rule that only a resist has a
 * curve, which 0005_step_registry.sql explains it deliberately does not pin in
 * SQL. step-catalog.ts parses a stored curve against a looser schema.
 */
export type SpinCurve = readonly [SpinCurvePoint, SpinCurvePoint, ...SpinCurvePoint[]];

export const spinCurveSchema: z.ZodType<SpinCurve> = z
  .array(spinCurvePointSchema)
  .min(2)
  .max(32)
  .refine((points) => new Set(points.map((point) => point.rpm)).size === points.length, {
    error: "each rpm may appear once",
  })
  // The one cast, in the one place that has just proved the length, the way
  // parseUsername casts to Username after testing the pattern. It buys a type a
  // chart can spread into Math.min without an empty-array case to handle.
  .transform((points) => [...points].sort((left, right) => left.rpm - right.rpm) as unknown as SpinCurve);

/**
 * What the admin typed into the spin curve box, read as a curve.
 *
 * Three answers rather than a nullable one, because a blank box and an
 * unreadable line call for different screens: the first adds a resist with no
 * curve, which is a normal thing to do, and the second has to say what went
 * wrong. A null for both is how "no curve" ends up shown for a typo.
 *
 * Pure, and the client form uses it to build the request. The route still parses
 * what arrives with spinCurveSchema, because this runs in the browser and
 * nothing that runs in the browser is a validation.
 */
export type SpinCurveReading =
  | { readonly kind: "absent" }
  | { readonly kind: "points"; readonly points: readonly SpinCurvePoint[] }
  | { readonly kind: "unreadable" };

export function readSpinCurveText(text: string): SpinCurveReading {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return { kind: "absent" };
  // Fewer than two is read here rather than left to the server, because the
  // server can only answer invalid_input and this box can say what is missing.
  if (lines.length < 2) return { kind: "unreadable" };

  const points: SpinCurvePoint[] = [];
  for (const line of lines) {
    const fields = line.split(/[,\t]/).map((field) => field.trim());
    // Each field has to hold something before Number sees it. Number("") is 0,
    // so a trailing comma on a line pasted out of a spreadsheet would otherwise
    // read as a thickness of zero and come back from the server as a generic
    // refusal instead of a message about the format.
    if (fields.length !== 2 || fields.some((field) => field.length === 0)) {
      return { kind: "unreadable" };
    }
    const rpm = Number(fields[0]);
    const thicknessNm = Number(fields[1]);
    if (!Number.isFinite(rpm) || !Number.isFinite(thicknessNm)) return { kind: "unreadable" };
    points.push({ rpm, thicknessNm });
  }
  // The shape is right and the numbers are numbers. Whether an rpm repeats and
  // whether each value is in range is spinCurveSchema's answer, given once on
  // the server.
  return { kind: "points", points };
}

/**
 * A measured curve back in the box it was typed into.
 *
 * It exists because the pen is an edit rather than a fresh entry: a form that
 * opened with an empty curve box and then stored the whole of what it was shown
 * would wipe the measurement of every resist whose name the manager touched.
 * Here rather than in the component so the two directions sit together and
 * step-registry.test.ts can hold them against each other.
 */
export function writeSpinCurveText(curve: SpinCurve | null): string {
  return curve === null ? "" : curve.map((point) => `${point.rpm}, ${point.thicknessNm}`).join("\n");
}

declare const catalogOptionIdBrand: unique symbol;

export type CatalogOptionId = number & { readonly [catalogOptionIdBrand]: true };

/**
 * What one entry carries besides its name, as a reader that does not know which
 * catalog it is holding sees it.
 *
 * The widened shape, for the reason StepMaterials is the widened shape of a
 * step's materials: a component holding the catalog key as a value cannot
 * narrow it, and the intersection of every catalog's fields is empty.
 * lib/beta/catalog-details.ts owns the per-catalog schemas and is where a
 * caller that knows its catalog parses one.
 */
export type CatalogDetails = Readonly<Record<string, unknown>>;

export interface CatalogOption {
  readonly id: CatalogOptionId;
  readonly catalogKey: CatalogKey;
  readonly label: string;
  /** null when nobody gave this option an English name, which is the same answer as a blank box. */
  readonly labelEn: string | null;
  /** The fields this catalog's entries carry, empty for a catalog that has none and for an entry nobody has filled in. */
  readonly details: CatalogDetails;
  /**
   * The resists this developer develops, and empty for everything that is not
   * a developer.
   *
   * Empty on a developer means the manager has not said yet, and
   * lib/beta/developer-pairing.ts reads that as "every resist" rather than
   * "none": a developer added this morning must stay pickable, and a pairing
   * nobody has stated cannot be the reason a box goes blank.
   */
  readonly pairedResistIds: readonly CatalogOptionId[];
  /** null for everything that is not a resist, and for a resist whose curve nobody has measured. */
  readonly spinCurve: SpinCurve | null;
  /** The picture this entry carries, as the id /api/beta/catalog-files/[id] serves, or null. */
  readonly imageFileId: number | null;
  /** Set once the admin stopped offering it. The row stays forever either way. */
  readonly retiredAt: string | null;
  readonly createdAt: string;
}

export function parseCatalogOptionId(raw: unknown): CatalogOptionId | null {
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return null;
  return value as CatalogOptionId;
}

export const catalogOptionIdSchema: z.ZodType<CatalogOptionId> = z
  .unknown()
  .transform((raw) => parseCatalogOptionId(raw))
  .refine((parsed): parsed is CatalogOptionId => parsed !== null, {
    error: "id must be a positive integer",
  });

/** The `[id]` route segment, exported so no route file casts a URL segment to a branded id by hand. */
export const catalogOptionIdParamSchema: z.ZodType<{ id: CatalogOptionId }> = z.object({
  id: catalogOptionIdSchema,
});

export const catalogKeySchema: z.ZodType<CatalogKey> = z.enum(CATALOG_KEYS);

/**
 * A step type read off a column or in off the wire, parsed rather than cast.
 *
 * Exported because three tables carry a step type as free text with no CHECK,
 * each for the reason its own migration gives, so this union is the only
 * authority and every boundary that touches one of those columns goes through
 * the same parse.
 */
export const stepTypeSchema: z.ZodType<StepType> = z.enum(STEP_TYPES);

export function isCatalogKey(raw: unknown): raw is CatalogKey {
  return typeof raw === "string" && (CATALOG_KEYS as readonly string[]).includes(raw);
}

/**
 * Which option a step names out of each catalog it draws on.
 *
 * Keyed by catalog key, and narrowed to the catalogs this step type actually
 * draws on, so a resist on an etch step is a compile error rather than a row
 * nothing can explain. That is the same guarantee StepParams gives for
 * parameters, and the reason it is worth the mapped type: a reader who narrows
 * on stepType gets one shape for both halves of a step.
 *
 * Partial for the reason PlannedParams is partial. A designer lays a flow down
 * before filling it in, so "a clean goes here" has to be storable before
 * anybody has said which chemistry. The complete set is what a later
 * submit-to-a-slot gate demands.
 *
 * A step type that draws on no catalog gets {}, which is the honest shape for
 * dicing: there is no material it names.
 */
export type MaterialsOf<T extends StepType> = Readonly<
  Partial<Record<(typeof STEP_REGISTRY)[T]["catalogs"][number], MaterialChoice>>
>;

/**
 * One answer to one of a step's material boxes, which is either an entry the
 * lab published or a name the designer typed.
 *
 * It became a union rather than an id when the owner asked for 기타(직접입력)
 * on every select. lib/beta/choice.ts says why that is a type and not a pair of
 * nullable fields, and 0018 is what rewrote the rows.
 */
export type MaterialChoice = Choice<CatalogOptionId>;

/** The same map for a reader that does not know which step type it is holding, which is every write boundary and every form. */
export type StepMaterials = Readonly<Partial<Record<CatalogKey, MaterialChoice>>>;

/**
 * The read side of a stored materials object: the shape enforced, and nothing
 * about whether the id still names a row or ever did. STORED_STEP_PARAMS draws
 * the same line and gives the same reason.
 *
 * Unknown keys and unusable values are dropped rather than fatal. A stored row
 * is history, and the alternative to dropping is a chip page that throws for
 * every reader with no migration having run, which is the one outcome worth
 * ruling out: only the write path can create the fact, and it checks all three
 * rules before any statement runs.
 *
 * An id that parses and names no row is NOT dropped here. That is a different
 * answer and it belongs to the reader, which resolves ids to options and can
 * say that one of them resolved to nothing.
 */
export const storedStepMaterialsSchema: z.ZodType<StepMaterials> = z
  .record(z.string(), z.unknown())
  .transform((raw) => {
    const materials: Partial<Record<CatalogKey, MaterialChoice>> = {};
    for (const key of CATALOG_KEYS) {
      const choice = readStoredChoice(raw[key]);
      if (choice === null) continue;
      // The brand is asserted here, where the shape has just been proved, the
      // way parseCatalogOptionId asserts it. readStoredChoice knows nothing
      // about catalogs, so it answers a plain number.
      materials[key] = choice as MaterialChoice;
    }
    return materials;
  });

/**
 * What an option is called, for a reader in one language.
 *
 * Takes the two fields it reads rather than a whole CatalogOption, so the flow
 * editor can name an option out of the plain view a server component hands it.
 *
 * Delegates to displayNameFor rather than repeating its condition, so this site
 * has one answer to "what is this thing called right now" rather than one for
 * people and a second for materials. The fallback is the part worth sharing: an
 * option with no English name reads as its primary name in English, which is
 * what keeps a Korean-only chemistry legible to an English reader instead of
 * blank.
 */
export function labelFor(option: { label: string; labelEn: string | null }, lang: Lang): string {
  return displayNameFor({ displayName: option.label, displayNameEn: option.labelEn }, lang);
}

/**
 * Whether to tell a reader that this option has no measured spin curve.
 *
 * Only a resist can carry one, so only a resist is told it has none; a cleaning
 * chemistry with no curve is not missing anything. Named once here because
 * every page that lists options asks it, and a condition on two columns
 * repeated per page is the shape assumption that drifts.
 *
 * A curve can arrive two ways and the sentence is about the fact rather than
 * about either column: a resist whose curve was uploaded as a picture has a
 * measured curve, and saying it has none directly above the picture is the page
 * contradicting itself.
 */
export function needsSpinCurveNotice(option: CatalogOption): boolean {
  return option.catalogKey === "resist" && option.spinCurve === null && option.imageFileId === null;
}

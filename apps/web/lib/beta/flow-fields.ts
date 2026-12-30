import type { DictKey } from "@/lib/i18n";
import type { Choice } from "./choice";
import { FACT_SEPARATOR, unbroken, withUnit } from "./fact-run";
import { MARKER_LETTERS } from "./alignment-markers";
import {
  ALIGNMENT_KEYS,
  alignmentOf,
  EXPOSURE_KIND_DEFAULT,
  EXPOSURE_KIND_RULES,
} from "./exposure-alignment";
import type { FieldWidth } from "./field-width";
import { plainNumber } from "./plain-number";
import {
  COATING_THICKNESS_KEY,
  DEHYDRATION_DEFAULT,
  DEHYDRATION_KEYS,
  HARD_BAKE_KEYS,
  MASK_MATERIAL_CATALOGS,
  MASK_THICKNESS_KEYS,
  MASK_TYPE_DEFAULT,
  MASK_TYPE_KEY,
  TARGET_FILM_KEY,
  PEB_DEFAULT,
  PEB_KEYS,
  RF_ASHING_DEFAULT,
  RF_ASHING_KEYS,
  catalogLabelFor,
  isProtectant,
  pickedCatalogsOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogDetails,
  type CatalogKey,
  type StepParams,
  type StepType,
} from "./step-registry";

/**
 * How each parameter of each step type is written down and read back.
 *
 * step-registry.ts says what a step records and what is a legal value.
 * Neither answers what the box is called or whether it takes whole numbers,
 * and a form cannot be drawn without both. This is that second half, and it is
 * here rather than in the registry because it is the editor's business: the
 * catalog admin page needs the schemas and none of this.
 *
 * Imports no database and no server module, so a client component can have it.
 *
 * The key of every entry is `keyof StepParams<T>`, so a field naming a
 * parameter its step type does not have fails tsc. The reverse, a parameter
 * with no field, is invisible to the compiler because a short list is still a
 * list, so flow-fields.test.ts compares the two key sets per step type.
 */

/**
 * What kind of control the value needs. The unit is not here: this site writes
 * a unit into the label's own dictionary entry, the way betaSlotsFieldBeamCurrent
 * does, because a unit in its own slot would be a second string to place and
 * the two would drift apart on the page.
 */
export type FieldKind =
  | "integer"
  | "decimal"
  | "text"
  /**
   * One line somebody wrote that is not a name: a mixture ratio, a short
   * expression. The same input `text` draws, in the box `longText` gets.
   *
   * It exists because `text` means a name and is sized for one. The owner's own
   * example of a cleaning stage's ratio is
   * `황산(98%):과산화수소수(30%)=3:1`, and `drive fields` measures it at 235px
   * in the box's own font against the 228px of text a 256px `name` box holds,
   * so on `text` it clipped the answer the field was added for. In the 480px
   * box it has 219px of slack. Measured through the page, not reasoned.
   */
  | "phrase"
  | "longText"
  /**
   * A thing that either happened or did not, as a tick.
   *
   * THE SECOND BOOLEAN THIS SURFACE HAS HAD, and the first one's deletion is
   * worth reading before adding a third. `리프트오프` was a `flag` and unit 45
   * made it two named answers, because a deposition has three states and an
   * unticked box could not tell 단순증착 from nobody having said. A clean's
   * 초음파 처리 여부 has two: it ran with ultrasound or it did not, and nobody
   * has ever recorded the absence of ultrasound as a positive fact. So the tick
   * is honest here and was not there, and the control writes absence rather
   * than `false` so there is still one spelling of "no".
   */
  | "flag"
  /**
   * One of a closed set of named answers, which is a select over code constants
   * rather than over the lab's vocabulary.
   *
   * It is not the shared ChoiceField, and the difference is whether a value
   * nobody published can be named. 증착 방식 is `리프트오프` or `단순증착` and
   * there is no third thing a designer could type: the two name how the pattern
   * was made, and code branches on them. A catalog box is the other case and
   * gets 기타(직접입력).
   */
  | "pick"
  /**
   * One entry out of one of the lab's own vocabularies, which is a catalog box
   * on a form that is not a step's.
   *
   * 전자빔리소그래피 레시피에 포함될 항목: 레지스트/현상액/현상시간/노광도즈. A
   * recipe that publishes a resist has to name one out of the list the manager
   * publishes, so the box is the shared ChoiceField and its answer is a
   * `Choice` with 기타(직접입력) on it, exactly as the resist box on the step the
   * recipe seeds is.
   *
   * NOT `pick`, AND THE LINE IS THE ONE `pick` ITSELF DRAWS. A `pick` is a
   * select over code constants, where there is no third thing anybody could
   * type. This is the other case, and `offersTypedChoice` is the rule about it.
   *
   * IT IS LEFT TO THE CALLER LIKE A LIST CARD, because drawing it needs the
   * offered rows and `FieldBoxes` reads no database and is handed none. That is
   * what `KIND_SHAPE`'s `byCaller` says, and it is why that member is no longer
   * called `list`: the four lists and this box are left to the caller for one
   * reason stated two ways, which is that the field table cannot draw them.
   *
   * A STEP'S OWN MATERIAL BOX IS NOT ONE OF THESE. A step names its materials
   * in a map of its own beside its parameters, and `pickedCatalogsOf` is what
   * draws those; this kind is for a bag of named values that happens to carry a
   * catalog answer, which today is a recipe's details_json. `catalog` on the
   * field is which vocabulary, so one reader can draw every such box without
   * learning which catalog it is on.
   */
  | "choice"
  /**
   * Which of the layout's layers an exposure writes, at the step's one dose.
   *
   * A list for the same reason as the two above, and the first one whose entries
   * are chosen from something measured rather than invented: the layers exist in
   * the GDS the chip names, with an area each, so its control offers what the
   * file draws instead of an empty row. An entry is a layer and carries no dose:
   * 지정한 1개 도즈에 대해 노광할 레이어를 선택만 하면 되는 구조로.
   *
   * Both lithographies declare one, which is why the kind names no unit. Each
   * type's own dose box sits above it, in µC/cm² for an e-beam and mJ/cm² for a
   * mask aligner.
   */
  | "exposureLayers"
  /**
   * The gases of one etch recipe, each with its own flow. A list for the same
   * reason, and the first one that belongs to a catalog entry rather than to a
   * step: catalog-details.ts declares it, no step type does.
   *
   * 식각레시피는 식각 가스별로 유량을 설정할 수 있도록 하고 식각 가스도
   * 가변적으로 추가/삭제하게 해야지. One gas box and one flow box could only
   * ever say a single-gas recipe, and a CHF3/O2 or an SF6/C4F8 is two gases
   * whose ratio is the recipe.
   */
  | "gasFlows"
  /**
   * The resists one etch recipe has a measured selectivity against, each with
   * its own ratio. A list for the same reason the gases are, and on the same
   * catalog entry.
   *
   * 선택비가 레지스트별로 다름. 선택비 설정을 레지스트별로 하도록 해야함. 다만
   * 모든 레지스트에 대한 정보를 적도록 하진 말고, +버튼 눌러서 레지스트
   * 추가해서 선택비 정보를 입력하게 하면 좋을 듯. One number could only ever
   * say the ratio against whichever resist the manager had in mind when they
   * typed it, which is a fact the row did not record.
   *
   * Its entries name the lab's own vocabulary, which is what separates it from
   * the gases beside it: a gas is free text and a resist is a catalog box, so
   * its control carries a ChoiceField and offers 기타(직접입력).
   */
  | "resistSelectivities"
  /**
   * The doses one e-beam step writes, each carrying the layers it writes.
   *
   * 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어
   * 지정해주는 식으로. It is a kind of its own and not `exposureLayers` with a
   * dose box bolted on, because the two cards answer different questions: the
   * photolitho card chooses layers for a dose the step already holds, and this
   * one chooses the doses as well. The photolitho card stays exactly as it is,
   * because one mask aligner exposure is one dose: 포토리소그래피의 경우 단일
   * dose만 선택되므로.
   *
   * The layer rows inside each group are the same rows the photolitho card
   * draws, so the two kinds share that control and nothing else.
   */
  | "exposureGroups"
  /**
   * The stages of one recipe, each naming its own material and carrying its own
   * figures.
   *
   * ONE KIND AND ONE CONTROL FOR FOUR PROCESS TYPES, which is the decision this
   * kind exists to make and it is a net deletion. A clean, a coat, a deposition
   * and a polish are all a sequence of stages over the lab's own vocabulary,
   * and the four differ only in which catalogs a stage names and which boxes it
   * draws. Written as four kinds they would be four hand-written editors beside
   * the four this file already has, and the four that exist differ by about
   * forty lines each.
   *
   * So the differences are a table instead. STAGE_CARDS below says what one
   * step type's stage draws and the registry's `recipe` member says which
   * catalogs it names, and app/(beta)/RecipeStagesField.tsx is the only editor.
   * `spinStages` was the first of the four this replaces and went with the
   * coating step; `metalLayers` was the second and went with the deposition.
   * The three list kinds left are not recipe stages: two belong to a catalog
   * entry and one picks from what a GDS file measures.
   */
  | "recipeStages"
  /**
   * Whatever figures a custom step is, each under a name its designer chose,
   * with a unit and a prefix of its own.
   *
   * 파라미터 추가/삭제를 넣어서 파라미터를 직접 지정하게 하고, 파라미터 값을 넣을
   * 수 있도록 하기. 단위도 직접 입력. 단위 앞에 붙는 micro/mili/kilo/mega ... 도
   * 선택하게 함.
   *
   * THE ONLY LIST KIND WHOSE ENTRIES' NAMES ARE DATA, and that is the whole of
   * why it is a kind of its own. Every other list on this surface holds entries
   * whose boxes this file names: a gas and a flow, a resist and a ratio, a dose
   * and its layers. Here the designer names the figure, because the step type
   * exists to carry what step-registry.ts has no word for, and 온도 and 시간 were
   * that registry guessing which two figures an unknown process has.
   *
   * IT IS WHY THIS KIND CARRIES NO FIELD TABLE AND THE CARD DRAWS ITS OWN BOXES,
   * which is `gasFlows` and `resistSelectivities`' arrangement rather than
   * `recipeStages`'. A stage card asks STAGE_CARDS which boxes one stage draws
   * because the answer differs per step type and per recipe; one of these rows
   * draws the same four controls forever, and the fourth of them is a select
   * over code constants that no `RenderField` kind describes.
   */
  | "quantities"
  /**
   * The centres of an aligned exposure's marks, P, Q, R and S, each an x and a
   * y in micrometres of the layout with the origin at its centre.
   *
   * A kind of its own because its rows are a fixed four the machine names and
   * its answer is a count: any two of the four make it whole, and an empty row
   * is a mark the designer is not using. lib/beta/exposure-alignment.ts holds
   * the shape and `MIN_ALIGN_MARKS`.
   */
  | "alignMarks";

/**
 * What each kind renders as: a box of a stated width, or nothing, because it is
 * a control its caller draws.
 *
 * A UNION ON WHO DRAWS IT, AND IT WAS A PAIR WITH A NULLABLE WIDTH. The width
 * carried both facts first: a null meant "no box this could size", and
 * FieldBoxes read that same null as "leave this field to the caller". Across
 * thirty fields the two never disagreed, so the conflation was free until a tick
 * arrived, which has no width worth naming and is still a box FieldBoxes draws.
 * Splitting `byCaller` out fixed that and left a second-order version of it: the
 * seven kinds the caller draws all carried `width: null`, so `byCaller` and the
 * null were two spellings of one fact that had to stay in step by hand, and the
 * width of a kind nothing here renders was a field no reader could use.
 *
 * So a kind the caller draws has no `width` key at all, which is D331's half of
 * this: asking one for a width is now a type error rather than a null. An
 * exposure's layers, an etch recipe's gases, its per-resist selectivities and a
 * process recipe's stages are lists with a card each. A `choice` is in the same
 * arm for a different reason worth keeping apart: it is a single box, drawn by
 * the shared ChoiceField, which sizes itself the way every catalog box on this
 * surface is sized, so a width here would be a second answer to a question that
 * control already has.
 *
 * The widths are still a derivation rather than a per-field column, which is
 * the part that has earned itself: every integer and decimal is a number
 * somebody types, every `text` is something they named, every `phrase` and
 * `longText` is words they wrote. A per-field column would be thirty values
 * that all follow from six, and a place for them to drift.
 *
 * The record stays total, so a kind added to `FieldKind` fails tsc here rather
 * than rendering at whatever width it inherited.
 */
type KindShape =
  | { readonly byCaller: false; readonly width: FieldWidth }
  | { readonly byCaller: true };

const KIND_SHAPE: Readonly<Record<FieldKind, KindShape>> = {
  integer: { byCaller: false, width: "digits" },
  decimal: { byCaller: false, width: "digits" },
  text: { byCaller: false, width: "name" },
  // A sentence's width on one line, which is what `phrase` means and why it is
  // not `text`. Its own comment holds the measurement.
  phrase: { byCaller: false, width: "prose" },
  longText: { byCaller: false, width: "prose" },
  // A token out of a fixed vocabulary, recognised rather than read, which is
  // exactly what `code` is for and the width every catalog box already takes.
  pick: { byCaller: false, width: "code" },
  // A tick is as wide as the word beside it and no wider. `widget` is the member
  // for that and the null this used to carry was D331.
  flag: { byCaller: false, width: "widget" },
  // The one kind the caller draws that is a single box rather than a card. Its
  // own comment on `FieldKind` says why it cannot be drawn here.
  choice: { byCaller: true },
  exposureLayers: { byCaller: true },
  exposureGroups: { byCaller: true },
  gasFlows: { byCaller: true },
  resistSelectivities: { byCaller: true },
  recipeStages: { byCaller: true },
  quantities: { byCaller: true },
  alignMarks: { byCaller: true },
};

/**
 * The width this table's own box takes, or null for a kind it does not draw.
 *
 * The null here says one thing and it is not a width: it is `drawnByCaller`
 * answered through the question beside it, so a caller holding a kind can ask
 * for a width and be told there is no box to put one on. `fieldMarkup` takes no
 * null, so the compiler makes whoever asks say what they do about that answer
 * rather than passing it on.
 */
export function widthOf(kind: FieldKind): FieldWidth | null {
  const shape = KIND_SHAPE[kind];
  return shape.byCaller ? null : shape.width;
}

/**
 * Whether the field table leaves this kind to its caller, which is the whole of
 * what tells FieldBoxes to skip it.
 *
 * It is KIND_SHAPE's own discriminant, and the derivation runs the other way
 * now: a width is what a kind this table draws also carries. KIND_SHAPE says why
 * the two were one field and what that cost.
 *
 * IT WAS `isListField` AND THE RENAMING IS THE POINT. Every kind it answered
 * true for was a list with a card of its own, so the name said the reason as
 * well as the answer, and the reason happened to be the only one there was.
 * `choice` is a single box and is still the caller's, because drawing it needs
 * the lab's offered rows and this module reads no database. So the question this
 * answers is "who draws it", and the two reasons for the same answer are each
 * written on their own kind.
 */
export function drawnByCaller(kind: FieldKind): boolean {
  return KIND_SHAPE[kind].byCaller;
}

/**
 * Every kind there is, read off the record rather than written again.
 *
 * `satisfies Record<FieldKind, ...>` already makes those keys exactly the
 * union, so deriving them adds no second list to keep in step; a literal tuple
 * here would be one. flow-fields.test.ts walks it to hold the list kinds
 * against the ones with a box.
 */
export const FIELD_KINDS = Object.keys(KIND_SHAPE) as readonly FieldKind[];

/** One named answer a `pick` field offers. The value is what is stored; the label is what the box reads. */
export interface FieldPick {
  readonly value: string;
  readonly label: DictKey;
  /**
   * The same answer spelled out, printed on the record and never in the select.
   *
   * ONE FIELD USES IT AND A WIDTH IS WHY IT EXISTS. The unit catalog's SI
   * dimension offers quantity names in its select, because a `pick` renders at
   * the `code` measure and the widest bracketed option overran it by 25px in
   * Korean and 70px in English, measured with `drive fields`. A record line has
   * no such ceiling, so it can carry the thing the owner actually asked to see:
   * SI base unit으로 표시했을 때 단위가 어떻게 되는지. 예를 들어서 W라고 하면
   * kg*m^2/s^3 이잖음.
   *
   * A row reading 전력 alone would ask its reader to trust that they and the
   * code agree about what 전력 means, which is the same argument that made the
   * stored value the exponents rather than a quantity key.
   *
   * A plain string and not a DictKey, because what it carries here is SI
   * notation, which is the same in both languages.
   */
  readonly longForm?: string;
}

/**
 * Which of the pane's three packs a box joins, which on this surface is the
 * whole of what its position claims about the value.
 *
 * ON THE FIELD AND NOT IN A TABLE OF ITS OWN, which is the argument the retired
 * `lead` flag made and the half of it that survives whole: it is a fact about where one box goes
 * and this table is already what decides the order boxes are drawn in. A second
 * table naming keys would be a second place for the order to be wrong, and it
 * would restate an order this list already holds.
 *
 * REQUIRED, WHICH IS WHAT `lead?: true` COULD NOT BE. An absent `lead` meant
 * the pack, so a field added with no position declared one by saying nothing,
 * and the owner's 도포 단계 위쪽, 도포 레시피 아래 could not be told from a
 * field whose author had not thought about position at all. There is no answer
 * silence can stand for here, so there is no default.
 *
 * A CATALOG BOX MAY STILL CLAIM A BOX OUT OF ITS PACK, and that is the one
 * thing this value does not decide. `QUALIFIES` below is keyed on the catalog
 * rather than on the key, for the reason its own entry gives, and a field it
 * names is drawn beside that catalog's box instead of in any pack. So four
 * fields declare a pack they are never drawn in, and nothing in the type can
 * refuse that; flow-fields.test.ts holds the four places disjoint instead, which
 * is the invariant that matters, because a box drawn twice is two controls
 * answering to one name.
 */
export type FieldPlace =
  /**
   * Ahead of the step's catalog boxes, which is the one place `lead` could say.
   *
   * Two things need it and they need it for different reasons. 맨 처음부터
   * 물어봐야 하는 것은 리프트오프 여부: the deposition's own question rules a
   * catalog box out, so it cannot be read after the box it decides, and
   * GATED_BY below is the other half of that one. 식각 레시피 위쪽에 위치함.
   * 즉, 식각 레시피에 종속되는 값이 아님: the etch's hard bake gates nothing at
   * all, and being above the recipe box is how the form says it is not the
   * recipe's. The two shared one table while only the gate existed, and the
   * second case is what split them.
   */
  | "aboveCatalogs"
  /**
   * Under the catalog boxes and ahead of the stage card, which is the place the
   * owner named and this surface had no way to express.
   *
   * 도포 단계 위쪽, 도포 레시피 아래 섹션에 다음 옵션 추가. Both halves of that
   * sentence are the claim, and neither of the other two places can make it.
   * `aboveCatalogs` would put the box above the recipe box, which on this
   * surface is the assertion that the value is not the recipe's, and the owner
   * has said the opposite of exactly these boxes: 이 dehydration bake와 RF
   * ashing 옵션은 도포 레시피에 종속되는 파라미터. `pack` renders below the
   * stage card, so it says the box is a figure about the step read after its
   * stages, where a dehydration bake happens once before the first coat.
   *
   * ONLY MEANINGFUL ON A STEP TYPE WITH A STAGE CARD, and it is a lie without
   * one: with no card between them this place and `pack` render in the same
   * order, so a field declaring it on a type that records no stages would state
   * a position the pane cannot deliver. flow-fields.test.ts refuses that.
   */
  | "aboveStages"
  /** The parameter pack under everything else, which is where a figure about the step as a whole is read. */
  | "pack";

/**
 * Whether a box left empty is something the flow still owes, which is the
 * question a 미입력 badge is the answer to.
 *
 * THREE VALUES AND NOT THE FIVE THE INVESTIGATION WROTE.
 * `.claude/run/u156-required-fields.md` §1 lists 필수, 조건부 `<키>=<답>`, 잠김,
 * 메모란 and 해당 없음, and it needed five because it had one column and no
 * other axis to put anything on. Two of them are other axes and are declared
 * elsewhere now, one of them is a second name for 메모란, and the 필수 that is
 * left splits in two for a reason that paper measured.
 *
 * 조건부 IS THE GATE TABLES AND NOT A VALUE HERE. A conditionally required box
 * is a required box among the ones the form is currently drawing, and whether it
 * is drawn is `GATED_BY` below, or `STAGE_CARDS`' own arms for a stage's boxes.
 * That investigation says so itself: the rule asks `offersParam` first and
 * counts afterwards. A `(key, answer)` pair on the field would be that table
 * written a second time, in a shape that cannot express the etch's two gates at
 * once.
 *
 * 잠김 IS `shuttable` BELOW. The same box is 잠김 on a commissioned chip and
 * 필수 on a chip the lab runs itself, so it is not one of two answers to this
 * question; it is a second question whose answer overrides this one. Written
 * here it would force four fields to drop one of two true facts.
 *
 * 해당 없음 IS `optional`. It had one member, `custom`'s `quantities`, and the
 * investigation itself wrote both words on that row. The designer names the
 * boxes inside it, so an empty one is not a debt, which is what `optional`
 * means; the reason it is not a debt belongs on the field.
 *
 * WHAT IS LEFT IS HOW HARD, AND THAT SPLIT IS MEASURED RATHER THAN INVENTED.
 * §6.1 counts the live rows twice, 10 of 32 on the evidence it labels `코드` and
 * 19 of 32 once it includes the ones it labels `판단`, and those two counts are
 * the expected values of the next unit's own test. One value could not tell them
 * apart.
 */
export type FieldNeed =
  /** Something refuses a flow without it: a schema with no `.optional()`, a booking rule, or the owner's own sentence. */
  | "required"
  /** Nothing refuses it, and the process engineer stops at the tool without it. The investigation's `판단` rows. */
  | "expected"
  /** Legitimately blank, and the field's own comment says what the blank means. The investigation's 메모란 rows. */
  | "optional";

interface FieldBase {
  /** A plain string, because a component holding a step type as a value cannot narrow it and the intersection of every type's parameter names is empty. */
  readonly key: string;
  readonly label: DictKey;
  /**
   * A sentence under the box, for a box whose label cannot say what the number
   * in it means.
   *
   * ON THE FIELD AND NOT IN THE PANE, which is `FieldPlace`'s own argument about
   * position applied to prose: the box is drawn from this table on two screens,
   * and a sentence written beside one of them would be a sentence the other does
   * not say. The slot form and the catalog form each write their hints in their
   * own markup because each draws its own boxes; these boxes are drawn by
   * FieldBoxes for everybody.
   *
   * OPTIONAL, AND SILENCE IS AN HONEST ANSWER HERE unlike `at`'s. Most boxes are
   * named well enough by their label, and a required member would be thirty-odd
   * sentences invented to satisfy a compiler. What earns one is a box whose
   * label is the owner's wording and whose value something else then interprets:
   * 하드마스크 두께 (nm) is the only one today, because etch-prediction.ts spends
   * every nanometre of that figure and the label cannot say whether the figure
   * is what is left or what was deposited.
   *
   * It is a sentence rather than a label, so FieldBox gives the control its name
   * explicitly wherever one of these is drawn. Its own comment says why.
   */
  readonly hint?: DictKey;
}

/**
 * A field as a form sees it.
 *
 * A union rather than one shape with an optional `picks`, so a `decimal` field
 * carrying a list of named answers is unrepresentable instead of ignored, and a
 * `pick` field with no answers to offer fails tsc rather than rendering an
 * empty select.
 */
export type RenderField =
  | (FieldBase & { readonly kind: Exclude<FieldKind, "pick" | "choice"> })
  | (FieldBase & {
      readonly kind: "pick";
      readonly picks: readonly FieldPick[];
      /**
       * The answer this box opens at, for a question with no unanswered state.
       *
       * 마스크 타입은 "선택 안 함" 옵션이 없음. 기본은 레지스트. Declaring it here
       * is what keeps one fact in one place across three readers: `FieldBoxes`
       * leaves the empty option out of a select that has one, `defaultedParams`
       * below writes it onto a draft that says nothing, and the gate then reads
       * an answer rather than silence.
       *
       * IT IS THE ONLY SUCH DECLARATION NOW, AND `FieldPick.assumed` WAS THE
       * OTHER. That flag sat on an answer and said silence meant it, which took
       * 선택 안 함 off the same select and left the row silent; `defaultsTo` puts
       * the value on the draft, so the next save writes it. Both answered 기본은
       * 아니오 and 기본은 레지스트 and both arrived the same night. This one wins
       * for one reason and it is not the row: the flag was half a mechanism. The
       * answer silence meant had to be spelled a SECOND time, as a `.catch` in
       * `STORED_STEP_PARAMS`, in another module, for any reader that never opens
       * the form to see it at all. Nothing tied the two spellings together. A
       * `defaultsTo` reading a constant is one spelling the box, the gate, the
       * save and that catch all share, which is `PEB_DEFAULT`.
       *
       * ITS ABSENCE IS NEVER A LICENCE TO PICK AN ANSWER, which is the line
       * worth having in this table rather than in the next unit's head. Three
       * kinds of question live here and only the first takes a default.
       *
       * - The owner has named the answer silence stands for. 기본은 레지스트,
       *   기본은 아니오. `defaultsTo`.
       * - Silence is a real state of the thing described and something other
       *   than this table answers it. The deposition's 리프트오프 여부 and its
       *   machine are unanswered until somebody says; the etch's 하드 베이크 여부
       *   is the resist entry's answer, copied in by `seededHardBake` once a
       *   resist is named, because ZEP520A는 하드베이크를 안하고, ma-N 2403은
       *   하드베이크를 하거든. No default, and 선택 안 함 stays.
       * - The answer is required and may not be guessed. 명시적으로 물어봐야함:
       *   the chip's 의뢰 여부 and its 기판 draw the blank option disabled and
       *   hold the submit button until it is answered, which is
       *   `offersBlankChoice` and NewChipForm's own note. No default here
       *   either, and a default would be this surface guessing.
       *
       * The value and not `true`, because the box has to know WHICH answer, and
       * because the one declaration is then the thing a reader checks against
       * `picks`. `flow-fields.test.ts` holds every default against its own pick
       * list, so a default naming an answer the box does not offer fails there.
       */
      readonly defaultsTo?: string;
    })
  /** A third arm for the same reason the second exists: a `choice` with no vocabulary to offer is a select nothing can fill, and a `decimal` carrying one is a box that would ignore it. */
  | (FieldBase & { readonly kind: "choice"; readonly catalog: CatalogKey });

/**
 * A box a flow step records, wherever the pane draws it: on the step's own form,
 * inside one stage of its recipe, or inside one exposure group.
 *
 * ONE QUESTION IS TRUE OF ALL THREE AND IT IS THE ONE A BADGE ANSWERS, which is
 * whether an empty box is a debt. The investigation's table counts a clean's
 * stage temperature and its 초음파 tick as two different answers to it, and an
 * e-beam group's dose as a third, so the axis cannot live on a step's own boxes
 * alone.
 *
 * NARROWER THAN `RenderField` BECAUSE THE CATALOG FORMS ARE NOT THIS QUESTION.
 * catalog-details.ts declares forty-two more boxes of this type, which is what a
 * process manager fills in when publishing a recipe, and nobody has asked of
 * them what `.claude/run/u156-required-fields.md` asked of a step's. A required
 * member there would be forty-two answers invented to satisfy a compiler, inside
 * a table every other row of which is cited. So the member sits on the
 * population it has verdicts for, and extending it to the manager's forms is
 * another unit's with another investigation behind it.
 */
export type RecordedField = RenderField & {
  /** Whether an empty box is a debt. `FieldNeed` holds the three values and why it is not the five the investigation wrote. */
  readonly need: FieldNeed;
};

/**
 * A box on a step's own form, which is the only place a box has a position and
 * the only place something other than the designer can decide one.
 *
 * TWO MEMBERS MORE THAN A `RecordedField` AND NOT A SECOND TABLE, which is
 * where the three axes could have gone and would have been wrong for the reason
 * `FieldPlace` gives. What separates this type from the one above it is which questions
 * are facts: a stage's box and an exposure group's dose are drawn inside a card,
 * so neither has a pack to join and neither can be shut by a booking. Declaring
 * either on them would be a required answer to a question that is not asked.
 */
export type StepBox = RecordedField & {
  /** Which pack draws it. `FieldPlace` holds the whole of why this is on the field and why it has no default. */
  readonly at: FieldPlace;
  /**
   * That something other than the designer may decide this box, which is what
   * makes `step-locks.ts` able to shut it.
   *
   * `stepLocks` answers which boxes are shut for one step read against the lab's
   * own facts, and it can only name a box declared here: `ParamLocks`' key type
   * is `ShuttableKey`, so an arm naming an undeclared box fails tsc. The reverse
   * is not a question a type can ask, because a lock is a function of a
   * commission and a catalog entry rather than of this table, so
   * flow-fields.test.ts sweeps `stepLocks` over the whole of `StepLockFacts` and
   * holds the two sets equal in both directions.
   *
   * IT IS NOT AN ANSWER TO `need`, AND THAT IS WHY IT IS A MEMBER OF ITS OWN.
   * A commissioned chip's prep step is shut and a chip the lab dices itself asks
   * the designer for the same two figures, so the box is both 잠김 and 필수 and
   * neither reading is the box's position in a list of five. The next unit's
   * judge reads this first and `need` second.
   *
   * `true` and never `false`, for the reason every box on this surface writes
   * true or nothing, and absent on the thirty-two boxes nothing else decides.
   */
  readonly shuttable?: true;
};

/** The same box while it is being declared, where the key has to be one this step type actually records. */
export type StepField<T extends StepType> = StepBox & {
  readonly key: keyof StepParams<T> & string;
};

const FIELDS = {
  chip_prep: [
    // Two boxes, not one. 칩 크기를 가로 세로 따로 받는다: a diced piece is
    // rectangular as often as it is square, and one box could only ever say
    // the square case.
    // `shuttable` on both, and `required` beside it rather than instead of it.
    // 의뢰 칩이면 슬롯 요구집합이 크기를 정한다, so a commissioned prep step
    // shuts the pair and writes the window's figure over them; a chip the lab
    // dices itself asks the designer, and the schema has no `.optional()` for
    // either. Both facts are true of one box.
    {
      key: "chipWidthMm",
      label: "betaFlowFieldChipWidthMm",
      kind: "decimal",
      at: "pack",
      need: "required",
      shuttable: true,
    },
    {
      key: "chipHeightMm",
      label: "betaFlowFieldChipHeightMm",
      kind: "decimal",
      at: "pack",
      need: "required",
      shuttable: true,
    },
    // 칩 고르면 자동으로 칩 두께 입력되게 하고, 기타인 경우엔 직접 입력하게 해서.
    {
      key: "substrateThicknessUm",
      label: "betaFlowFieldSubstrateThicknessUm",
      kind: "decimal",
      at: "pack",
      need: "required",
      shuttable: true,
    },
    // The memo box is gone. 이 스텝 메모란이 있는데 왜 메모란이 또 있지? 그럴
    // 필요가 없을것같아. The pane draws `flow_steps.note` as 이 스텝 메모 under
    // these boxes, so this one was the same question asked twice on one form.
  ],
  cleaning: [
    // The whole of what a clean records, because every figure belongs to one
    // stage of it. The time and the temperature that used to be here are in
    // STAGE_FIELDS.cleaning below, beside the solution they go with.
    {
      key: "stages",
      label: "betaFlowFieldCleaningStages",
      kind: "recipeStages",
      at: "pack",
      need: "required",
    },
  ],
  resist_coating: [
    /**
     * 도포 단계 위쪽, 도포 레시피 아래 섹션에 다음 옵션 추가. Two questions about
     * the chip before the first coat, each with the figures it opens directly
     * under it, and they are the whole of the step's `aboveStages` pack. What is
     * left in the parameter pack is the stage card itself, which the pane draws
     * rather than FieldBoxes.
     *
     * NEITHER IS `aboveCatalogs`, WHICH IS THE PLACEMENT AND IS THE OWNER'S OWN
     * CONTRAST. The etch's hard bake pair is `aboveCatalogs` because 식각 레시피
     * 위쪽에 위치함. 즉, 식각 레시피에 종속되는 값이 아님, and being above the
     * recipe box is how that form says the pair is not the recipe's. These eight
     * are the opposite claim about the same kind of fact: 이 dehydration bake와
     * RF ashing 옵션은 도포 레시피에 종속되는 파라미터, so they read under the
     * recipe box, which is 도포 레시피 아래. Drawing them `aboveCatalogs` would
     * make the form say the one thing the owner said is not true of them.
     *
     * A GATE'S QUESTION IS THEREFORE IN A PACK OTHER THAN THE FIRST, which is
     * the first time one has been, and what keeps each readable before the boxes
     * it decides is this table's own order rather than its place: a pack is
     * drawn in this order, so each question sits directly above the figures it
     * opens. `GateBase.key` is where that invariant is now written.
     *
     * ALL EIGHT SAY `aboveStages`, AND THE EIGHT RATHER THAN THE TWO QUESTIONS
     * IS THE JUDGEMENT THIS MOVE HAD TO MAKE. The owner's sentence names the two
     * questions, and lifting those alone would have drawn each question above
     * the stage card and left the figures it opens below it, so the paragraph
     * above would have stayed true of this table and stopped being true of the
     * pane: a question would no longer sit directly over the boxes it decides,
     * it would sit a stage card away from them. The card is a block of stage
     * rows and an add control rather than a line, so 도포 단계 위쪽 and 아래
     * would hold one 여부 answer and its own setpoint. A question and the figures
     * it opens are one block wherever they go, and this is the place the owner
     * put that block.
     *
     * A named answer rather than a tick, twice, for the PEB's reason: 여부 reads
     * as a question somebody answers and a tick has no way to say 아니오 out
     * loud. 기본은 "아니오" on both, so each carries a `defaultsTo` and the select
     * offers exactly its two answers.
     */
    // `required` ON BOTH QUESTIONS AND `expected` ON THEIR SIX FIGURES, which
    // is the shape every 여부 pair on this surface has. The question carries an
    // answer always, because `defaultsTo` writes 아니오 onto a draft that says
    // nothing, so `required` here is a fact about the question rather than a box
    // that can be found empty. The figures are `.optional()` in the write schema
    // and nothing refuses a flow without them; what they cost is an engineer
    // standing at a hotplate with no setpoint.
    {
      key: DEHYDRATION_KEYS.answer,
      label: "betaFlowFieldDehydrationBake",
      kind: "pick",
      at: "aboveStages",
      need: "required",
      defaultsTo: DEHYDRATION_DEFAULT,
      picks: [
        { value: "yes", label: "betaFlowDehydrationYes" },
        { value: "no", label: "betaFlowDehydrationNo" },
      ],
    },
    {
      key: DEHYDRATION_KEYS.temperature,
      label: "betaFlowFieldDehydrationBakeC",
      kind: "decimal",
      at: "aboveStages",
      need: "expected",
    },
    {
      key: DEHYDRATION_KEYS.duration,
      label: "betaFlowFieldDehydrationBakeS",
      kind: "integer",
      at: "aboveStages",
      need: "expected",
    },
    {
      key: RF_ASHING_KEYS.answer,
      label: "betaFlowFieldRfAshing",
      kind: "pick",
      at: "aboveStages",
      need: "required",
      defaultsTo: RF_ASHING_DEFAULT,
      picks: [
        { value: "yes", label: "betaFlowRfAshingYes" },
        { value: "no", label: "betaFlowRfAshingNo" },
      ],
    },
    {
      key: RF_ASHING_KEYS.power,
      label: "betaFlowFieldRfAshingW",
      kind: "decimal",
      at: "aboveStages",
      need: "expected",
    },
    {
      key: RF_ASHING_KEYS.oxygen,
      label: "betaFlowFieldRfAshingO2Sccm",
      kind: "decimal",
      at: "aboveStages",
      need: "expected",
    },
    {
      key: RF_ASHING_KEYS.pressure,
      label: "betaFlowFieldRfAshingMtorr",
      kind: "decimal",
      at: "aboveStages",
      need: "expected",
    },
    {
      key: RF_ASHING_KEYS.duration,
      label: "betaFlowFieldRfAshingS",
      kind: "integer",
      at: "aboveStages",
      need: "expected",
    },
    // The whole of what a coat records, because every figure belongs to one
    // stage of it. The bake and the target thickness that used to be here are
    // in COATING_STAGE_FIELDS below, beside the material they go with: 여러 번
    // 도포하는데 소프트 베이크 온도가 1개만 대응되는 이상한 형태임.
    {
      key: "stages",
      label: "betaFlowFieldCoatingStages",
      kind: "recipeStages",
      at: "pack",
      need: "required",
    },
  ],
  ebeam_litho: [
    // The doses and the layers each one writes, as one card. It is declared
    // ahead of the current because 노광할 dose를 선택하고, 레이어를 맞추어
    // 선택해주면 is the order the designer works in, and because the current is
    // usually not theirs to type at all.
    {
      key: "exposures",
      label: "betaFlowFieldExposures",
      kind: "exposureGroups",
      at: "pack",
      need: "required",
    },
    // `shuttable`, which is the chip prep pair's fact on one box: 의뢰 공정인
    // 경우엔 어차피 슬롯에 의해 결정되고 수정이 불가능하니까. The booking is
    // priced at the slot's current rather than this step's, and the schema
    // still has no `.optional()` here, so the box is required of a chip the lab
    // exposes itself and nobody's on a commissioned one.
    {
      key: "beamCurrentNa",
      label: "betaFlowFieldBeamCurrentNa",
      kind: "decimal",
      at: "pack",
      need: "required",
      shuttable: true,
    },
    // The develop time, which QUALIFIES below moves beside the developer box
    // this step already names. 현상액 시간 조건은 현상액 오른쪽에 오게 하는게
    // 맞음. Seconds, as photolitho has it.
    // `expected` and not `required`: the schema is `.optional()` and nothing
    // refuses a flow with no develop time, but a developer with no seconds
    // beside it is a bath nobody can be told when to pull the chip out of.
    {
      key: "developS",
      label: "betaFlowFieldDevelopS",
      kind: "integer",
      at: "pack",
      need: "expected",
    },
    // 정렬 노광 or 일반 노광, per step, 기본은 일반 노광, with the owner's two
    // labels. GATED_BY below offers the marks only on the first answer.
    {
      key: ALIGNMENT_KEYS.kind,
      label: "betaBookExposureKind",
      kind: "pick",
      at: "pack",
      need: "required",
      defaultsTo: EXPOSURE_KIND_DEFAULT,
      picks: [
        { value: "plain", label: EXPOSURE_KIND_RULES.plain.labelKey },
        { value: "aligned", label: EXPOSURE_KIND_RULES.aligned.labelKey },
      ],
    },
    // `required`, and step-debt.ts reads it as at least two filled marks rather
    // than as any value at all.
    {
      key: ALIGNMENT_KEYS.marks,
      label: "betaFlowFieldAlignMarks",
      kind: "alignMarks",
      at: "pack",
      need: "required",
    },
  ],
  etch: [
    /**
     * 식각에 마스크 타입 (레지스트 or 하드마스크)를 설정하게 하고, which is why
     * it is first in this list and why it is `aboveCatalogs`: GATED_BY below has
     * it ruling every other box on this step, and a question cannot be read
     * after the boxes it decides.
     *
     * FIRST IN THIS LIST AND NOT MERELY `aboveCatalogs`, because that pack is
     * read off in this table's order and a mask type drawn after the bake it
     * reveals would be the same box-before-its-question one line further in.
     *
     * `defaultsTo` AND NOT A THIRD ANSWER, which is the owner's correction:
     * 마스크 타입은 "선택 안 함" 옵션이 없음. 기본은 레지스트. This read as three
     * states, and it cited the PEB for the reading, and the owner has ruled the
     * other way on both in one batch. Here the reason is that a designer who
     * answers nothing walks past the one question this step exists to ask.
     * MASK_TYPE_DEFAULT holds the answer so the box, the gate and the save
     * cannot come to spell it differently.
     *
     * The PEB stopped being an example of a third state on the same night, by
     * its own sentence: PEB 여부 예/아니오 2가지 선택지만. 기본은 아니오. It took
     * a different route there, `FieldPick.assumed`, and the two have since been
     * collapsed onto this one: `defaultsTo`'s own entry above is where that is
     * argued and `PEB_DEFAULT` is that question's own constant.
     */
    {
      key: MASK_TYPE_KEY,
      label: "betaFlowFieldMaskType",
      kind: "pick",
      at: "aboveCatalogs",
      need: "required",
      defaultsTo: MASK_TYPE_DEFAULT,
      picks: [
        { value: "resist", label: "betaFlowMaskTypeResist" },
        { value: "hardmask", label: "betaFlowMaskTypeHard" },
      ],
    },
    // The bake, ahead of the recipe box because the owner put it there: 식각
    // 레시피 위쪽에 위치함. 즉, 식각 레시피에 종속되는 값이 아님. The position
    // is the claim. Every other box on this step either reads off the recipe or
    // is the one condition the recipe leaves open, and a bake drawn under them
    // would read as a third thing the recipe decided. `FieldPlace` above says
    // what being ahead of the catalog boxes means and step-registry.ts says why
    // the one 외에는 없어야 함 rule does not reach these two.
    //
    // 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데, so the mask type above is
    // what offers them. They stay `aboveCatalogs` for the reason they already
    // were: the position above the recipe box is the claim that they are not the
    // recipe's.
    /**
     * 하드 베이크 여부, between the mask type and the figures it opens, and that
     * position is what makes two gates readable in one column.
     *
     * THE SECOND QUESTION ON THE STEP AND THE FIRST ONE ANYWHERE UNDER ANOTHER.
     * The mask type's resist arm is what draws this box at all, because nothing
     * bakes a deposited oxide, and this box's own 예 is what draws the pair
     * below. GATED_BY holds both facts as two entries and `offersParam` reads
     * them conjunctively, so the pair is on the form when the mask is a resist
     * and the step says it was baked.
     *
     * NO `defaultsTo`, SO 선택 안 함 STAYS, and that is the owner's own split
     * rather than a hedge. 예를 들어서 ZEP520A는 하드베이크를 안하고, ma-N 2403은
     * 하드베이크를 하거든: the answer belongs to the resist masking this etch, so
     * this table has none to give. `hardBakeStandardOf` publishes the resist's
     * and `seededHardBake` fills this box once one is named. Until then silence
     * is a step nobody has answered, and what 아니오 buys is the designer being
     * able to say so out loud, which this step had no way to do.
     */
    // `expected` ON ALL THREE, AND THE ANSWER IS THE ONE THAT MOVED. It was
    // unaskable until #160 drew the 여부 box, so an etch that does not bake and
    // one nobody had answered read the same; now the answer exists and an etch
    // with none is a step whose oven nobody can be told about. Nothing refuses
    // it, which is what keeps all three off `required`: the answer belongs to
    // the resist, 예를 들어서 ZEP520A는 하드베이크를 안하고, so `seededHardBake`
    // fills it once one is named rather than this table demanding it.
    {
      key: HARD_BAKE_KEYS.answer,
      label: "betaFlowFieldHardBake",
      kind: "pick",
      at: "aboveCatalogs",
      need: "expected",
      picks: [
        { value: "yes", label: "betaFlowHardBakeYes" },
        { value: "no", label: "betaFlowHardBakeNo" },
      ],
    },
    {
      key: HARD_BAKE_KEYS.temperature,
      label: "betaFlowFieldHardBakeC",
      kind: "decimal",
      at: "aboveCatalogs",
      need: "expected",
    },
    {
      key: HARD_BAKE_KEYS.duration,
      label: "betaFlowFieldHardBakeS",
      kind: "integer",
      at: "aboveCatalogs",
      need: "expected",
    },
    // How thick the mask is, one box per answer, each paired by QUALIFIES below
    // with the combobox that names the material it is the thickness of:
    // 레지스트를 골랐을 경우, "레지스트" 콤보박스와 "레지스트 두께 (nm)"
    // 입력란이 나오고. A thickness six boxes away from the name of the film it
    // measures is the develop time's own defect, which is what that table is for.
    //
    // THE DECLARED PLACE IS `pack` AND NEITHER BOX IS EVER DRAWN THERE, which
    // is `FieldPlace`'s own caveat and these two are half of the four it is
    // about: QUALIFIES claims them out of the pack and onto the row of the
    // catalog box that names the material they measure. `aboveCatalogs` would be
    // the wrong declaration rather than a redundant one, because it is a claim
    // that the value belongs to no box at all, which is the bake above's claim,
    // 식각 레시피에 종속되는 값이 아님, and the opposite of a thickness's.
    //
    // THESE TWO ARE WHY THIS STEP CAN ANSWER ANYTHING AT ALL. 여기서 설정한
    // 레지스트와 레지스트 두께를 기반으로 예상 식각 깊이와 마스크가 충분히
    // 버티는지 여부를 계산함: lib/beta/etch-prediction.ts turns the recipe's rate
    // into a depth and the selectivity into consumed mask, and only a thickness
    // turns that into a verdict.
    {
      key: MASK_THICKNESS_KEYS.resist,
      label: "betaFlowFieldResistThicknessNm",
      kind: "decimal",
      at: "pack",
      need: "required",
    },
    // A `hint` ON THE HARD MASK'S BOX ALONE. Its label is the owner's wording
    // and says nothing about whether the figure is the thickness still there or
    // the one that was deposited, and `maskOutlookFor` spends the whole of it.
    // The resist's box needs no such sentence: a coat is spun for the etch under
    // it, so its two readings are the same number. The dictionary entry holds
    // the argument.
    {
      key: MASK_THICKNESS_KEYS.hardmask,
      label: "betaFlowFieldHardMaskThicknessNm",
      hint: "betaFlowFieldHardMaskThicknessNmHint",
      kind: "decimal",
      at: "pack",
      need: "required",
    },
    // The time, and nothing else of the etch itself. 수정가능한 파라미터는 식각
    // 시간 외에는 없어야 함: the RF power, the ICP power and the pressure are
    // what the recipe was written for and the tool is set to, so asking a
    // designer for them was asking for numbers they cannot choose. The etch
    // recipe still carries all three and the pane reads them back beside this
    // box, which is the 확인만 할 수 있도록 half of the same sentence.
    //
    // The depth went with them and is not a reading of the recipe but a
    // prediction from it: lib/beta/etch-prediction.ts computes it from the
    // recipe's own rate and this time, so a typed depth would be a second
    // answer to a question the page already answers.
    {
      key: "durationS",
      label: "betaFlowFieldEtchDurationS",
      kind: "integer",
      at: "pack",
      need: "required",
    },
    // 식각 대상 막, drawn beside the recipe box by QUALIFIES because picking a
    // recipe fills it. Its answers are the etch machines' materials by name
    // (etch-target-film.ts); `catalog` is where an older step's id is looked up.
    // `optional`: an etch step converted before the box
    // existed carries none, and nothing owes one.
    {
      key: TARGET_FILM_KEY,
      label: "betaFlowFieldTargetFilm",
      kind: "choice",
      catalog: "film",
      at: "pack",
      need: "optional",
    },
  ],
  cvd: [
    // The thickness and nothing else. 온도 옵션과 증착 시간은 지금 조정이
    // 안 되므로 뺀다, and whether this box is the designer's to type is the
    // film's answer rather than this table's: catalog-details.ts holds that.
    //
    // `shuttable` IS THAT SENTENCE IN THE TYPE. A film that publishes a fixed
    // thickness decides this box, and `stepLocks` is where the reading happens;
    // the schema has no `.optional()`, so a film that fixes nothing leaves the
    // figure required of the designer.
    {
      key: "thicknessNm",
      label: "betaFlowFieldThicknessNm",
      kind: "decimal",
      at: "pack",
      need: "required",
      shuttable: true,
    },
  ],
  photolitho: [
    // PEB 여부를 먼저 선택하고, which is why it is first in this list and why it
    // is `aboveCatalogs`: it is drawn ahead of the catalog boxes rather than in
    // the pack under them, because GATED_BY below has it ruling the two bake
    // boxes out and a question cannot be read after the boxes it decides.
    //
    // TWO ANSWERS AND 아니오 IS THE DEFAULT: PEB 여부 예/아니오 2가지 선택지만.
    // 기본은 아니오. It is still a pick rather than a tick for the reason
    // PEB_ANSWERS states, and the order is PEB_ANSWERS' own, so the select lists
    // 예 first and opens on 아니오. Which answer is the default is not which is
    // listed first.
    //
    // `defaultsTo` AND NOT `FieldPick.assumed`, WHICH IS WHAT IT USED TO CARRY.
    // The two said the same thing in two places, the flag here and the answer
    // again as a `.catch` in STORED_STEP_PARAMS, and `defaultsTo`'s own entry
    // above is where the collapse is argued. `PEB_DEFAULT` is now the one
    // spelling of 아니오 that the box, the gate, the save and that catch share.
    {
      key: PEB_KEYS.answer,
      label: "betaFlowFieldPeb",
      kind: "pick",
      at: "aboveCatalogs",
      need: "required",
      defaultsTo: PEB_DEFAULT,
      picks: [
        { value: "yes", label: "betaFlowPebYes" },
        { value: "no", label: "betaFlowPebNo" },
      ],
    },
    {
      key: "exposureMjCm2",
      label: "betaFlowFieldExposureMjCm2",
      kind: "decimal",
      at: "pack",
      need: "required",
    },
    // The same card the e-beam step has, after the same step's own single dose.
    // 전자빔리소그래피와 마찬가지로 노광할 레이어를 선택할 수 있도록 함. The
    // dose above is in mJ/cm² rather than µC/cm², which is why the two types
    // share the card and not the dose.
    // `optional`, AND THE BLANK IS AN ANSWER RATHER THAN A GAP: an absent list
    // means every layer the slot's requirement set allows, which step-registry's
    // own schema comment states. Filling it in is what goes stale when the
    // layout is re-uploaded.
    {
      key: "exposedLayers",
      label: "betaFlowFieldExposedLayers",
      kind: "exposureLayers",
      at: "pack",
      need: "optional",
    },
    // 예를 선택하면 온도와 시간을 설정할 수 있도록. The pair this step used to
    // draw as one 소프트 베이크 box with no time beside it, which was the wrong
    // name for the wrong number of boxes: 소프트 베이크가 아니라 Post Exposure
    // Bake야. The coating step keeps its own soft bake, one per coat, under
    // betaFlowFieldSoftBakeC, which is a different operation and a different
    // dictionary key.
    //
    // Between the layers and the develop time, which is when the bake happens.
    // A PEB is after the light and before the developer.
    // `expected` on both, which is the etch's bake pair and the coat's: a bake
    // the step says happened and gives no setpoint for is an oven nobody can be
    // told about, and nothing in the write schema refuses it.
    { key: "pebC", label: "betaFlowFieldPebC", kind: "decimal", at: "pack", need: "expected" },
    { key: "pebS", label: "betaFlowFieldPebS", kind: "integer", at: "pack", need: "expected" },
    { key: "developS", label: "betaFlowFieldDevelopS", kind: "integer", at: "pack", need: "expected" },
  ],
  metal_deposition: [
    // 맨 처음부터 물어봐야 하는 것은 리프트오프 여부, which is why it is first
    // in this list and why it is `aboveCatalogs`: it is drawn ahead of the
    // catalog boxes rather than in the pack under them, because GATED_BY below
    // has it ruling one of those boxes out and a question cannot be read after
    // the box it decides. A named answer rather than a checkbox: a checkbox has
    // two states and the step has three, which are lifted off, deposited plain,
    // and nobody having said yet.
    //
    // `required` AND NO `defaultsTo`, WHICH IS THE PAIR WORTH READING TOGETHER.
    // The third state is real here, so there is no answer silence stands for,
    // and that is exactly what makes an unanswered deposition a debt: a process
    // engineer who does not know whether the film is lifted off cannot put the
    // step in an order.
    {
      key: "kind",
      label: "betaFlowFieldDepositionKind",
      kind: "pick",
      at: "aboveCatalogs",
      need: "required",
      picks: [
        { value: "liftoff", label: "betaFlowDepositionLiftoff" },
        { value: "plain", label: "betaFlowDepositionPlain" },
      ],
    },
    // Which machine ran it, copied off the recipe that was picked. It decides
    // which boxes every stage of the card below draws, which is what
    // `recipe.variantKey` points this table's reader at.
    //
    // `required` for that same reason stated as a consequence: 증착 방식별로
    // 파라미터 필드가 서로 다르게 나타나도록 설정되어 있어야 함, and with no
    // answer the stage card draws METHODLESS_STAGE_FIELDS, which is no figure at
    // all. Its declared place is `pack` and it is never drawn there, for the
    // mask thicknesses' reason: QUALIFIES puts it on the recipe box's own row.
    {
      key: "method",
      label: "betaFlowFieldDepositionMethod",
      kind: "pick",
      at: "pack",
      need: "required",
      picks: [
        { value: "ebeam", label: "betaFlowDepositionEvaporation" },
        { value: "sputter", label: "betaFlowDepositionSputter" },
      ],
    },
    // The whole of what a deposition records, because every figure belongs to
    // one stage of it. The rate that used to sit here is in
    // EBEAM_STAGE_FIELDS below, beside the metal it belongs to: 여러 번
    // 증착하는데 증착 속도 1개만 대응되는 이상한 형태임.
    {
      key: "stages",
      label: "betaFlowFieldDepositionStages",
      kind: "recipeStages",
      at: "pack",
      need: "required",
    },
  ],
  cmp: [
    // The whole of what a polish records, because every figure belongs to one
    // stage of it. The three that used to be here are in POLISH_STAGE_FIELDS
    // below, beside the slurry and the pad they were measured against: 1개 연마
    // 단계에는 1가지 슬러리/패드 조합이 대응되어야 함.
    {
      key: "stages",
      label: "betaFlowFieldPolishStages",
      kind: "recipeStages",
      at: "pack",
      need: "required",
    },
  ],
  // No boxes at all, which is the honest drawing of a step that records
  // nothing. 이송 속도는 조절이 안 되므로 뺀다 took the blade speed and 메모를
  // 굳이 적을 필요가? 이 스텝 메모 란으로 충분 took the memo, so the pane shows
  // a dicing its name, its 이 스텝 메모 line and nothing between them.
  dicing: [],
  custom: [
    // What the step is, which is the one thing about it this table can name.
    { key: "name", label: "betaFlowFieldCustomName", kind: "text", at: "pack", need: "required" },
    // And whatever figures it has, named by the designer rather than here: 기타
    // 공정은 아예 이런거 없애고 … 파라미터를 직접 지정하게 하고. The temperature
    // and the time that used to sit under the name were this table guessing which
    // two figures an unknown process carries, and the memo went for chip prep's
    // reason, which the owner states again: 메모는 이 스텝 메모로 충분.
    // `optional` IS WHAT THE INVESTIGATION CALLED 해당 없음, and it is the one
    // row that made it a value of its own. The designer names the boxes inside
    // this card, so there is no list of required ones for a rule to hold it
    // against; an empty card is a step with no figures rather than a step that
    // owes some. What a rule still may say about the entries that are there is
    // `quantityProblemOf`'s, which already refuses a nameless one and a
    // duplicate name.
    {
      key: "quantities",
      label: "betaFlowFieldCustomQuantities",
      kind: "quantities",
      at: "pack",
      need: "optional",
    },
  ],
} as const satisfies { readonly [T in StepType]: readonly StepField<T>[] };

export const STEP_FIELDS = FIELDS;

/**
 * The boxes one exposure group draws, which is its own dose and nothing else.
 *
 * A table rather than an input written into the card, so the one number a group
 * holds is typed the way every other number on this surface is typed and means
 * what an empty box means everywhere else. The stage cards' own field lists are
 * the precedent, and this is the shorter case: a group has no material to pick
 * and no variant to turn on, so the list is a constant.
 *
 * The key is held against the schema's own group shape, so renaming the dose in
 * step-registry.ts fails tsc here rather than leaving the card drawing a box
 * nothing reads.
 */
export const EXPOSURE_GROUP_FIELDS = [
  // `required`, and the refusal is a booking's rather than a form's:
  // `reserveExposure` prices the window off each group's own dose, and a group
  // whose dose cannot be read is dropped on the way in.
  { key: "doseUcCm2", label: "betaFlowFieldDoseUcCm2", kind: "decimal", need: "required" },
] as const satisfies readonly (RecordedField & {
  readonly key: keyof StepParams<"ebeam_litho">["exposures"][number] & string;
})[];

/**
 * Every box some fact outside the form may decide, as the union of the keys that
 * declare it.
 *
 * READ OFF THE TABLE RATHER THAN WRITTEN AGAIN, which is what makes it a gate
 * instead of a second list. `ParamLocks` in step-locks.ts is keyed on this, so
 * an arm of `stepLocks` naming a box this table does not declare `shuttable`
 * fails tsc there. `StepBox.shuttable` says which half of that pair a type can
 * hold and which half is a test.
 */
export type ShuttableKey = Extract<
  (typeof FIELDS)[StepType][number],
  { readonly shuttable: true }
>["key"];

/**
 * The fields of one step type, in the order the form asks for them.
 *
 * A `StepBox` rather than a `RenderField`, so the position and the lock
 * declaration survive the read. `fieldsAt` below is the only caller that needs
 * them, and it needs them because nothing else can answer where a box goes.
 */
export function fieldsOf(stepType: StepType): readonly StepBox[] {
  return FIELDS[stepType];
}

/**
 * The parameter that qualifies a catalog's own choice, so the two are drawn as
 * one pair rather than in two passes.
 *
 * 현상액 시간 조건은 현상액 오른쪽에 오게 하는게 맞음. A develop time is not a
 * free-standing number on the step; it is how long the step sits in the
 * developer the box beside it names, and 120 s read six boxes away from
 * `MIBK:IPA 1:3` is a number whose subject the reader has to reconstruct.
 *
 * A TABLE KEYED ON THE CATALOG AND NOT ON THE STEP TYPE, which is what makes
 * one entry cover both lithographies and whatever third type names a developer
 * next. Two types carry `developS` today and both name the developer catalog,
 * so a per-type rule would be the same fact written twice and a third type's
 * form would quietly go back to drawing the number in the wrong place.
 *
 * The pairing holds only where the step type does both halves, which are
 * picking the catalog and recording the parameter. Nothing here asserts either, because
 * both are read off the tables that already state them, so a catalog a step
 * does not draw on and a parameter a step does not record both answer null
 * without a rule of their own.
 *
 * THE DEPOSITION METHOD IS THE SECOND ENTRY AND IT IS THE SAME SHAPE OF FACT.
 * 증착 레시피 단에서 증착 방식을 지정해야 함: the method is not a free-standing
 * answer on the step, it is which machine the recipe beside it runs on, and the
 * step holds a copy for the reason RecipeShape.variantKey gives. It also has to
 * be read BEFORE the stage card rather than after it, because it decides which
 * boxes that card draws, and the parameter pack is rendered below the card:
 * measured through the page, the method box sat under two stages whose boxes it
 * had chosen. Pairing it with the recipe box puts it where the manager's own
 * form already has it, directly above the stages.
 *
 * THE TWO MASK THICKNESSES ARE THE THIRD AND FOURTH ENTRIES AND THE SHAPE IS
 * WHAT MAKES THEM SAFE. 레지스트를 골랐을 경우, "레지스트" 콤보박스와 "레지스트
 * 두께 (nm)" 입력란이 나오고: a thickness is the thickness OF the film the box
 * beside it names, which is the develop time's own argument. Both lithographies
 * also name a resist and the CVD step also names a film, and neither records
 * either of these keys, so `qualifierOf` answers null there without a rule of
 * its own. That is what "the pairing holds only where the step type does both
 * halves" buys, and these two are the first entries to rely on it.
 *
 * THE FIFTH IS THE ETCH'S 식각 대상 막 AND IT IS THE ONE `choice` HERE. Picking
 * the recipe fills it from the recipe's 식각 대상, so it is drawn right after the
 * box that fills it; MaterialPicker draws a `choice` qualifier as a box over the
 * materials the etch machines name, and not over the film catalog: 공정 장비쪽에
 * 맞춰줘야지.
 */
const QUALIFIES: Readonly<Partial<Record<CatalogKey, string>>> = {
  developer: "developS",
  deposition_recipe: "method",
  [MASK_MATERIAL_CATALOGS.resist]: MASK_THICKNESS_KEYS.resist,
  [MASK_MATERIAL_CATALOGS.hardmask]: MASK_THICKNESS_KEYS.hardmask,
  etch_chemistry: TARGET_FILM_KEY,
};

/** The field drawn beside one catalog's box on this step type, or null when this step type pairs nothing with it. */
/**
 * What a box says about a kept value its own list no longer offers.
 *
 * `limitTo` narrows a catalog box for a reason that belongs to that box, and
 * the sentence has to name that reason. The developer is ruled out by the
 * resist beside it; a resist is ruled out by what the step exposes with. One
 * string served both until it was driven, and on the resist box it read
 * `이 레지스트와 짝이 아님`, which says a resist is not paired with itself.
 *
 * Partial on purpose. A catalog with no entry gets the sentence that is true of
 * every narrowing rather than one borrowed from a neighbour, so a later
 * `limitTo` is thin here instead of wrong.
 */
const NARROWED_OUT_NOTE: Partial<Readonly<Record<CatalogKey, DictKey>>> = {
  developer: "betaFlowMaterialUnpaired",
  resist: "betaFlowMaterialNotForExposure",
};

export function narrowedOutNote(catalogKey: CatalogKey): DictKey {
  return NARROWED_OUT_NOTE[catalogKey] ?? "betaFlowMaterialNarrowedOut";
}

export function qualifierOf(stepType: StepType, catalogKey: CatalogKey): RenderField | null {
  const key = QUALIFIES[catalogKey];
  if (key === undefined) return null;
  return fieldsOf(stepType).find((field) => field.key === key) ?? null;
}

/**
 * What a gate takes off the form: a set of catalog boxes and a set of parameter
 * boxes.
 *
 * TWO LISTS AND NOT ONE LIST OF TAGGED TARGETS, because two readers ask and
 * neither can answer for the other. `offersCatalog` is asked by the picker and
 * by the one place that decides what a save stores; `offersParam` is asked by
 * the parameter pack and by that same place. One tagged list would make both of
 * them walk it filtering for their own tag, which is this fact written in a
 * shape neither reader wants.
 *
 * Either list may be empty and both may not. An answer withholding nothing is
 * an answer with no consequence, and flow-fields.test.ts sweeps every step
 * type's withheld keys against the ones the table names.
 */
interface GateWithholds {
  readonly catalogs: readonly CatalogKey[];
  readonly params: readonly string[];
}

/**
 * What each answer to the question does, as the set of boxes that answer names.
 *
 * KEYED ON THE ANSWER AND NOT ONE SET FOR THE WHOLE QUESTION, which is what the
 * etch's mask type made of this table. 레지스트를 골랐을 경우, "레지스트"
 * 콤보박스와 "레지스트 두께 (nm)" 입력란이 나오고 … 하드마스크를 골랐을 경우,
 * "하드마스크 물질" 콤보박스와 "하드마스크 두께 (nm)" 입력란이 나옴. One question,
 * two answers, two disjoint pairs of a vocabulary and a figure, plus the bake on
 * one of them. A single set per question could only say "these boxes, on any of
 * these answers", which would put a resist's bake and a film's thickness on one
 * form together.
 *
 * An answer this record does not name withholds nothing of its own: a `shownOn`
 * answer that reaches no box reads as the box not being offered, and a
 * `hiddenOn` one as the box being offered. Both are the reading an unknown
 * answer already had. The etch names both of its answers, so nothing on that
 * step reaches that case.
 *
 * THIS SAYS WHAT ONE QUESTION'S ANSWERS DECIDE AND NOT WHAT A STEP TYPE
 * DECIDES, WHICH IS A LINE THIS COMMENT USED TO DENY. It read:
 *
 * > A LIST OF GATES PER STEP TYPE WAS THE OTHER SHAPE AND IS NOT THIS ONE. Two
 * > entries sharing one key would be two questions that happen to read the same
 * > answer, and nothing in the type would hold them to one; `offersCatalog`
 * > would then need a rule for a box two gates disagree about, and
 * > `gateQuestionOf` would have two questions to return. The etch asks ONE
 * > question. What its answer decides is a function of the answer, which is
 * > what this record is.
 *
 * Every clause of that is still true about THIS record and the conclusion no
 * longer follows, because it rested on the last sentence and the etch does not
 * ask one question. 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데 is a second
 * question under the first, and the coat asks two that are not under each other
 * at all: a chip can be baked and not ashed, ashed and not baked, both or
 * neither. Folding either pair into one key would need four composite answers
 * for two independent facts, which is a stored value with two questions in it.
 *
 * The three costs the old sentence named each have an answer, and they are in
 * `GATED_BY` and in `gateAllows` below. A box two gates name is offered when
 * every one of them allows it; the question a step asks is a list, which is
 * `gateQuestionsOf`; and two entries sharing one key is the one state the type
 * still cannot refuse, held by flow-fields.test.ts instead.
 */
type GateAnswers = Readonly<Record<string, GateWithholds>>;

/** The empty set, for an answer the record does not name. A constant so the two readings below share one spelling of it. */
const WITHHOLDS_NOTHING: GateWithholds = { catalogs: [], params: [] };

/**
 * When the withheld boxes are offered, as one of the two readings an unanswered
 * question has.
 *
 * `hiddenOn` IS AN ANSWER RULING A BOX OUT. `shownOn` IS A QUESTION NOBODY HAS
 * ANSWERED YET. 단순증착 is the deposition's own claim that there is no solvent,
 * and silence is not that claim, so an unanswered deposition still offers the
 * solvent box; that is also the non-destructive reading for a stored row, which
 * keeps a solvent it already names on screen and clearable rather than holding a
 * value nobody can see while it keeps its catalog entry undeletable. PEB 여부를
 * 먼저 선택하고, 예를 선택하면 온도와 시간을 설정할 수 있도록 하는걸로 is the
 * other reading: the two figure boxes are there once somebody has said the bake
 * happened, so silence withholds them and 함 is what reveals them. Measured
 * read-only against the live database, the one stored photolitho step carries no
 * bake temperature at all, so there is no figure for `shownOn` to hide there.
 *
 * THE PEB'S OWN SILENCE IS NOW UNREACHABLE AND THE ARM STAYS ANYWAY. 기본은
 * 아니오 made 아니오 the reading of a row that says nothing, so a parsed step
 * always hands `gateAllows` one of the two answers and 아니오 withholds the pair
 * exactly as silence did. What still reaches the arm is a bag nothing parsed:
 * `gateAllows` is shared with the etch's mask type, where silence is a real
 * state, and the etch is why the branch is worth reading rather than deleting.
 *
 * MUTUALLY EXCLUSIVE BY TYPE AND NOT BY TEST, which is what the `never` members
 * buy: an entry carrying both would be two answers to one question and the
 * reader would have to drop one of them silently.
 */
type GateCondition =
  | { readonly hiddenOn: GateAnswers; readonly shownOn?: never }
  | { readonly shownOn: GateAnswers; readonly hiddenOn?: never };

interface GateBase {
  /**
   * The parameter whose answer decides.
   *
   * It has to be a field this step type draws AHEAD of every box the gate
   * withholds, which flow-fields.test.ts holds for every entry. That used to be
   * stated as a flag on the question's own field, and the flag stopped being the
   * whole of it when a gate's question arrived in the parameter pack: the coat's
   * two questions read under the recipe box that fills them in, 도포 레시피에
   * 종속되는 파라미터, and get ahead of their own figures through the field
   * table's order instead. Position is the invariant and `FieldPlace` is one of
   * the two places that deliver it.
   */
  readonly key: string;
}

/** One gate: the question, what it withholds and when. */
type Gate = GateBase & GateCondition;

/**
 * A box the step offers only until a question above it rules it out, or only
 * once that question has been answered.
 *
 * 맨 처음부터 물어봐야 하는 것은 리프트오프 여부. 리프트오프가 아닌 단순증착이면
 * 리프트오프 용액 자체를 선택하지 않음. A plain deposition strips no resist, so
 * there is no solvent it used, and a box offering one would be the form asking
 * for a fact the step has just said does not exist.
 *
 * A PARAMETER IS WITHHELD THE SAME WAY A CATALOG BOX IS, which is what the
 * photolitho's bake made of this table. 소프트 베이크가 아니라 Post Exposure
 * Bake야. PEB 여부를 먼저 선택하고, 예를 선택하면 온도와 시간을 설정할 수 있도록
 * 하는걸로. The question rules two figure boxes out rather than a catalog box, so
 * the entry names what it withholds instead of naming one catalog, and `withholds`
 * above says why that is two lists.
 *
 * THE ETCH'S MASK TYPE IS THE THIRD ENTRY AND IT IS WHY `GateAnswers` EXISTS.
 * Each answer reveals a vocabulary and a thickness of its own, and only the
 * resist's reveals a bake: nothing patterns in a deposited oxide and nothing
 * bakes one. So one question has two answers revealing two disjoint sets, which
 * is the set-per-answer record above and was a single set per question before
 * this entry.
 *
 * A LIST PER STEP TYPE, AND TWO SHAPES OF REQUIREMENT FORCED IT. The coat asks
 * two questions that are not answers to each other: 도포 단계 위쪽, 도포 레시피
 * 아래 섹션에 다음 옵션 추가. "Dehydration 베이크 여부" … "RF ashing 여부". And the
 * etch asks a question under a question: 레지스트를 고르면 하드베이크 옵션이 뜨게
 * 하는데, so 하드 베이크 여부 exists only on the resist arm and its own 예 is what
 * opens the two figures. One entry per step type could say either only by making
 * one key hold composite answers, which is two facts in one stored value.
 *
 * A BOX IS OFFERED WHEN EVERY GATE ALLOWS IT, AND THAT CONJUNCTION IS THE WHOLE
 * OF NESTING. 하드베이크 온도 is named by the mask type's `resist` arm and by the
 * hard bake's `yes` arm, so it is drawn when the mask is a resist AND the step
 * says it was baked. There is no second mechanism for a question under a
 * question, and `gateAllows` below needed no change for it: withholding wins,
 * which is also the conservative reading for the state the type cannot refuse.
 *
 * THE ORDERING HALF MOVED OUT AND IS THE FIELD TABLE'S. This entry used to
 * carry both, because the question has to be answered before the box it decides
 * can be read, and one table saying which parameter rules a box out and that it
 * is drawn ahead of the boxes could not get the two out of step. That held
 * while gating was the only reason a box went first. The etch's hard bake pair
 * gates nothing and still goes first, 식각 레시피에 종속되는 값이 아님, so "drawn
 * ahead of the boxes" is a fact about a field rather than about a gate, and it
 * is written where the order of boxes is already written. What is left is one
 * invariant rather than one table: a gate's question is drawn ahead of every box
 * it withholds, and flow-fields.test.ts holds every entry here against that.
 *
 * WHICH OF THE TWO CONDITIONS AN ENTRY TAKES IS A DECISION PER ENTRY, and
 * `GateCondition` above is where the two readings of silence are written down.
 * `resistClassOf` and `developersFor` each read an unset field the same way the
 * deposition's entry does and each say so in their own words.
 *
 * The write is not refused for a withheld box, deliberately. `wireOf` on the
 * pane drops the answer a withheld box would have given, so nothing on this
 * surface sends one; a server that refused the pair outright would turn a row
 * somebody stored before this shipped into a form whose every save fails, which
 * is the one outcome every stored reader in step-registry.ts is written to rule
 * out.
 */
const GATED_BY: Readonly<Partial<Record<StepType, readonly Gate[]>>> = {
  /**
   * The marks, which an aligned exposure has and a plain one does not.
   * `shownOn`, and silence never reaches it: `defaultedParams` puts 일반 노광
   * on the bag first, so a step nobody has answered offers no marks.
   */
  ebeam_litho: [
    {
      key: ALIGNMENT_KEYS.kind,
      shownOn: { aligned: { catalogs: [], params: [ALIGNMENT_KEYS.marks] } },
    },
  ],
  metal_deposition: [
    {
      key: "kind",
      hiddenOn: { plain: { catalogs: ["cleaning_chemistry"], params: [] } },
    },
  ],
  photolitho: [
    {
      key: PEB_KEYS.answer,
      shownOn: {
        yes: { catalogs: [], params: [PEB_KEYS.temperature, PEB_KEYS.duration] },
      },
    },
  ],
  /**
   * The two the chip gets before the first coat, as two gates and not one.
   *
   * `shownOn` ON BOTH, which is the PEB's reading and the owner's own sentence
   * shape: "예"를 골랐을 경우, … 입력란이 아래에 뜸. The figures arrive once
   * somebody has said the operation happened.
   *
   * NEITHER QUESTION IS `aboveCatalogs`, AND THAT IS THE OWNER'S OWN CONTRAST.
   * 이 dehydration bake와 RF ashing 옵션은 도포 레시피에 종속되는 파라미터, where
   * the etch's hard bake is 식각 레시피에 종속되는 값이 아님 and is above the
   * recipe box to say so. These read under it, so they are in a pack below it
   * and get ahead of their own figures through the field table's order.
   *
   * Safe to the rows as well as right. Measured read-only against the live
   * database on 2026-11-25, all four stored coating steps carry `stages` and
   * nothing else, so there is no figure for either of these to hide.
   */
  resist_coating: [
    {
      key: DEHYDRATION_KEYS.answer,
      shownOn: {
        yes: {
          catalogs: [],
          params: [DEHYDRATION_KEYS.temperature, DEHYDRATION_KEYS.duration],
        },
      },
    },
    {
      key: RF_ASHING_KEYS.answer,
      shownOn: {
        yes: {
          catalogs: [],
          params: [
            RF_ASHING_KEYS.power,
            RF_ASHING_KEYS.oxygen,
            RF_ASHING_KEYS.pressure,
            RF_ASHING_KEYS.duration,
          ],
        },
      },
    },
  ],
  /**
   * The mask type, and the hard bake under its resist arm.
   *
   * `shownOn` ON THE FIRST, AND SILENCE NEVER REACHES IT, which is where it
   * parts from the PEB above. It used to turn on silence not being a claim that
   * the mask is a resist, and the owner has reversed that: 마스크 타입은
   * "선택 안 함" 옵션이 없음. 기본은 레지스트. `defaultedParams` above puts the
   * default on the bag before any reader asks, so `said` is always one of these
   * two answers and the two arms are exhaustive. That is also what makes
   * `shownOn` the safe condition to keep: either arm named here hides exactly
   * the other arm's boxes, where `hiddenOn` would have offered both of them to a
   * row that says nothing.
   *
   * THE FIRST ARM NAMES THE SECOND QUESTION AND ALSO THE FIGURES UNDER IT, which
   * is not a duplication. 레지스트를 고르면 하드베이크 옵션이 뜨게 하는데: the
   * question itself is a box only a resist mask has, and the figures have to be
   * off the form on 하드마스크 whatever the bake answer says, because nothing
   * bakes a deposited oxide. The second gate then takes them off again until the
   * step says 예, and a box both gates name is offered only when both allow it.
   *
   * THE SECOND GATE HAS NO DEFAULT ANSWER AND MUST NOT GET ONE. ZEP520A는
   * 하드베이크를 안하고, ma-N 2403은 하드베이크를 하거든: the answer is the
   * resist's, which `hardBakeStandardOf` publishes and `seededHardBake` copies
   * once a resist is named, so silence here is a step nobody has answered rather
   * than one that says 아니오.
   *
   * Safe to the rows as well as right. Measured read-only against the live
   * database on 2026-11-25, the three stored etch steps carry a duration, two of
   * them carry `resist`, and none carries a bake answer, a bake figure, a film
   * or a thickness, so there is nothing for any arm to hide.
   */
  etch: [
    {
      key: MASK_TYPE_KEY,
      shownOn: {
        resist: {
          catalogs: [MASK_MATERIAL_CATALOGS.resist],
          params: [
            MASK_THICKNESS_KEYS.resist,
            HARD_BAKE_KEYS.answer,
            HARD_BAKE_KEYS.temperature,
            HARD_BAKE_KEYS.duration,
          ],
        },
        hardmask: {
          catalogs: [MASK_MATERIAL_CATALOGS.hardmask],
          params: [MASK_THICKNESS_KEYS.hardmask],
        },
      },
    },
    {
      key: HARD_BAKE_KEYS.answer,
      shownOn: {
        yes: {
          catalogs: [],
          params: [HARD_BAKE_KEYS.temperature, HARD_BAKE_KEYS.duration],
        },
      },
    },
  ],
};

/** Every gate this step type asks, in the order the field table draws the questions, and empty for the six that gate nothing. */
function gatesOf(stepType: StepType): readonly Gate[] {
  return GATED_BY[stepType] ?? [];
}

/**
 * Whether this gate offers one box, given what the step says so far.
 *
 * ONE READER FOR BOTH LISTS, so a catalog box and a parameter box on the same
 * gate cannot come to read one answer two ways. The box is named by a predicate
 * rather than by a key and a tag, because the two callers hold different kinds
 * of name and `GateWithholds` says why that is two lists.
 *
 * A BOX NO ANSWER REACHES IS OFFERED WITHOUT READING THE QUESTION AT ALL, which
 * is the first line and the reason it is first. Most boxes on a gated step type
 * are nothing to do with the gate, and a `shownOn` gate that read the question
 * for them would withhold the whole form until somebody answered it.
 *
 * An answer no version of this code has written reaches nothing, which
 * `hiddenOn` reads as silence and `shownOn` reads as not yet answered; that is
 * the same reading the stored schemas give such a value, each in its own words.
 */
function gateAllows(
  gate: Gate,
  params: Readonly<Record<string, unknown>>,
  names: (withholds: GateWithholds) => boolean,
): boolean {
  const answers = gate.shownOn ?? gate.hiddenOn;
  if (!Object.values(answers).some(names)) return true;
  const answer = params[gate.key];
  const said = typeof answer === "string" ? answer : null;
  if (gate.shownOn === undefined) {
    return said === null || !names(gate.hiddenOn[said] ?? WITHHOLDS_NOTHING);
  }
  return said !== null && names(gate.shownOn[said] ?? WITHHOLDS_NOTHING);
}

/**
 * The step's own answers with every box's declared default filled in for the
 * ones it says nothing about.
 *
 * ONE FUNCTION BECAUSE THREE READERS HAVE TO AGREE AND NONE OF THEM CAN SEE THE
 * OTHERS' READING. 마스크 타입은 "선택 안 함" 옵션이 없음. 기본은 레지스트. The
 * select has to show 레지스트, the gate above has to withhold the hard mask's
 * boxes on it, and the save has to store it, and the gate reads an answer out of
 * a bag rather than asking a field table. So the default is applied to the bag
 * once and all three read the result. A default each reader applied for itself
 * would be the same rule in three places, and the one that forgot would be a
 * select showing an answer whose boxes the gate had withheld.
 *
 * AN ANSWER THE BOX DOES NOT OFFER IS DEFAULTED, NOT KEPT, and that is the one
 * decision here. Anything else leaves the two readings able to disagree:
 * `maskTypeOf` takes a value this build cannot name as nobody having answered,
 * so keeping it would hand the gate a `said` that reaches neither arm and draw a
 * step with every box withheld while the card reported a resist mask. Checking
 * against `picks` rather than against presence is what makes them agree by
 * construction, and it costs nothing in practice: `STORED_STEP_PARAMS` already
 * drops an unlisted answer on read, so this arm is reachable only from a row
 * somebody edited by hand.
 *
 * An answer the box DOES offer is never replaced, which is `seededHardBake`'s
 * own line in etch-prediction.ts and is what makes 하드마스크 answerable at all.
 *
 * The same bag back when nothing is defaulted, so this is the identity on ten of
 * the eleven step types and on every etch step somebody has answered.
 */
export function defaultedParams(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const missing = fieldsOf(stepType).flatMap((field) =>
    field.kind === "pick" &&
    field.defaultsTo !== undefined &&
    !field.picks.some((pick) => pick.value === params[field.key])
      ? [[field.key, field.defaultsTo] as const]
      : [],
  );
  return missing.length === 0
    ? params
    : { ...params, ...Object.fromEntries(missing) };
}

/**
 * The questions the gates ask on this step type, in the order the field table
 * draws them, and empty for the six that gate nothing.
 *
 * The same shape of reader as `qualifierOf`, and named for what it answers
 * rather than for where it is drawn. It used to be called `leadingFieldOf`,
 * which was true while a gate was the only reason a box went first and stopped
 * being true when the etch's hard bake went first without gating anything.
 *
 * A LIST, WHICH IS ONE OF THE THREE COSTS `GateAnswers` NAMED AND REFUSED. The
 * old comment's "would have two questions to return" is now a list of them, and
 * the reason it was a cost at all was that a step type asked one question. It
 * asks two on the etch and two on the coat.
 *
 * Its one caller is flow-fields.test.ts, holding every gate's question against
 * the position of the boxes it withholds, which is the invariant the split left
 * behind: a question drawn under the box it rules out is a box nobody can read.
 */
export function gateQuestionsOf(stepType: StepType): readonly StepBox[] {
  return gatesOf(stepType).flatMap((gate) => {
    const field = fieldsOf(stepType).find((one) => one.key === gate.key);
    return field === undefined ? [] : [field];
  });
}

/**
 * Every box this step type's gates withhold on some answer, as the keys and
 * catalogs they name.
 *
 * Exported for one reader, which is flow-fields.test.ts holding each question
 * ahead of the boxes it decides. The alternative was the test walking the table
 * itself, which it cannot: the table is private and making it public would make
 * every reader of this module able to ask a gate a question `offersParam` is
 * already the answer to.
 */
export function gatedBoxesOf(stepType: StepType): readonly {
  readonly key: string;
  readonly withholds: readonly string[];
  readonly withholdsCatalogs: readonly CatalogKey[];
}[] {
  return gatesOf(stepType).map((gate) => {
    const answers = Object.values(gate.shownOn ?? gate.hiddenOn);
    return {
      key: gate.key,
      withholds: answers.flatMap((withholds) => [...withholds.params]),
      withholdsCatalogs: answers.flatMap((withholds) => [...withholds.catalogs]),
    };
  });
}

/**
 * Whether this step offers a box for this catalog at all, given what it says so
 * far.
 *
 * Asked by the picker and by the one place that decides what a save stores, so
 * a box nobody can see cannot leave an answer behind. Every catalog a step type
 * does not gate answers true without a rule of its own.
 */
export function offersCatalog(
  stepType: StepType,
  catalogKey: CatalogKey,
  params: Readonly<Record<string, unknown>>,
): boolean {
  return gatesOf(stepType).every((gate) =>
    gateAllows(gate, params, (withholds) => withholds.catalogs.includes(catalogKey)),
  );
}

/**
 * Whether this step offers a box for this parameter at all, given what it says
 * so far.
 *
 * `offersCatalog`'s sibling and asked by the same two readers, which are the
 * parameter pack and the one place that decides what a save stores. Every
 * parameter a step type does not gate answers true without a rule of its own.
 *
 * It takes a key rather than a field, because the save walks the keys a draft
 * holds and has no field in hand for them.
 */
export function offersParam(
  stepType: StepType,
  key: string,
  params: Readonly<Record<string, unknown>>,
): boolean {
  return gatesOf(stepType).every((gate) =>
    gateAllows(gate, params, (withholds) => withholds.params.includes(key)),
  );
}

/**
 * The boxes one of the pane's three packs draws, in the order the field table
 * asks for them, and empty for a pack this step type puts nothing in.
 *
 * ONE READER FOR THE THREE PLACES, AND IT WAS TWO FUNCTIONS WITH TWO RULES.
 * `leadingFieldsOf` filtered for the flag and `unqualifiedFieldsOf` filtered for
 * its absence, so the third place would have been a third function and the
 * question "where does this box go" had no single answer to read. Keyed on the
 * place, adding one is a value on `FieldPlace` and a call site, and the pane
 * cannot come to disagree with the table about which pack a box is in.
 *
 * THE QUALIFIER EXCLUSION NOW APPLIES TO EVERY PLACE AND APPLIED TO ONE. It was
 * the pack's rule alone, which was free because no field is both a qualifier and
 * `aboveCatalogs`; applying it everywhere is what the fact actually says, which
 * is that a box a catalog claims is drawn on that box's row and in no pack at
 * all. Measured: every one of the three packs reads the same keys across the
 * change on all eleven step types.
 *
 * IT TAKES THE PARAMETERS BECAUSE A GATE MAY WITHHOLD ONE OF THESE BOXES, which
 * is what the photolitho's PEB pair made of the pack and the etch's mask type
 * made of the leading pack. The alternative was a filter in each component,
 * which would put the decision about what is drawn in three files. Required
 * rather than defaulted, so a caller cannot forget the bag and quietly draw a
 * box the step is withholding.
 */
export function fieldsAt(
  stepType: StepType,
  place: FieldPlace,
  params: Readonly<Record<string, unknown>>,
): readonly StepBox[] {
  const taken = new Set(
    pickedCatalogsOf(stepType).flatMap((catalogKey) => {
      const field = qualifierOf(stepType, catalogKey);
      return field === null ? [] : [field.key];
    }),
  );
  return fieldsOf(stepType).filter(
    (field) =>
      field.at === place && !taken.has(field.key) && offersParam(stepType, field.key, params),
  );
}

/**
 * What one stage of one step type's recipe is called and what it draws.
 *
 * The presentation half of the stage shape. step-registry.ts says which
 * catalogs a stage names and what a legal value is; this says what the card is
 * headed, what the sentence under it is, and which boxes a stage puts in which
 * order. The split is the one this module's own header describes, and it is
 * forced as well as right: a field is a `RenderField`, which is declared here.
 *
 * A step type has an entry here exactly when the registry gives it a `recipe`,
 * which flow-fields.test.ts holds in both directions. One editor reads this,
 * from both the designer's pane and the manager's recipe form.
 */
export interface StageCard {
  /** The card's heading, and the subject half of its add button's accessible name. */
  readonly heading: DictKey;
  /** One sentence under the boxes, or null for a card that needs none. */
  readonly note: DictKey | null;
  /**
   * How this card puts a stage on the form: as the boxes themselves, or as a
   * line somebody reads with a pen that opens the boxes in a dialog.
   *
   * `표면 세정 단계가 지금 좀 난잡하게 되어있는데, 이거 수정 페이지에서 보이는
   * 단계는 그냥 줄글로만 써주고 … 수정 버튼(펜 아이콘)을 클릭했을 때 팝업이
   * 뜨면서 파라미터 수정이 되는 형태가 좋아보임.` Said of the clean, then of the
   * coat (`표면세정이랑 똑같이`) and then of the polish (`얘도 표면 세정과
   * 마찬가지로`). A card drew its stages as up to eight rows of up to seven
   * controls, which is the whole pane for the one stage somebody is working on.
   *
   * A COLUMN AND NOT A SCREEN'S PROP, which is where this could have gone and
   * would have been wrong. The editor is one editor for the manager publishing a
   * recipe and the designer editing a step, which is the decision this card
   * table exists to serve, and asking the caller would make the same stage read
   * two ways on two screens.
   *
   * THE FOURTH TYPE IS STILL ON `boxes`, and that is the owner's scope rather
   * than a judgement about the deposition. He named the clean, the coat and the
   * polish; a stage of a deposition draws one box on an evaporation and five on
   * a sputter, so nothing here says the line form would not suit it. It moves
   * when he asks.
   *
   * `lines` CARRIES THE FLOOR OF ONE, which is the other half of the same ask:
   * `기본적으로 처음 생성했을 때 스텝 1개는 빈 칸으로 생성되어 있으면 좋겠음.`
   * One fact about how a card presents its stages, because the two are one
   * gesture: the line form opens on a stage to fill in, and a card showing no
   * line at all would be a heading, a count of zero and an add button.
   */
  readonly presents: "boxes" | "lines";
  /**
   * Whether this card's line prints its materials with no caption in front of
   * them, which only the clean does.
   *
   * `세정 단계에 "세정 용액 " <- 이거는 안나타나게 해도 될듯.` A clean's stage
   * names one bottle under a card already headed 세정 단계, so the caption says
   * that word a second time, and on the lab's own short names it is the longer
   * half of the pair: measured on the line, `세정 용액 DI water`.
   *
   * THE BOX BEHIND THE PEN KEEPS ITS CAPTION, which is what makes this a fact
   * about the line rather than about the control. A numbered select in a dialog
   * has nothing else to say which catalog it picks out of, and
   * `catalogLabelFor`'s 세정 용액 is still the name it reads.
   *
   * THE OTHER THREE CARDS KEEP THEIRS, which is why this is a column and not a
   * change to the line itself. A polish stage names a slurry and a pad, and
   * nothing but the two captions says which name is which.
   *
   * Absent means captioned, so a card added here reads the way three of the four
   * already do.
   */
  readonly bareMaterials?: boolean;
  /**
   * The boxes one stage draws, in the owner's order.
   *
   * A FUNCTION AND NOT A CONSTANT FOR TWO REASONS, ONE PER ARGUMENT, and both
   * are the owner's. Two of the four types read neither.
   *
   * `variant` is a fact about the RECIPE. 증착 레시피 단에서 증착 방식을 지정해야
   * 함 … 증착 방식별로 파라미터 필드가 서로 다르게 나타나도록 설정되어 있어야 함:
   * an evaporation records a rate and a sputter records five other
   * things, and which it is is the recipe's answer rather than the stage's. A
   * step whose recipe names no method yet must render something honest rather
   * than guessing one or drawing both sets at once.
   *
   * `materials` is a fact about THIS STAGE, and it is what a coat needs: 기타
   * 보호제가 아닌 레지스트는 목표 두께도 설정이 가능함. Whether a stage draws a
   * target-thickness box turns on whether the entry it names is a resist, which
   * is a column in step_catalog_options and so cannot be in the parameter
   * schema. It arrives as each named catalog's own detail bag, keyed by catalog
   * key, and the caller resolves it rather than this table.
   *
   * WHICH CALLER AND WHAT AN EMPTY BAG MEANS BOTH CHANGED, OVER TWO UNITS AND
   * ONE SURFACE EACH. This said the control with the offered lists resolves it,
   * and that an empty bag covers no material picked, a name the designer typed,
   * and an entry the lab has withdrawn. The card is now handed the rows instead,
   * by the same `detailsByOption` the debt judge reads, and both pages that draw
   * it hand over the withdrawn rows their own records name: unit 189 did the chip
   * page off `namedMaterials` and unit 191 did the admin catalog off
   * `unofferedStageIds`. So an empty bag here is no material picked, a name
   * somebody typed, or an id naming no catalog row at all, on either surface.
   */
  stageFields(
    variant: string | null,
    materials: Readonly<Record<string, CatalogDetails>>,
  ): readonly RecordedField[];
}

/**
 * One stage of a clean: how hot, how long, whether the bath was sonicating, and
 * how it was mixed.
 *
 * THE RATIO IS LAST AT THE OWNER'S WORD: `구성 비율은 맨 뒤로 보내기.` It led,
 * on the argument that it belongs to the solution named above it and finishes
 * saying what is in the bath. What that cost is read off a filled card: the one
 * figure the lab leaves empty most often stood in front of the two it always
 * fills, so a designer checking a temperature read a mixing ratio first.
 *
 * It is also the only figure any stage on this surface draws whose value is a
 * sentence rather than a number, which is why `phrase` is its kind and why the
 * line gives it a line of its own once it holds one.
 *
 * The tick keeps its place in front of it. It is the one thing about the
 * equipment rather than about the chemistry, which put it after the figures,
 * and the ratio moving past it does not make that less true.
 *
 * The solution itself is not here. A stage's materials come from the registry's
 * `recipe.stageMaterials` and the control draws them first, which is the order
 * the detail pane already puts a step's materials in: what it is made of, then
 * what the numbers are a recipe for.
 */
const CLEANING_STAGE_FIELDS: readonly RecordedField[] = [
  // THE TEMPERATURE IS OPTIONAL AND THE TIMER IS NOT, which is the owner's own
  // correction and reverses half of what this comment used to say.
  //
  // It read `상온이면 상온이라고 적혀야 한다` and made both setpoints `expected`.
  // The owner's words: 아세톤-IPA-DI는 레시피에서 딱히 온도를 지정하지 않았기
  // 때문에 굳이 입력하지 않아도 되는 거걸랑. An ambient solvent rinse has no
  // setpoint to record, and a hotplate is not part of running it.
  //
  // The lab's own rows say the same thing. Read from the live catalog: the acid
  // clean carries 90 on both stages, NMP carries 85, and 아세톤-IPA-DI carries
  // none on any of its three. Temperature is a fact about a heated bath, and the
  // recipe's silence is what an unheated one looks like.
  //
  // NOTHING IS LOST BY RELAXING IT, measured on one screen rather than argued. A
  // recipe's stages reach the step as published, through `recipeStagesForStep`,
  // so a heated bath arrives with its figure already in the stage: picking NMP
  // on a cleaning step drew no badge at all and read `아세톤 85 240`, while
  // 아세톤-IPA-DI drew `3 칸 미입력` naming 온도 (°C) three times. The box this
  // `expected` could still catch is a heated bath somebody typed in by hand and
  // left blank, and the price of catching it was accusing every ambient rinse of
  // three empty boxes the pane offers nowhere to fill.
  //
  // `durationMin` below stays `expected`. All three of the lab's recipes set it,
  // and a bath with no time is a step nobody can be told how to run, which is
  // the half of the old sentence that was right.
  { key: "temperatureC", label: "betaFlowFieldTemperatureC", kind: "decimal", need: "optional" },
  {
    key: "durationMin",
    label: "betaFlowFieldCleaningDurationMin",
    kind: "decimal",
    need: "expected",
  },
  // The tick cannot be empty: its absence is the whole of 아니오, which
  // `FieldKind.flag` argues at length.
  { key: "ultrasonic", label: "betaFlowStageUltrasonic", kind: "flag", need: "optional" },
  // A single-solution stage has no ratio to write, so the blank is the honest
  // answer rather than a gap.
  { key: "ratioText", label: "betaFlowStageRatioText", kind: "phrase", need: "optional" },
];

/**
 * One coat: how fast, how hard it got there, how it was baked, and how thick it
 * was meant to come out.
 *
 * The spin leads because it is what the stage does, the bake follows because it
 * is what happens next, and the target thickness is last because it is the
 * outcome the three above were chosen to reach. The material itself is not
 * here; the registry's `recipe.stageMaterials` names it and the control draws
 * it first.
 *
 * THE RAMP SITS DIRECTLY AFTER THE SPEED IT REACHES, at the owner's word:
 * `지금 스핀 속도/스핀시간/가속도 순으로 되어 있는데, 스핀속도/가속도/스핀시간
 * 순으로 보여주면 좋을듯.` This order used to be the other one, on the argument
 * that a speed means nothing without the seconds it was held for and that the
 * card this replaced drew that pair in that order. The owner writes the pair as
 * `스핀 속도(rpm)와 가속도(rpm/s)` and has now asked for it twice, and the two
 * rpm figures are one setting of the machine read off one dial: the time is what
 * the operator holds it there for, which is the next thing that happens and
 * sits with the bake.
 *
 * ONE STAGE IS ONE COAT, which is why every one of these is per stage and none
 * of them is on the step. The spin stages this replaces were rpm steps inside a
 * single film with the bake outside the list, so two coats shared one
 * temperature.
 */
const COATING_STAGE_FIELDS: readonly RecordedField[] = [
  { key: "rpm", label: "betaFlowFieldRpm", kind: "integer", need: "expected" },
  // The one box of the six nothing stops for: the spinner runs at its own ramp
  // when nobody says, which is a real machine default rather than a gap.
  { key: "accelRpmPerS", label: "betaFlowFieldAccelRpmPerS", kind: "integer", need: "optional" },
  { key: "durationS", label: "betaFlowFieldSpinDurationS", kind: "integer", need: "expected" },
  { key: "softBakeC", label: "betaFlowFieldSoftBakeC", kind: "decimal", need: "expected" },
  { key: "softBakeS", label: "betaFlowFieldSoftBakeS", kind: "integer", need: "expected" },
  // `expected` AND THE INVESTIGATION'S OWN TWO HALVES DISAGREE ABOUT IT. §2.3
  // labels it `코드` because `maskSeedForEtch` reads it to seed the following
  // etch's mask thickness, and §6.1 counts it in the `판단` bucket. The count is
  // the one that matches what the code does: losing the seed costs a prediction
  // a figure the designer can still type on the etch itself, where a `코드`
  // requirement is something that refuses.
  { key: "thicknessNm", label: "betaFlowFieldTargetThicknessNm", kind: "decimal", need: "expected" },
];

/**
 * The same boxes with the last one withheld, for a stage that puts down
 * something no pattern develops in.
 *
 * 기타 보호제는 … 별도로 목표 두께가 없고, 실제 패턴이 현상되지 않으므로. Built
 * by filtering the list above rather than written out, so the four boxes they
 * share cannot come to differ and the order cannot drift between them.
 */
const PROTECTANT_STAGE_FIELDS: readonly RecordedField[] = COATING_STAGE_FIELDS.filter(
  (field) => field.key !== COATING_THICKNESS_KEY,
);

/**
 * One stage of an evaporation, by either machine: the metal, and how fast it
 * went down.
 *
 * EITHER MACHINE, because the `ebeam` arm covers the thermal evaporator too and
 * step-registry.ts's DEPOSITION_METHODS says why. A thermal stage asks these
 * same boxes, which is the whole of what made merging the two answers possible.
 *
 * 전자빔 증착의 경우는 증착 속도만 설정하면 되고. One box, which is the owner's
 * own list and is also what the machine offers: the controller sweeps the
 * crucible's power to hold the rate, so the rate is the only thing an operator
 * decides and the thickness is read off the monitor as it runs.
 *
 * The metal itself is not here. A stage's materials come from the registry's
 * `recipe.stageMaterials` and the control draws them first.
 */
/**
 * What a deposition was meant to reach, on both methods.
 *
 * D295 put it on the evaporation arm as well as the sputter's: the rate alone
 * recorded how fast the metal went on and never how much, and the next step's
 * etch depth is computed against a thickness.
 *
 * THE TIME IS GONE FROM BOTH ARMS. 금속 증착에 증착 시간 파라미터는 제외. 목표
 * 두께만(어차피 증착 과정에서 quartz 진동자가 두께를 잼). The quartz monitor
 * closes the shutter at the thickness, so the seconds are an outcome nobody
 * sets. The owner's earlier sputter list, 파워, 압력, Ar 유량, 증착 시간, 목표
 * 두께, is that list less its fourth box.
 *
 * LAST ON BOTH ARMS, which keeps one card grammar.
 */
const DEPOSITION_OUTCOME_FIELDS: readonly RecordedField[] = [
  { key: "thicknessNm", label: "betaFlowFieldTargetThicknessNm", kind: "decimal", need: "expected" },
];

const EBEAM_STAGE_FIELDS: readonly RecordedField[] = [
  // The only dial an evaporation sets itself. An empty one is a stage whose
  // machine was never told how fast to run.
  { key: "rateAPerS", label: "betaFlowFieldRateAPerS", kind: "decimal", need: "expected" },
  ...DEPOSITION_OUTCOME_FIELDS,
];

/**
 * One stage of a sputter: the plasma and what it was meant to reach.
 *
 * 스퍼터인 경우는 파워, 압력, Ar 유량, 증착 시간, 목표 두께를 설정함, in the
 * owner's order less the time, which `DEPOSITION_OUTCOME_FIELDS` says went.
 *
 * THE THREE PLASMA CONDITIONS ARE SPUTTER-ONLY AND THE THICKNESS IS NOT, which
 * is the line D295 moved: `DEPOSITION_OUTCOME_FIELDS` above carries it for both
 * arms. What `variant` still buys is real: a sputter has no rate to set
 * and an evaporation has no plasma, so a card drawing both condition sets would
 * ask every deposition for figures that do not exist for it.
 */
const SPUTTER_STAGE_FIELDS: readonly RecordedField[] = [
  { key: "powerW", label: "betaFlowFieldPowerW", kind: "decimal", need: "expected" },
  { key: "pressureMtorr", label: "betaFlowFieldPressureMtorr", kind: "decimal", need: "expected" },
  { key: "argonSccm", label: "betaFlowFieldArgonSccm", kind: "decimal", need: "expected" },
  ...DEPOSITION_OUTCOME_FIELDS,
];

/**
 * What a stage draws before anybody has said which machine ran it, which is no
 * figure at all.
 *
 * THE EMPTY LIST IS THE HONEST ANSWER AND NEITHER OTHER OPTION IS. Guessing a
 * method would put a rate box on a sputter, and the figure typed into it could
 * not afterwards be told from one somebody meant; drawing both sets would ask
 * for six figures of which at most five can be facts about the same step, and
 * the card would be claiming the step is both machines. So the stage draws its
 * metal and the card says out loud that the method is missing, which
 * RecipeStagesField renders and `betaRecipeVariantUnset` is the sentence for.
 *
 * Named rather than written as `[]` at the call site, because the empty list is
 * a decision here and an empty literal reads as a gap.
 */
const METHODLESS_STAGE_FIELDS: readonly RecordedField[] = [];

/**
 * One stage of a polish: how long at the platen, how much it takes off and how
 * smooth it leaves the surface.
 *
 * IN THE OWNER'S OWN ORDER, which he wrote out as an order rather than as a
 * list: 그 아래에는 왼쪽부터 차례대로 "연마 시간", "목표 제거 두께", "목표
 * 거칠기"항목이 와야 함. It is also the order the three facts are known in. The
 * time is what the operator sets; the removal and the roughness are what the run
 * is meant to reach and are measured after, which is why neither of them is
 * required: "목표 제거 두께" (필수입력 항목아님) and "목표 거칠기" (필수입력 아님).
 *
 * THESE THREE AND NOTHING ELSE. They are exactly the three the cmp step itself
 * recorded before this, so the move retires nothing, and no figure his sentence
 * leaves out is carried by a stored row either. A down force and a platen speed
 * are real dials on a real tool and neither is here, because where he did not
 * say the box is absent rather than invented.
 *
 * The slurry and the pad are not here. A stage's materials come from the
 * registry's `recipe.stageMaterials` and the control draws them first, which is
 * the order his own sentence puts them in: 패드와 슬러리를 선택하고, 그 아래에는.
 */
const POLISH_STAGE_FIELDS: readonly RecordedField[] = [
  { key: "durationS", label: "betaFlowFieldPolishDurationS", kind: "integer", need: "expected" },
  // `expected` ALTHOUGH THE OWNER WROTE 필수입력 항목아님 BESIDE IT, and the two
  // are not the same question. His sentence is about the form: the box does not
  // hold the save. A polish with neither a time nor a removal target is a step
  // nobody can run, which is what `expected` says, and whether the pair should
  // be read as "one of the two" rather than as two boxes is the judge's call and
  // not this table's.
  { key: "removedNm", label: "betaFlowFieldRemovedNm", kind: "decimal", need: "expected" },
  // 목표 거칠기 (필수입력 아님), and this one is an outcome measured after the
  // run rather than a dial set before it, so the blank stands on its own.
  { key: "roughnessRaNm", label: "betaFlowFieldRoughnessRaNm", kind: "decimal", need: "optional" },
];

const STAGE_CARDS: Readonly<Partial<Record<StepType, StageCard>>> = {
  cleaning: {
    heading: "betaFlowFieldCleaningStages",
    note: "betaFlowCleaningStagesNote",
    presents: "lines",
    bareMaterials: true,
    stageFields: () => CLEANING_STAGE_FIELDS,
  },
  resist_coating: {
    heading: "betaFlowFieldCoatingStages",
    note: "betaFlowCoatingStagesNote",
    presents: "lines",
    /* The one card whose boxes turn on what the stage is made of. An unresolved
       material draws the full set, which is the non-destructive direction:
       `resistClassOf` reads an unclassified entry as a resist, the live rows
       carry no class, and one of them already carries a thickness.
       `stageFields` above says which cases still arrive unresolved, and both
       surfaces that draw this card now narrow the list the same way. */
    stageFields: (_variant, materials) =>
      isProtectant(materials.resist ?? {}) ? PROTECTANT_STAGE_FIELDS : COATING_STAGE_FIELDS,
  },
  metal_deposition: {
    heading: "betaFlowFieldDepositionStages",
    note: "betaFlowDepositionStagesNote",
    presents: "boxes",
    /* The one card whose boxes turn on the recipe rather than on the stage, and
       the first reader of `variant` there has ever been. 증착 방식별로 파라미터
       필드가 서로 다르게 나타나도록 설정되어 있어야 함. An answer that is
       neither of the two is read as nobody having answered, which covers both
       an unset method and a token no version of this code has ever written. */
    stageFields: (variant) =>
      variant === "ebeam"
        ? EBEAM_STAGE_FIELDS
        : variant === "sputter"
          ? SPUTTER_STAGE_FIELDS
          : METHODLESS_STAGE_FIELDS,
  },
  cmp: {
    heading: "betaFlowFieldPolishStages",
    note: "betaFlowPolishStagesNote",
    presents: "lines",
    /* The one card whose stage names TWO materials and the one whose boxes turn
       on neither argument. A polish asks the same three figures of every
       combination, so this is a constant list and the fourth type reads what
       cleaning reads: nothing. `stageMaterials` carries the whole of what makes
       this card different, and it carries it in the registry rather than here. */
    stageFields: () => POLISH_STAGE_FIELDS,
  },
};

/** The stage card one step type draws, or null for the seven that record no stages. */
export function stageCardOf(stepType: StepType): StageCard | null {
  return STAGE_CARDS[stepType] ?? null;
}

/**
 * The boxes one stage of this step type draws, empty for a type with no stages.
 *
 * Here rather than left to each caller to reach through `stageCardOf`, because
 * the summary walk below and the control both ask it and a step type with no
 * card has to answer the same empty list to both.
 */
export function stageFieldsOf(
  stepType: StepType,
  variant: string | null,
  materials: Readonly<Record<string, CatalogDetails>> = {},
): readonly RecordedField[] {
  return stageCardOf(stepType)?.stageFields(variant, materials) ?? [];
}

/**
 * What one answer inside a parameter reads as.
 *
 * A stage names a material, and naming a listed one means resolving an id to a
 * row in the reader's own language, which is the caller's job and not this
 * module's.
 *
 * SO EVERY CALLER PASSES ONE AND THERE IS NO DEFAULT. There was one, and it
 * answered `?` for a listed answer. The comment over it said two copies of it
 * is how two surfaces come to print a listed answer two different ways, and
 * that is what happened anyway: /steps/etch read `선택비 ? 1.5` off the
 * same row /admin/catalog read `레지스트별 선택비 <resist> 1.5` off, for a
 * year, because one call site omitted the argument and a default that returns a
 * plausible string has no gate. A required parameter is the gate: tsc stops the
 * next page that forgets, which is the whole of why this type has no default
 * beside it.
 */
export type ChoiceNamer = (choice: Choice) => string;

/** A stored value in words: a number in digits with no exponent, which `String` turns to for a very small one. */
export function figureText(value: unknown): string {
  return typeof value === "number" ? plainNumber(value) : String(value);
}

/** A narrowing on the one shape this module reads out of a stored parameter, so nothing here casts. */
function isChoice(value: unknown): value is Choice {
  if (typeof value !== "object" || value === null) return false;
  const held = value as { kind?: unknown };
  return held.kind === "listed" || held.kind === "typed";
}

/**
 * The same named values as `describe`, broken into the lines a page prints them
 * on, with the materials in front of the first.
 *
 * A STAGE SEQUENCE IS WHY THIS IS A LIST AND NOT A STRING. 주인의 말: `그냥
 * 명시적으로 도포 단계는 단계1: , 단계2: 식으로 줄바꿈으로 보여주는게
 * 깔끔할듯.` An operator who has to run somebody else's recipe was reading
 * `도포 단계 프라임 3000 rpm 150 °C 60 s → 레지스트 5000 rpm 300 nm` and the
 * arrow is the only thing saying where one coat ends. Numbered and on their own
 * lines, the boundary is the line break and the stage has a name to say out
 * loud at the tool.
 *
 * `describe` KEEPS THE ARROW AND IS UNCHANGED. /steps/<type> prints one
 * condition per row of a reference table and the rail has nineteen summaries to
 * fit on a screen, so neither can spend a line per stage.
 *
 * Everything that is not a sequence stays joined with the separator this
 * surface already uses, so a step with no stages is the one line it was.
 */
export function describeLines(
  materialNames: readonly string[],
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
  /** What a dose with no layers prints after it, and a photo step that names none prints as its layers. Null prints neither, which is the card's own reading; a reader who cannot see the card has to be told. */
  everyLayer: string | null = null,
): readonly string[] {
  const lines: string[] = [];
  const joined: string[] = [...materialNames];
  const closeLine = (): void => {
    if (joined.length === 0) return;
    lines.push(joined.join(FACT_SEPARATOR));
    joined.length = 0;
  };

  for (const entry of written(stepType, params, t, nameChoice, everyLayer)) {
    const said = entry.detail ?? entry.value;
    if (entry.stages === undefined) {
      joined.push(entry.named ? said : labelled(t(entry.label), said));
      continue;
    }
    closeLine();
    // `unbroken` for the reason `labelled` takes it: a multi-word name of one
    // quantity is one word in every sense but the browser's.
    lines.push(unbroken(t(entry.label)));
    for (const [at, stage] of entry.stages.entries()) {
      lines.push(`${t("betaFlowStageNumber")} ${at + 1}: ${stage}`);
    }
  }
  closeLine();
  return lines;
}

/**
 * A one-line summary of what is filled in, for the rail, where nineteen of
 * these have to fit on one screen. Each figure has its unit and not its name:
 * the row is one line in a 340px rail and the ellipsis would leave a named line
 * nothing but its first figure, and the detail pane beside it is where a number
 * is labelled.
 *
 * IT WAS UNIT-LESS TOO UNTIL D218, on the argument that the unit is in the box's
 * caption a press away. That made `240 · 2 · 60` a line to be decoded against
 * the pane, step by step, which is the reading the rail exists to save.
 *
 * What the units do not settle is two figures of one unit on one line, a chip's
 * 22 mm by 20 mm or a coat's spin and bake seconds. Those are told apart by the
 * order the form asks them in, as before.
 *
 * A YES OR A NO IS LEFT OUT. `아니오 · 아니오` under a coat says two things were
 * refused and not which, and its question is the name this line has no room for.
 * `yesNoAnswers` below is for the row that holds nothing else.
 *
 * An empty string is the honest answer for a step nobody has filled in, and the
 * rail says so in the reader's own language rather than having this invent an
 * English sentence. A named answer is the one entry that contributes words
 * rather than a number, which is why the caller's translator is a parameter:
 * the alternative was pushing the stored value onto the page.
 */
export function summarize(
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
): string {
  return written(stepType, params, t, nameChoice)
    .filter((entry) => entry.yesNo !== true)
    .map((entry) => entry.value)
    .join(FACT_SEPARATOR);
}

/**
 * The yes and no answers `summarize` leaves out, each behind its question, for a
 * rail row that would otherwise say the step holds nothing.
 *
 * GIVE IT THE STORED BAG AND NOT THE DEFAULTED ONE. A coat nobody has touched
 * has 아니오 on two of its questions because the form opens there, and that row
 * is empty; a stored 아니오 is something the step records.
 */
export function yesNoAnswers(
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
): string {
  // No yes or no names a catalog entry, so there is nothing for a namer to do.
  return written(stepType, params, t, () => "")
    .filter((entry) => entry.yesNo === true)
    .map((entry) => labelled(t(entry.label), entry.value))
    .join(FACT_SEPARATOR);
}

/** Whether a pick's answers are yes and no, which say nothing without the question. */
function asksYesNo(picks: readonly FieldPick[]): boolean {
  return picks.every((pick) => pick.value === "yes" || pick.value === "no");
}

/** A label whose last thing is a parenthesised unit, which is how this surface spells one. */
const LABEL_WITH_UNIT = /^(.*?)\s*\(([^()]*)\)$/;

/**
 * A caption read as the two things it holds: the name of the quantity, and the
 * unit its trailing parenthesis spells.
 *
 * ONE READER FOR BOTH SPELLINGS BELOW, so a label is taken apart in one place.
 * `labelled` prints both halves and `figured` prints the unit alone, and the
 * day the surface spells a unit some other way there is one regular expression
 * to move rather than two that have to agree. flow-fields.test.ts sweeps every
 * label that reaches either and holds its bracket against the list of units
 * this surface writes.
 */
function splitUnit(label: string): { readonly name: string; readonly unit: string | null } {
  const split = LABEL_WITH_UNIT.exec(label);
  return split === null ? { name: label, unit: null } : { name: split[1], unit: split[2] };
}

/**
 * One value under its own name, with the unit where a person writes it.
 *
 * A box's caption carries its unit inside its own dictionary entry, which is
 * what keeps the caption and the line from drifting apart, and a line that
 * printed that entry whole therefore read `식각률 (nm/min) 60`: the unit in
 * front of the number it belongs to, and a bracket in the middle of a sentence
 * of eight facts. Nobody writes a measurement that way. So the trailing
 * parenthesis comes back off here and lands after the figure, and `식각률 60
 * nm/min` is what the page says.
 *
 * One function for both labelled lines, the step's and the catalog entry's,
 * because the grammar is the surface's and not either page's. A label with no
 * parenthesis is left exactly as it is, which is every name, every pick and
 * every list heading.
 */
export function labelled(label: string, value: string): string {
  const { name, unit } = splitUnit(label);
  /* ONE BREAK OPPORTUNITY, BETWEEN THE NAME AND THE FIGURE, AND IT IS THE ONLY
     ONE THIS LINE WANTS. A line ending in 식각률 and beginning `60 nm/min`
     reads correctly; the other two breaks in the same string do not.

     D177 measured the figure half, `180` / `°C` and `5` / `mTorr`. Driving
     /steps/etch at 400 before this showed the name half on the same line:
     it broke as `· RF 파워 50 W · ICP` / `파워 600 W ·`, so the page named a
     quantity `ICP` on one line and `파워` on the next. A multi-word name of one
     quantity is one word in every sense but the browser's. */
  const said = unit === null ? value : withUnit(value, unit);
  return `${unbroken(name)} ${said}`;
}

/**
 * The figure with its unit and without its name, for a line that has already
 * said what the figures are, or that has no room to.
 *
 * D158. A stage's figures printed as bare numbers while every figure outside a
 * stage on the same line carried a unit: `세정 단계 아세톤 5 초음파 → DI water
 * 2` beside `식각률 60 nm/min`, with both 5 and 2 in minutes and nothing saying
 * so. A clean's second stage was worse, `4:1 90 10`, where 90 is a temperature
 * and 10 is a time. **In a fab tool a missing unit is not a matter of taste**,
 * which is the same reading F1 took of a condition offered without one.
 *
 * THE UNIT AND NOT THE WHOLE CAPTION, which is the one decision here. A stage
 * card holds up to eight stages and a coat's stage draws six boxes, so
 * `labelled` per figure would print the six captions eight times over and bury
 * the sequence the arrow is there to show.
 *
 * **WHAT THAT COSTS, SAID OUT LOUD.** A second reader checked the claim this
 * comment used to make, that the names are on the card's own boxes directly
 * above. They are not: `describe` is reached from `/steps/<type>` through
 * catalog-details.ts and from the operator's holdings page, and neither of
 * those draws a stage card. So two figures of one quantity inside one stage
 * are still not told apart by this line. A coat's `40 s` is the spin and its
 * `120 s` is the bake, and a polish's `120 nm` is the removal and its `0.4 nm`
 * the roughness. The units are what the line could not do without and this
 * supplies them; naming each figure as well is a separate decision about how
 * long these lines may be, and it is written down rather than taken here.
 *
 * A box whose caption names no unit contributes its figure bare, which is every
 * phrase and every name, and is correct: there is no unit to say.
 */
export function figured(label: string, value: string): string {
  const { unit } = splitUnit(label);
  return unit === null ? value : withUnit(value, unit);
}

/**
 * One stage's figures as the facts a person reads, each under its own name.
 *
 * `이거 수정 페이지에서 보이는 단계는 그냥 줄글로만 써주고 (ex: 세정용액 Piranha
 * (SPM) · 온도 90°C · 시간 15분 · 구성비율 H2SO4 (98%) : H2O2 (30%) = 3 : 1)`. A
 * stage on the edit form was a run of six labelled boxes per stage and eight
 * stages to a card, so the card was most of the pane and a designer checking
 * what a stage says had to read the boxes to find out. The stage reads as a
 * sentence now and the boxes are behind the pen.
 *
 * EVERY NAME AND NOT `sayFigure`'S RULE, which is the one decision here and it
 * is forced by where each line lands. `sayFigure` captions a stage only when
 * two of its figures share a unit, because its line joins up to eight stages
 * with arrows and printing six captions eight times would bury the sequence.
 * This line is one stage on a line of its own with a pen beside it, so there is
 * no sequence to bury and nothing above it naming the figures: the owner's own
 * example captions every figure in it.
 *
 * `labelled` SPELLS EACH ONE, so the unit comes off the caption's trailing
 * parenthesis and lands after the figure exactly as it does on every other line
 * this surface prints. `온도 (°C)` and `90` is `온도 90 °C` here and nowhere
 * else is it anything different.
 *
 * A tick says its own label alone, for `written`'s reason: `초음파 초음파` is
 * the line saying it twice, and an absent or false tick says nothing because
 * absence is the whole of "no".
 *
 * The materials are not here. Naming a listed one means resolving an id to a
 * row in the reader's own language, which is the control's job and the reason
 * `ChoiceNamer` exists; the control puts them in front, which is the order the
 * detail pane puts a whole step in.
 */
export function stageFacts(
  boxes: readonly RenderField[],
  stage: Readonly<Record<string, unknown>>,
  t: (key: DictKey) => string,
): readonly string[] {
  return boxes.flatMap((box) => {
    const held = stage[box.key];
    if (held === undefined || held === null) return [];
    if (box.kind === "flag") return held === true ? [t(box.label)] : [];
    return [labelled(t(box.label), figureText(held))];
  });
}

/** One figure a stage holds, before it is decided how much of its caption goes on the page. */
interface StageFigure {
  readonly box: RenderField;
  /** Null for a tick, whose own label is the figure. */
  readonly said: string | null;
}

/**
 * One of a stage's figures, captioned or bare as the stage it is in decides.
 *
 * D178, AND THE FORK IN IT IS SETTLED BY THE DATA RATHER THAN BY TASTE. The row
 * put it as a choice between naming every figure in a stage and naming none, and
 * both horns are wrong. Naming none is what the ledger measured: a coat's `40 s`
 * is the spin and its `120 s` is the bake, a polish's `120 nm` is the removal and
 * its `0.4 nm` the roughness, and nothing on the line tells either pair apart,
 * because `describe`'s two call sites draw no stage card for the reader to look
 * up. Naming all is the cost `figured` already wrote down: a coat draws six boxes
 * and a card holds eight stages, so the captions would be printed forty-eight
 * times and bury the sequence the arrow exists to show.
 *
 * WHAT A UNIT IS FOR IS TELLING ONE FIGURE FROM ANOTHER, so the rule is the one
 * the ambiguity itself states. A unit carried by one figure in a stage has
 * already identified it and the caption is noise. A unit carried by two
 * identifies neither, and those two get their names. Measured against every
 * stage this surface draws, that fires on exactly the two pairs D178 names and
 * on nothing else: a clean's `90 °C 10 min` are two units and stay bare, a
 * deposition's rates are one figure per stage, and a coat with only its spin
 * filled in is unambiguous and keeps the short line.
 *
 * PER STAGE AND NOT PER STEP, because the ambiguity is. Two stages each holding
 * one `s` are two readings of one quantity in sequence, which is what the arrow
 * between them says; two inside one stage are two quantities with nothing
 * between them.
 *
 * D208 MOVED THE DECISION FROM THE FIGURE TO THE STAGE, WHICH REVERSES HALF OF
 * THE PARAGRAPH ABOVE RATHER THAN RESTATING IT. Per figure, a coat's stage read
 * `스핀 시간 45 s 180 °C 소프트 베이크 시간 90 s`: the two seconds were named
 * because they shared a unit and the temperature stayed bare because nothing
 * shared its own, so a figure with no name sat between two with one and could
 * be read as belonging to either neighbour. A caption is a grammar rather than
 * a property of one figure, and a line that uses two grammars tells a reader
 * nothing about which is in force where. So a stage says every name or none,
 * and which of the two is still decided by whether any unit in it is carried
 * twice. "A unit carried by one figure has already identified it and the
 * caption is noise" is therefore true of a stage and no longer true of a
 * figure.
 *
 * WHAT IT COSTS, COUNTED RATHER THAN WAVED AT, because a reader counted it and
 * the first draft of this paragraph read as though the trigger were rare. It is
 * not: on a coat the trigger is the spin time and the bake time both filled in,
 * which is the ordinary coat. A normally filled coat stage goes from about 44
 * characters to about 110, and a card may hold eight stages, so one line of a
 * fully filled coat goes from about 350 to about 880. That is the cost
 * `figured`'s own comment named when it refused to caption every figure of
 * every stage, and it is now reachable by filling in the bake.
 *
 * THE TRADE IS TAKEN DELIBERATELY. The surface this line serves is a fab tool,
 * where `figured`'s own sentence is that a missing unit is not a matter of
 * taste; a figure whose owner is ambiguous is the same class of defect, and
 * length is not. The line lands in a paragraph on the holdings page and on
 * /steps/<type> and never in an accessible name, so nothing drives it.
 *
 * WHAT IT STILL DOES NOT FIX, which the same reader named: one stage may be
 * fully captioned and the next fully bare on one line, so a `40 s` captioned
 * `Spin time` can sit one arrow away from a bare `40 s`. The arrow is a real
 * boundary and the paragraph above argues it is, so this is the grain the rule
 * is cut at rather than an oversight. It is not nothing.
 */
function sayFigure(
  box: RenderField,
  said: string,
  stage: readonly StageFigure[],
  t: (key: DictKey) => string,
): string {
  const label = t(box.label);
  const { unit } = splitUnit(label);
  if (unit === null) return said;
  const units = stage.flatMap((other) =>
    other.said === null ? [] : [splitUnit(t(other.box.label)).unit],
  );
  const ambiguous = units.some((one, at) => one !== null && units.indexOf(one) !== at);
  return ambiguous ? labelled(label, said) : withUnit(said, unit);
}

/**
 * The same values with the name of each in front of it, for a page with room
 * for both.
 *
 * The rail has nineteen of these to fit on one screen and gets the line above.
 * /steps/<type> has one condition per row on a page whose whole job is
 * explaining the step, and four figures whose names are a section further down
 * the page explain nothing. The units come out of the labels and go after the
 * figures, which `labelled` above says why.
 *
 * A named answer prints the answer and not the parameter, because `증착 방식
 * 리프트오프` is the labelled value and `증착 방식 kind` is not.
 */
export function describe(
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
): string {
  return written(stepType, params, t, nameChoice)
    .map((entry) => {
      const said = entry.detail ?? entry.value;
      return entry.named ? said : labelled(t(entry.label), said);
    })
    .join(FACT_SEPARATOR);
}

/**
 * One parameter as the walk below reads it, in the two forms the two lines
 * print.
 *
 * `detail` IS ABSENT ON EVERY ENTRY THE TWO LINES AGREE ABOUT, and two kinds
 * differ. A figure outside a stage carries its unit in `value` and is bare in
 * `detail`, because `labelled` puts the unit on when the name goes in front. A
 * stage's figures are already joined into one value by the time either line sees
 * them, so `detail` is the join in which `sayFigure` has named the ones that
 * share a unit, which the rail has no room for.
 */
interface Written {
  readonly label: DictKey;
  /** What the rail prints: the figure and its unit with no name, for the reason `summarize` gives. */
  readonly value: string;
  /** What a page that prints names puts behind this one, where it differs. Absent means `value` reads for both. */
  readonly detail?: string;
  /**
   * The stages behind `detail`, one entry each, for the line that numbers them
   * instead of joining them. Absent on every entry that is not a sequence,
   * which is what `describeLines` reads to tell the two apart.
   */
  readonly stages?: readonly string[];
  /** Whether saying the value already names the parameter, so no caption goes in front of it. */
  readonly named: boolean;
  /** Whether the answer is a yes or a no, which a line without names leaves out. */
  readonly yesNo?: boolean;
  /** The same value taken apart, for a kind that holds rows rather than one figure. `paramReadout` is its one reader. */
  readonly rows?: ParamRows;
}

/** A list parameter's rows under the names of their columns, a unit staying in its column's name. */
interface ParamRows {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/** One named value of a step, the unit on the figure and not in the name. */
export interface NamedValue {
  readonly label: string;
  readonly value: string;
}

/** What one step records, as a page that prints tables takes it. */
export interface ParamReadout {
  readonly values: readonly NamedValue[];
  readonly tables: readonly (ParamRows & { readonly label: string })[];
}

/** One figure under its own name: `두께 (nm)` and `350` as `두께` and `350 nm`. */
export function namedValue(label: string, value: string): NamedValue {
  return { label: splitUnit(label).name, value: figured(label, value) };
}

/**
 * A step's parameters as named values and tables, for the printed flow.
 *
 * THE SAME WALK AS THE LINES THE SCREEN PRINTS, so what a step is said to hold
 * cannot differ between the two. What differs is that nothing is joined: a page
 * has room to give each coat stage a row and each figure a column, and a line
 * taken apart again afterwards would be a second reading of this file.
 */
export function paramReadout(
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
): ParamReadout {
  const entries = written(stepType, params, t, nameChoice);
  return {
    values: entries
      .filter((entry) => entry.rows === undefined)
      .map((entry) => ({ label: splitUnit(t(entry.label)).name, value: entry.value })),
    tables: entries.flatMap((entry) =>
      entry.rows === undefined ? [] : [{ label: t(entry.label), ...entry.rows }],
    ),
  };
}

/** Each dose and the layers it writes, a group that names none writing every layer. */
function exposureRows(groups: readonly unknown[], t: (key: DictKey) => string): ParamRows {
  return {
    columns: [t("betaFlowFieldDoseUcCm2"), t("betaFlowExposureLayersLabel")],
    rows: groups.map((group) => {
      const { doseUcCm2, layers } = (group ?? {}) as { doseUcCm2?: unknown; layers?: unknown };
      return [
        doseUcCm2 === undefined || doseUcCm2 === null ? "?" : figureText(doseUcCm2),
        Array.isArray(layers) && layers.length > 0
          ? layers.map(gdsLayerText).join(" + ")
          : t("betaLoadingLayersAll"),
      ];
    }),
  };
}

function alignMarkRows(params: Record<string, unknown>, t: (key: DictKey) => string): ParamRows {
  const alignment = alignmentOf(params);
  return {
    columns: [t("betaPdfMark"), "X (µm)", "Y (µm)"],
    rows:
      alignment.kind === "plain"
        ? []
        : MARKER_LETTERS.flatMap((letter) => {
            const at = alignment.marks[letter];
            return at === undefined ? [] : [[letter, figureText(at.xUm), figureText(at.yUm)]];
          }),
  };
}

/** One row a stage, numbered from 1 as its card numbers it. */
function stageRows(
  stepType: StepType,
  stages: readonly unknown[],
  boxes: readonly RecordedField[],
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
): ParamRows {
  const materials = stageMaterialsOf(stepType);
  return {
    columns: [
      t("betaFlowStageNumber"),
      ...materials.map((catalogKey) => t(catalogLabelFor(stepType, catalogKey))),
      ...boxes.map((box) => t(box.label)),
    ],
    rows: stages.map((stage, at) => {
      const held = (stage ?? {}) as Readonly<Record<string, unknown>>;
      return [
        String(at + 1),
        ...materials.map((catalogKey) => {
          const choice = held[catalogKey];
          return isChoice(choice) ? nameChoice(choice) : "?";
        }),
        ...boxes.map((box) => {
          const figure = held[box.key];
          if (figure === undefined || figure === null) return "";
          if (box.kind === "flag") return figure === true ? t(box.label) : "";
          return figureText(figure);
        }),
      ];
    }),
  };
}

/** The exposure groups as one line, with the caller saying how a dose is written. The rail and the described line print the same one. */
function exposureLine(
  groups: readonly unknown[],
  sayDose: (dose: string) => string,
  everyLayer: string | null,
): string {
  return groups
    .map((group) => {
      const { doseUcCm2, layers } = (group ?? {}) as { doseUcCm2?: unknown; layers?: unknown };
      // `?` for a group whose dose nobody has typed, which the card draws and
      // the save refuses, and which has no unit to carry either way.
      const dose = doseUcCm2 === undefined || doseUcCm2 === null ? "?" : sayDose(figureText(doseUcCm2));
      if (!Array.isArray(layers) || layers.length === 0) {
        return everyLayer === null ? dose : unbroken(`${dose} ${everyLayer}`);
      }
      /* `unbroken` ON THE WHOLE GROUP, AND IT IS WHAT JOINING ON
         `FACT_SEPARATOR` ABOVE COSTS IF IT IS LEFT OFF. A dose and the layers
         it writes are one group, which is what this function's own docblock
         and ExposureLayersField.tsx both say. While the groups were joined by
         a plain `" · "` the browser had a break in front of every mark and
         preferred it, so the space inside a group was never taken; with that
         break closed the group is where it breaks instead. Measured on
         /slots/holdings/1 across 110 widths from 320 to 1440 in both
         themes: nothing broke before, and `9000 µC/cm² 1/0 + 2/0` broke after,
         which reads as a dose with no layers beside layers with no dose.
         fact-run.ts' `WHAT IT COSTS IS A WORSE BREAK` paragraph names exactly
         this trade. */
      return unbroken(`${dose} ${layers.map(gdsLayerText).join(" + ")}`);
    })
    .join(FACT_SEPARATOR);
}

/**
 * An aligned exposure's marks as one line, each centre under its letter in the
 * machine's letter order, or null for a step that is plain or holds no whole
 * mark. A plain step's marks are not its marks, which is `alignmentOf`'s
 * reading, so a row somebody stored by hand does not put them on the line.
 *
 * x THEN y WITH NO COMMA BETWEEN THEM, for `exposureLine`'s reason: this line
 * lands in a rail row's accessible name and every drive verb splits on commas.
 * One mark is `unbroken` so a letter never ends a line without its centre.
 */
function alignMarksLine(params: Record<string, unknown>): string | null {
  const alignment = alignmentOf(params);
  if (alignment.kind === "plain") return null;
  const marks = MARKER_LETTERS.flatMap((letter) => {
    const at = alignment.marks[letter];
    return at === undefined ? [] : [`${letter} ${figureText(at.xUm)} ${figureText(at.yUm)}`];
  });
  if (marks.length === 0) return null;
  return marks.map((mark) => unbroken(withUnit(mark, "µm"))).join(FACT_SEPARATOR);
}

/**
 * A custom step's parameters as one line, each figure under the name its
 * designer gave it.
 *
 * `FACT_SEPARATOR` BETWEEN THEM AND NOT AN ARROW OR A PLUS, because they are
 * separate facts about one step rather than a sequence or a sum. A separator is
 * correct here and nowhere else on this surface: every other list kind is one
 * parameter's worth of value and has to stay distinguishable inside it, while
 * these entries ARE parameters and carry their own names, so there is nothing
 * for an inner separator to keep apart.
 *
 * AND IT IS NOW LITERALLY THE SAME SEPARATOR THE LINE THIS LANDS IN USES, which
 * this paragraph claimed while the code spelled a plain `" · "` that only read
 * like one. `describe` joins its own entries with the constant, so a line made
 * of both broke after the mark between two parameters and in front of the mark
 * inside one.
 *
 * NO COMMA ANYWHERE IN IT, which cost a round to find on two other cards. This
 * line lands in a rail row's accessible name and every `drive` verb that takes a
 * run of controls splits them on commas, so a row named with one is a row nothing
 * in the harness can click.
 *
 * `withUnit` SPELLS THE FIGURE AND ITS UNIT, so the prefix and the symbol sit
 * against the number and the browser may not break between them, which is what
 * every other figure on this surface already gets. A parameter with no figure
 * prints its name alone, which is the honest reading of one the designer has
 * named and not yet measured, and a figure with no unit prints bare, which is the
 * dimensionless case.
 */
function quantityLine(quantities: readonly unknown[]): string {
  return quantities
    .map((entry) => {
      const { name, value, unit, prefix } = (entry ?? {}) as {
        name?: unknown;
        value?: unknown;
        unit?: unknown;
        prefix?: unknown;
      };
      const called = typeof name === "string" ? name.trim() : "";
      if (called === "") return "";
      if (value === undefined || value === null) return unbroken(called);
      const written =
        typeof unit === "string" && unit.trim() !== ""
          ? withUnit(figureText(value), `${typeof prefix === "string" ? prefix : ""}${unit.trim()}`)
          : figureText(value);
      return `${unbroken(called)} ${written}`;
    })
    .filter((said) => said !== "")
    .join(FACT_SEPARATOR);
}

/** One layer as both halves of its identity, which is what a layer is, read off a row that bounds nothing. */
function gdsLayerText(entry: unknown): string {
  const { layer, datatype } = (entry ?? {}) as { layer?: unknown; datatype?: unknown };
  return `${String(layer ?? "?")}/${String(datatype ?? "?")}`;
}

/**
 * Every parameter somebody has filled in, as what it says and whether saying it
 * already names itself.
 *
 * One walk shared by both forms above, so the rail's line and the reference
 * page's line cannot disagree about which parameters a step has written down or
 * what a spin stage reads as. The two differ only in whether each entry's name
 * is printed, and, for the one entry that holds figures of its own, in whether
 * two that share a unit are named.
 */
function written(
  stepType: StepType,
  params: Record<string, unknown>,
  t: (key: DictKey) => string,
  nameChoice: ChoiceNamer,
  everyLayer: string | null = null,
): readonly Written[] {
  const parts: Written[] = [];
  for (const field of fieldsOf(stepType)) {
    const value = params[field.key];
    if (field.kind === "exposureLayers" && everyLayer !== null && (!Array.isArray(value) || value.length === 0)) {
      parts.push({ label: field.label, value: everyLayer, named: false });
      continue;
    }
    if (value === undefined || value === null) continue;
    if (field.kind === "exposureGroups") {
      if (!Array.isArray(value) || value.length === 0) continue;
      parts.push({
        label: field.label,
        /* One group as its dose and then the layers that dose writes, and a
           group that names no layer as the dose alone, which is the card's own
           reading of an absent list. Groups are separated with
           `FACT_SEPARATOR` because they are separate facts about the step, and
           layers inside one with ` + ` because they are added together into one
           charge. The group separator is this surface's own and no longer a
           literal of this file's: fact-run.ts argues the character and the
           break, and the described line this lands in is joined with the same
           constant.

           NO COMMA, WHICH COST A ROUND TO FIND ON THE CARD THIS REPLACES. This
           line lands in a rail row's accessible name, and every `drive` verb
           that takes a run of controls to press separates them with commas, so
           a row named `… · 240 1/0, 2/0` is a row nothing in the harness can
           click.

           THE DOSE TAKES ITS UNIT IN BOTH LINES, which is D158 reaching
           a list kind the row did not name. Found by opening the operator's
           holdings page, where `노광 도즈 240 1/0` sat two lines under a clean
           that now says `70 °C`, and µC/cm² is already declared on the dose
           box's own caption. The group's label carries no parenthesis, so
           nothing here says the unit twice. The layer is not a quantity and
           takes none. */
        value: exposureLine(value, (dose) => figured(t("betaFlowFieldDoseUcCm2"), dose), everyLayer),
        named: false,
        rows: exposureRows(value, t),
      });
      continue;
    }
    if (field.kind === "exposureLayers") {
      if (!Array.isArray(value) || value.length === 0) continue;
      parts.push({
        label: field.label,
        // The layer and the datatype, because a layer is both, and no dose,
        // because an entry has none. Every layer here runs at the step's one
        // dose, which this same line already prints next door.
        value: value
          .map(gdsLayerText)
          // `+` AND NOT A COMMA, WHICH COST A ROUND TO FIND. This line lands in
          // a rail row's accessible name, and every `drive` verb that takes a
          // run of controls to press separates them with commas, so a row named
          // `… · 1/0, 2/0 450` is a row nothing in the harness can click:
          // measured, the press waited out its 30 s on `… · 1/0`. The sibling
          // lists join with an arrow, which says bottom-to-top for a metal
          // stack and stage-after-stage for a coat; exposed layers have no order
          // to claim, so they are added together rather than sequenced.
          .join(" + "),
        named: false,
      });
      continue;
    }
    if (field.kind === "recipeStages") {
      if (!Array.isArray(value) || value.length === 0) continue;
      const materials = stageMaterialsOf(stepType);
      /* THE VARIANT COMES OUT OF THE SAME BAG AND THE MATERIALS CANNOT, and the
         difference is where each fact lives. The deposition method is a key of
         this very parameter object, because the pick copies it onto the step, so
         this walk can read it and the line prints the figures that method's own
         boxes draw. A resist's class is a column in step_catalog_options, and
         this walk is given a parameter bag and a translator, so nothing is read
         for it: the card answers for an unresolved stage by drawing every box,
         and the line therefore prints every figure the row holds. A protectant
         stage carrying a thickness nobody can type any more is still a figure
         somebody wrote down, and the summary's job is to say what the step
         records rather than what the form would accept. */
      const boxes = stageFieldsOf(stepType, stageVariantOf(stepType, params));
      /* An arrow between stages, which is what a sequence takes here: a coat's
         stages and a metal stack already read that way and a clean is a
         piranha then a rinse then an SC-1. No comma anywhere in it, because
         this line lands in a rail row's accessible name and every drive verb
         splits a run of controls on commas.

         WRITTEN TWICE OVER THE SAME WALK, once with `sayFigure`'s names and once
         without. The two lines differ inside the value here rather than around
         it: a stage's figures are joined into one string before either line sees
         it, so a unit or a name added afterwards would have nowhere to land. Both
         carry the units D158 measured missing. Only the page with room names two
         figures that share one, for the reason `summarize` gives. */
      const stageList = (withNames: boolean): readonly string[] =>
        value
          .map((stage) => {
            const held = (stage ?? {}) as Readonly<Record<string, unknown>>;
            const named = materials.map((catalogKey) => {
              const choice = held[catalogKey];
              return isChoice(choice) ? nameChoice(choice) : "?";
            });
            const written = boxes.flatMap((box): StageFigure[] => {
              const figure = held[box.key];
              if (figure === undefined || figure === null) return [];
              // A tick says itself or says nothing. A stored `false` is the
              // same answer as an absent key, which is why the control writes
              // absence, and printing 초음파 for it would be the line claiming
              // the opposite of what the step records. It carries no unit in
              // either form, because its own label IS the figure.
              if (box.kind === "flag") return figure === true ? [{ box, said: null }] : [];
              return [{ box, said: figureText(figure) }];
            });
            const figures = written.map(({ box, said }) =>
              said === null
                ? t(box.label)
                : withNames
                  ? sayFigure(box, said, written, t)
                  : figured(t(box.label), said),
            );
            return [...named, ...figures].join(" ");
          });
      /* THE SEQUENCE AS A LIST AND NOT ONLY AS A JOINED STRING, because the two
         readers of it want it two ways. One line with arrows is what a rail row
         and /steps/<type> take, and `describeLines` prints the same stages
         numbered on lines of their own. The split is here, where the stages
         exist, so neither form is got by taking the other one apart. */
      const stages = stageList(true);
      parts.push({
        label: field.label,
        value: stageList(false).join(" → "),
        detail: stages.join(" → "),
        stages,
        named: false,
        rows: stageRows(stepType, value, boxes, t, nameChoice),
      });
      continue;
    }
    if (field.kind === "quantities") {
      if (!Array.isArray(value)) continue;
      const said = quantityLine(value);
      if (said === "") continue;
      /**
       * `named: true`, which is the arm a `flag` already has and for its reason:
       * saying the value already names the parameter. Every figure here carries
       * the name its designer gave it, so a 파라미터 caption in front of the run
       * would be the line naming a name.
       *
       * ONE STRING FOR BOTH LINES, SO THE RAIL KEEPS THE NAMES, and that is a
       * departure from `summarize`'s own rule rather than an oversight of it.
       * Every other name on this surface is a field's caption, so a reader who
       * needs one looks at the box. These names are the designer's own and live
       * in the value, and a quantity may have no unit at all, so `반복 횟수 3`
       * without its name would be a bare 3 with nothing saying what it counts.
       */
      parts.push({ label: field.label, value: said, named: true });
      continue;
    }
    if (field.kind === "alignMarks") {
      const said = alignMarksLine(params);
      if (said === null) continue;
      parts.push({ label: field.label, value: said, named: false, rows: alignMarkRows(params, t) });
      continue;
    }
    if (field.kind === "pick") {
      const chosen = field.picks.find((pick) => pick.value === value);
      if (chosen !== undefined) {
        parts.push({
          label: field.label,
          value: chosen.longForm === undefined ? t(chosen.label) : `${t(chosen.label)} (${chosen.longForm})`,
          named: false,
          yesNo: asksYesNo(field.picks),
        });
      }
      continue;
    }
    if (field.kind === "choice") {
      if (!isChoice(value)) continue;
      /* 식각 대상 막 is a material by its name, which is how it is stored even when
         it was picked off the list, so the namer's 목록에 없음 would be false on
         it. An older step's catalog id still goes to the namer. */
      const said = field.key === TARGET_FILM_KEY && value.kind === "typed" ? value.text : nameChoice(value);
      parts.push({ label: field.label, value: said, named: false });
      continue;
    }
    if (field.kind === "flag") {
      // Its own label is the whole entry, which is why it is the one kind
      // `describe` does not put a name in front of: `초음파 초음파` would be
      // the page saying it twice.
      if (value === true) parts.push({ label: field.label, value: t(field.label), named: true });
      continue;
    }
    const said = figureText(value);
    parts.push({ label: field.label, value: figured(t(field.label), said), detail: said, named: false });
  }
  return parts;
}

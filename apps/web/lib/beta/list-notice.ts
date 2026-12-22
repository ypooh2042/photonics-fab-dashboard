import type { DictKey } from "@/lib/i18n";
import { typedChoice } from "./choice";
import type { ResistSelectivity, SelectivityProblem } from "./catalog-details";
import type { CustomQuantity, QuantityProblem } from "./step-registry";

/**
 * What a list control says about its own half-finished state, and how loudly.
 *
 * D217 IS THE MEASUREMENT AND D304 IS THE SPREAD. Measured on chip 1's 기타
 * 공정 at 1440: pressing 파라미터 추가 posted nothing, the standing line read
 * 저장 보류 · 값을 고치면 저장됩니다, and the notice under the card painted the
 * danger ink. The designer was told they had done something wrong by the one
 * gesture that cannot be wrong, because the + is the only thing that makes a
 * nameless row. `CustomQuantitiesField` got a grade pair for that; the other
 * four list controls on this surface kept painting every problem red, so the
 * fix lived in one file and the defect lived in five.
 *
 * THE RULE, AND IT IS DECIDABLE RATHER THAN A TASTE: a state the Add button
 * alone can create is a warning, and a state only a keystroke can create is the
 * refusal colour. An empty row is a box waiting for the next keystroke, which
 * is the grade design-system.css reserves `notice-warn` for and argues against
 * spending the refusal colour on. Two rows answering to one name, or two doses
 * claiming one layer, is reachable only by typing: both rows look finished,
 * which of them to change is a decision only the reader can make, and that is
 * the one state on these cards worth the loudest ink.
 *
 * SO `ADDED_BY_PLUS` SITS IN THIS FILE AND NOT IN THE FIVE COMPONENTS. The rule
 * above is a claim about what the + makes, and a grade chosen without looking at
 * that is a guess. Each control's `onPress` appends the entry named here, and
 * `list-notice.test.ts` runs each predicate over that one entry: anything that
 * fires on a list the + alone built has to carry `notice-warn` or the gate
 * fails. A sixth list control gets its grade decided by the same test the day it
 * is added rather than by whoever last copied a className.
 *
 * NONE OF THESE IS A REFUSAL FROM THE SERVER, and that is the line this type
 * draws. A `failure.key` notice is an answer to a request that went out and came
 * back no, and it is red whatever it says. `CatalogSection`'s two `problemKeys`
 * notices are the same shape one step earlier: they exist only because the
 * manager pressed 저장 and the submit handler stopped, so they too are answers
 * to a gesture that asked for a verdict. The notices here are drawn from the
 * form's own state with nobody having asked anything.
 */
export type NoticeGrade = "notice-warn" | "notice-error";

export interface ListNotice {
  readonly says: DictKey;
  readonly grade: NoticeGrade;
}

/**
 * The entry each list control's + appends, which is what makes the rule above
 * checkable.
 *
 * One member per control rather than a shape they share, because they do not
 * share one: a stage and a dose group are untyped bags whose boxes the step type
 * decides, a gas is a name and a figure, and a selectivity's left half is a
 * `Choice` because its box is the shared `ChoiceField`. What they have in common
 * is only that pressing + makes one of them, which is the whole of what the gate
 * needs.
 */
export const ADDED_BY_PLUS = {
  /** `CustomQuantitiesField`. The empty string and not an absent key, so the form and the stored reader have one spelling of "nobody has typed this". */
  quantity: { name: "" } satisfies CustomQuantity,
  /** `ResistSelectivitiesField`. 기타 open with nothing typed, which is the one state `ChoiceField` reads as "the free box is open". */
  selectivity: { resist: typedChoice("") } satisfies ResistSelectivity,
  /** `GasFlowsField`. */
  gas: { gas: "" },
  /** `RecipeStagesField`. An empty bag: a fresh stage names no material by construction. */
  stage: {} as Readonly<Record<string, unknown>>,
  /** `ExposuresField`, for the step whose recipe seeds no dose. With a recipe in play the + copies its dose and this problem never opens. */
  exposure: {} as Readonly<Record<string, unknown>>,
} as const;

/** `CustomQuantitiesField`'s two problems. D217 measured these and this is where that pair moved to. */
export const QUANTITY_NOTICES: Readonly<Record<QuantityProblem, ListNotice>> = {
  unnamed: { says: "betaFlowQuantityUnnamed", grade: "notice-warn" },
  repeated: { says: "betaFlowQuantityRepeated", grade: "notice-error" },
};

/** `ResistSelectivitiesField`'s two, which are the same two one catalog over. */
export const SELECTIVITY_NOTICES: Readonly<
  Record<SelectivityProblem, ListNotice>
> = {
  unnamed: { says: "betaCatalogSelectivityUnnamed", grade: "notice-warn" },
  repeated: { says: "betaCatalogSelectivityRepeated", grade: "notice-error" },
};

/** `GasFlowsField`'s one. A gas row with no name is exactly what `onPress` appends. */
export const GAS_NOTICE: ListNotice = {
  says: "betaCatalogGasUnnamed",
  grade: "notice-warn",
};

/**
 * `RecipeStagesField`'s one.
 *
 * Half of this control's version of D217 was already answered by narrowing the
 * question rather than the hue: the card asks `stages` and not `held`, so the
 * floor's own empty stage draws nothing. Pressing + writes a second empty stage
 * through `onChange`, which the stored list does carry, so the notice opens on
 * the + after all and the grade is the other half.
 */
export const STAGE_NOTICE: ListNotice = {
  says: "betaRecipeStageIncomplete",
  grade: "notice-warn",
};

/**
 * `ExposuresField`'s one, a dose nobody has typed yet. Its predicate stays in
 * the component, so the gate asserts this against it by importing the
 * component's own reader.
 */
export const EXPOSURE_NOTICE: ListNotice = {
  says: "betaFlowExposureDoseRequired",
  grade: "notice-warn",
};

import { z } from "zod";
import { COMMISSION_BODY } from "./commissions";
import type { StepType } from "./step-registry";

/**
 * The flow the lab recommends, as a table.
 *
 * `이 규칙은 분기 조건이 아니라 데이터로 두는 편이 낫다.` The owner wrote the
 * standard flow out as a run of arrows and then two sentences saying what gets
 * added when a chip needs several exposures or a heater line. Written as code
 * those two sentences are an if and a loop around an array literal, and the
 * flow itself stops being readable anywhere. Written as the table below they
 * are one column, and the eleven steps of the standard flow are the other.
 *
 * SO RECOMMENDED_FLOW IS THE WHOLE SPECIFICATION AND EVERYTHING ELSE HERE IS
 * ARITHMETIC OVER IT. A reader who wants to know what a designer will get reads
 * five rows. recommended-flow.test.ts holds those rows against the owner's own
 * list position by position, so a step that drifts out of order fails there
 * rather than on somebody's screen.
 *
 * Pure, with no database import, for the reason commissions.ts gives. The rail
 * is a client component and it offers this.
 *
 * A step type and never a name. The table says `cleaning`, the registry says
 * what that is called in each language, and nothing here writes a label. A
 * generator naming a step type the registry does not have would produce a flow
 * the editor cannot draw, which is why the test walks every row of this table
 * through STEP_REGISTRY.
 */

/**
 * How many times one segment appears.
 *
 * Three values, which is every rule the owner's two sentences contain. A fourth
 * question later is a value here and a row in TIMES, not another branch in the
 * generator.
 */
type SegmentRepeat =
  /** Always once. The chip prep, the films, the dicing. */
  | "once"
  /** Once per electron-beam patterning the designer asked for. */
  | "perPatterning"
  /** Once when the chip needs metal on it, and not at all otherwise. */
  | "whenMetal";

interface RecipeSegment {
  readonly repeat: SegmentRepeat;
  readonly steps: readonly StepType[];
  /**
   * True on the one segment whose leading COMMISSION_BODY is one commission
   * rather than three loose steps, on a chip that commissions its exposure.
   *
   * A flag on the segment rather than a scan for the three types in the
   * generated list. A scan would read a coat followed by a photolithography as
   * the start of a body on the day somebody reorders the metal segment, and it
   * would read it silently. The test asserts that every segment carrying this
   * really does start with COMMISSION_BODY, so the flag cannot drift off the
   * three steps it names.
   */
  readonly body?: true;
}

/**
 * 기본 flow는 칩 준비 -> 표면 세정 -> 레지스트 도포 -> 전자빔리소그래피 -> 식각
 * -> 표면 세정 -> 화학기상증착 -> 표면세정 -> 화학기상증착 -> 칩 다이싱 ->
 * 표면세정.
 *
 * Read down the `steps` arrays with every repeat at one and that is the sentence
 * above, eleven steps long. The two expansions are then the two rows that do not
 * say `once`.
 *
 * WHERE EACH EXPANSION LANDS IS THE ROW'S POSITION IN THIS LIST AND NOTHING
 * ELSE. `멀티패터닝이 있으면 식각 -> 표면 세정 다음에` is the patterning segment
 * repeating in place, because the cycle it names ends with that cleaning.
 * `금속 증착이 있으면 마지막 화학기상증착 이후에` is the metal segment sitting
 * directly after the one that ends with the second film. Neither is an index
 * computed at run time, so neither can be off by one.
 */
export const RECOMMENDED_FLOW: readonly RecipeSegment[] = [
  { repeat: "once", steps: ["chip_prep", "cleaning"] },
  { repeat: "perPatterning", steps: ["resist_coating", "ebeam_litho", "etch", "cleaning"], body: true },
  { repeat: "once", steps: ["cvd", "cleaning", "cvd"] },
  { repeat: "whenMetal", steps: ["cleaning", "resist_coating", "photolitho", "metal_deposition", "cleaning"] },
  { repeat: "once", steps: ["dicing", "cleaning"] },
];

/**
 * The most exposures a generated flow may name.
 *
 * A bound to catch a mistyped answer rather than a recipe the lab is held to,
 * which is what every bound in step-registry.ts is for. Eight exposures is
 * forty-four steps, well under MAX_FLOW_STEPS, and a designer who really needs a
 * ninth adds it through the add tray like any other step.
 */
export const MAX_PATTERNINGS = 8;

/** What the generator asks the designer, and the whole of it. */
export interface RecipeAnswers {
  /**
   * How many electron-beam patternings the chip needs, counting the one the
   * standard flow already has.
   *
   * `이빔 패터닝 횟수를 묻는다. 식각 깊이가 다른 레이어가 있어 여러 번 노광이
   * 필요한 경우다.` One is the standard flow and no multipatterning. Two is one
   * extra cycle. The question is the total rather than the extra, because the
   * total is the thing a designer knows about their own chip. They know they
   * have two etch depths, not that they have one more than the default.
   */
  readonly patternings: number;
  /** `금속 증착 여부를 묻는다. 히터 라인 증착이나 전극배선이 필요한 경우다.` */
  readonly metal: boolean;
}

export const recipeAnswersSchema = z.object({
  patternings: z.number().int().min(1).max(MAX_PATTERNINGS),
  metal: z.boolean(),
});

const TIMES: Readonly<Record<SegmentRepeat, (answers: RecipeAnswers) => number>> = {
  once: () => 1,
  perPatterning: (answers) => answers.patternings,
  whenMetal: (answers) => (answers.metal ? 1 : 0),
};

/**
 * One write a generated flow asks for. A standalone step of a named type, or a
 * commission, which is three rows under one commissions row.
 *
 * The generator answers in writes rather than in step types because the two
 * writes are two different statements in the database and a caller that got a
 * flat list of eleven types would have to work out which three of them are one
 * body. flows.ts then has a two-case loop and no recipe knowledge of its own.
 */
type RecipeWrite =
  | { readonly kind: "step"; readonly stepType: StepType }
  | { readonly kind: "commission" };

/**
 * The recommended flow as writes, for a chip that does or does not commission
 * its electron-beam work.
 *
 * `commissionable` is the chip's own answer, through isCommissionable. On a
 * commissioned chip each patterning cycle's coat, exposure and etch is one
 * commission, which is the same rule unit 42 puts on the add tray. An exposure
 * on a commissioned chip brings a coat and an etch with it. Generating three
 * loose steps there instead would hand the designer a body the facility cannot
 * be asked to run and an exposure with nowhere to be booked.
 */
export function recommendedWrites(
  answers: RecipeAnswers,
  commissionable: boolean,
): readonly RecipeWrite[] {
  return RECOMMENDED_FLOW.flatMap((segment) =>
    repeated(TIMES[segment.repeat](answers), writesOf(segment, commissionable)),
  );
}

function writesOf(segment: RecipeSegment, commissionable: boolean): readonly RecipeWrite[] {
  const asBody = segment.body === true && commissionable;
  const loose = segment.steps.slice(asBody ? COMMISSION_BODY.length : 0);
  return [
    ...(asBody ? [{ kind: "commission" } as const] : []),
    ...loose.map((stepType) => ({ kind: "step", stepType }) as const),
  ];
}

/**
 * The flow as step types in order, which is what the owner's list is and what a
 * reader counts.
 *
 * Derived from the writes rather than computed beside them, so the two can
 * never disagree about what the table says. The `true` is deliberate, because expanding
 * a commission back into its three members exercises the grouping, so this
 * function is wrong the moment the body flag points at steps that are not the
 * body.
 */
export function recommendedFlow(answers: RecipeAnswers): readonly StepType[] {
  return recommendedWrites(answers, true).flatMap((write) =>
    write.kind === "step" ? [write.stepType] : COMMISSION_BODY,
  );
}

function repeated<T>(times: number, items: readonly T[]): readonly T[] {
  return Array.from({ length: times }, () => items).flat();
}

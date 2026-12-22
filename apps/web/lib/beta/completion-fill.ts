import type { MachineView } from "./equipment-pick";
import {
  resistThicknessBag,
  rowThicknesses,
  resistThicknessesIn,
  thicknessesFrom,
  type CoatRow,
  type MeasuredBox,
} from "./measured-fields";
import type { StepType } from "./step-registry";

/**
 * What the closing popup's second question asks of each step, what is typed into
 * it, and the fill that travels with the stamp.
 *
 * `측정한 실측값이 있으면 입력해달라고 하는거야. 거기서 스텝별 미입력 실측값이 쫙
 * 뜨고 거기서 입력할거 입력한다음 최종 확인 누르면 완료처리되는거지.` A step's 장비
 * is asked here too, because a machine's 사용 이력 is read off finished flows and
 * a step with no machine reaches none of them.
 *
 * Nothing here is an answer anybody owes: a box left empty closes the flow all
 * the same. completion-review.ts builds the questions; this half is what the
 * browser needs once it has them.
 */

/** The number, process and recipe that tell one step of a flow from another of its kind. */
export interface CompletionStep {
  readonly stepId: number;
  readonly position: number;
  readonly stepType: StepType;
  /** What the step picked by name, in the reader's language: its recipe, its film. */
  readonly names: readonly string[];
}

export interface MachineAsk {
  /** Every machine of the step's group, which the select offers after 선택 안 함. */
  readonly machines: readonly MachineView[];
  /** The one machine the step's choices fit, or null where none or several do. */
  readonly prefill: number | null;
}

/** The 실측 boxes a step still has empty, with what it already holds. */
export type MeasureAsk = {
  readonly stored: Readonly<Record<string, unknown>>;
  /** Whether the 측정 장비 is asked for, which it is not where the step names one. */
  readonly asksInstrument: boolean;
} & (
  | {
      readonly kind: "figures";
      readonly boxes: readonly { readonly box: MeasuredBox; readonly planned: unknown }[];
    }
  | {
      readonly kind: "coats";
      /** Every coat stage of the plan, because a stored point is matched against all of them. */
      readonly rows: readonly CoatRow[];
      /** The rows with no thickness yet, protectants left out, by their place in `rows`. */
      readonly open: readonly { readonly at: number; readonly resist: string }[];
    }
);

export interface FillAsk extends CompletionStep {
  readonly machine: MachineAsk | null;
  readonly measure: MeasureAsk | null;
}

/** One step's answers as typed. `typed` is keyed by a box's own key, or by a coat row's place. */
export interface FillDraft {
  readonly equipmentId: number | null;
  readonly measuredEquipmentId: number | null;
  readonly typed: Readonly<Record<string, number>>;
}

/** What the popup adds to one step, as `set_chip_completion` carries it. */
export interface CompletionFill {
  readonly stepId: number;
  readonly equipmentId?: number;
  /** The step's whole measurement, what it already held included, as `set_step` sends it. */
  readonly actualParams?: Readonly<Record<string, unknown>>;
  readonly measuredEquipmentId?: number;
}

/** A step nobody has answered yet: its 장비 at the prefill and every box empty. */
export function blankDraft(ask: FillAsk): FillDraft {
  return { equipmentId: ask.machine?.prefill ?? null, measuredEquipmentId: null, typed: {} };
}

/** Each coat row's thickness, the stored one or the one just typed. */
export function coatFigures(
  measure: Extract<MeasureAsk, { kind: "coats" }>,
  typed: FillDraft["typed"],
): readonly (number | undefined)[] {
  return rowThicknesses(measure.rows, resistThicknessesIn(measure.stored)).map(
    (stored, at) => stored ?? typed[at],
  );
}

/** The step's measurement once what was typed joins what it held. */
export function measurementTyped(
  measure: MeasureAsk,
  typed: FillDraft["typed"],
): Readonly<Record<string, unknown>> {
  return measure.kind === "figures"
    ? { ...measure.stored, ...typed }
    : resistThicknessBag(thicknessesFrom(measure.rows, coatFigures(measure, typed)));
}

/** One fill per step somebody answered something on. A step left alone is left out. */
export function fillsToSend(
  asks: readonly FillAsk[],
  drafts: Readonly<Record<number, FillDraft>>,
): readonly CompletionFill[] {
  return asks.flatMap((ask) => {
    const draft = drafts[ask.stepId] ?? blankDraft(ask);
    const { equipmentId, measuredEquipmentId, typed } = draft;
    const measured = ask.measure !== null && Object.keys(typed).length > 0;
    if (equipmentId === null && measuredEquipmentId === null && !measured) return [];
    return [
      {
        stepId: ask.stepId,
        ...(equipmentId === null ? {} : { equipmentId }),
        ...(measured && ask.measure !== null ? { actualParams: measurementTyped(ask.measure, typed) } : {}),
        ...(measuredEquipmentId === null ? {} : { measuredEquipmentId }),
      },
    ];
  });
}

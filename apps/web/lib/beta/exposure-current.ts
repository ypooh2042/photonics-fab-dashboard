import type { DictKey } from "@/lib/i18n";
import { BEAM_CURRENT_KEY } from "./commissions";
import type { StepType } from "./step-registry";

/**
 * The beam current an exposure runs at, for every page that prints a stored
 * step rather than editing it.
 *
 * `의뢰 공정인 경우엔 어차피 슬롯에 의해 결정되고 수정이 불가능하니까, 슬롯
 * 기준으로 생각하면 문제가 없어. 근데 내가 직접공정을 하면 내가 빔 전류를 결정할 수
 * 있으니까 상관없고.` So a booked exposure says its slot's current and every other
 * one says what it stored.
 *
 * THE STORED FIGURE STAYS WHERE IT IS. Booking a step does not write into it,
 * and the slot can change under it: a booking is cancelled, or the lab defers it
 * into a run at another current. So the slot's figure is laid over the stored
 * one on each read. The pane does the same to its box and saves the stored figure
 * under it, so an edit made while the step is booked leaves the plan alone.
 *
 * Imports no database, because the editor's rail is a client component. On the
 * server `slotCurrentsOf` in flows.ts is what knows which slot a step is in.
 */

/** A step's planned parameters as it will be run, given the current of the slot it is booked into or null for none. */
export function paramsAsRun(
  stepType: StepType,
  plannedParams: Readonly<Record<string, unknown>>,
  slotBeamCurrentNa: number | null,
): Readonly<Record<string, unknown>> {
  return stepType === "ebeam_litho" && slotBeamCurrentNa !== null
    ? { ...plannedParams, [BEAM_CURRENT_KEY]: slotBeamCurrentNa }
    : plannedParams;
}

/**
 * The sentence over a commissioned exposure's shut current box, which says whose
 * the figure in it is: the slot's, a plan no slot has confirmed, or nobody's.
 *
 * The middle one exists because the box and the 예상 노광 시간 beside it look the
 * same whoever decided them, so a stored 2 nA read as settled under a sentence
 * saying nothing was.
 */
export function beamCurrentSource(
  slotBeamCurrentNa: number | null,
  params: Readonly<Record<string, unknown>>,
): DictKey {
  if (slotBeamCurrentNa !== null) return "betaFlowBeamCurrentFromSlot";
  return typeof params[BEAM_CURRENT_KEY] === "number"
    ? "betaFlowBeamCurrentPlanned"
    : "betaFlowBeamCurrentSlotUnknown";
}

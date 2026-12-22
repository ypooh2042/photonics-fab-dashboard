import { SLOT_STEP_TYPES, slotIntake, type SlotStepType } from "./slot-step-types";
import type { StepType } from "./step-registry";

/**
 * WHICH FLOW STEP TYPE A SLOT OF EACH STEP TYPE TAKES.
 *
 * A slot carries one of three step types and a flow step is one of eleven, and
 * only a step whose type matches the slot's can go into it. The plan does not
 * say this; it follows from the data, because a slot states one machine's
 * window and a step states one thing done to a chip.
 *
 * Its own module rather than slot-step-types.ts, whose own comment says it is
 * deliberately not bound to the process step registry so that the two can move
 * independently. This boundary is where the two vocabularies actually meet, so
 * the reconciliation lives at the meeting point and nowhere else. It is not in
 * bookings.ts, where it used to be, because that module opens a database and
 * the flow editor is a client component that has to be able to ask whether a
 * step type is bookable at all. slot-step-types.ts is the one runtime import,
 * and it opens no database for the same reason this file does not; nothing
 * imports back the other way, so the pair still carries no cycle.
 *
 * The Record is exhaustive over SlotStepType, so a fourth slot step type fails
 * tsc here until somebody says which flow step it takes.
 *
 * The names coincide today. They are written out rather than assumed equal,
 * because the two unions are separate declarations and nothing stops one of
 * them being renamed.
 */
export const SLOT_STEP_FLOW_TYPE: Readonly<Record<SlotStepType, StepType>> = {
  ebeam_litho: "ebeam_litho",
  cvd: "cvd",
  dicing: "dicing",
};

const RUN_BY_SOME_SLOT: ReadonlySet<StepType> = new Set(
  Object.values(SLOT_STEP_FLOW_TYPE),
);

/**
 * Whether any kind of slot runs this flow step type at all.
 *
 * `나머지 공정들엔 슬롯 예약 버튼을 만들 필요가 없어.` A chip prep, a clean, a
 * photolithography, a metal deposition, a CMP and a custom step are not run by
 * any window this lab opens, so the editor offers them no booking control.
 *
 * This is a different statement from "no window is open right now", which is
 * what the panel says when it has an empty slot list. Both rendered the same
 * sentence before this function existed, and for a chip prep that sentence was
 * a small lie: it promised a window that will never be opened. A reader cannot
 * tell a queue from an impossibility, so the two are now told apart before the
 * panel is reached rather than inside it.
 *
 * IT SAYS `RUNS` AND NOT `COVERS`, WHICH IS THE WHOLE OF D249. It was
 * `isSlotCoveredStepType` beside `booksAsStandaloneStep`, two questions whose
 * names did not hold the difference, and both call sites read
 * `commission !== null || <this pair>`, so picking the wrong one compiles and
 * reads right. `covered` is also the name standingOf gives the other one's
 * result, so a reader of flows.ts had the word in front of them attached to the
 * answer this function does not give. `runs` is the word the sentence above
 * already used, and what it asks about is a slot kind existing rather than a
 * booking being reachable.
 */
export function anySlotRunsStepType(stepType: StepType): boolean {
  return RUN_BY_SOME_SLOT.has(stepType);
}

/**
 * The step types one of these windows takes **on their own**, which is a
 * narrower question than the one above and a different one.
 *
 * `이빔 슬롯만 해당이고, CVD랑 다이싱은 직접공정이어도 슬롯지정 가능해야함.` An
 * e-beam window's intake is a commission, so a loose exposure on a self-run
 * chip is covered by a slot kind and is still not bookable by itself: the only
 * way to that window is to commission the body. A CVD or a dicing window takes
 * the step, from any chip at all.
 *
 * WHAT IT IS FOR IS WHETHER `슬롯 미지정` IS TRUE OF A STANDALONE STEP. The
 * listing warns per step that a window is owed and not yet named, and that
 * warning has to be actionable: on a self-run chip's own exposure there is
 * nothing a designer can book, so the honest row says nothing about slots. The
 * question `anySlotRunsStepType` answers is whether to offer the booking
 * panel at all, which is why both exist.
 *
 * Derived from the two registries rather than listing `cvd` and `dicing`
 * again. A fourth slot step type, or e-beam's intake ever widening, lands here
 * with nobody editing this file.
 */
const STANDALONE_BOOKABLE: ReadonlySet<StepType> = new Set(
  SLOT_STEP_TYPES.filter((slotStepType) => slotIntake(slotStepType) === "step").map(
    (slotStepType) => SLOT_STEP_FLOW_TYPE[slotStepType],
  ),
);

export function booksAsStandaloneStep(stepType: StepType): boolean {
  return STANDALONE_BOOKABLE.has(stepType);
}

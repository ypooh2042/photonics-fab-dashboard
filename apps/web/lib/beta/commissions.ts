import { z } from "zod";
import type { DictKey } from "@/lib/i18n";
import { requirementSet, type RequirementSetName } from "./slot-requirements";
import type { StepParams, StepType } from "./step-registry";

/**
 * Whether a chip's electron-beam work is being asked of the facility, and what
 * one commission is made of.
 *
 * Its own module with no database import, for the reason slot-step-types.ts
 * gives: the form that creates a chip and the rail that draws its flow are both
 * client components and have to be able to import this.
 *
 * WHAT WAS WRONG BEFORE IT. The surface decided a chip was commissioned work by
 * noticing it had a GDS attached. Those are two questions. A GDS is a pattern,
 * and a designer can own a pattern and run every step of the process with their
 * own hands in their own lab. 0007 made layout_id nullable deliberately and
 * said so; nothing ever made it mean this. The answer is now the chip's own
 * column, asked at creation, and nothing anywhere derives it.
 *
 * WHAT THE ANSWER GOVERNS, WHICH IS LESS THAN IT SOUNDS. It decides whether a
 * commission may exist on this chip, and that is the whole of it. A CVD window
 * and a dicing window are ordinary machine bookings that any chip may make,
 * self-run or not, and a standalone resist coating or etch is a normal step on
 * either kind of chip. The one thing a self-run chip can never do is book an
 * electron-beam slot, because an e-beam slot takes a commission and a
 * commission takes a commissioned chip.
 */

/** The answer, as a value rather than a boolean, so a third one later is a row's content instead of a migration. */
export const EBEAM_MODES = ["self_run", "commissioned"] as const;
export type EbeamMode = (typeof EBEAM_MODES)[number];

export const ebeamModeSchema = z.enum(EBEAM_MODES);

export interface EbeamModeRule {
  /** Whether a commission may exist on a chip with this answer. The one consequence the answer has. */
  readonly commissionable: boolean;
  /** How the answer reads where it is being chosen, which is the new-chip form's question. */
  readonly labelKey: DictKey;
  /**
   * How the answer reads where it is a standing fact about a chip, which is the
   * badge beside the flow editor's title.
   *
   * TWO KEYS AND NOT ONE, which D29 is the measurement of. `labelKey` is an
   * answer to `전자빔 공정은 어디서 하나요`, so its English is a sentence with a
   * subject and a verb: `The facility runs it`. Korean answers that question
   * with a noun phrase, `의뢰 공정`, which also reads as a label, and the badge
   * showed both. So the English badge was a sentence where the Korean was a
   * noun, in the one place on the page that has room for neither.
   *
   * The commissioned side costs no key at all, because the spine already has
   * the noun for it and uses it for the same fact on the same chip. Pointing
   * the badge at that string is a net of one new entry and one fewer way for
   * two places to call one thing two things.
   */
  readonly badgeKey: DictKey;
}

/**
 * What each answer means, as a record rather than a run of conditionals.
 *
 * Exhaustive over EbeamMode, so a third answer fails tsc here until somebody
 * says whether a commission may live on it and what to call it on screen.
 */
export const EBEAM_MODE_RULES: Readonly<Record<EbeamMode, EbeamModeRule>> = {
  self_run: {
    commissionable: false,
    labelKey: "betaChipsModeSelfRun",
    badgeKey: "betaChipsSelfRun",
  },
  commissioned: {
    commissionable: true,
    labelKey: "betaChipsModeCommissioned",
    badgeKey: "betaChipsCommissioned",
  },
};

export function isCommissionable(mode: EbeamMode): boolean {
  return EBEAM_MODE_RULES[mode].commissionable;
}

/**
 * The three members of a commission, in the order they happen.
 *
 * The owner's words were `레지스트도포&전자빔노광&식각 이게 한몸으로 같이
 * 생성되고 움직여야`. Coat the resist, expose it, etch it: one body, created
 * together, moved together, deleted together, booked as one booking. Chip prep
 * and cleaning are deliberately not in here, because he does those in his own
 * lab before he travels and asked for them to be taken out of the bundle.
 *
 * Typed as StepType rather than as free strings, so renaming a step type in the
 * registry is a compile error here rather than a SELECT that quietly matches
 * nothing.
 *
 * The order is load-bearing twice. It is the order the three rows are written
 * in, and it is the order flow-blocks.ts restores after every reorder, which is
 * what makes "one body" a property of the mechanism rather than of each caller
 * remembering.
 */
export const COMMISSION_BODY: readonly StepType[] = ["resist_coating", "ebeam_litho", "etch"];

/**
 * The member whose measurement prices the whole body.
 *
 * One booking covers three steps, and only one of them has a cost anybody can
 * measure: an exposure is an area written at a dose, and there is no equivalent
 * for a spin or a wet etch. So the reservation comes from this member's dose
 * and the layout's measured per-layer area, and the other two members ride on
 * the same minutes. Naming it here rather than at the booking boundary keeps
 * "which step is the exposure" one statement.
 */
export const COMMISSION_EXPOSURE: StepType = "ebeam_litho";

export function isCommissionBodyType(stepType: StepType): boolean {
  return COMMISSION_BODY.includes(stepType);
}

/**
 * Whether adding this step type to this chip brings the whole body with it.
 *
 * `의뢰 공정 추가 버튼을 따로 두지 않는다. 의뢰 공정으로 생성된 플로우에서
 * 전자빔리소그래피를 추가하면 레지스트 도포와 식각이 자동으로 같이 들어가고.`
 * The add tray used to carry a twelfth control above the eleven step types, and
 * the designer had to know that pressing it got three steps while pressing
 * 전자빔리소그래피 beside it got one loose exposure with nowhere to be booked.
 * The exposure is the thing they want. The coat and the etch are what the
 * facility needs around it. So the question the control answers is which step
 * the designer is after, and this function is the one place that turns the
 * answer into a body.
 *
 * Asked of the exposure and not of the other two members. A coat or an etch is
 * an ordinary step on a commissioned chip, and a designer who coats in their own
 * lab before travelling writes exactly that down.
 *
 * The add tray is its one caller. recommended-flow.ts states the same rule for a
 * generated flow, through the one segment it marks as a body, because there the
 * three steps are already named and the question is only whether this chip
 * commissions them. Both read COMMISSION_BODY, so neither can disagree with the
 * other about which three steps a body is.
 */
export function addsAsCommission(stepType: StepType, mode: EbeamMode): boolean {
  return stepType === COMMISSION_EXPOSURE && isCommissionable(mode);
}

/**
 * The two boxes a commission fixes, named once so the form and the save agree
 * on which ones are locked.
 *
 * Typed as keys of the prep step's own parameters, so renaming either in
 * step-registry.ts fails tsc here rather than leaving a lock pointed at a box
 * that no longer exists. CVD_THICKNESS_KEY is the same idiom for the other
 * thing on this surface that something other than the designer decides.
 */
export const CHIP_SIZE_KEYS: readonly (keyof StepParams<"chip_prep"> & string)[] = [
  "chipWidthMm",
  "chipHeightMm",
];

/**
 * The exposure box a commission's slot fixes, named the same way and for the
 * same reason.
 *
 * `빔 전류는 슬롯으로 인해 고정되는 파라미터이므로 슬롯에 예약되어야 선택되는
 * 값(수정불가)이 되어야 하고, 의뢰공정인 경우엔 애초에 이 파라미터 자체가 입력가능한
 * 란으로 제공되어서는 안됨.` The reason is 0006's own argument for a slot
 * existing: the opener fixes the current and everybody in the window amortises
 * the reload, so a designer's typed figure is not what will run. slot-fit.ts has
 * priced against the slot's current and never the step's from the start, which
 * is what made the box on the form a number nothing read.
 *
 * Held against the exposure step's own parameters, exactly as the two above are
 * against the prep step's, so renaming it in step-registry.ts fails tsc here
 * rather than leaving a lock pointed at a box that no longer exists.
 *
 * `satisfies` AND NOT AN ANNOTATION, WHICH THE TWO ABOVE DO NOT NEED AND THIS
 * ONE DOES. An annotation widens the constant to every parameter the step
 * records. The prep step records exactly the two keys above, so widening cost
 * nothing there; the exposure step records five, so this one came out as a
 * union of all of them, and indexing `ParamLocks` with it then offered four keys
 * a record keyed by the shuttable boxes does not hold. `satisfies` keeps the
 * same check and leaves the type the one literal.
 */
export const BEAM_CURRENT_KEY = "beamCurrentNa" satisfies keyof StepParams<"ebeam_litho">;

/**
 * The chip size the facility requires, in millimetres, or null.
 *
 * 의뢰 공정이면 칩 크기를 고정하고, 그 값은 슬롯에 따라 정해진다. A slot does
 * not carry a chip size of its own; 0013 rebuilt the table and the only thing
 * it kept about what a layout has to be is `requirement_set`, a name whose
 * meaning lives in lib/beta/slot-requirements.ts. That set states
 * `chipSquareMm`, which is the diced piece the designer hands over, and
 * `kanc_ebeam_v1` puts it at 22.
 *
 * READ FROM THE REQUIREMENT SET RATHER THAN FROM A NEW COLUMN, on purpose. The
 * set already says 22 twice, as the chip square and as the bound the align
 * markers are measured against, and a third place to say it would be a place
 * for a slot to claim 20 while its own requirements refuse anything but 22.
 * There is no number to resolve that disagreement with.
 *
 * Null means the slot states no requirement set, which every CVD and dicing
 * slot does and an e-beam window may. Nothing invents a figure for that case:
 * the form says the slot decides the size and leaves the boxes empty.
 */
export function commissionChipSizeMm(named: RequirementSetName | null): number | null {
  return named === null ? null : requirementSet(named).chipSquareMm;
}

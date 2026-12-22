import type { PersonNames } from "./person-name";
import type { UserId } from "./ids";
import { SLOT_STEP_TYPES, STEP_TYPE_RULES, type SlotStepType } from "./slot-step-types";

/**
 * WHAT A ROSTER ROW CAN OFFER ABOUT ONE MACHINE, WHICH IS NOT ALWAYS A CONTROL.
 *
 * D126. Six of seven rows offered `CVD · 담당 지정` and pressing any of them
 * answered 409, because 0024's partial unique index keeps CVD to one 담당자 and
 * one row already held it. The refusal said the right thing, 기존 담당자를 먼저
 * 해제하세요, and left the admin to find that person by reading seven rows of
 * small grey facts for `장비 담당 CVD`.
 *
 * THE DATA TO PREVENT IT WAS ALREADY ON THE CLIENT. `account.equipment` ships
 * with every row of the listing, so the page has the whole picture and each row
 * was being given only its own slice of it. This module turns the page's slice
 * into the per-row answer.
 *
 * THE ROW LISTED THREE WAYS OUT AND THIS IS THE SECOND. Turning the control
 * off, annotating it, or putting the name in the refusal.
 *
 *   PUTTING THE NAME IN THE REFUSAL is the one the row warned about, and the
 *   warning holds: it would be the first time this surface's server carried a
 *   person's name in an error, which is a precedent set for one page's
 *   convenience. It is also unnecessary, because the client already knows.
 *
 *   TURNING THE CONTROL OFF leaves a focusable control that does nothing, and
 *   it still does not say who holds the machine, so the admin's hunt survives
 *   the fix. It is worse than that here: this surface fades a spent capsule to
 *   0.45 opacity, and the text on this one would be the information, so a
 *   disabled annotation would be a contrast failure introduced by a design
 *   change. `aria-disabled` without the fade is a control that looks live and
 *   is not.
 *
 *   SO THE THIRD ARM IS NOT A CONTROL AT ALL. A machine somebody else holds is
 *   a fact about the lab, and this row has nothing to offer about it, so the
 *   row states it and offers nothing. The press that answered 409 no longer
 *   exists, the question the refusal answered is answered before anybody
 *   presses, and the name is one the admin can already read on the page.
 *
 * `several` MACHINES NEVER REACH THE HELD ARM. The e-beam takes as many people
 * as the lab names, so a second designation on it is not a refusal and must not
 * be drawn as one. STEP_TYPE_RULES.owners is the mirror of the index that
 * decides this, and reading it here is what keeps the screen and the constraint
 * agreeing.
 */

/** What this row can do about one machine. */
export type DesignationOffer =
  /** Nobody holds it, or the machine takes several people. A press names this one. */
  | { readonly kind: "name" }
  /** This row holds it. A press takes it back. */
  | { readonly kind: "clear" }
  /**
   * Somebody else holds a machine that takes one person. Nothing to press.
   *
   * THE WHOLE ROSTER ROW AND NOT JUST THE NAMES, which was the first shape and
   * was wrong by one field. A consumer grouping two held machines under one
   * person has to compare identities, and `PersonNames` leaves only the
   * rendered name to compare: two accounts can carry one display name, and
   * `displayNameFor` picks between two stored columns by the reader's
   * language, so a grouping keyed on it would merge two people in Korean and
   * split one in English. slot-people.ts refuses the same comparison for the
   * same reason.
   */
  | { readonly kind: "held"; readonly by: RosterEntry };

export interface MachineDesignation {
  readonly stepType: SlotStepType;
  readonly offer: DesignationOffer;
}

/** The fields of a roster row this module reads, so a caller may hand it an `AccountSummary`. */
export interface RosterEntry extends PersonNames {
  readonly userId: UserId;
  readonly equipment: readonly SlotStepType[];
}

/**
 * Who holds each machine that takes only one person.
 *
 * Computed once for the page rather than once per row: it is a fact about the
 * roster, and a row asking it of itself would be the page's whole listing
 * reaching every row's props.
 *
 * FIRST HOLDER WINS AND THERE IS NEVER A SECOND. 0024's index is what makes
 * that true, and this does not restate it as a check: a `Map` keyed on the
 * machine would silently prefer the last row if the index ever broke, and
 * preferring the first means the screen names the person the database would
 * have named. schema-equipment-owners.test.ts is what holds the index.
 */
export function soleHolders(roster: readonly RosterEntry[]): ReadonlyMap<SlotStepType, RosterEntry> {
  const held = new Map<SlotStepType, RosterEntry>();
  for (const entry of roster) {
    for (const stepType of entry.equipment) {
      if (STEP_TYPE_RULES[stepType].owners !== "sole") continue;
      if (!held.has(stepType)) held.set(stepType, entry);
    }
  }
  return held;
}

/**
 * Every machine, in registry order, and what this row can do about each.
 *
 * SLOT_STEP_TYPES order and every machine present, because the run behind the
 * row's disclosure is a complete list of the lab's machines: a machine dropping
 * out of it when somebody else holds it would make the run's length a fact
 * about other people's rows.
 */
export function designationsFor(
  account: RosterEntry,
  holders: ReadonlyMap<SlotStepType, RosterEntry>,
): readonly MachineDesignation[] {
  return SLOT_STEP_TYPES.map((stepType) => ({ stepType, offer: offerFor(account, stepType, holders) }));
}

function offerFor(
  account: RosterEntry,
  stepType: SlotStepType,
  holders: ReadonlyMap<SlotStepType, RosterEntry>,
): DesignationOffer {
  if (account.equipment.includes(stepType)) return { kind: "clear" };
  const holder = holders.get(stepType);
  // `holder` is only ever set for a `sole` machine, so the e-beam reaches this
  // line with nothing in hand and falls through to the offer, which is correct:
  // 이빔 공정의 경우는 여러 명 지정이 가능.
  return holder === undefined ? { kind: "name" } : { kind: "held", by: holder };
}

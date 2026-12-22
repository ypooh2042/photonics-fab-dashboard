import type { DictKey } from "@/lib/i18n";
import type { PersonNames } from "./person-name";
import type { SlotInCharge } from "./slots";
import type { UserId } from "./ids";

/**
 * WHO A 공정 슬롯 CARD IS TALKING ABOUT, AND IN WHICH OF ITS THREE ROLES.
 *
 * THE GAP THIS FILLS IS THAT THE CARD HAD NO WORD FOR A ROLE. It wrote people
 * in three places and told them apart by position: `담당자` and `연 사람` as two
 * `dt` labels in the facts list, and then one requester per holding, in a
 * bullet-less list further down, carrying no label at all. Five debt rows are
 * five readings of that one gap, and the measurements are worth keeping because
 * they say how far position alone had been stretched.
 *
 * D122 is the pair: the 담당자 and the opener are different facts, and nothing
 * stopped an operator naming themselves, so the card wrote one person's name on
 * two lines with nothing saying it was one person. D111 is the same thing at N:
 * a full e-beam window carries six names, and what separates the person to
 * write to from the person who asked is two labels and a position. D113 is the
 * requester's own line, four fragments on a middle dot with nothing saying
 * where the chip's name ends and the person's begins. D92 and D125 are the tone
 * half: D92 found an absence (`아직 지정되지 않았습니다`) and a settled
 * fact (`정기 일정에 따라 자동 배치`) wearing one muted token, and D125
 * found a name and the reason it has no address reading as one phrase.
 *
 * AN EARLIER DRAFT OF THIS PARAGRAPH RULED OUT A THIRD TONE ON A WRONG FIGURE,
 * and the conclusion survived the figure. It said D125 had measured muted
 * against body at barely 3 L*, so no tone was available. A second reader
 * recomputed the pair and I checked it: 10.41 of L* in light and 17.95 in
 * dark. A third tone was available. It is still not what these rows need,
 * because neither row is about two tones being too close. D92's two strings
 * wore the *same* token, which no amount of distance separates, and D125's
 * pair shared a line at one size and one weight, which is a phrasing problem
 * rather than a colour one. The answer is the same either way: name the role
 * in words, rank the parts by weight and size, and let the ink agree.
 *
 * SO THE CARD GETS ONE VOCABULARY AND EVERY PERSON ON IT IS DRAWN THROUGH THIS.
 * A role is named in words next to its answer, a person's name is set in a
 * strong weight, and anything that is not a person's name is visibly not one.
 *
 * THE LAB'S TIMETABLE IS NOT A PERSON AND IS DELIBERATELY NOT AN ARM BELOW.
 * This is the one place this file disagrees with what the card used to do, and
 * it is the whole of D92. `연 사람` on a placed slot read
 * `정기 일정에 따라 자동 배치`, on the argument that the reader's question is the
 * same one either way: whose statement is this. The question is the same and
 * the kind of answer is not, and a union with a `standing` arm in it would be
 * this file carrying the exact category mix the five rows above are about. A
 * placed slot has no opener, because nobody opened it. What it has instead is a
 * provenance, which is a fact about the slot like its beam current, and
 * SlotCard states it in the facts list for that reason. Nothing is lost from
 * the card: the words are the same words, one element higher, beside the
 * heading that already names which run.
 *
 * NO IMPORT HERE RUNS. `SlotInCharge`, `PersonNames` and `UserId` are types and
 * erase, so SlotHoldings can pull this into the browser the way it already
 * pulls the holding shapes, and slots.ts's own reach into session.ts and
 * next/headers never comes with it.
 */

/** One of the three questions a 공정 슬롯 answers about people. */
export type SlotRole =
  /** Who to write to about the machine. The line a designer came for. */
  | "contact"
  /** Whose statement this slot is. A person, or no entry at all when a run placed it. */
  | "opener"
  /** Who asked the lab for one piece of the work in it. One per holding. */
  | "requester";

/**
 * What each role is called, which is the whole reason this is a table.
 *
 * The three roles were three separate decisions in two components before this,
 * and the requester's was that there is no label at all. A record keyed on the
 * union means a fourth role cannot reach a screen without a reader naming it,
 * and it means the word in front of a requester comes from the same place as
 * the word in front of the 담당자 rather than from whichever file drew it.
 */
export const SLOT_ROLE_LABEL: Readonly<Record<SlotRole, DictKey>> = {
  contact: "betaSlotsOwner",
  opener: "betaSlotsOpenedBy",
  requester: "betaSlotsHoldingBy",
};

/**
 * How a named person can be reached, or why they cannot be.
 *
 * `retired` IS NOT `unlisted`, AND D125 IS WHY THEY ARE SEPARATE ARMS. 0002
 * keeps a retired account's name and address and only the name still means
 * anything, so the card has a reason to state rather than a blank to leave. A
 * requester's address is not withheld for a reason; this surface simply never
 * reads one onto a holding, which is a different thing and must not borrow the
 * retired sentence.
 */
export type Reach =
  | { readonly kind: "address"; readonly email: string }
  | { readonly kind: "retired" }
  | { readonly kind: "unlisted" };

/**
 * The answer to one role's question.
 *
 * Two arms and not three. An absence is the only non-person answer a question
 * about a person has, and the comment at the top of this file says why the
 * timetable is not the third.
 */
export type RoleAnswer =
  | { readonly kind: "person"; readonly who: PersonNames; readonly reach: Reach }
  /**
   * Nobody has decided yet. Every slot opened before 0024 is here, and so is
   * any e-beam window whose operator has not picked among the several people
   * named for that machine.
   */
  | { readonly kind: "undecided" };

/**
 * One answer and every role it answers.
 *
 * `roles` IS A LIST AND THAT IS THE WHOLE OF D122. Its third way out was to
 * fold `담당자` and `연 사람` into one line when the same person holds both, and
 * it called that a rule for the surface rather than for one card. This is the
 * rule: an entry is one answer, and the roles it answers are what it is
 * labelled with. Two independent fields can draw the same name twice; a list of
 * distinct answers cannot, so the duplicate the card used to be able to render
 * is now unwritable rather than guarded against.
 *
 * A non-empty tuple, so an entry labelled with nothing cannot be spelled.
 */
export interface SlotRoleEntry {
  readonly roles: readonly [SlotRole, ...SlotRole[]];
  readonly answer: RoleAnswer;
}

/** Just the fields of a slot this file reads, so a caller may hand it a whole `Slot`. */
export interface SlotPeopleInput {
  readonly owner: SlotInCharge | null;
  /** The opener's id, or null when the lab's standing schedule placed the slot. */
  readonly openedBy: UserId | null;
  readonly openedByNames: PersonNames | null;
}

/**
 * The slot's own two roles, in reading order, folded when one person holds both.
 *
 * THE CONTACT LEADS, which is the order the card already had and its reason
 * survives: it is the line a designer came for. The fold keeps that position,
 * because a folded entry is still the contact and the opener is the fact it
 * picked up along the way.
 *
 * A PLACED SLOT YIELDS ONE ENTRY AND NOT TWO. There is no opener to name, so
 * there is no opener row, and the length of this list is itself the difference
 * between a slot the lab placed and a slot somebody opened. D94 wanted that
 * difference carried by something other than a string, and this is the cheapest
 * carrier available: the two kinds of slot now have different cards rather than
 * one card with a different sentence in it.
 */
export function slotPeopleOf(slot: SlotPeopleInput): readonly SlotRoleEntry[] {
  const contact: RoleAnswer =
    slot.owner === null
      ? { kind: "undecided" }
      : { kind: "person", who: slot.owner, reach: reachOf(slot.owner) };

  if (slot.openedBy === null || slot.openedByNames === null) {
    return [{ roles: ["contact"], answer: contact }];
  }

  // Compared on the id and never on the rendered name, because two people may
  // share a display name and `displayNameFor` picks between two columns by the
  // reader's language: folded on the name, one card would state one person in
  // Korean and two in English.
  if (slot.owner !== null && slot.owner.userId === slot.openedBy) {
    return [{ roles: ["contact", "opener"], answer: contact }];
  }

  return [
    { roles: ["contact"], answer: contact },
    {
      roles: ["opener"],
      // The opener's address is not read onto a slot and this is not a
      // withholding: `SlotInCharge` carries one because it is the contact, and
      // `openedByNames` is a name join. equipment-owners.ts argues the same
      // boundary for the roster.
      answer: { kind: "person", who: slot.openedByNames, reach: { kind: "unlisted" } },
    },
  ];
}

/**
 * Whether the lab's standing schedule put this slot here, which is what the
 * card states in place of an opener.
 *
 * Read off `openedBy` rather than off `placedBy`, so this and `slotPeopleOf`
 * above answer from the same field and cannot disagree about whether the card
 * has an opener row. 0025 pairs the two columns, so either one would do and
 * only one of them is the one the people list is built from.
 */
export function isPlacedByTimetable(slot: SlotPeopleInput): boolean {
  return slot.openedBy === null;
}

function reachOf(owner: SlotInCharge): Reach {
  return owner.retired ? { kind: "retired" } : { kind: "address", email: owner.email };
}

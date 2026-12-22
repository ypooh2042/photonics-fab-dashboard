import { describe, expect, it } from "vitest";
import { isPlacedByTimetable, slotPeopleOf, type SlotPeopleInput } from "./slot-people";
import type { UserId } from "./ids";
import type { SlotInCharge } from "./slots";

/**
 * What a slot card would draw, which is the only thing about this module a
 * reader can see. Every assertion below is a row of the card.
 */

const id = (raw: number) => raw as UserId;

function inCharge(overrides: Partial<SlotInCharge> = {}): SlotInCharge {
  return {
    userId: id(7),
    displayName: "담당",
    displayNameEn: "In Charge",
    email: "incharge@lab.example",
    retired: false,
    ...overrides,
  };
}

function slot(overrides: Partial<SlotPeopleInput> = {}): SlotPeopleInput {
  return { owner: inCharge(), openedBy: id(9), openedByNames: { displayName: "연", displayNameEn: "Opener" }, ...overrides };
}

describe("the people a 공정 슬롯 card states", () => {
  it("labels the two roles separately when two people hold them", () => {
    expect(slotPeopleOf(slot()).map((entry) => entry.roles)).toEqual([["contact"], ["opener"]]);
  });

  /**
   * D122. The card could write one person's name on two lines with nothing
   * saying it was one person, and an operator naming themselves is the ordinary
   * way to get there.
   */
  it("folds the pair into one entry when the same person holds both", () => {
    const people = slotPeopleOf(slot({ owner: inCharge({ userId: id(9) }), openedBy: id(9) }));
    expect(people).toHaveLength(1);
    expect(people[0]?.roles).toEqual(["contact", "opener"]);
  });

  /**
   * Two accounts can carry one display name, and `displayNameFor` picks between
   * two columns by the reader's language, so a fold decided on the rendered
   * name would state one person in Korean and two in English.
   */
  it("does not fold two different people who happen to share a name", () => {
    const people = slotPeopleOf(
      slot({ owner: inCharge({ userId: id(7), displayName: "같은이름" }), openedBy: id(9), openedByNames: { displayName: "같은이름", displayNameEn: null } }),
    );
    expect(people).toHaveLength(2);
  });

  /** D92. A placed slot has no opener, so it has no opener row to put a non-person in. */
  it("gives a slot the lab placed no opener entry at all", () => {
    const people = slotPeopleOf(slot({ openedBy: null, openedByNames: null }));
    expect(people.map((entry) => entry.roles)).toEqual([["contact"]]);
    expect(isPlacedByTimetable(slot({ openedBy: null, openedByNames: null }))).toBe(true);
    expect(isPlacedByTimetable(slot())).toBe(false);
  });

  it("states an absence as an absence rather than as a person with no name", () => {
    const [entry] = slotPeopleOf(slot({ owner: null }));
    expect(entry?.answer.kind).toBe("undecided");
  });

  /**
   * D125. `퇴직한 구성원` read as a job title beside the name, so the reason
   * there is no address has to be its own arm rather than a string the card
   * appends.
   */
  it("separates a retired contact's reason from an address", () => {
    const [retired] = slotPeopleOf(slot({ owner: inCharge({ retired: true }) }));
    expect(retired?.answer).toEqual({
      kind: "person",
      who: inCharge({ retired: true }),
      reach: { kind: "retired" },
    });

    const [reachable] = slotPeopleOf(slot());
    expect(reachable?.answer.kind === "person" && reachable.answer.reach).toEqual({
      kind: "address",
      email: "incharge@lab.example",
    });
  });

  /**
   * An opener's address is not read onto a slot, and that is a boundary rather
   * than a withholding, so it must not borrow the retired sentence.
   */
  it("marks an opener's address unlisted and not retired", () => {
    const [, opener] = slotPeopleOf(slot());
    expect(opener?.answer.kind === "person" && opener.answer.reach).toEqual({ kind: "unlisted" });
  });

  it("never yields an entry labelled with no role", () => {
    const every = [
      slot(),
      slot({ owner: null }),
      slot({ openedBy: null, openedByNames: null }),
      slot({ owner: null, openedBy: null, openedByNames: null }),
      slot({ owner: inCharge({ userId: id(9) }), openedBy: id(9) }),
    ].flatMap((one) => slotPeopleOf(one));
    expect(every.filter((entry) => entry.roles.length === 0)).toEqual([]);
    expect(every.length).toBeGreaterThan(5);
  });
});

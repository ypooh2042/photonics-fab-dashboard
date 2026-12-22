import { describe, expect, it } from "vitest";
import { designationsFor, soleHolders, type RosterEntry } from "./equipment-designation";
import type { UserId } from "./ids";
import { SLOT_STEP_TYPES, STEP_TYPE_RULES } from "./slot-step-types";

/**
 * D126. The admin roster offered a designation that could only answer 409, and
 * every assertion here is one of its buttons.
 */

function person(userId: number, equipment: RosterEntry["equipment"]): RosterEntry {
  return { userId: userId as UserId, displayName: `사람${userId}`, displayNameEn: null, equipment };
}

/** The two machines the lab keeps to one 담당자, read off the registry rather than written down. */
const SOLE = SLOT_STEP_TYPES.filter((stepType) => STEP_TYPE_RULES[stepType].owners === "sole");
const SEVERAL = SLOT_STEP_TYPES.filter((stepType) => STEP_TYPE_RULES[stepType].owners === "several");

describe("what a roster row offers about one machine", () => {
  it("finds machines of both kinds to check at all", () => {
    expect(SOLE.length).toBeGreaterThan(0);
    expect(SEVERAL.length).toBeGreaterThan(0);
  });

  it("offers the designation when nobody holds the machine", () => {
    const roster = [person(1, [])];
    const offers = designationsFor(roster[0], soleHolders(roster));
    expect(offers.every((one) => one.offer.kind === "name")).toBe(true);
  });

  it("offers to take it back on the row that holds it", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine])];
    const offers = designationsFor(roster[0], soleHolders(roster));
    expect(offers.find((one) => one.stepType === machine)?.offer.kind).toBe("clear");
  });

  /**
   * The row this whole module exists for. Pressing here answered 409, and the
   * refusal told the admin to find a person it would not name.
   */
  it("states who holds it, and offers nothing, on every other row", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine]), person(2, [])];
    const offer = designationsFor(roster[1], soleHolders(roster)).find(
      (one) => one.stepType === machine,
    )?.offer;
    expect(offer).toEqual({ kind: "held", by: roster[0] });
  });

  /** 이빔 공정의 경우는 여러 명 지정이 가능, so a second person there is not a refusal. */
  it("keeps offering a machine that takes several people, however many hold it", () => {
    const [machine] = SEVERAL;
    const roster = [person(1, [machine]), person(2, [machine]), person(3, [])];
    for (const entry of roster) {
      const offer = designationsFor(entry, soleHolders(roster)).find(
        (one) => one.stepType === machine,
      )?.offer;
      expect(offer?.kind).toBe(entry.equipment.includes(machine) ? "clear" : "name");
    }
    expect(soleHolders(roster).has(machine)).toBe(false);
  });

  it("names every machine on every row, so the run's length says nothing about other rows", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine]), person(2, [])];
    for (const entry of roster) {
      expect(designationsFor(entry, soleHolders(roster)).map((one) => one.stepType)).toEqual(
        SLOT_STEP_TYPES,
      );
    }
  });

  /**
   * Preferring the first holder means the screen names the person 0024's index
   * would have kept, rather than whichever row the listing happened to end on.
   */
  it("names the first holder of a sole machine and never a second", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine]), person(2, [machine])];
    expect(soleHolders(roster).get(machine)).toEqual(roster[0]);
  });

  /**
   * The roster groups two held machines under one person, and the only honest
   * key for that is the id: two accounts can carry one display name, and the
   * name a reader sees depends on their language.
   */
  it("hands the holder's id out, so a consumer can group without comparing names", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine]), person(2, [])];
    const offer = designationsFor(roster[1], soleHolders(roster)).find(
      (one) => one.stepType === machine,
    )?.offer;
    expect(offer?.kind === "held" && offer.by.userId).toBe(1);
  });

  it("never offers a press that the sole-owner index would refuse", () => {
    const [machine] = SOLE;
    const roster = [person(1, [machine]), person(2, []), person(3, [])];
    const holders = soleHolders(roster);
    const wouldBeRefused = roster
      .filter((entry) => !entry.equipment.includes(machine))
      .map((entry) => designationsFor(entry, holders).find((one) => one.stepType === machine)?.offer)
      .filter((offer) => offer?.kind === "name");
    expect(wouldBeRefused).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { freshSlotForm } from "@/app/(beta)/slots/SlotForm";
import type { EquipmentOwner } from "./equipment-owners";
import type { UserId } from "./ids";

/**
 * What a fresh 공정 슬롯 form holds, which drifted once because nothing watched it.
 *
 * The panel read the roster on the way in and the submit handler reset to the
 * bare constant, so opening one slot and then another showed the 담당자 filled
 * and then blank on the same machine. These cases are here so the next person
 * who adds a third place a fresh form appears finds out from a red test rather
 * than from an operator.
 */

function roster(...userIds: readonly number[]): readonly EquipmentOwner[] {
  return userIds.map((userId) => ({
    userId: userId as UserId,
    equipment: ["ebeam_litho"] as const,
    displayName: `이름 ${userId}`,
    displayNameEn: null,
  }));
}

describe("freshSlotForm", () => {
  it("names the one 담당자 the roster holds for the machine the form opens on", () => {
    expect(freshSlotForm(roster(7)).inChargeUserId).toBe("7");
  });

  it("names nobody once two people are named for that machine", () => {
    expect(freshSlotForm(roster(7, 8)).inChargeUserId).toBe("");
  });

  it("names nobody when the lab has named nobody at all", () => {
    expect(freshSlotForm([]).inChargeUserId).toBe("");
  });

  it("changes nothing else about the shape", () => {
    const fresh = freshSlotForm(roster(7));
    expect(fresh.stepType).toBe("ebeam_litho");
    expect(fresh.onDate).toBe("");
    expect(fresh.durationMinutes).toBe("");
  });
});

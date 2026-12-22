import { describe, expect, it } from "vitest";
import { slotFacts, stillStands, type VerdictGround } from "./verdict-ground";

const at = (boxes: string, rows: string, slot = "s"): VerdictGround => ({ boxes, rows, slot });

describe("whether a verdict still stands", () => {
  it.each([
    ["nothing has moved", at("300", "300"), at("300", "300"), true],
    ["the row has caught up with the box", at("600", "300"), at("600", "600"), true],
    ["the box has changed", at("300", "300"), at("600", "300"), false],
    ["the row went somewhere the box did not", at("300", "300"), at("300", "600"), false],
    ["the slot has changed", at("300", "300", "1 nA"), at("300", "300", "5 nA"), false],
  ])("when %s", (_what, judged, now, stands) => {
    expect(stillStands(judged, now)).toBe(stands);
  });

  it("does not where nothing was judged", () => {
    expect(stillStands(null, at("300", "300"))).toBe(false);
  });
});

const window = (remainingMinutes: number, durationMinutes: number) =>
  ({ kind: "minutes", remainingMinutes, durationMinutes }) as const;

describe("the facts of a slot", () => {
  const slot = { when: "day 1", beamCurrentNa: 1, chipSquareMm: null, hasRequirements: false, rations: window(180, 180) };

  it("tell a slot at another current from the one judged", () => {
    expect(slotFacts({ ...slot, beamCurrentNa: 5 })).not.toBe(slotFacts(slot));
  });

  it("tell a slot cut shorter from the one judged, and not one somebody else booked into", () => {
    expect(slotFacts({ ...slot, rations: window(30, 30) })).not.toBe(slotFacts(slot));
    expect(slotFacts({ ...slot, rations: window(120, 180) })).toBe(slotFacts(slot));
  });

  it("are the same for the same slot, and are nothing for a slot that has left the list", () => {
    expect(slotFacts({ ...slot })).toBe(slotFacts(slot));
    expect(slotFacts(undefined)).toBe("");
  });
});

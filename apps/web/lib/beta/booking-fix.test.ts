import { describe, expect, it } from "vitest";
import { bookingFixOf, type FixStep } from "./booking-fix";
import type { StepType } from "./step-registry";

function flowOf(...types: readonly StepType[]): readonly FixStep[] {
  return types.map((stepType, at) => ({ id: at + 101, position: at + 1, stepType }));
}

const BODY = ["resist_coating", "ebeam_litho", "etch"] as const;

function fixFor(
  block: Parameters<typeof bookingFixOf>[0],
  flow: readonly FixStep[],
  bodyFrom: number,
  openStepId: number | null = null,
) {
  return bookingFixOf(block, { flow, body: flow.slice(bodyFrom, bodyFrom + BODY.length), openStepId });
}

describe("where a refused booking is put right", () => {
  it("opens the nearest prep before the exposure when nobody has said how thick the chip is", () => {
    const flow = flowOf("chip_prep", "cleaning", "chip_prep", ...BODY, "chip_prep");
    expect(fixFor({ kind: "thickness_missing" }, flow, 3)).toEqual({ kind: "open_prep", stepId: 103 });
  });

  it("offers to add a prep when none stands before the exposure, one after it included", () => {
    expect(fixFor({ kind: "thickness_missing" }, flowOf(...BODY), 0)).toEqual({ kind: "add_prep" });
    expect(fixFor({ kind: "thickness_missing" }, flowOf(...BODY, "chip_prep"), 0)).toEqual({ kind: "add_prep" });
  });

  it("opens the exposure from another step of the body, and says nothing on the exposure itself", () => {
    const flow = flowOf("chip_prep", ...BODY);
    for (const kind of ["dose_missing", "no_exposed_layer"] as const) {
      expect(fixFor({ kind, position: 3 }, flow, 1, 102)).toEqual({ kind: "open_exposure", stepId: 103 });
      expect(fixFor({ kind, position: 3 }, flow, 1, 103)).toBeNull();
    }
  });

  it("goes to the layout when the chip has none", () => {
    expect(fixFor({ kind: "layout_missing" }, flowOf(...BODY), 0)).toEqual({ kind: "choose_layout" });
  });

  it("leaves a refusal about the slot itself to the button that picks another", () => {
    const flow = flowOf("chip_prep", ...BODY);
    expect(fixFor({ kind: "slot_closed" }, flow, 1)).toBeNull();
    expect(fixFor({ kind: "over_capacity", reservedMinutes: 40, remainingMinutes: 10 }, flow, 1)).toBeNull();
  });
});

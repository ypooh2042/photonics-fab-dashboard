import { describe, expect, it } from "vitest";
import { bookingFixOf, MAX_FLOW_STEPS, type FixStep } from "./booking-fix";
import type { StepType } from "./step-registry";

/** Steps standing alone, but for the three of BODY, which are one commission each time they come in order. */
function flowOf(...types: readonly StepType[]): readonly FixStep[] {
  let commission = 0;
  return types.map((stepType, at) => {
    const from = BODY.findIndex((member, offset) =>
      member === stepType && BODY.every((one, index) => types[at - offset + index] === one),
    );
    if (from === 0) commission += 1;
    return {
      id: at + 101,
      position: at + 1,
      stepType,
      commissionId: from === -1 ? null : commission,
      done: false,
    };
  });
}

/** The same flow with its first so many steps marked done. */
function doneThrough(flow: readonly FixStep[], count: number): readonly FixStep[] {
  return flow.map((step) => ({ ...step, done: step.position <= count }));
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
    const added = { kind: "add_prep", atPosition: 1 };
    expect(fixFor({ kind: "thickness_missing" }, flowOf(...BODY), 0)).toEqual(added);
    expect(fixFor({ kind: "thickness_missing" }, flowOf(...BODY, "chip_prep"), 0)).toEqual(added);
  });

  it.each([
    ["at the front of a flow nothing is done on", 0, 1],
    ["behind the one step that is done", 1, 2],
    ["behind both, which is right before the body", 2, 3],
  ])("adds the prep %s", (_what, done, atPosition) => {
    const flow = doneThrough(flowOf("cleaning", "cvd", ...BODY), done);
    expect(fixFor({ kind: "thickness_missing" }, flow, 2)).toEqual({ kind: "add_prep", atPosition });
  });

  it("counts an earlier body as one place, and goes behind the whole of one that is part done", () => {
    const flow = doneThrough(flowOf("cleaning", ...BODY, "cleaning", ...BODY), 2);
    expect(fixFor({ kind: "thickness_missing" }, flow, 5)).toEqual({ kind: "add_prep", atPosition: 3 });
  });

  it("adds none where the only place before the exposure is in front of a step that is done", () => {
    const flow = doneThrough(flowOf("cleaning", ...BODY), 2);
    expect(fixFor({ kind: "thickness_missing" }, flow, 1)).toEqual({ kind: "prep_behind_done" });
  });

  it("adds none to a flow that holds as many steps as one can", () => {
    const cleanings = (count: number) => Array.from({ length: count }, () => "cleaning" as const);
    const room = flowOf(...BODY, ...cleanings(MAX_FLOW_STEPS - BODY.length - 1));
    expect(fixFor({ kind: "thickness_missing" }, room, 0)).toEqual({ kind: "add_prep", atPosition: 1 });
    const full = flowOf(...BODY, ...cleanings(MAX_FLOW_STEPS - BODY.length));
    expect(fixFor({ kind: "thickness_missing" }, full, 0)).toEqual({ kind: "flow_full" });
  });

  it("opens the exposure from another step of the body, and says nothing on the exposure itself", () => {
    const flow = flowOf("chip_prep", ...BODY);
    for (const kind of ["dose_missing", "no_exposed_layer"] as const) {
      expect(fixFor({ kind, position: 3 }, flow, 1, 102)).toEqual({ kind: "open_exposure", stepId: 103 });
      expect(fixFor({ kind, position: 3 }, flow, 1, 103)).toBeNull();
    }
  });

  it("still opens the exposure of the body once a move has given its old position to another step", () => {
    // Judged with the cleaning in front, where the exposure stood third. The etch stands third now.
    const flow = flowOf(...BODY, "cleaning");
    for (const kind of ["dose_missing", "no_exposed_layer"] as const) {
      expect(fixFor({ kind, position: 3 }, flow, 0, 101)).toEqual({ kind: "open_exposure", stepId: 102 });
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

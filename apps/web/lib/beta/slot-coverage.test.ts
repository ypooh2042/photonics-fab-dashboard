import { describe, expect, it } from "vitest";
import { anySlotRunsStepType, SLOT_STEP_FLOW_TYPE } from "./slot-coverage";
import { SLOT_STEP_TYPES } from "./slot-step-types";
import { STEP_TYPES, type StepType } from "./step-registry";

describe("which step types a window runs", () => {
  it("covers exactly the three the lab opens windows for", () => {
    expect(STEP_TYPES.filter(anySlotRunsStepType)).toEqual([
      "ebeam_litho",
      "cvd",
      "dicing",
    ]);
  });

  it("runs none of the six a designer does with their own hands", () => {
    const unrun: readonly StepType[] = [
      "chip_prep",
      "cleaning",
      "photolitho",
      "metal_deposition",
      "cmp",
      "custom",
    ];
    for (const type of unrun) expect(anySlotRunsStepType(type)).toBe(false);
  });

  it("runs a coating and an etch only inside a commission, never as a window of their own", () => {
    expect(anySlotRunsStepType("resist_coating")).toBe(false);
    expect(anySlotRunsStepType("etch")).toBe(false);
  });

  it("answers yes for every slot step type, so no window can exist that nothing reaches", () => {
    for (const slotType of SLOT_STEP_TYPES) {
      expect(anySlotRunsStepType(SLOT_STEP_FLOW_TYPE[slotType])).toBe(true);
    }
  });
});

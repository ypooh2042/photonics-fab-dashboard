import { describe, expect, it, vi } from "vitest";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf } from "./testing/flow-editor-stage";

/** What the slot picker shows of its own state: a confirm with nothing to confirm yet, and which rows open. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const COMMISSION = {
  steps: [stepOf(1, 1, "ebeam_litho", { commissionId: 1 })],
  commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
};
const FULL = { kind: "minutes", remainingMinutes: 0, durationMinutes: 60 } as const;

const rows = () => [...stage.page().querySelectorAll<HTMLElement>(".slot-pick-row-name")];
const confirm = () => stage.button(ko("betaBookPickDialogConfirm"));

describe("the slot picker", () => {
  it("draws its confirm faint until a row is chosen, and lets it hold focus either way", async () => {
    stage.show({ ...COMMISSION, slots: [slotOf(1), slotOf(2)] });
    await stage.press(ko("betaBookPickOpen"));
    expect(confirm().dataset.idle).toBe("true");
    expect(confirm().getAttribute("aria-disabled")).toBe("true");
    expect(confirm().disabled).toBe(false);

    await stage.press(rows()[0]);
    expect(confirm().dataset.idle).toBeUndefined();
    expect(confirm().hasAttribute("aria-disabled")).toBe(false);
  });

  it("puts an arrow on a row that opens and none on a full one", async () => {
    stage.show({ ...COMMISSION, slots: [slotOf(1), slotOf(2, { rations: FULL })] });
    await stage.press(ko("betaBookPickOpen"));
    expect(rows().map((row) => row.querySelectorAll("svg").length)).toEqual([1, 0]);
  });
});

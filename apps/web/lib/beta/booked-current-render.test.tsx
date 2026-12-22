import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookingView } from "@/app/(beta)/chips/[id]/BookingPanel";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

/**
 * A booked exposure reads its slot's current and keeps the planned one on its
 * row, so that cancelling shows the plan again and the row says the same.
 */

await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const SLOT = slotOf(1, { beamCurrentNa: 5 });
const BOOKED: BookingView = {
  id: 1,
  window: { slot: SLOT, alongside: [] },
  reservedMinutes: 15,
  slotClosed: false,
  deferredFrom: null,
  warnings: [],
};

function exposure(plannedNa: number | null, booking: BookingView | null): Staged {
  const doses = { exposures: [{ doseUcCm2: 300 }], alignment: "plain" };
  return {
    steps: [
      stepOf(11, 1, "resist_coating", { commissionId: 1 }),
      stepOf(12, 2, "ebeam_litho", {
        commissionId: 1,
        plannedParams: plannedNa === null ? doses : { ...doses, beamCurrentNa: plannedNa },
      }),
      stepOf(13, 3, "etch", { commissionId: 1 }),
    ],
    commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking }],
    slots: [SLOT],
    openStepId: 12,
  };
}

const currentBox = () => stage.page().querySelector<HTMLInputElement>('[name="beamCurrentNa"]')!.value;
const said = () => stage.page().querySelector(".flow-detail")?.textContent;

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

async function memoSavedWhileBooked(plannedNa: number | null) {
  stage.show(exposure(plannedNa, BOOKED));
  expect(currentBox()).toBe("5");
  await stage.type("stepNote", "먼저 노광");
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const saved = stage.posts().at(-1);
  expect(saved).toMatchObject({ type: "set_step", stepId: 12, note: "먼저 노광" });
  expect(currentBox()).toBe("5");
  return saved?.plannedParams as Record<string, unknown>;
}

describe("a save made while the exposure is booked", () => {
  it("leaves the planned current on the row, which is what the box shows once the booking is gone", async () => {
    expect((await memoSavedWhileBooked(2)).beamCurrentNa).toBe(2);
    stage.show(exposure(2, null));
    expect(currentBox()).toBe("2");
    expect(said()).toContain(ko("betaFlowBeamCurrentPlanned"));
  });

  it("gives no planned current to an exposure that had none", async () => {
    expect(await memoSavedWhileBooked(null)).not.toHaveProperty("beamCurrentNa");
    stage.show(exposure(null, null));
    expect(currentBox()).toBe("");
    expect(said()).toContain(ko("betaFlowBeamCurrentSlotUnknown"));
  });
});

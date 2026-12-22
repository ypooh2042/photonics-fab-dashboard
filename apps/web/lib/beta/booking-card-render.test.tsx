import { describe, expect, it, vi } from "vitest";
import type { BookingView } from "@/app/(beta)/chips/[id]/BookingPanel";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf } from "./testing/flow-editor-stage";

/** What the booking card says before a slot is chosen, once one is, and once one is booked. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const card = () => stage.page().querySelector<HTMLElement>(".book-card")!;

const DICING_SLOT = slotOf(1, { flowStepType: "dicing", slotStepType: "dicing", takesCommission: false });
const COMMISSION = {
  steps: [stepOf(1, 1, "ebeam_litho", { commissionId: 1 })],
  commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
  slots: [slotOf(1), slotOf(2)],
};
const BOOKED: BookingView = {
  id: 1,
  window: { slot: DICING_SLOT, alongside: [] },
  reservedMinutes: null,
  slotClosed: false,
  deferredFrom: null,
  warnings: [],
};

describe("the booking card", () => {
  it("is marked booked only while a booking stands", () => {
    stage.show({ steps: [stepOf(1, 1, "dicing")], slots: [DICING_SLOT] });
    expect(card().dataset.booked).toBeUndefined();
    stage.show({ steps: [stepOf(1, 1, "dicing", { booking: BOOKED })], slots: [DICING_SLOT] });
    expect(card().dataset.booked).toBe("true");
  });

  it("stops saying no slot is named once one is chosen, and says the choice is not a booking", async () => {
    stage.show(COMMISSION);
    expect(card().textContent).toContain(ko("betaBookUnslottedWarning"));

    await stage.pickFirstSlot();
    expect(card().textContent).not.toContain(ko("betaBookUnslottedWarning"));
    expect(card().querySelector(".notice-warn")?.textContent).toBe(ko("betaBookChosenNotBooked"));
    expect(card().dataset.unslotted).toBe("true");
    stage.button(ko("betaBookPickAgain"));
  });

  it("says the same of a step that books on its own, with no warning box", async () => {
    stage.show({ steps: [stepOf(1, 1, "dicing")], slots: [DICING_SLOT] });
    expect(card().textContent).not.toContain(ko("betaBookChosenNotBooked"));

    await stage.pickFirstSlot();
    expect(card().textContent).toContain(ko("betaBookChosenNotBooked"));
    expect(card().querySelector(".notice-warn")).toBeNull();
  });
});

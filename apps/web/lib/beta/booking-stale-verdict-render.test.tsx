import { describe, expect, it, vi } from "vitest";
import type { BookingBlock } from "./booking-verdict";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

/** The verdict on screen is the one for the slot that is chosen. */

await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const card = () => stage.page().querySelector<HTMLElement>(".book-card")!;
const offersCommit = () =>
  [...card().querySelectorAll("button")].some((one) => one.textContent === ko("betaBookCommit"));

const EXPOSURE_ID = 12;
const BODY: Staged = {
  steps: [
    stepOf(1, 1, "chip_prep", { plannedParams: { thicknessUm: 500 } }),
    stepOf(11, 2, "resist_coating", { commissionId: 1 }),
    stepOf(EXPOSURE_ID, 3, "ebeam_litho", {
      commissionId: 1,
      plannedParams: { exposures: [{ doseUcCm2: 300 }], alignment: "plain" },
    }),
    stepOf(13, 4, "etch", { commissionId: 1 }),
  ],
  commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
  slots: [slotOf(1), slotOf(2)],
  openStepId: EXPOSURE_ID,
};

const verdictOf = (body: Readonly<Record<string, unknown>>, blocks: readonly BookingBlock[]) =>
  Response.json({
    preflight: {
      slotId: body.slotId,
      subject: body.subject,
      coveredSteps: 1,
      hold: null,
      checks: [],
      warnings: [],
      blocks,
    },
  });

async function pickSlot(opener: "betaBookPickOpen" | "betaBookPickAgain", nth: number) {
  await stage.press(ko(opener));
  await stage.press(stage.page().querySelectorAll<HTMLElement>(".slot-pick-row-name")[nth]);
  await stage.press(ko("betaBookPickDialogConfirm"));
}

describe("the answer for a slot picked before the one now chosen", () => {
  it("is dropped when it arrives last", async () => {
    let landFirst: () => void = () => {};
    stage.show(BODY);
    stage.answerWith((body) => {
      if (body.type !== "preflight") return null;
      if (body.slotId === 2) return verdictOf(body, []);
      return new Promise<Response>((resolve) => {
        landFirst = () => resolve(verdictOf(body, [{ kind: "thickness_missing" }]));
      });
    });
    await pickSlot("betaBookPickOpen", 0);
    await pickSlot("betaBookPickAgain", 1);
    expect(offersCommit()).toBe(true);
    await stage.settle(() => landFirst());
    expect(offersCommit()).toBe(true);
  });

  it("does not end the wait for the one now chosen when it arrives first", async () => {
    const land = new Map<unknown, () => void>();
    stage.show(BODY);
    stage.answerWith((body) =>
      body.type === "preflight"
        ? new Promise<Response>((resolve) => land.set(body.slotId, () => resolve(verdictOf(body, []))))
        : null,
    );
    await pickSlot("betaBookPickOpen", 0);
    await pickSlot("betaBookPickAgain", 1);
    await stage.settle(() => land.get(1)?.());
    expect(offersCommit()).toBe(false);
    expect(card().textContent).toContain(ko("betaBookChecking"));
    await stage.settle(() => land.get(2)?.());
    expect(offersCommit()).toBe(true);
  });
});

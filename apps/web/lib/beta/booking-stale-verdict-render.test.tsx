import { describe, expect, it, vi } from "vitest";
import type { BookingBlock, BookingHoldView } from "./booking-verdict";
import { BODY_MADE_AT, flowStage, ko, refusal, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

/** The verdict on screen is the one for the slot that is chosen, at the values the boxes hold, or there is none. */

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

const verdictOf = (
  body: Readonly<Record<string, unknown>>,
  blocks: readonly BookingBlock[],
  hold: BookingHoldView | null = null,
) =>
  Response.json({
    preflight: {
      slotId: body.slotId,
      subject: body.subject,
      coveredSteps: 1,
      hold,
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

describe("a verdict whose ground has gone", () => {
  const exposureAt = (doseUcCm2: number): Staged => ({
    ...BODY,
    steps: BODY.steps.map((step) =>
      step.id === EXPOSURE_ID
        ? { ...step, plannedParams: { exposures: [{ doseUcCm2 }], alignment: "plain" } }
        : step,
    ),
  });

  it("goes once the dose it was read at is changed, and says to pick the slot again", async () => {
    stage.show({ ...BODY, blocks: [{ kind: "thickness_missing" }] });
    await stage.pickFirstSlot();
    expect(card().querySelector(".book-block")).not.toBeNull();
    await stage.type("doseUcCm21", "600");
    expect(card().querySelector(".book-block")).toBeNull();
    expect(card().textContent).toContain(ko("betaBookValuesChanged"));
  });

  it("stays through the save and the refresh of a value typed before the slot was picked", async () => {
    stage.show(BODY);
    await stage.type("doseUcCm21", "600");
    await stage.pickFirstSlot();
    expect(stage.posts().map((post) => post.type)).toEqual(["set_step", "preflight"]);
    expect(offersCommit()).toBe(true);
    stage.show(exposureAt(600));
    expect(offersCommit()).toBe(true);
  });

  it("goes when a refresh brings a dose another page saved", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    stage.show(exposureAt(600));
    expect(offersCommit()).toBe(false);
  });

  it("goes when that refresh comes after the step's own memo was saved here", async () => {
    stage.show(BODY);
    await stage.type("stepNote", "천천히");
    await stage.pickFirstSlot();
    expect(offersCommit()).toBe(true);
    stage.show(exposureAt(600));
    expect(offersCommit()).toBe(false);
    expect(card().textContent).toContain(ko("betaBookValuesChanged"));
    await stage.pickFirstSlotAgain();
    expect(offersCommit()).toBe(true);
  });

  it("goes when the slot is put at another current while it stays open", async () => {
    stage.show({ ...BODY, slots: [slotOf(1, { beamCurrentNa: 1 })] });
    await stage.pickFirstSlot();
    expect(offersCommit()).toBe(true);
    stage.show({ ...BODY, slots: [slotOf(1, { beamCurrentNa: 5 })] });
    expect(offersCommit()).toBe(false);
  });

  it("stays when only the memo changes, which no booking reads", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    await stage.type("stepNote", "천천히");
    expect(offersCommit()).toBe(true);
  });

  it("goes when a refresh no longer offers the slot", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    stage.show({ ...BODY, slots: [] });
    expect(offersCommit()).toBe(false);
    expect(card().textContent).not.toContain(ko("betaBookClear"));
    expect(card().textContent).not.toContain(ko("betaBookValuesChanged"));
  });

  it("books nothing when the dose changes while the press waits for a save", async () => {
    let land: () => void = () => {};
    stage.show(BODY);
    await stage.pickFirstSlot();
    await stage.type("stepNote", "천천히");
    stage.answerWith((body) =>
      body.type === "set_step"
        ? new Promise<Response>((resolve) => {
            land = () => resolve(Response.json({ step: null }));
          })
        : null,
    );
    await stage.press(ko("betaBookCommit"));
    stage.answerWith(() => null);
    await stage.type("doseUcCm21", "600");
    await stage.settle(() => land());
    expect(stage.posts().map((post) => post.type)).toEqual(["preflight", "set_step", "set_step"]);
    expect(card().textContent).toContain(ko("betaBookValuesChanged"));
  });

  it("goes when the server refuses the booking it cleared", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    stage.answerWith((body) => (body.type === "book" ? refusal("stale_state") : null));
    await stage.press(ko("betaBookCommit"));
    expect(offersCommit()).toBe(false);
    expect(card().textContent).toContain(ko("betaErrStaleState"));
  });
});

describe("a booking the server finds at other minutes than the ones shown", () => {
  const holding = (reservedMinutes: number): BookingHoldView => ({
    kind: "minutes",
    remainingMinutes: 180,
    reservation: {
      reservedMinutes,
      calculatedSeconds: reservedMinutes * 60,
      maxSeconds: reservedMinutes * 60,
      patternAreaUm2: 1000,
      patternLayerCount: 1,
      dosesUcCm2: [300],
    },
  });

  it("sends the minutes shown, and offers nothing to press until the slot is picked again", async () => {
    let minutes = 15;
    stage.show(BODY);
    stage.answerWith((body) => {
      if (body.type === "preflight") return verdictOf(body, [], holding(minutes));
      return body.type === "book" ? refusal("booking_changed") : null;
    });
    await stage.pickFirstSlot();
    minutes = 27;
    await stage.press(ko("betaBookCommit"));
    expect(stage.posts().map((post) => post.type)).toEqual(["preflight", "book"]);
    expect(stage.posts()[1]).toMatchObject({ type: "book", shownMinutes: 15 });
    expect(card().textContent).toContain(ko("betaErrBookingChanged"));
    expect(offersCommit()).toBe(false);
    await stage.pickFirstSlotAgain();
    expect(card().textContent).toContain("27");
    await stage.press(ko("betaBookCommit"));
    expect(stage.posts().at(-1)).toMatchObject({ type: "book", shownMinutes: 27 });
  });

  it("shows why where the refusal is one of the rules", async () => {
    let blocks: readonly BookingBlock[] = [];
    stage.show(BODY);
    stage.answerWith((body) => {
      if (body.type === "preflight") return verdictOf(body, blocks);
      return body.type === "book" ? refusal("booking_refused") : null;
    });
    await stage.pickFirstSlot();
    blocks = [{ kind: "thickness_missing" }];
    await stage.press(ko("betaBookCommit"));
    expect(card().textContent).toContain(ko("betaErrBookingRefused"));
    expect(card().querySelector(".book-block")).not.toBeNull();
    expect(offersCommit()).toBe(false);
  });
});

describe("the marker for an unsaved edit", () => {
  it("clears when the row says the same with the keys of a dose in another order", async () => {
    const layers = [{ layer: 1, datatype: 0 }];
    const withDose = (dose: Record<string, unknown>): Staged => ({
      ...BODY,
      steps: BODY.steps.map((step) =>
        step.id === EXPOSURE_ID ? { ...step, plannedParams: { exposures: [dose], alignment: "plain" } } : step,
      ),
    });
    const marker = () => stage.page().querySelector(".flow-rail")?.textContent;
    stage.show(withDose({ layers, doseUcCm2: 300 }));
    await stage.type("doseUcCm21", "600");
    expect(marker()).toContain(ko("betaFlowUnsaved"));
    stage.show(withDose({ doseUcCm2: 600, layers }));
    expect(marker()).not.toContain(ko("betaFlowUnsaved"));
  });
});

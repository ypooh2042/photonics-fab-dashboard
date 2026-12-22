import { describe, expect, it, vi } from "vitest";
import {
  BODY_MADE_AT,
  STEP_MADE_AT,
  flowStage,
  ko,
  refusal,
  slotOf,
  stepOf,
  type Staged,
} from "./testing/flow-editor-stage";

/** A booking is priced off the stored row, so nothing is judged or booked while a box holds what the row does not. */

// Before react-dom loads, which decides once, at import, whether a text box's
// `input` event exists, and without a DOM never listens for it.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const COAT_ID = 11;
const EXPOSURE_ID = 12;
const card = () => stage.page().querySelector<HTMLElement>(".book-card")!;
const asked = () => stage.posts().filter((post) => post.type === "preflight" || post.type === "book");
const row = (id: number) =>
  stage.page().querySelector<HTMLElement>(`[data-grip="${id}"]`)!.closest(".step-row")!.querySelector<HTMLElement>(".step-pick")!;

const revert = () => stage.page().querySelector<HTMLElement>(`[aria-label$="${ko("betaFlowRevert")}"]`)!;

const BODY: Staged = {
  steps: [
    stepOf(1, 1, "cleaning"),
    stepOf(2, 2, "chip_prep", { plannedParams: { thicknessUm: 500 } }),
    stepOf(COAT_ID, 3, "resist_coating", { commissionId: 1 }),
    stepOf(EXPOSURE_ID, 4, "ebeam_litho", {
      commissionId: 1,
      plannedParams: { exposures: [{ doseUcCm2: 300 }], alignment: "plain" },
    }),
    stepOf(13, 5, "etch", { commissionId: 1 }),
  ],
  commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
  slots: [slotOf(1)],
  openStepId: EXPOSURE_ID,
};

const failSaves = () =>
  stage.answerWith((body) => (body.type === "set_step" ? refusal("internal") : null));

describe("booking over a value that is not saved", () => {
  it("asks for no verdict while an emptied dose is held, and says which step holds it", async () => {
    stage.show(BODY);
    await stage.type("doseUcCm21", "");
    await stage.pickFirstSlot();
    expect(asked()).toEqual([]);
    expect(card().textContent).toContain(ko("betaBookUnsavedHeld"));
    expect(card().textContent).toContain(`${ko("betaFlowStepWord")} 4`);
  });

  it("asks for no verdict when the save is refused, and says the save failed", async () => {
    stage.show(BODY);
    failSaves();
    await stage.type("doseUcCm21", "600");
    await stage.pickFirstSlot();
    expect(stage.posts().map((post) => post.type)).toEqual(["set_step"]);
    expect(card().textContent).toContain(ko("betaBookUnsavedFailed"));
  });

  it("does not book on a verdict read before the dose was emptied", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    stage.button(ko("betaBookCommit"));
    failSaves();
    await stage.type("doseUcCm21", "600");
    const commit = [...card().querySelectorAll("button")].find(
      (one) => one.textContent === ko("betaBookCommit"),
    );
    if (commit !== undefined) await stage.press(commit);
    expect(asked().map((post) => post.type)).toEqual(["preflight"]);
  });

  it("remembers a refused dose after another step of the body is edited and saved", async () => {
    stage.show(BODY);
    stage.answerWith((body) =>
      body.type === "set_step" && body.stepId === EXPOSURE_ID ? refusal("internal") : null,
    );
    await stage.type("doseUcCm21", "600");
    await stage.press(row(COAT_ID));
    await stage.type("stepNote", "천천히");
    await stage.pickFirstSlot();
    expect(asked()).toEqual([]);
    expect(card().textContent).toContain(`${ko("betaFlowStepWord")} 4`);
  });

  it("asks once the refused save lands on the retry", async () => {
    stage.show(BODY);
    failSaves();
    await stage.type("doseUcCm21", "600");
    await stage.pickFirstSlot();
    stage.answerWith(() => null);
    await stage.pickFirstSlotAgain();
    expect(asked().map((post) => post.type)).toEqual(["preflight"]);
    expect(card().textContent).not.toContain(ko("betaBookUnsavedFailed"));
  });

  it("is not stopped by a step the booking does not read", async () => {
    stage.show({ ...BODY, openStepId: 1 });
    stage.answerWith((body) => (body.type === "set_step" ? refusal("internal") : null));
    await stage.type("stepNote", "두 번");
    await stage.press(row(EXPOSURE_ID));
    await stage.pickFirstSlot();
    expect(asked().map((post) => post.type)).toEqual(["preflight"]);
  });

  it.each(["typed back", "reverted"])("sends the last value when the box is %s while the first save is out", async (how) => {
    let land: (response: Response) => void = () => {};
    let held = 0;
    stage.show(BODY);
    stage.answerWith((body) => {
      if (body.type !== "set_step") return null;
      held += 1;
      return held === 1 ? new Promise<Response>((resolve) => (land = resolve)) : null;
    });
    await stage.type("doseUcCm21", "600");
    const picked = stage.pickFirstSlot();
    await picked;
    if (how === "reverted") await stage.press(revert());
    else await stage.type("doseUcCm21", "300");
    await stage.settle(() => land(Response.json({ step: null })));
    const doses = stage
      .posts()
      .filter((post) => post.type === "set_step")
      .map((post) => (post.plannedParams as { exposures: { doseUcCm2: number }[] }).exposures[0].doseUcCm2);
    expect(doses).toEqual([600, 300]);
  });
});

/** A save can land and lose its answer or run ahead of its refresh, and the row then holds what the box no longer does. */
describe("a save the page has not heard the whole of", () => {
  const savedDoses = () =>
    stage
      .posts()
      .filter((post) => post.type === "set_step")
      .map((post) => (post.plannedParams as { exposures: { doseUcCm2: number }[] }).exposures[0].doseUcCm2);

  async function loseTheAnswer() {
    stage.show(BODY);
    failSaves();
    await stage.type("doseUcCm21", "600");
    await stage.pickFirstSlot();
    expect(savedDoses()).toEqual([600]);
  }

  it("is written over when the box goes back to the value before it", async () => {
    await loseTheAnswer();
    stage.answerWith(() => null);
    await stage.type("doseUcCm21", "300");
    await stage.pickFirstSlotAgain();
    expect(savedDoses()).toEqual([600, 300]);
    expect(asked().map((post) => post.type)).toEqual(["preflight"]);
  });

  it("is written over when the edit is reverted, and holds the booking up until it is", async () => {
    await loseTheAnswer();
    await stage.press(revert());
    await stage.pickFirstSlotAgain();
    expect(asked()).toEqual([]);
    stage.answerWith(() => null);
    await stage.pickFirstSlotAgain();
    expect(savedDoses()).toEqual([600, 300, 300]);
    expect(asked().map((post) => post.type)).toEqual(["preflight"]);
  });

  it("is not written at all by a revert of what was never sent, though the page closes at once", async () => {
    stage.show(BODY);
    await stage.type("doseUcCm21", "");
    await stage.press(revert());
    expect(stage.leave()).toBe(0);
    expect(stage.posts()).toEqual([]);
  });

  it("goes back when the edit is reverted between the save and its refresh", async () => {
    stage.show(BODY);
    await stage.type("doseUcCm21", "600");
    await stage.pickFirstSlot();
    await stage.press(revert());
    await stage.pickFirstSlotAgain();
    expect(savedDoses()).toEqual([600, 300]);
  });
});

/** An id goes to the next row made once its own is deleted, so an edit names the row it was typed over. */
describe("an edit waiting for a row that has gone", () => {
  const LATER = "2026-01-05 03:00:00";
  const withCvd = (createdAt: string): Staged => ({
    steps: [stepOf(1, 1, "cleaning"), stepOf(2, 2, "cvd", { createdAt })],
    openStepId: 2,
  });

  it("says which row it was typed over", async () => {
    stage.show(withCvd(STEP_MADE_AT));
    await stage.type("stepNote", "천천히");
    await stage.press(row(1));
    expect(stage.posts()).toEqual([
      expect.objectContaining({
        type: "set_step",
        stepId: 2,
        seen: { chipId: 1, stepType: "cvd", createdAt: STEP_MADE_AT },
      }),
    ]);
  });

  it("is neither sent to nor drawn on the row that took the id", async () => {
    stage.show(withCvd(STEP_MADE_AT));
    failSaves();
    await stage.type("stepNote", "천천히");
    await stage.press(row(1));
    stage.answerWith(() => null);
    stage.show(withCvd(LATER));
    await stage.type("stepNote", "두 번");
    await stage.press(row(2));
    expect(stage.posts().map((post) => post.stepId)).toEqual([2, 1]);
    expect(stage.page().querySelector<HTMLTextAreaElement>('[name="stepNote"]')!.value).toBe("");
  });
});

describe("copying a step whose edit is not saved", () => {
  it("does not copy the values the row still holds, and says so", async () => {
    stage.show(BODY);
    failSaves();
    await stage.type("doseUcCm21", "600");
    await stage.press(ko("betaFlowDuplicateCommission"));
    expect(stage.posts().map((post) => post.type)).toEqual(["set_step"]);
    expect(stage.page().querySelector(".flow-detail")?.textContent).toContain(ko("betaFlowDuplicateUnsaved"));
  });
});

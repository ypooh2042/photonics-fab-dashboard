import { describe, expect, it, vi } from "vitest";
import { BODY_MADE_AT, flowStage, ko, refusal, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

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

  it("sends the last value when the box is put back while the first save is out", async () => {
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
    await stage.type("doseUcCm21", "300");
    await stage.settle(() => land(Response.json({ step: null })));
    const doses = stage
      .posts()
      .filter((post) => post.type === "set_step")
      .map((post) => (post.plannedParams as { exposures: { doseUcCm2: number }[] }).exposures[0].doseUcCm2);
    expect(doses).toEqual([600, 300]);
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

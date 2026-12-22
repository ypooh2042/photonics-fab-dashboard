import { describe, expect, it, vi } from "vitest";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

/** Two presses of one button while the autosave they both wait for is still out, which write what one press writes. */

await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();

const BODY: Staged = {
  steps: [
    stepOf(1, 1, "cleaning"),
    stepOf(11, 2, "resist_coating", { commissionId: 1 }),
    stepOf(12, 3, "ebeam_litho", { commissionId: 1 }),
    stepOf(13, 4, "etch", { commissionId: 1 }),
  ],
  commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
  slots: [slotOf(1)],
  openStepId: 11,
};

/** Holds every save until the test lets it land. */
function holdSaves(): () => Promise<void> {
  let land: () => void = () => {};
  stage.answerWith((body) =>
    body.type === "set_step"
      ? new Promise<Response>((resolve) => (land = () => resolve(Response.json({ step: null }))))
      : null,
  );
  return () => stage.settle(() => land());
}

const sent = () => stage.posts().map((post) => post.type);

describe("pressing twice while the autosave is out", () => {
  it("adds one chip prep", async () => {
    stage.show({ ...BODY, blocks: [{ kind: "thickness_missing" }] });
    await stage.pickFirstSlot();
    const land = holdSaves();
    await stage.type("stepNote", "천천히");
    const add = stage.button(ko("betaBookFixAddPrep"));
    await stage.press(add);
    await stage.press(add);
    await land();
    expect(sent()).toEqual(["preflight", "set_step", "add_step"]);
  });

  it("adds one step from the list", async () => {
    stage.show(BODY);
    const land = holdSaves();
    await stage.type("stepNote", "천천히");
    await stage.press(stage.page().querySelector<HTMLElement>(".rail-foot > [aria-expanded]")!);
    const cvd = stage.page().querySelectorAll<HTMLElement>(".type-list > button")[0];
    await stage.press(cvd);
    await stage.press(cvd);
    await land();
    expect(sent().filter((type) => type === "add_step")).toHaveLength(1);
  });

  it("makes one copy", async () => {
    stage.show(BODY);
    const land = holdSaves();
    await stage.type("stepNote", "천천히");
    const copy = stage.button(ko("betaFlowDuplicateCommission"));
    await stage.press(copy);
    await stage.press(copy);
    await land();
    expect(sent()).toEqual(["set_step", "duplicate_step"]);
  });

  it("books once", async () => {
    stage.show(BODY);
    await stage.pickFirstSlot();
    const land = holdSaves();
    await stage.type("stepNote", "천천히");
    const commit = stage.button(ko("betaBookCommit"));
    await stage.press(commit);
    await stage.press(commit);
    await land();
    expect(sent()).toEqual(["preflight", "set_step", "book"]);
  });

  it("can be pressed again once the first press has been answered", async () => {
    stage.show(BODY);
    await stage.press(ko("betaFlowDuplicateCommission"));
    await stage.press(ko("betaFlowDuplicateCommission"));
    expect(sent()).toEqual(["duplicate_step", "duplicate_step"]);
  });
});

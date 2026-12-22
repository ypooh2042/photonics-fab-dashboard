import { describe, expect, it, vi } from "vitest";
import type { StepType } from "./step-registry";
import { BODY_MADE_AT, flowStage, ko, slotOf, stepOf, type Staged } from "./testing/flow-editor-stage";

/** Pressing the button under a refused booking, from the refusal to the place it goes. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const EXPOSURE_ID = 12;

/** A commission behind these steps, open on its exposure. */
function commissionAfter(...before: readonly StepType[]): Staged {
  const at = before.length;
  return {
    steps: [
      ...before.map((stepType, index) => stepOf(index + 1, index + 1, stepType)),
      stepOf(11, at + 1, "resist_coating", { commissionId: 1 }),
      stepOf(EXPOSURE_ID, at + 2, "ebeam_litho", { commissionId: 1 }),
      stepOf(13, at + 3, "etch", { commissionId: 1 }),
    ],
    commissions: [{ id: 1, createdAt: BODY_MADE_AT, booking: null }],
    slots: [slotOf(1)],
    openStepId: EXPOSURE_ID,
  };
}

describe("the way on from a refused booking", () => {
  it("opens the prep step the thickness is read from", async () => {
    stage.show({ ...commissionAfter("chip_prep", "cleaning"), blocks: [{ kind: "thickness_missing" }] });
    await stage.pickFirstSlot();
    await stage.press(ko("betaBookFixOpenPrep"));
    expect(stage.page().querySelector(".step-title h1")?.textContent).toBe(ko("betaStepChipPrep"));
    expect(stage.posts().map((post) => post.type)).toEqual(["preflight"]);
  });

  it("adds the missing prep step at the front of a flow nothing is done on", async () => {
    stage.show({ ...commissionAfter("cleaning"), blocks: [{ kind: "thickness_missing" }] });
    await stage.pickFirstSlot();
    expect(stage.page().querySelector(".book-block")?.textContent).toContain(
      ko("betaBookBlockThicknessNoPrep"),
    );
    await stage.press(ko("betaBookFixAddPrep"));
    expect(stage.posts().at(-1)).toEqual({
      type: "add_step",
      chipId: 1,
      stepType: "chip_prep",
      atPosition: 1,
    });
  });

  it("adds it behind the steps already done, so the flow stays as far along as it was", async () => {
    const staged = commissionAfter("cleaning", "cvd");
    stage.show({
      ...staged,
      steps: staged.steps.map((step) => ({ ...step, done: step.position === 1 })),
      blocks: [{ kind: "thickness_missing" }],
    });
    await stage.pickFirstSlot();
    await stage.press(ko("betaBookFixAddPrep"));
    expect(stage.posts().at(-1)).toMatchObject({ type: "add_step", stepType: "chip_prep", atPosition: 2 });
  });

  it("opens the exposure and names its number as they stand after a move", async () => {
    const [cleaning, coat, exposure, etch] = commissionAfter("cleaning").steps;
    const staged: Staged = {
      ...commissionAfter("cleaning"),
      openStepId: coat.id,
      blocks: [{ kind: "dose_missing", position: 3 }],
    };
    stage.show(staged);
    await stage.pickFirstSlot();
    const figures = () => stage.page().querySelector(".book-block .book-figures")?.textContent;
    expect(figures()).toBe(`${ko("betaFlowStepWord")} 3`);

    stage.show({
      ...staged,
      steps: [coat, exposure, etch, cleaning].map((step, at) => ({ ...step, position: at + 1 })),
    });
    expect(figures()).toBe(`${ko("betaFlowStepWord")} 2`);
    await stage.press(ko("betaBookFixOpenExposure"));
    expect(stage.page().querySelector(".step-title h1")?.textContent).toBe(ko("betaStepEbeamLitho"));
  });

  it("opens the layout list for a chip that has none", async () => {
    stage.show({
      ...commissionAfter("chip_prep"),
      layout: { kind: "none" },
      blocks: [{ kind: "layout_missing" }],
    });
    await stage.pickFirstSlot();
    await stage.press(ko("betaBookFixChooseLayout"));
    expect(stage.page().querySelector("dialog[open] h2")?.textContent).toBe(ko("betaFlowLayoutEdit"));
  });

  it("leaves the keyboard on the slot picker once the layout is chosen", async () => {
    const staged: Staged = { ...commissionAfter("chip_prep"), blocks: [{ kind: "layout_missing" }] };
    stage.show({ ...staged, layout: { kind: "none" } });
    await stage.pickFirstSlot();
    stage.button(ko("betaBookFixChooseLayout")).focus();
    stage.show({ ...staged, layout: { kind: "linked", id: 1, name: "a.gds" } });
    expect(stage.page().activeElement?.textContent).toBe(ko("betaBookPickOpen"));
  });
});

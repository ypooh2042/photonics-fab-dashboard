import { describe, expect, it, vi } from "vitest";
import { flowStage, ko, stepOf } from "./testing/flow-editor-stage";

/**
 * The narrow page's one button between the list and the open step. jsdom lays
 * nothing out, so what the stylesheet hides is not asked here, only where the
 * button leads and where focus lands.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const STEPS = [stepOf(1, 1, "chip_prep"), stepOf(2, 2, "cleaning"), stepOf(3, 3, "etch")];

const pane = () => stage.page().querySelector<HTMLElement>(".flow-shell")!.dataset.pane;
const pager = () => stage.page().querySelector(".flow-pager button");
const focused = () => stage.page().activeElement;

describe("the button between the list and the open step", () => {
  it("opens the chosen step from the list, and goes back to the list from the step", async () => {
    stage.show({ steps: STEPS, openStepId: 2 });
    expect(pane()).toBe("rail");

    await stage.press(ko("betaFlowOpenSelected"));
    expect(pane()).toBe("detail");
    expect(focused()?.textContent).toBe(ko("betaStepCleaning"));
    expect(focused()?.tagName).toBe("H1");

    await stage.press(ko("betaFlowRailHeading"));
    expect(pane()).toBe("rail");
    expect(focused()?.getAttribute("aria-current")).toBe("true");
    expect(focused()?.textContent).toContain(ko("betaStepCleaning"));
  });

  it("takes focus from nobody when the page opens", () => {
    stage.show({ steps: STEPS });
    expect(focused()).toBe(stage.page().body);
  });

  it("is not drawn over a list with nothing chosen", async () => {
    stage.show({ steps: STEPS, openStepId: 3 });
    expect(pager()).not.toBeNull();
    // The chosen step went, which a refresh after another tab's delete does.
    stage.show({ steps: STEPS.slice(0, 2), openStepId: 3 });
    expect(pager()).toBeNull();
  });
});

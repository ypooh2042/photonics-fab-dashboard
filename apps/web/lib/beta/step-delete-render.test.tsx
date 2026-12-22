import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { holdsAnything, type StepHoldings } from "./step-holds";
import { BODY_MADE_AT, flowStage, ko, refusal, slotOf, STEP_MADE_AT, stepOf } from "./testing/flow-editor-stage";

/** What a step's delete says before it is confirmed, and the arrow on the button that adds one. */

await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const stage = flowStage();
const said = () => stage.page().querySelector(".flow-detail")?.textContent ?? "";

const EMPTY: StepHoldings = {
  params: {},
  materials: {},
  actual: null,
  note: null,
  equipmentId: null,
  measuredEquipmentId: null,
  hasRequestFile: false,
};

describe("whether a step holds anything", () => {
  it("reads an emptied box, an empty list and a blank memo as nothing", () => {
    expect(holdsAnything(EMPTY)).toBe(false);
    expect(
      holdsAnything({ ...EMPTY, params: { durationS: undefined, stages: [{}] }, actual: {}, note: " " }),
    ).toBe(false);
    expect(holdsAnything({ ...EMPTY, materials: { resist: { kind: "typed", text: "" } } })).toBe(false);
  });

  it.each<[string, Partial<StepHoldings>]>([
    ["a planned figure", { params: { stages: [{ rpm: 4000 }] } }],
    ["a recorded no", { params: { rfAshing: false } }],
    ["a material", { materials: { resist: { kind: "listed", optionId: 1 } } }],
    ["a measured figure", { actual: { depthNm: 0 } }],
    ["a memo", { note: "다시 할 것" }],
    ["a machine", { equipmentId: 3 }],
    ["a measuring machine", { measuredEquipmentId: 3 }],
    ["a request document", { hasRequestFile: true }],
  ])("counts %s", (_what, over) => {
    expect(holdsAnything({ ...EMPTY, ...over })).toBe(true);
  });
});

describe("deleting a step", () => {
  it("asks under another name, says the values go too, and deletes on the second press", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning", { note: "두 번 헹굼" })] });
    expect(said()).not.toContain(ko("betaFlowDeleteWarning"));

    await stage.press(ko("betaFlowDelete"));
    expect(said()).toContain(ko("betaFlowDeleteWarning"));
    expect(stage.posts()).toEqual([]);

    await stage.press(ko("betaDeleteConfirm"));
    expect(stage.posts()).toEqual([
      { type: "delete_step", stepId: 1, seen: { chipId: 1, stepType: "cleaning", createdAt: STEP_MADE_AT } },
    ]);
  });

  it("does not speak of values on a step that holds none", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning")] });
    await stage.press(ko("betaFlowDelete"));
    stage.button(ko("betaDeleteConfirm"));
    expect(said()).not.toContain(ko("betaFlowDeleteWarning"));
  });

  it("speaks of a memo the row still holds although its box was just emptied", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning", { note: "두 번 헹굼" })] });
    await stage.type("stepNote", "");
    await stage.press(ko("betaFlowDelete"));
    expect(said()).toContain(ko("betaFlowDeleteWarning"));
  });

  it("speaks of a memo typed a moment ago that no row holds yet", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning")] });
    await stage.type("stepNote", "두 번 헹굼");
    await stage.press(ko("betaFlowDelete"));
    expect(said()).toContain(ko("betaFlowDeleteWarning"));
  });

  it("speaks for the whole commission from whichever member is open", async () => {
    stage.show({
      steps: [
        stepOf(1, 1, "resist_coating", { commissionId: 7 }),
        stepOf(2, 2, "ebeam_litho", { commissionId: 7, note: "300" }),
        stepOf(3, 3, "etch", { commissionId: 7 }),
      ],
      commissions: [{ id: 7, createdAt: BODY_MADE_AT, booking: null }],
      openStepId: 3,
    });
    await stage.press(ko("betaFlowDeleteCommission"));
    expect(said()).toContain(ko("betaFlowDeleteCommissionWarning"));
    await stage.press(ko("betaDeleteConfirm"));
    expect(stage.posts()).toEqual([
      { type: "delete_commission", commissionId: 7, seen: { chipId: 1, createdAt: BODY_MADE_AT } },
    ]);
  });
});

describe("a delete the server refuses", () => {
  const box = () => stage.page().querySelector<HTMLInputElement>('[name="stepNote"]')!;

  async function deleteOverTypedMemo(code: string) {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    stage.show({ steps: [stepOf(1, 1, "chip_prep")] });
    stage.answerWith((body) => (body.type === "delete_step" ? refusal(code) : null));
    await stage.type("stepNote", "모서리 조심");
    await stage.press(ko("betaFlowDelete"));
    await stage.press(ko("betaDeleteConfirm"));
  }

  it("leaves the memo in its box, and saves it", async () => {
    try {
      await deleteOverTypedMemo("commission_booked");
      expect(said()).toContain(ko("betaErrCommissionBooked"));
      expect(box().value).toBe("모서리 조심");
      expect(stage.posts().map((post) => post.type)).toEqual(["delete_step"]);
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(stage.posts().at(-1)).toMatchObject({ type: "set_step", stepId: 1, note: "모서리 조심" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the memo in its box and writes it nowhere when the id is another row's by now", async () => {
    try {
      await deleteOverTypedMemo("stale_state");
      expect(box().value).toBe("모서리 조심");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(stage.posts().map((post) => post.type)).toEqual(["delete_step"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the step open after a delete", () => {
  const title = () => stage.page().querySelector(".step-title h1")?.textContent;
  const body = [
    stepOf(11, 2, "resist_coating", { commissionId: 7 }),
    stepOf(12, 3, "ebeam_litho", { commissionId: 7 }),
    stepOf(13, 4, "etch", { commissionId: 7 }),
  ];
  const commissions = [{ id: 7, createdAt: BODY_MADE_AT, booking: null }];

  async function deleteBody() {
    await stage.press(ko("betaFlowDeleteCommission"));
    await stage.press(ko("betaDeleteConfirm"));
    expect(stage.posts().at(-1)).toMatchObject({ type: "delete_commission" });
  }

  it.each([11, 12, 13])("is the one before a body that ended the flow, deleted from step %i", async (openStepId) => {
    const before = stepOf(1, 1, "cleaning");
    stage.show({ steps: [before, ...body], commissions, openStepId });
    await deleteBody();
    stage.show({ steps: [before], commissions: [] });
    expect(title()).toBe(ko("betaStepCleaning"));
  });

  it("is the one after the body when there is one", async () => {
    stage.show({
      steps: [stepOf(1, 1, "cleaning"), ...body, stepOf(20, 5, "dicing")],
      commissions,
      openStepId: 11,
    });
    await deleteBody();
    stage.show({ steps: [stepOf(1, 1, "cleaning"), stepOf(20, 2, "dicing")], commissions: [] });
    expect(title()).toBe(ko("betaStepDicing"));
  });
});

describe("a delete being confirmed when the step is booked", () => {
  it("has to be asked for again once the booking is cancelled", async () => {
    const booking = {
      id: 1,
      window: { slot: slotOf(1, { flowStepType: "cvd", takesCommission: false }), alongside: [] },
      reservedMinutes: null,
      slotClosed: false,
      deferredFrom: null,
      warnings: [],
    };
    stage.show({ steps: [stepOf(1, 1, "cvd")] });
    await stage.press(ko("betaFlowDelete"));
    stage.button(ko("betaDeleteConfirm"));
    stage.show({ steps: [stepOf(1, 1, "cvd", { booking })] });
    stage.show({ steps: [stepOf(1, 1, "cvd")] });
    stage.button(ko("betaFlowDelete"));
  });
});

describe("deleting from a page that is out of date", () => {
  it("says the page is out of date and leaves the step in place", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning"), stepOf(2, 2, "cvd")] });
    stage.answerWith((body) => (body.type === "delete_step" ? refusal("stale_state") : null));
    await stage.press(ko("betaFlowDelete"));
    await stage.press(ko("betaDeleteConfirm"));
    expect(said()).toContain(ko("betaErrStaleState"));
    expect(stage.page().querySelector(".step-title h1")?.textContent).toBe(ko("betaStepCleaning"));
  });

  it("asks again when a refresh puts another step under the same id", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning")] });
    await stage.press(ko("betaFlowDelete"));
    stage.button(ko("betaDeleteConfirm"));
    stage.show({ steps: [stepOf(1, 1, "cleaning", { createdAt: "2026-01-06 01:00:00" })] });
    stage.button(ko("betaFlowDelete"));
  });
});

describe("the button that opens the step list", () => {
  it("points down at the list it opens underneath, and up once it is open", async () => {
    stage.show({ steps: [stepOf(1, 1, "cleaning")] });
    const button = () => stage.page().querySelector<HTMLElement>(".rail-foot > [aria-expanded]")!;
    expect(button().querySelector(".caret")?.textContent).toBe("▾");
    await stage.press(button());
    expect(button().querySelector(".caret")?.textContent).toBe("▴");
    expect(button().nextElementSibling?.className).toBe("type-list");
  });
});

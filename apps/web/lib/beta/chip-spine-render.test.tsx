import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ChipSpine, { type SpineStep } from "@/app/(beta)/chips/ChipSpine";
import type { Lang } from "@/lib/i18n";
import { labToday } from "./lab-time";
import { NO_SLOT } from "./step-commission";

/** What the line under a flow's chain says at rest, read off rendered markup. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function stepsDoneThrough(doneThrough: number): readonly SpineStep[] {
  return [1, 2, 3].map((position) => ({
    id: position,
    position,
    stepType: "cleaning",
    done: position <= doneThrough,
    standing: { runBy: "designer", slot: NO_SLOT },
  }));
}

function row(steps: readonly SpineStep[], chipClosed: boolean, lang: Lang = "ko") {
  return (
    <LanguageProvider initialLang={lang}>
      <ChipSpine
        chipId={1}
        steps={steps}
        chipClosed={chipClosed}
        rowName="run A3"
        review={{ owed: [], fills: [], instruments: [] }}
      />
    </LanguageProvider>
  );
}

function spineOf(steps: readonly SpineStep[], chipClosed: boolean, lang: Lang = "ko") {
  const html = renderToStaticMarkup(row(steps, chipClosed, lang));
  const document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
  return {
    line: document.querySelector(".spine-peek")?.textContent ?? null,
    date: document.querySelector(".spine-peek time")?.textContent,
    dotName: document.querySelector(".spine-step")?.getAttribute("aria-label"),
    lineInk: document.querySelector(".spine-peek > .fact-ok")?.textContent ?? null,
    heldInk: document.querySelector(".spine-peek > .fact-warn")?.textContent ?? null,
    close: document.querySelector("button:not(.spine-step)")?.textContent ?? null,
    groupName: document.querySelector('[role="group"]')?.getAttribute("aria-label") ?? null,
  };
}

describe("the line under a flow's chain at rest", () => {
  it.each(["booked", "withdrawn"] as const)("keeps only the %s date together without changing either name", (at) => {
    const labDate = labToday();
    const slot = { at, labDate, slotLabelKey: "betaSlotsTimetableCvdOxideLp" } as const;
    const step: SpineStep = {
      ...stepsDoneThrough(0)[0],
      stepType: "cvd",
      standing: { runBy: "designer", slot },
    };
    const spine = spineOf([step], false);

    const verdict = at === "booked" ? "예약됨" : "닫힘";
    const note = `${labDate}\u00a0LP Oxide 500nm 증착\u00a0슬롯\u00a0${verdict}`;
    expect(spine.line).toContain(note);
    expect(spine.groupName).toContain(note);
    expect(spine.dotName).toContain(note);
    expect(spine.date).toBe(labDate);
  });

  it("says 칩 제작 완료 in the ok ink on a closed flow, and the group's name says it too", () => {
    const spine = spineOf(stepsDoneThrough(3), true);
    expect(spine.line).toBe("칩 제작 완료");
    expect(spine.lineInk).toBe("칩 제작 완료");
    expect(spine.groupName).toBe("run A3 · 진행도 · 칩 제작 완료");
    expect(spine.close).toBeNull();
  });

  it("says Chip complete in English", () => {
    expect(spineOf(stepsDoneThrough(3), true, "en").line).toBe("Chip complete");
  });

  it("says 완료 보류됨 in the warning ink on a flow marked to the end and not closed, with 완료 처리 beside it", () => {
    const spine = spineOf(stepsDoneThrough(3), false);
    expect(spine.line).toBe("완료 보류됨");
    expect(spine.heldInk).toBe("완료 보류됨");
    expect(spine.close).toBe("완료 처리");
    expect(spine.groupName).toBe("run A3 · 진행도 · 완료 보류됨");
  });

  it("names the step an open flow is at, and offers no closing", () => {
    const spine = spineOf(stepsDoneThrough(1), false);
    expect(spine.line).toBe("step2. 표면 세정");
    expect(spine.close).toBeNull();
  });
});

describe("완료 처리 under a held flow's chain", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stays put while a dot is pointed at, and asks the closing question", async () => {
    const view = new JSDOM("<!doctype html><body><div id=root></div></body>").window;
    view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    vi.stubGlobal("window", view);
    vi.stubGlobal("document", view.document);
    vi.stubGlobal("HTMLElement", view.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(view.document.getElementById("root")!);
    await act(async () => root.render(row(stepsDoneThrough(3), false)));
    const words = () =>
      [...view.document.querySelectorAll(".spine-peek")].map((one) => one.textContent);
    const close = view.document.querySelector<HTMLElement>("button:not(.spine-step)")!;
    expect(close.getAttribute("aria-label")).toBe("run A3 · 완료 처리");

    await act(async () => view.document.querySelector<HTMLElement>(".spine-step")!.focus());
    expect(words()).toEqual(["완료 보류됨", "step1. 표면 세정"]);
    expect(close.isConnected).toBe(true);

    expect(view.document.querySelector("dialog[open]")).toBeNull();
    await act(async () => close.click());
    expect(view.document.querySelector("dialog[open] h2")?.textContent).toBe(
      "공정을 최종 완료 처리할까요?",
    );
    await act(async () => root.unmount());
  });
});

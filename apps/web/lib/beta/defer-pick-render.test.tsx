import { act, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import DeferPickDialog from "@/app/(beta)/slots/DeferPickDialog";
import HeldDeferral from "@/app/(beta)/slots/holdings/[id]/HeldDeferral";
import type { DeferChoice, DeferDestinations } from "./bookings";
import type { DeferTarget } from "./defer-pick";

// Before react-dom loads, for the reason booking-unsaved-render.test.tsx gives.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
  Object.assign(globalThis, { window, self: window, document: window.document, HTMLElement: window.HTMLElement });
});
const { createRoot } = await import("react-dom/client");
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

/**
 * THE POPUP 다음 런으로 미루기 OPENS, as it paints for a given set of ticks.
 * Static markup, so what is read is what the reader is shown.
 */

const CHOICES = [
  { bookingId: 4, title: "칩 가", requester: { displayName: "가", displayNameEn: null }, reservedMinutes: 10 },
  { bookingId: 9, title: "칩 나", requester: { displayName: "나", displayNameEn: null }, reservedMinutes: 25 },
  { bookingId: 2, title: "칩 다", requester: { displayName: "가", displayNameEn: null }, reservedMinutes: 10 },
] as unknown as readonly DeferChoice[];

const slot = (id: number, when: string, openedByHand: boolean, beamCurrentNa: number | null = 5, takes: unknown[] = []) => ({
  id,
  slotStepType: beamCurrentNa === null ? "cvd" : "ebeam_litho",
  stepTypeKey: beamCurrentNa === null ? "betaSlotsStepCvd" : "betaSlotsStepEbeam",
  when,
  owner: null,
  beamCurrentNa,
  census: null,
  openedByHand,
  minutesLeft: beamCurrentNa === null ? null : 120,
  takes,
});
const AHEAD = {
  inTurn: "machine",
  slots: [
    slot(21, "2030-01-05", true, 5, [
      { bookingId: 4, minutes: 10 },
      { bookingId: 9, minutes: 61 },
      { bookingId: 2, minutes: "unpriceable" },
    ]),
    slot(22, "2030-01-15", false, 20),
  ],
} as unknown as DeferDestinations;
const MUST_PICK = { inTurn: null, slots: [slot(31, "2030-01-05", true, null)] } as unknown as DeferDestinations;
const NOWHERE: DeferDestinations = { inTurn: "machine", slots: [] };

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function popup(
  choices: readonly DeferChoice[],
  picked: readonly number[],
  destinations: DeferDestinations = AHEAD,
  target: DeferTarget = "in-turn",
): Document {
  return documentOf(
    <DeferPickDialog
      open
      subject="e-beam 노광 · 2030-01-01"
      choices={choices}
      picked={new Set(picked)}
      destinations={destinations}
      target={target}
      busy={false}
      failure={null}
      onToggle={() => undefined}
      onToggleAll={() => undefined}
      onTarget={() => undefined}
      onConfirm={() => undefined}
      onClose={() => undefined}
    />,
  );
}

function buttonReading(doc: Document, text: string): HTMLButtonElement | undefined {
  return [...doc.querySelectorAll("button")].find((button) => button.textContent === text);
}

function boxes(doc: Document): HTMLInputElement[] {
  return [...doc.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
}

describe("the popup that chooses which flows move", () => {
  it("opens with 전체 선택 and every flow in the slot's order, nothing ticked", () => {
    const doc = popup(CHOICES, []);
    const labels = [...doc.querySelectorAll("li label")].map((label) => label.textContent);
    expect(labels[0]).toBe("전체 선택");
    expect(labels.slice(1).map((text) => text?.slice(0, 3))).toEqual(["칩 가", "칩 나", "칩 다"]);
    expect(boxes(doc).filter((box) => box.checked)).toEqual([]);
  });

  it("holds 옮기기 back until a flow is ticked", () => {
    expect(buttonReading(popup(CHOICES, []), "옮기기")?.getAttribute("aria-disabled")).toBe("true");
    expect(buttonReading(popup(CHOICES, [9]), "옮기기")?.hasAttribute("aria-disabled")).toBe(false);
  });

  it("ticks 전체 선택 once every flow is ticked", () => {
    const doc = popup(CHOICES, [4, 9, 2]);
    expect(boxes(doc).map((box) => box.checked)).toEqual([true, true, true, true]);
  });

  it("says the slot holds nothing and offers no 옮기기 when it is empty", () => {
    const doc = popup([], []);
    expect(doc.body.textContent).toContain("들어온 의뢰가 없습니다.");
    expect(buttonReading(doc, "옮기기")).toBeUndefined();
    expect(buttonReading(doc, "미루기 취소")).toBeDefined();
  });
});

const says = (text: string | null | undefined) => (text ?? "").replaceAll("\u00a0", " ");
const options = (doc: ParentNode) => [...doc.querySelectorAll("option")].map((option) => says(option.textContent));

describe("the slot the flows go to", () => {
  it("offers the slots in turn first, then each later slot and which a person opened", () => {
    expect(options(popup(CHOICES, [9]))).toEqual([
      "차례로 넣기",
      "2030-01-05 · 담당자 없음 · 5 nA · 120 분 남음 · 직접 연 슬롯",
      "2030-01-15 · 담당자 없음 · 20 nA · 120 분 남음",
    ]);
  });

  it("asks for a slot where they cannot be filled in turn, and holds 옮기기 until one is picked", () => {
    const doc = popup(CHOICES, [9], MUST_PICK, null);
    expect(options(doc)).toEqual(["슬롯을 고르세요", "CVD · 2030-01-05 · 담당자 없음 · 직접 연 슬롯"]);
    expect(buttonReading(doc, "옮기기")?.getAttribute("aria-disabled")).toBe("true");
    expect(buttonReading(popup(CHOICES, [9], MUST_PICK, 31), "옮기기")?.hasAttribute("aria-disabled")).toBe(false);
  });

  it("says a slot has to be opened where nothing is ahead, and offers no select", () => {
    const doc = popup(CHOICES, [9], NOWHERE, null);
    expect(doc.querySelector("select")).toBeNull();
    expect(doc.body.textContent).toContain("같은 공정의 슬롯을 뒤 날짜에 직접 연 뒤에");
    expect(buttonReading(doc, "옮기기")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("says the current once where the name already needed it to be told apart", () => {
    const twins = {
      inTurn: "machine",
      slots: [slot(41, "2030-01-05", true, 5), slot(42, "2030-01-05", false, 20)],
    } as unknown as DeferDestinations;
    expect(options(popup(CHOICES, [9], twins)).slice(1)).toEqual([
      "2030-01-05 · 담당자 없음 · 5 nA · 120 분 남음 · 직접 연 슬롯",
      "2030-01-05 · 담당자 없음 · 20 nA · 120 분 남음",
    ]);
  });

  it("shows what each flow will take in the picked slot, and today's minutes in turn", () => {
    const rows = (target: DeferTarget) =>
      [...popup(CHOICES, [9], AHEAD, target).querySelectorAll("li label")]
        .slice(1)
        .map((label) => says(label.lastElementChild?.textContent));
    expect(rows(21)).toEqual(["10 분", "25 분 → 61 분", "10 분 → 계산할 수 없음"]);
    expect(rows("in-turn")).toEqual(["10 분", "25 분", "10 분"]);
  });

  it("speaks of recalculated minutes only on a machine that has any", () => {
    expect(popup(CHOICES, [9]).body.textContent).toContain("다시 계산합니다");
    expect(popup(CHOICES, [9], MUST_PICK, 31).body.textContent).not.toContain("다시 계산합니다");
  });
});

/** The holding page's own question, pressed, because what it sends is the part markup cannot show. */
describe("what one commitment's page sends", () => {
  let posts: unknown[];
  let host: HTMLElement;
  let unmount: () => void;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    posts = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      posts.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ deferral: { movedCount: 1, targetCount: 1 } }), { status: 200 });
    });
    host = document.body.appendChild(document.createElement("div"));
  });
  afterEach(() => {
    act(() => unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  function show(destinations: DeferDestinations, minutes: number | null = 25) {
    const root = createRoot(host);
    unmount = () => root.unmount();
    act(() =>
      root.render(
        <LanguageProvider initialLang="ko">
          <HeldDeferral slotId={3} bookingId={9} reservedMinutes={minutes} subject="칸" destinations={destinations} />
        </LanguageProvider>,
      ),
    );
  }
  const press = (name: string) =>
    act(async () => [...host.querySelectorAll("button")].find((one) => one.textContent === name)!.click());
  const pick = (value: string) =>
    act(async () => {
      const select = host.querySelector("select")!;
      select.value = value;
      select.dispatchEvent(new window.Event("change", { bubbles: true }));
    });

  it("names no slot in turn, and the picked one once there is one", async () => {
    show(AHEAD);
    await press("다음 런으로 미루기");
    await press("옮기기");
    await press("다음 런으로 미루기");
    await pick("22");
    await press("옮기기");
    expect(posts).toEqual([
      { type: "defer", slotId: 3, bookingIds: [9] },
      { type: "defer", slotId: 3, bookingIds: [9], toSlotId: 22 },
    ]);
  });

  it("says what this commitment will take in the picked slot before it is moved", async () => {
    show(AHEAD);
    await press("다음 런으로 미루기");
    expect(says(host.textContent)).toContain("25 분");
    expect(says(host.textContent)).not.toContain("→");
    await pick("21");
    expect(says(host.textContent)).toContain("25 분 → 61 분");
    expect(posts).toEqual([]);
  });

  it("speaks of no minutes for a commitment that holds none", async () => {
    show(MUST_PICK, null);
    await press("다음 런으로 미루기");
    await pick("31");
    expect(host.querySelector(".meta")).toBeNull();
  });

  it("sends nothing until a slot is picked where one has to be", async () => {
    show(MUST_PICK);
    await press("다음 런으로 미루기");
    await press("옮기기");
    expect(posts).toEqual([]);
    await pick("31");
    await press("옮기기");
    expect(posts).toEqual([{ type: "defer", slotId: 3, bookingIds: [9], toSlotId: 31 }]);
  });
});

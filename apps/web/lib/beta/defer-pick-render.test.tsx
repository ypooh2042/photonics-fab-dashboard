import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import DeferPickDialog from "@/app/(beta)/slots/DeferPickDialog";
import type { DeferChoice } from "./bookings";

/**
 * THE POPUP 다음 런으로 미루기 OPENS, as it paints for a given set of ticks.
 * Static markup, so what is read is what the reader is shown.
 */

const CHOICES = [
  { bookingId: 4, title: "칩 가", requester: { displayName: "가", displayNameEn: null }, reservedMinutes: 10 },
  { bookingId: 9, title: "칩 나", requester: { displayName: "나", displayNameEn: null }, reservedMinutes: 25 },
  { bookingId: 2, title: "칩 다", requester: { displayName: "가", displayNameEn: null }, reservedMinutes: 10 },
] as unknown as readonly DeferChoice[];

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function popup(choices: readonly DeferChoice[], picked: readonly number[]): Document {
  return documentOf(
    <DeferPickDialog
      open
      subject="e-beam 노광 · 2030-01-01"
      choices={choices}
      picked={new Set(picked)}
      busy={false}
      failure={null}
      onToggle={() => undefined}
      onToggleAll={() => undefined}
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
    const labels = [...doc.querySelectorAll("label")].map((label) => label.textContent);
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

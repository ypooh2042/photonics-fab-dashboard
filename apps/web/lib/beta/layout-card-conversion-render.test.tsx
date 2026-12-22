import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import LayoutRecord from "@/app/(beta)/layouts/LayoutRecord";
import type { UserId } from "./ids";
import type { LayoutEntry, LayoutId } from "./layouts";

/**
 * What a 내 레이아웃 card offers for a tone conversion the queue has not landed:
 * no download while its GDS is still the source's bytes, and no 다시 분석 for a
 * refusal that would repeat.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const FACTS = {
  id: 7 as LayoutId,
  ownerUserId: 1 as UserId,
  originalFilename: "ring_positive.gds",
  gdsByteSize: 1024,
  tone: "positive",
  createdAt: "2026-01-02 03:04:05",
} as const;

function card(entry: LayoutEntry): Document {
  const element: ReactElement = (
    <LanguageProvider initialLang="ko">
      <LayoutRecord
        record={{ layout: entry, usedBy: [], rowName: "ring_positive", rowTail: null }}
        view="cards"
        reorder={{ index: 0, dragging: false, drop: undefined, hold: {} }}
      />
    </LanguageProvider>
  );
  return new JSDOM(`<!doctype html><body>${renderToStaticMarkup(element)}</body>`).window.document;
}

function names(document: Document): string[] {
  return [...document.querySelectorAll("button, a")].map(
    (control) => control.getAttribute("aria-label") ?? control.textContent ?? "",
  );
}

describe("a converted layout's card", () => {
  it("offers no download while it waits on its conversion, and offers one once its own bytes are stored", () => {
    expect(names(card({ ...FACTS, gdsFileId: null, analysis: "waiting" }))).not.toContain("ring_positive · GDS 내려받기");
    expect(names(card({ ...FACTS, gdsFileId: 12, analysis: "analyzing" }))).toContain("ring_positive · GDS 내려받기");
  });

  it("says why a refused conversion failed and offers no 다시 분석 that would repeat it", () => {
    const refused = card({ ...FACTS, gdsFileId: null, analysis: "failed", failure: "conversion_refused" });

    expect(refused.querySelector(".layout-analysis")!.textContent).toContain("isolation gap을 다시 확인하세요");
    expect(names(refused)).not.toContain("ring_positive · 다시 분석");
  });

  it("offers 다시 분석 for a conversion the analyzer did not answer", () => {
    const unanswered = card({ ...FACTS, gdsFileId: null, analysis: "failed", failure: "analyzer_unreachable" });

    expect(names(unanswered)).toContain("ring_positive · 다시 분석");
  });
});

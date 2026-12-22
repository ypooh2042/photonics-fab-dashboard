import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import LayoutShelf from "@/app/(beta)/layouts/LayoutShelf";
import type { ShelfLayout } from "./layout-shelf";
import type { LayoutEntry, LayoutId } from "./layouts";
import type { UserId } from "./ids";

/**
 * The markup the shelf's two reorder gestures stand on, read off a rendered
 * document. The gestures themselves are pointer events and key presses, which
 * static markup cannot make; the harness drives them, and
 * `fixtures/u269-shelf-reorder-probe.mjs` is that drive.
 *
 * What this file pins is what those gestures find: each record numbered in the
 * order the server listed it, which is how the handler knows what a press moves,
 * a grip before every name in the list, and none on any card, whose gesture is
 * the long press alone.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function entry(id: number, name: string): LayoutEntry {
  return {
    id: id as LayoutId,
    ownerUserId: 1 as UserId,
    originalFilename: name,
    gdsFileId: id,
    gdsByteSize: 1000 + id,
    tone: null,
    createdAt: "2026-01-01 00:00:00",
    analysis: "waiting",
  };
}

function record(id: number, name: string): ShelfLayout {
  return { layout: entry(id, name), usedBy: [], rowName: name.replace(/\.gds$/, ""), rowTail: null };
}

const SHELF = [record(3, "gamma.gds"), record(1, "alpha.gds"), record(2, "beta.gds")];

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function recordsOf(view: "cards" | "list"): Element[] {
  const doc = documentOf(<LayoutShelf records={SHELF} initialView={view} meter={null} />);
  return [...doc.querySelectorAll("article.record")];
}

describe.each(["cards", "list"] as const)("the %s shape", (view) => {
  const records = recordsOf(view);

  it("numbers each record in the order the server listed it", () => {
    expect(records.map((node) => node.getAttribute("data-reorder-row"))).toEqual(["0", "1", "2"]);
    expect(records.map((node) => node.querySelector("h2")?.textContent)).toEqual(["gamma", "alpha", "beta"]);
  });
});

describe("the list shape", () => {
  const records = recordsOf("list");

  it("puts a grip before each name, named for that layout", () => {
    const grips = records.map((node) => node.querySelector("button.step-grip"));
    expect(grips.map((grip) => grip?.getAttribute("aria-label"))).toEqual([
      "레이아웃 순서 gamma",
      "레이아웃 순서 alpha",
      "레이아웃 순서 beta",
    ]);
    expect(grips.map((grip) => grip?.getAttribute("data-reorder-index"))).toEqual(["0", "1", "2"]);
    for (const [index, node] of records.entries()) {
      const grip = grips[index];
      const heading = node.querySelector("h2");
      expect(grip !== null && heading !== null && grip.compareDocumentPosition(heading) & 4).toBeTruthy();
    }
  });
});

describe("the cards shape", () => {
  const records = recordsOf("cards");

  it("draws no grip on a card that carries its other controls", () => {
    const menus = records.map((node) => node.querySelector(`button[aria-label$="· 레이아웃 도구"]`));
    expect(menus.map((menu) => menu?.getAttribute("aria-label"))).toEqual([
      "gamma · 레이아웃 도구",
      "alpha · 레이아웃 도구",
      "beta · 레이아웃 도구",
    ]);
    expect(records.map((node) => node.querySelectorAll("button.step-grip").length)).toEqual([0, 0, 0]);
  });
});

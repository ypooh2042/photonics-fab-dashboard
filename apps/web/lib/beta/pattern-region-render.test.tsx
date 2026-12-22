import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import RegionFields, { regionDraftOf, regionVerdict } from "@/app/(beta)/loadings/RegionFields";

/**
 * THE TWO CORNERS IN THE PATTERN PICKER, AS A DOCUMENT AND AS A VERDICT.
 *
 * `왼쪽 아래 꼭짓점 좌표랑 오른쪽 위 꼭짓점 좌표 지정해서 불러오는거야. 근데 반드시
 * 내가 지정한 레이어의 패턴들을 포함할 수 있는 영역이어야 하고.`
 *
 * Static markup, so no press has run: what a reader sees for a given draft, and
 * what 확인 would send for it.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const needed = { xminUm: -100, yminUm: -50, xmaxUm: 300, ymaxUm: 150 };

function boxesOf(doc: Document): Record<string, string> {
  return Object.fromEntries(
    [...doc.querySelectorAll<HTMLInputElement>("input")].map((box) => [
      box.getAttribute("aria-label") ?? "",
      box.getAttribute("value") ?? "",
    ]),
  );
}

function textOf(doc: Document): string {
  return (doc.body.textContent ?? "").replace(/\s+/gu, " ");
}

describe("the corner boxes", () => {
  it("open holding the chosen layers' own box", () => {
    const doc = documentOf(
      <RegionFields draft={regionDraftOf(needed)} needed={needed} onType={() => undefined} />,
    );

    expect(boxesOf(doc)).toEqual({
      "왼쪽 아래 꼭짓점 x(µm)": "-100",
      "왼쪽 아래 꼭짓점 y(µm)": "-50",
      "오른쪽 위 꼭짓점 x(µm)": "300",
      "오른쪽 위 꼭짓점 y(µm)": "150",
    });
    expect(doc.querySelector(".notice-error")).toBeNull();
  });

  it("refuse a region that cuts the chosen layers, naming each short edge and by how much", () => {
    const doc = documentOf(
      <RegionFields
        draft={{ x1: "0", y1: "-50", x2: "300", y2: "100" }}
        needed={needed}
        onType={() => undefined}
      />,
    );

    expect(doc.querySelector(".notice-error")?.textContent?.replace(/\s+/gu, " ")).toBe(
      "영역이 고른 레이어의 패턴을 다 담지 못합니다. 왼쪽 100 µm, 위 50 µm 모자랍니다.",
    );
    expect(textOf(doc)).not.toContain("오른쪽 0");
  });
});

describe("what 확인 sends for a draft", () => {
  /* Confirming without typing is the default, which is stored as no region so
     the box keeps following the chosen layers. */
  it("sends no region for the chosen layers' own box", () => {
    expect(regionVerdict(regionDraftOf(needed), needed)).toEqual({ kind: "holds", region: null });
  });

  it("sends the region a reader enlarged", () => {
    expect(regionVerdict({ x1: "-300", y1: "-50", x2: "300", y2: "550" }, needed)).toEqual({
      kind: "holds",
      region: { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 },
    });
  });

  it("sends nothing for a region short on one edge, and says which box it read", () => {
    expect(regionVerdict({ x1: "-100", y1: "-50", x2: "299", y2: "150" }, needed)).toEqual({
      kind: "short",
      shortfalls: [{ edge: "right", shortUm: 1 }],
      region: { xminUm: -100, yminUm: -50, xmaxUm: 299, ymaxUm: 150 },
    });
  });

  it("sends nothing for inverted corners", () => {
    expect(regionVerdict({ x1: "300", y1: "-50", x2: "-100", y2: "150" }, needed)).toEqual({
      kind: "inverted",
    });
  });

  it("sends nothing for a box that is not a number", () => {
    expect(regionVerdict({ x1: "", y1: "-50", x2: "300", y2: "150" }, needed)).toEqual({
      kind: "number",
    });
  });
});

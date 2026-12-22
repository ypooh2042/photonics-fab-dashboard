import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ExposureLayerFigure from "@/app/(beta)/ExposureLayerFigure";
import MadeLayoutTitle from "@/app/(beta)/layouts/MadeLayoutTitle";
import { dictionary } from "@/lib/i18n";
import type { MadeLayoutPhase } from "./made-layout";

/**
 * The layout figure's cursor line and caption, and the title line of the two
 * dialogs that make a layout.
 *
 * Static markup, so no pointer has moved and no effect has run: this reads the
 * resting state. The line following the pointer is the harness's.
 */

function documentOf(element: ReactElement, lang: "ko" | "en" = "ko"): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang={lang}>{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const LAYER = { layer: 1, datatype: 0, area_um2: 1, bbox: { xmin: -100, ymin: -50, xmax: 300, ymax: 150 } };

function figure(lang: "ko" | "en" = "ko"): Document {
  return documentOf(
    <ExposureLayerFigure open measured={[LAYER]} patternFileId={null} shown={new Set(["1/0"])} />,
    lang,
  );
}

const sentencesOf = (doc: Document) =>
  [...doc.querySelectorAll(".layer-pick-figure > p")].map((node) => node.textContent);

describe("the pattern figure's caption", () => {
  it("says plainly that layer 100 is not shown", () => {
    expect(dictionary.betaFlowExposureLayersPatternNote.ko).toBe("100번 레이어(필드 블록)는 나타나지 않습니다.");
    expect(dictionary.betaFlowExposureLayersPatternNote.en).toBe("Layer 100 (field blocks) is not shown.");
  });
});

describe("the cursor line", () => {
  it("sits directly above the caption and rests on the no-value mark until a pointer is over the figure", () => {
    expect(sentencesOf(figure())).toEqual(["커서 위치 —", dictionary.betaFlowExposureLayersFigureNote.ko]);
  });

  it("is said in English too", () => {
    expect(sentencesOf(figure("en"))[0]).toBe("Cursor position —");
  });

  it("is the reading's own template, in µm", () => {
    expect(dictionary.betaFigureCursorAt.ko).toBe("커서 위치 ({x}, {y}) µm");
  });
});

function title(phase: MadeLayoutPhase): Document {
  return documentOf(
    <MadeLayoutTitle headingId="h" title="ring.gds · 정렬 마크 추가" phase={phase} running="betaLayoutsMarksAdding" />,
  );
}

const lineOf = (doc: Document) => doc.querySelector('[role="status"]');

describe("the line beside a making dialog's title", () => {
  it("is in the document and empty while nothing has been made, so the first change is heard", () => {
    const doc = title({ kind: "idle" });
    expect(doc.querySelector("h2#h")?.textContent).toBe("ring.gds · 정렬 마크 추가");
    expect(lineOf(doc)?.textContent).toBe("");
  });

  it("names the new layout while it is being made", () => {
    expect(lineOf(title({ kind: "running", name: "ring_marks.gds" }))?.textContent).toBe("ring_marks.gds 추가 중...");
  });

  it("takes the conversion's own verb", () => {
    const doc = documentOf(
      <MadeLayoutTitle
        headingId="h"
        title="ring.gds · 레지스트 타입 변환"
        phase={{ kind: "running", name: "ring_positive.gds" }}
        running="betaLayoutsConverting"
      />,
    );
    expect(lineOf(doc)?.textContent).toBe("ring_positive.gds 변환 중...");
  });

  it("says 완료! once the new layout is ready", () => {
    expect(lineOf(title({ kind: "done", name: "ring_marks.gds" }))?.textContent).toBe("ring_marks.gds 완료!");
  });

  it("says the analysis failed, in the card's words", () => {
    const text = lineOf(title({ kind: "failed", name: "ring_marks.gds", failure: "analyzer_unreachable" }))?.textContent;
    expect(text?.startsWith("ring_marks.gds")).toBe(true);
    expect(text).toContain("분석 실패");
  });

  it("stays out of the heading, so the dialog's name does not change under a reader", () => {
    const doc = title({ kind: "running", name: "ring_marks.gds" });
    expect(doc.querySelector("h2")?.contains(lineOf(doc))).toBe(false);
  });
});

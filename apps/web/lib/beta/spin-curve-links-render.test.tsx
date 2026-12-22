import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import SpinCurveLinks from "@/app/(beta)/admin/catalog/SpinCurveLinks";
import type { SpinCurve } from "./step-registry";

/**
 * A resist's spin curve on 공정 항목 관리 is a line of links, not the pictures.
 * Static markup is the row before anybody presses anything.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const CURVE: SpinCurve = [
  { rpm: 2000, thicknessNm: 600 },
  { rpm: 4000, thicknessNm: 420 },
];

function row(imageFileId: number | null, spinCurve: SpinCurve | null): Document {
  return documentOf(
    <SpinCurveLinks subject="레지스트 · AZ5214E" name="AZ5214E" imageFileId={imageFileId} spinCurve={spinCurve} />,
  );
}

function buttonNames(doc: Document): (string | null)[] {
  return [...doc.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
}

describe("a resist's spin curve links", () => {
  it("names a photo and a curve after the entry and draws neither until pressed", () => {
    const doc = row(7, CURVE);
    expect(buttonNames(doc)).toEqual(["레지스트 · AZ5214E · 스핀 커브 사진", "레지스트 · AZ5214E · 스핀 커브 그래프"]);
    expect([...doc.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      "스핀 커브 사진",
      "스핀 커브 그래프",
    ]);
    expect(doc.querySelector("img")).toBeNull();
    expect(doc.querySelector("svg")).toBeNull();
    expect(doc.querySelector("dialog")).toBeNull();
  });

  it("offers only the photo when there is no curve", () => {
    expect(buttonNames(row(7, null))).toEqual(["레지스트 · AZ5214E · 스핀 커브 사진"]);
  });

  it("offers only the graph when there is no photo", () => {
    expect(buttonNames(row(null, CURVE))).toEqual(["레지스트 · AZ5214E · 스핀 커브 그래프"]);
  });

  it("draws nothing for a resist with neither", () => {
    expect(row(null, null).body.innerHTML).toBe("");
  });
});

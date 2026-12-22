import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import StepDescription from "@/app/(beta)/StepDescription";
import { translate, type Lang } from "@/lib/i18n";
import { parseStepDescription } from "./step-description-markup";
import { typesetTex } from "./step-description-math";

const KOREAN = "# 표면 세정\n\n기판을 씻습니다.\n";
const ENGLISH = "# Cleaning\n\nYou wash the substrate.\n";
const NOTICE = translate("betaStepDescKoreanOnly", "en");

function markupOf(markdown: string, documentLang: Lang, readerLang: Lang): string {
  return renderToStaticMarkup(
    <StepDescription
      description={parseStepDescription(markdown, "cleaning", typesetTex, documentLang)}
      lang={readerLang}
      admin={null}
    />,
  );
}

describe("the Korean-only notice", () => {
  it("is not said over an English document", () => {
    expect(markupOf(ENGLISH, "en", "en")).not.toContain(NOTICE);
  });

  it("is said over the Korean document an English reader falls back to", () => {
    expect(markupOf(KOREAN, "ko", "en")).toContain(NOTICE);
  });

  it("is not said to a Korean reader", () => {
    expect(markupOf(KOREAN, "ko", "ko")).not.toContain(translate("betaStepDescKoreanOnly", "ko"));
  });
});

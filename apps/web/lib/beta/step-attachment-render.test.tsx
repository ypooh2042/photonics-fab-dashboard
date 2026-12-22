import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { computeAccessibleName } from "dom-accessibility-api";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import StepDescription from "@/app/(beta)/StepDescription";
import { parseStepDescription } from "./step-description-markup";
import { typesetTex } from "./step-description-math";

/**
 * A DOWNLOAD THE SITE OFFERS THE SAME WAY TWICE.
 *
 * The owner read both surfaces that hand out a file and chose one of the two
 * shapes. /slots/notices draws a named row with a download glyph beside it,
 * the process descriptions drew an underlined span inside a sentence, and
 * 그게 깔끔해보여 was about the row. So what this file holds is the markup that
 * row comes out of here, for a document whose download sits on a line of its
 * own, which is how both documents on the box write it.
 *
 * THE NAME IS COMPUTED RATHER THAN READ OFF AN ATTRIBUTE. `dom-accessibility-api`
 * implements the accname spec Chrome implements, which is what field-render.test.tsx
 * uses it for. A glyph control says nothing in text, so the sentence a reader
 * hears is the whole of what identifies it, and an attribute read cannot answer
 * for how the tree assembles it.
 *
 * WHAT IS NOT HERE IS THE APPEARANCE. Whether the row resolves to the same ink,
 * border and shadow as the notices page's row is a cascade question, and a
 * cascade is settled on the running page with `drive colors` over both
 * surfaces. This file asks what the markup is; that run asks what won.
 *
 * jsdom AS A LIBRARY AND `node` AS THE ENVIRONMENT, for
 * step-figure-render.test.tsx's reason.
 */
function documentOf(element: ReactElement): Document {
  return new JSDOM(`<!doctype html><body>${renderToStaticMarkup(element)}</body>`).window.document;
}

function bodyOf(markdown: string): HTMLElement {
  return documentOf(
    <StepDescription
      description={parseStepDescription(markdown, "photolitho", typesetTex)}
      lang="ko"
      admin={null}
    />,
  ).body;
}

const FORM = "Mask발주신청서_소속_이름.xls";
const FORM_HREF =
  "/api/beta/step-attachments/photolitho/Mask%EB%B0%9C%EC%A3%BC%EC%8B%A0%EC%B2%AD%EC%84%9C_%EC%86%8C%EC%86%8D_%EC%9D%B4%EB%A6%84.xls";
const LABEL = "포토마스크 발주신청서 양식";

/** How both documents on the box write a download. Its own line, nothing else on it. */
const PLACED = `# 포토리소그래피

양식은 아래에서 받습니다.

[[${FORM}|${LABEL}]]
`;

/** The same download written into a sentence, which is the shape the gate refuses. */
const IN_A_SENTENCE = `# 포토리소그래피

양식은 [[${FORM}|${LABEL}]] 에서 받습니다.
`;

describe("a download on a line of its own", () => {
  const body = bodyOf(PLACED);
  const control = body.querySelector("a")!;

  /**
   * THE WHOLE SENTENCE A READER HEARS, and it is two facts joined. The author's
   * label says which file this is, because a page can offer several; the second
   * half says what pressing it does, because the control is a glyph and says
   * nothing in text. /slots/notices spells its own the same way, which is
   * what makes one of them a precedent for the other rather than a coincidence.
   */
  it("announces the author's words and what pressing it does", () => {
    expect(computeAccessibleName(control)).toBe(`${LABEL} · 내려받기`);
  });

  /**
   * The label and not the file name, and they differ here on purpose. A reader
   * is offered 포토마스크 발주신청서 양식 and the bytes are Mask발주신청서_소속_이름.xls,
   * so drawing the name off the registry instead of the sentence the author
   * wrote would pass an assertion that only looked for a non-empty string.
   */
  it("shows the words the owner wrote and not the file name", () => {
    expect(body.textContent).toContain(LABEL);
    expect(body.textContent).not.toContain(FORM);
  });

  it("carries the route's own path, with the Korean name percent-encoded", () => {
    expect(control.getAttribute("href")).toBe(FORM_HREF);
    expect(decodeURIComponent(control.getAttribute("href") ?? "")).toContain(FORM);
  });

  /**
   * `<a>` AND NOT `next/link` IS PART OF THE CLAIM. The href answers with bytes
   * and a `content-disposition: attachment`, so a prefetch would download the
   * spreadsheet to render a page nobody has pressed. The assertion is written
   * against the tag name rather than the comment beside it, because the comment
   * is what a refactor reads past.
   */
  it("is an anchor and nothing a router would prefetch", () => {
    expect(control.tagName).toBe("A");
    expect(body.querySelectorAll("a").length).toBe(1);
  });

  /**
   * IT STANDS BESIDE THE PROSE RATHER THAN INSIDE IT, which is the half that
   * keeps the markup valid. The row is a `<div>`; a `<div>` inside a `<p>` is
   * markup a browser re-parses, which closes the paragraph early and moves the
   * control out of the sentence that introduced it. So the control sitting
   * outside every paragraph is the behaviour, not the element it happens to be.
   */
  it("stands outside the paragraphs, so no browser has to re-parse the page", () => {
    expect(control.closest("p")).toBeNull();
    for (const paragraph of body.querySelectorAll("p")) {
      expect(paragraph.querySelector("div")).toBeNull();
    }
  });
});

/**
 * THE ARM FOR A DOCUMENT THE GATE HAS NOT BEEN RUN OVER.
 *
 * `npm run docs:check-step-descriptions` refuses a download written inside a
 * sentence and tells the author to give it a line, because the control above is
 * a block and there is no such control for the middle of a paragraph. The
 * renderer keeps this arm anyway. A document the owner is editing on the box is
 * read by the page before it is read by the gate, and a reader is better served
 * by a link than by a page that will not draw.
 *
 * So what is asserted here is that it stays a link in the sentence it was
 * written in, in both halves of the owner's own recorded feedback. It behaves
 * like a link, and `.text-link` is this surface's link grammar, so it looks
 * like one.
 */
describe("a download written into a sentence", () => {
  const body = bodyOf(IN_A_SENTENCE);

  it("stays inside the sentence, with no block for a browser to re-parse", () => {
    const paragraph = body.querySelector("p")!;
    expect(paragraph.querySelector("a")?.getAttribute("href")).toBe(FORM_HREF);
    expect(paragraph.querySelector("div")).toBeNull();
    expect(paragraph.textContent).toBe(`양식은 ${LABEL} 에서 받습니다.`);
  });

  /**
   * `.text-link` is the class the `(ref:)` links already use, so a download in
   * the prose inherits whatever that is and the two cannot drift apart in one
   * theme. Dropping it leaves an anchor the browser draws in its own default,
   * which on this surface is not the surface's link colour.
   */
  it("is drawn with the vocabulary the other links in the prose use", () => {
    expect(body.querySelector("a")?.className).toBe("text-link");
  });
});

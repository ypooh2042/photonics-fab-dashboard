import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import StepDescription from "@/app/(beta)/StepDescription";
import { parseStepDescription } from "./step-description-markup";
import { typesetTex } from "./step-description-math";

/**
 * A HAND-SET FIGURE WIDTH HAS TO STAY A CEILING AND NOT A FLOOR.
 *
 * Obsidian's `![[file|524]]` is the owner's own narrowing, and it reaches the
 * page as an inline `max-width`. An inline declaration replaces the class's
 * `max-width: 100%` rather than joining it, so the picture stops shrinking under
 * its own number and takes the whole prose column with it. Measured on
 * /steps/cvd at a 400px viewport before this, `shot` reported
 * `scrollWidth: 548` against `clientWidth: 400` and every paragraph on the page
 * was 524 wide. The three figures written before CVD are 342, 340 and 300 and
 * fit a phone, which is why four documents shipped without it showing.
 *
 * The claim is the declaration the browser is handed, because the overflow it
 * causes has no reader in this suite. `shot`'s `overflow` on the running page is
 * the other half and is what measured the defect.
 *
 * jsdom AS A LIBRARY AND `node` AS THE ENVIRONMENT, for
 * recipe-choice-render.test.tsx's reason: vitest resolves an environment package
 * relative to its own install, so a per-file pragma dies under a worktree
 * running the main checkout's binary.
 */
function documentOf(element: ReactElement): Document {
  return new JSDOM(`<!doctype html><body>${renderToStaticMarkup(element)}</body>`).window.document;
}

const WIDE = `# 화학기상증착

![[PECVD.png|524]]

![[cvd-void.png]]
`;

describe("a figure the owner sized by hand", () => {
  const photos = [
    ...documentOf(
      <StepDescription
        description={parseStepDescription(WIDE, "cvd", typesetTex)}
        lang="ko"
        admin={null}
      />,
    ).querySelectorAll("img.step-desc-photo"),
  ];

  it("keeps the author's number under a column narrower than it", () => {
    expect(photos[0].getAttribute("style")).toBe("max-width:min(100%, 524px)");
  });

  it("leaves a figure with no number to the stylesheet", () => {
    expect(photos[1].getAttribute("style")).toBeNull();
  });
});

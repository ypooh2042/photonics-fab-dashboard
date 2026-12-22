import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import WindowCanvas from "@/app/(beta)/loadings/WindowCanvas";
import { requireWindow } from "./cassette";
import type { JobId, PlacementId } from "./ebeam-jobs";
import { jobAccent, jobAccentInk } from "./loading-canvas";
import type { DrawnJob, DrawnPlacement } from "./loading-view";
import { TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * THE DRAWING AT REST, AND WHICH MARKS A POINTER MAY TOUCH AT ALL.
 *
 * `그 윈도우에서 패턴 선택을 할 때 해당 Job이 선택되어 있을 경우에만 선택되게
 * 해주고.` Two halves of that are in the document and can be read here. The third
 * -- what a chosen mark looks like once it is chosen -- is a cascade question
 * that this cannot answer: the pick is the drawing's own state, so a static
 * render always shows none of it, and what matters is the colour the browser
 * resolved rather than the attribute React wrote. That half is measured in the
 * browser; `design-system.css` carries the figures.
 *
 * STATIC MARKUP, SO NO EFFECT HAS RUN. `WindowCanvas` draws from its props.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const WINDOW_B = requireWindow("piece2", "B");

function placement(id: number, centerXUm: number, centerYUm: number): DrawnPlacement {
  return {
    id: id as unknown as PlacementId,
    letter: "a",
    frame: {
      region: { xminUm: -10_500, yminUm: -10_500, xmaxUm: 10_500, ymaxUm: 10_500 },
      centreXUm: 0,
      centreYUm: 0,
      widthUm: 21_000,
      heightUm: 21_000,
    },
    centerXUm,
    centerYUm,
    chipMarks: null,
  };
}

function jobWith(index: number, selected: boolean, placements: DrawnPlacement[]): DrawnJob {
  return {
    id: (index + 1) as unknown as JobId,
    name: `Job${index + 1}`,
    accent: jobAccent(index),
    accentInk: jobAccentInk(index),
    selected,
    placements,
    markers: TWO_MARKERS,
  };
}

function canvasOf(jobs: readonly DrawnJob[], editable = true): Document {
  return documentOf(
    <WindowCanvas
      win={WINDOW_B}
      chips={[]}
      jobs={jobs}
      onDrop={() => undefined}
      onMovePlacements={editable ? () => undefined : null}
      onOpenPlacement={() => undefined}
      keys={null}
    />,
  );
}

const TWO_JOBS = [
  jobWith(0, true, [placement(1, -20_000, 6_000), placement(2, -8_000, 6_000)]),
  jobWith(1, false, [placement(3, -20_000, 0)]),
];

describe("which marks a pointer may touch", () => {
  /**
   * THE MEASURED DEFECT THIS CLASS EXISTS FOR. A placement's rectangle is
   * `fill="transparent"`, which is hit-tested where `fill="none"` is not, and a
   * 21 mm pattern covers 42% of a 50 mm window. Before this, a press aimed at
   * the edited Job's pattern could land on a neighbouring Job's rectangle, which
   * has no handler, and nothing happened at all.
   */
  it("gives up the pointer on every mark but the edited Job's", () => {
    const doc = canvasOf(TWO_JOBS);
    const marks = [...doc.querySelectorAll(".loading-mark")];

    expect(marks).toHaveLength(3);
    expect(marks.filter((mark) => mark.classList.contains("loading-mark-other"))).toHaveLength(1);
    expect(
      marks
        .filter((mark) => mark.classList.contains("loading-mark-other"))
        .map((mark) => mark.getAttribute("aria-label")),
    ).toEqual(["a · Job2 · 배치 수정"]);
  });

  /**
   * AND IT IS NOT ABOUT WHETHER THE READER MAY EDIT. A 담당자 reading somebody
   * else's loading still opens a placement's parameters on a double click, which
   * needs the pointer, so a read-only drawing keeps every hit area it had. What
   * they lose is the gesture that writes, which is `onMovePlacements` being null.
   */
  it("keeps the edited Job's hit areas in a loading this reader may not edit", () => {
    const doc = canvasOf(TWO_JOBS, false);
    const mine = [...doc.querySelectorAll(".loading-mark")].filter(
      (mark) => mark.getAttribute("aria-label")?.includes("Job1") ?? false,
    );

    expect(mine).toHaveLength(2);
    expect(mine.every((mark) => !mark.classList.contains("loading-mark-other"))).toBe(true);
  });

  /**
   * EVERY MARK STAYS IN THE TAB ORDER AND KEEPS ITS NAME. The placement list
   * beside the drawing holds the edited Job's placements alone, so a mark's own
   * name is the only account another Job's pattern gives of itself anywhere on
   * the screen. Dropping the pointer is not the same as dropping the control.
   */
  it("leaves the untouchable marks named and reachable by Tab", () => {
    const doc = canvasOf(TWO_JOBS);
    const other = doc.querySelector(".loading-mark-other");

    expect(other?.getAttribute("tabindex")).toBe("0");
    expect(other?.getAttribute("role")).toBe("button");
    expect(other?.getAttribute("aria-label")).toContain("Job2");
  });
});

describe("the drawing with nothing chosen", () => {
  it("draws no band and marks nothing as chosen", () => {
    const doc = canvasOf(TWO_JOBS);

    expect(doc.querySelectorAll(".loading-band")).toHaveLength(0);
    expect(doc.querySelectorAll("[data-picked]")).toHaveLength(0);
    expect(doc.querySelector(".loading-canvas")?.getAttribute("data-chosen")).toBeNull();
  });

  /**
   * THE RESTING INK IS WHAT THE PICK IS READ AGAINST, so it is worth pinning:
   * every shape is a transparent fill with the Job's ink on its edge, and the
   * only thing that differs between a Job being edited and one that is not is
   * the weight of that edge. A pick adds a fill, which is a channel nothing here
   * is using.
   */
  it("fills nothing, so a wash can only ever mean chosen", () => {
    const doc = canvasOf(TWO_JOBS);
    const rects = [...doc.querySelectorAll(".loading-mark rect")];

    expect(rects.map((rect) => rect.getAttribute("fill"))).toEqual([
      "transparent",
      "transparent",
      "transparent",
    ]);
    expect(rects.every((rect) => rect.getAttribute("fill-opacity") === null)).toBe(true);
    expect(rects.map((rect) => rect.getAttribute("stroke-width"))).toEqual(["0.12", "0.12", "0.06"]);
  });

  /** Each Job's marks stay in its own ink, which is what says whose a chosen wash is. */
  it("keeps every mark in the ink of the Job it belongs to", () => {
    const doc = canvasOf(TWO_JOBS);

    expect([...doc.querySelectorAll(".loading-mark rect")].map((r) => r.getAttribute("stroke"))).toEqual([
      jobAccent(0),
      jobAccent(0),
      jobAccent(1),
    ]);
  });
});

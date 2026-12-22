import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import WindowCanvas from "@/app/(beta)/loadings/WindowCanvas";
import JobInfoButton from "@/app/(beta)/chips/JobInfoButton";
import type { AlignmentMarkers } from "./alignment-markers";
import { requireWindow } from "./cassette";
import type { JobId, PlacementId } from "./ebeam-jobs";
import { jobAccent, jobAccentInk, markerCross } from "./loading-canvas";
import type { DrawnJob } from "./loading-view";
import { LOWER_MARKERS, TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * THE MARKERS AS THEY REACH THE DOCUMENT, and the one claim a screenshot cannot
 * make.
 *
 * `아 근데 마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까
 * 조심해!` alignment-markers.test.ts holds that as a compile-time case and
 * ebeam-jobs.test.ts holds it as a row count. What neither can see is the step
 * between a Job and a reader, which is this drawing: a marker that arrived here
 * as a placement would be a focusable `role="button"` in the tab order, offering
 * a parameters popup for a cross and counting as a pattern on the screen the
 * reader is checking before they walk to the machine.
 *
 * SO THE ASSERTIONS ARE ABOUT WHAT THE CROSSES ARE NOT. Four markers on, zero
 * controls, and the marks a reader can open stay exactly the placements the Job
 * holds.
 *
 * STATIC MARKUP, SO NO EFFECT HAS RUN. Nothing in either component needs one:
 * `WindowCanvas` draws from its props and `JobInfoButton` renders its own button
 * before any dialog opens.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const WINDOW_B = requireWindow("piece2", "B");

function jobWith(markers: AlignmentMarkers, extra?: Partial<DrawnJob>): DrawnJob {
  return {
    id: 1 as unknown as JobId,
    name: "Job1",
    accent: jobAccent(0),
    accentInk: jobAccentInk(0),
    selected: true,
    placements: [],
    markers,
    ...extra,
  };
}

function canvasOf(jobs: readonly DrawnJob[]): Document {
  return documentOf(
    <WindowCanvas
      win={WINDOW_B}
      chips={[]}
      jobs={jobs}
      onDrop={() => undefined}
      onMovePlacements={() => undefined}
      onOpenPlacement={() => undefined}
      keys={null}
    />,
  );
}

describe("the alignment crosses in the drawing", () => {
  it("draws two lines per shown marker and none for an unticked one", () => {
    const pq = canvasOf([jobWith(TWO_MARKERS)]);
    const all = canvasOf([jobWith({ ...TWO_MARKERS, ...LOWER_MARKERS })]);

    // The rulers draw lines of their own, so the count that means anything is
    // the difference between the two documents: two more crosses, two lines each.
    expect(all.querySelectorAll("line").length - pq.querySelectorAll("line").length).toBe(4);
    expect([...pq.querySelectorAll("text")].map((node) => node.textContent)).toContain("P");
    expect([...pq.querySelectorAll("text")].map((node) => node.textContent)).not.toContain("R");
    expect([...all.querySelectorAll("text")].map((node) => node.textContent)).toContain("S");
  });

  it("puts each arm an arm's length from the centre, in the drawing's millimetres", () => {
    const doc = canvasOf([jobWith(TWO_MARKERS)]);
    const cross = markerCross(TWO_MARKERS, TWO_MARKERS.p);
    const arms = [...doc.querySelectorAll("line")].filter(
      (node) => node.getAttribute("x1") === String(cross.x - cross.armMm),
    );

    expect(arms).toHaveLength(1);
    expect(arms[0].getAttribute("x2")).toBe(String(cross.x + cross.armMm));
    expect(arms[0].getAttribute("y1")).toBe(String(cross.y));
  });

  /**
   * THE CLAIM THE OWNER ASKED FOR, READ OFF THE DOCUMENT. A placement is a
   * `role="button"` that opens its parameters; a marker is named ink. So a
   * drawing with four markers and no placement offers nothing to press, and one
   * with a placement offers exactly one thing however many markers are on.
   */
  it("adds nothing pressable, however many markers are on", () => {
    const bare = canvasOf([jobWith({ ...TWO_MARKERS, ...LOWER_MARKERS })]);

    expect(bare.querySelectorAll('[role="button"]')).toHaveLength(0);
    expect(bare.querySelectorAll("[tabindex]")).toHaveLength(0);

    const withOne = canvasOf([
      jobWith(
        { ...TWO_MARKERS, ...LOWER_MARKERS },
        {
          placements: [
            {
              id: 7 as unknown as PlacementId,
              letter: "a",
              frame: null,
              centerXUm: 0,
              centerYUm: 0,
              chipMarks: null,
            },
          ],
        },
      ),
    ]);

    expect(withOne.querySelectorAll('[role="button"]')).toHaveLength(1);
  });

  /**
   * THE SELECTED JOB'S AND NOBODY ELSE'S, which is the one place this drawing
   * departs from `every Job at once` and is a defect this unit shot before it
   * fixed. Two Jobs on one window both carrying base.gds's defaults painted two
   * identical crosses at one coordinate, the second over the first, and the
   * drawing then said the first Job had no P and no Q.
   *
   * The case is written as a count rather than as a colour so that it fails if
   * the filter is dropped, whichever Job ends up on top.
   */
  it("draws one Job's crosses only, in that Job's ink", () => {
    const doc = canvasOf([
      jobWith(TWO_MARKERS),
      jobWith(TWO_MARKERS, {
        id: 2 as unknown as JobId,
        name: "Job2",
        accent: jobAccent(1),
        accentInk: jobAccentInk(1),
        selected: false,
      }),
    ]);
    const letters = [...doc.querySelectorAll("text")].filter(
      (node) => node.textContent === "P",
    );

    expect(letters).toHaveLength(1);
    expect(letters[0].getAttribute("fill")).toBe(jobAccent(0));
    expect(doc.querySelectorAll('[role="img"]')).toHaveLength(1);
  });

  it("names the crosses it drew, so the group is not an unlabelled picture", () => {
    const doc = canvasOf([jobWith({ ...TWO_MARKERS, r: LOWER_MARKERS.r })]);
    const group = doc.querySelector('[role="img"]');

    expect(group?.getAttribute("aria-label")).toContain("Job1");
    expect(group?.getAttribute("aria-label")).toContain("P, Q, R");
  });
});

/**
 * THE Job info BUTTON, WHOSE WHOLE CASE WORTH TESTING IS THE EMPTY ONE.
 * `공정 플로우 목록 페이지에서 "Job info" 버튼을 누르면 저장된 Job 목록이 뜨고` --
 * measured on the live database, two of thirty-six flows carry an e-beam step at
 * all, so most rows must draw no button rather than a button over nothing.
 */
describe("Job info on a listing row", () => {
  const GROUP = {
    position: 3,
    processKey: "betaStepEbeamLitho",
    saved: [{ name: "Batch1", cassetteType: "piece2", jobNames: ["Job1"], href: "/x" }],
  } as const;

  it("draws nothing at all for a flow with no rehearsal saved", () => {
    const doc = documentOf(<JobInfoButton rowName="run A3" groups={[]} />);

    expect(doc.body.textContent).toBe("");
  });

  it("counts what is behind it, so the press is not a surprise", () => {
    const doc = documentOf(
      <JobInfoButton
        rowName="run A3"
        groups={[
          GROUP,
          {
            ...GROUP,
            position: 5,
            saved: [
              { name: "Batch2", cassetteType: "piece1", jobNames: [], href: "/y" },
              { name: "Batch3", cassetteType: "piece2", jobNames: ["Job1"], href: "/z" },
            ],
          },
        ]}
      />,
    );
    const button = doc.querySelector("button");

    expect(button?.textContent).toContain("3");
    // D33: the row is in front of the visible text, and the visible text is
    // inside the name, which is WCAG 2.5.3.
    expect(button?.getAttribute("aria-label")).toContain("run A3");
    expect(button?.getAttribute("aria-label")).toContain(button?.textContent ?? "");
  });
});

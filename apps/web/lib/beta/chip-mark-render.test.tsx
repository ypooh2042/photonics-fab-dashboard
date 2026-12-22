import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { blankDraft, draftOf } from "@/app/(beta)/loadings/MarkerFields";
import MarkerDialog from "@/app/(beta)/loadings/MarkerDialog";
import PatternList from "@/app/(beta)/loadings/PatternList";
import { PlacementDialog, placementDraftOf, placementEdit } from "@/app/(beta)/loadings/PlacementList";
import PreviewMarkDots from "@/app/(beta)/loadings/PreviewMarkDots";
import WindowCanvas from "@/app/(beta)/loadings/WindowCanvas";
import type { AlignmentMarkers } from "./alignment-markers";
import { defaultWindowOf, requireWindow, windowsOf } from "./cassette";
import type { BatchId, Job, JobId, Loading, PatternSlot, Placement, PlacementId } from "./ebeam-jobs";
import { chipIdSchema, type FlowStepId } from "./flows";
import { jobAccent, jobAccentInk } from "./loading-canvas";
import { previewLayout, previewPanes } from "./loading-preview";
import type { DrawnJob } from "./loading-view";
import { TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * A PLACEMENT'S CHIP MARKS ON THE THREE SURFACES THAT SHOW THEM, AS DOCUMENTS.
 *
 * `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야. 배치된 패턴
 * 더블클릭했을 때 나오는 파라미터 목록에 있어야 돼.` The placement popup holds them
 * under its centre, the builder's drawing crosses them about the placement, and
 * the preview dots them beside the Job's own markers. The pattern row no longer
 * offers them at all.
 *
 * STATIC MARKUP, SO NO EFFECT HAS RUN. A dot's screen size is the pinned layer's
 * transform, which an effect writes; that half is measured in the browser.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const CHIP: AlignmentMarkers = {
  armUm: 50,
  widthUm: 2,
  p: { xUm: -400, yUm: 300 },
  q: { xUm: 400, yUm: 300 },
  r: null,
  s: null,
};

function patternOf(): PatternSlot {
  return {
    kind: "step",
    stepId: 10 as FlowStepId,
    chipId: chipIdSchema.parse(1),
    chipName: "run A3",
    position: 1,
    layoutId: null,
    layoutName: null,
    layoutLayers: [],
    patternSvgFileId: null,
    exposedLayers: null,
    region: null,
    letter: "a",
  };
}

function jobOf(placements: Job["placements"]): Job {
  return {
    id: 1 as JobId,
    name: "Job1",
    currentNa: 5,
    doseUcCm2: 350,
    scanStep: 8,
    minScanStep: 8,
    window: requireWindow("piece2", "B"),
    placements,
    markers: TWO_MARKERS,
  };
}

function loadingOf(pattern: PatternSlot, jobs: readonly Job[] = []): Loading {
  return {
    id: 1 as BatchId,
    name: "Batch1",
    cassetteType: "piece2",
    slotId: null,
    flowStepId: null,
    mine: true,
    windows: windowsOf("piece2"),
    defaultWindow: defaultWindowOf("piece2"),
    chips: [],
    jobs,
    patterns: [pattern],
    candidates: [],
    uploads: [],
    unanalyzedUploads: [],
    unresolvedPlacementCount: 0,
  };
}

function placementOf(chipMarks: AlignmentMarkers | null): Placement {
  return {
    id: 7 as PlacementId,
    pattern: { kind: "step", stepId: 10 as FlowStepId },
    letter: "a",
    centerXUm: -1_200,
    centerYUm: 4_000,
    chipMarks,
  };
}

const boxValues = (doc: Document) =>
  [...doc.querySelectorAll("input:not([type=checkbox])")].map(
    (input) => (input as HTMLInputElement).value,
  );

describe("the pattern row", () => {
  /* `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` */
  it("offers no chip mark control, because the marks are a placement's", () => {
    const doc = documentOf(
      <PatternList
        loading={loadingOf(patternOf())}
        selectedJobId={null}
        busy={false}
        onDragPattern={() => undefined}
        run={async () => true}
      />,
    );
    const labels = [...doc.querySelectorAll(".loading-pattern button")].map((button) =>
      button.getAttribute("aria-label"),
    );

    expect(labels.some((label) => label?.includes("칩 마크"))).toBe(false);
    expect(labels).toContain("a · 패턴 수정");
  });
});

describe("the placement popup's chip marks", () => {
  const popupOf = (placement: Placement) =>
    documentOf(
      <PlacementDialog
        open
        placement={placement}
        subject="a 1"
        busy={false}
        onClose={() => undefined}
        run={async () => true}
      />,
    );
  const confirm = (doc: Document) =>
    [...doc.querySelectorAll("button")].find((button) => button.textContent === "확인");

  it("puts a 칩 마크 section under the centre's two boxes", () => {
    const doc = popupOf(placementOf(null));
    const section = doc.querySelector(".loading-dialog-section");

    expect(section?.textContent).toBe("칩 마크");
    expect(boxValues(doc).slice(0, 2)).toEqual(["-1200", "4000"]);
    const boxes = [...doc.querySelectorAll("input:not([type=checkbox])")];
    expect(
      boxes.slice(0, 2).every((box) => box.compareDocumentPosition(section as Node) & 4),
    ).toBe(true);
  });

  /* Not base.gds's set. A placement with none opens empty, and an empty section
     is an answer rather than a mistake, so nothing on it is a refusal. */
  it("opens empty for a placement with none, with no refusal and 확인 on offer", () => {
    const doc = popupOf(placementOf(null));

    expect(boxValues(doc).slice(2)).toEqual(["", "", "", "", "", ""]);
    expect(doc.querySelector(".notice-error")).toBeNull();
    expect(confirm(doc)?.getAttribute("aria-disabled")).toBeNull();
  });

  it("opens holding the marks the placement has", () => {
    expect(boxValues(popupOf(placementOf(CHIP)))).toEqual([
      "-1200",
      "4000",
      "50",
      "2",
      "-400",
      "300",
      "400",
      "300",
    ]);
  });
});

/* What the popup's 확인 sends, decided in one place: a whole set, none, or
   nothing at all while a box holds something the command would refuse. */
describe("what the placement popup's 확인 sends", () => {
  const id = 7 as PlacementId;

  it("sends the centre and no chip marks when every mark box is empty", () => {
    expect(placementEdit(id, placementDraftOf(placementOf(null)))).toEqual({
      type: "edit_placement",
      placementId: id,
      centerXUm: -1_200,
      centerYUm: 4_000,
      chipMarks: null,
    });
  });

  it("sends the whole set it holds", () => {
    expect(placementEdit(id, placementDraftOf(placementOf(CHIP)))?.chipMarks).toEqual(CHIP);
  });

  it("holds 확인 on a half-typed set, an arm of zero and an unreadable centre", () => {
    const draft = placementDraftOf(placementOf(null));

    expect(placementEdit(id, { ...draft, marks: { ...blankDraft(), armUm: "50" } })).toBeNull();
    expect(placementEdit(id, { ...draft, marks: { ...draftOf(CHIP), armUm: "0" } })).toBeNull();
    expect(placementEdit(id, { ...draft, centerXUm: "" })).toBeNull();
  });
});

describe("the Job's own markers dialog", () => {
  /* The same boxes and unchanged: it opens on the Job's markers and an empty
     box there is a refusal, because P and Q exist. */
  it("opens on the Job's markers", () => {
    const doc = documentOf(
      <MarkerDialog job={jobOf([])} busy={false} onClose={() => undefined} run={async () => true} />,
    );

    expect(doc.querySelector("h2")?.textContent).toBe("Job1 · 정렬 마커");
    expect(boxValues(doc)).toEqual(["1500", "5", "-9000", "6000", "9000", "6000"]);
  });
});

describe("chip marks in the builder's drawing", () => {
  function drawnJob(
    selected: boolean,
    chipMarks: AlignmentMarkers | null,
    second: AlignmentMarkers | null = null,
  ): DrawnJob {
    return {
      id: 1 as JobId,
      name: "Job1",
      accent: jobAccent(0),
      accentInk: jobAccentInk(0),
      selected,
      markers: TWO_MARKERS,
      placements: [
        {
          id: 7 as PlacementId,
          letter: "a",
          frame: null,
          centerXUm: 5_000,
          centerYUm: 0,
          chipMarks,
        },
        {
          id: 8 as PlacementId,
          letter: "a",
          frame: null,
          centerXUm: -5_000,
          centerYUm: 0,
          chipMarks: second,
        },
      ],
    };
  }
  const canvasOf = (jobs: readonly DrawnJob[]) =>
    documentOf(
      <WindowCanvas
        win={requireWindow("piece2", "B")}
        chips={[]}
        jobs={jobs}
        onDrop={() => undefined}
        onMovePlacements={() => undefined}
        onOpenPlacement={() => undefined}
        keys={null}
      />,
    );
  const chipGroups = (doc: Document) =>
    [...doc.querySelectorAll("g[role=img]")].filter((group) =>
      group.getAttribute("aria-label")?.includes("칩 마크"),
    );

  it("crosses each chip mark about its placement's centre, in the Job's ink", () => {
    const doc = canvasOf([drawnJob(true, CHIP)]);
    const [group] = chipGroups(doc);

    expect(group.getAttribute("aria-label")).toBe("a · 칩 마크 P, Q");
    expect([...group.querySelectorAll("circle")].map((ring) => [ring.getAttribute("cx"), ring.getAttribute("cy")])).toEqual([
      ["4.6", "-0.3"],
      ["5.4", "-0.3"],
    ]);
    expect(group.querySelectorAll("line")).toHaveLength(4);
    expect([...group.querySelectorAll("line")].every((line) => line.getAttribute("stroke") === jobAccent(0))).toBe(true);
    expect(group.querySelectorAll("[tabindex]")).toHaveLength(0);
  });

  /* Two placements of one pattern, two sets: the second's own P sits where its
     own set puts it, not where the first's would. */
  it("crosses two placements of one pattern by their two different sets", () => {
    const doc = canvasOf([drawnJob(true, CHIP, { ...CHIP, p: { xUm: 0, yUm: -1_000 }, s: { xUm: 0, yUm: 0 } })]);
    const rings = chipGroups(doc).map((group) =>
      [...group.querySelectorAll("circle")].map((ring) => [ring.getAttribute("cx"), ring.getAttribute("cy")]),
    );

    expect(chipGroups(doc).map((group) => group.getAttribute("aria-label"))).toEqual([
      "a · 칩 마크 P, Q",
      "a · 칩 마크 P, Q, S",
    ]);
    expect(rings).toEqual([
      [
        ["4.6", "-0.3"],
        ["5.4", "-0.3"],
      ],
      [
        ["-5", "1"],
        ["-4.6", "-0.3"],
        ["-5", "0"],
      ],
    ]);
  });

  it("draws none for a placement without them, nor for a Job the radio does not hold", () => {
    expect(chipGroups(canvasOf([drawnJob(true, null)]))).toHaveLength(0);
    expect(chipGroups(canvasOf([drawnJob(false, CHIP)]))).toHaveLength(0);
  });
});

describe("the mark centres in the preview", () => {
  function dotsOf(placements: Job["placements"]) {
    const loading = loadingOf(patternOf(), [jobOf(placements)]);
    const [placed] = previewLayout(previewPanes(loading, { kind: "window", letter: "B" })).placed;
    return documentOf(
      <svg>
        <PreviewMarkDots placed={placed} />
      </svg>,
    );
  }
  const placement = (id: number, centerXUm: number, chipMarks: AlignmentMarkers | null = CHIP) => ({
    id: id as PlacementId,
    pattern: { kind: "step", stepId: 10 as FlowStepId } as const,
    letter: "a",
    centerXUm,
    centerYUm: 0,
    chipMarks,
  });

  it("dots every global mark and every placement's chip marks, told apart by class", () => {
    const doc = dotsOf([placement(1, -10_000), placement(2, 10_000)]);

    expect([...doc.querySelectorAll("circle")].map((dot) => dot.getAttribute("class"))).toEqual([
      "pattern-preview-mark pattern-preview-mark-global",
      "pattern-preview-mark pattern-preview-mark-global",
      "pattern-preview-mark pattern-preview-mark-chip",
      "pattern-preview-mark pattern-preview-mark-chip",
      "pattern-preview-mark pattern-preview-mark-chip",
      "pattern-preview-mark pattern-preview-mark-chip",
    ]);
    expect([...doc.querySelectorAll("text")].map((letter) => letter.textContent)).toEqual([
      "P",
      "Q",
      "P",
      "Q",
      "P",
      "Q",
    ]);
  });

  /* The panel's ink is cut a band past its window, and a dot beyond that band
     would float over the seat next door, so it is not drawn, as a letter is not. */
  it("drops a dot past the panel's band", () => {
    const doc = dotsOf([placement(1, 40_000)]);

    expect(doc.querySelectorAll(".pattern-preview-mark-chip")).toHaveLength(0);
    expect(doc.querySelectorAll(".pattern-preview-mark-global")).toHaveLength(2);
  });

  /* `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` One pattern
     placed twice, one placement with marks and one without. */
  it("dots one placement's chip marks and not its sibling's", () => {
    const doc = dotsOf([placement(1, -10_000), placement(2, 10_000, null)]);

    expect(doc.querySelectorAll(".pattern-preview-mark-chip")).toHaveLength(2);
    expect(doc.querySelectorAll(".pattern-preview-mark-global")).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { defaultWindowOf, requireWindow, windowsOf, type CassetteType } from "./cassette";
import type { JobId, Loading, PlacementId } from "./ebeam-jobs";
import { chipIdSchema, type FlowStepId } from "./flows";
import type { AlignmentMarkers } from "./alignment-markers";
import { canvasFrame, jobAccent, placementRect } from "./loading-canvas";
import { patternFrame } from "./pattern-frame";
import {
  documentFrame,
  documentIdsOf,
  patternTransform,
  patternsInWindow,
  previewLayout,
  previewMaxScale,
  previewPanes,
  previewScaleBar,
  viewOfValue,
  viewValue,
  windowCursorReading,
  type PreviewLayout,
} from "./loading-preview";
import { pinAt, type ViewBox } from "../drawing-camera";
import { deepestScale, type ZoomView } from "../preview-zoom";
import { TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * WHAT THE PATTERN PREVIEW CLAIMS THE BEAM WILL WRITE.
 *
 * Every case here is one of the four ways the figure could lie: drawing a
 * pattern nobody selected, drawing a layer nobody ticked, drawing a marker as a
 * shape the beam writes, or drawing a pattern somewhere other than where it was
 * placed. A mark's centre is a dot and is the last describe's. The loadings are
 * built by hand because none of this touches the database.
 */

function loadingOf(cassette: CassetteType, parts: Partial<Loading> = {}): Loading {
  return {
    id: 1 as Loading["id"],
    name: "Batch1",
    cassetteType: cassette,
    slotId: null,
    flowStepId: null,
    mine: true,
    windows: windowsOf(cassette),
    defaultWindow: defaultWindowOf(cassette),
    chips: [],
    jobs: [],
    patterns: [],
    candidates: [],
    uploads: [],
    unanalyzedUploads: [],
    unresolvedPlacementCount: 0,
    ...parts,
  };
}

function jobOf(
  id: number,
  cassette: CassetteType,
  letter: "A" | "B" | "D",
  placements: Loading["jobs"][number]["placements"],
) {
  return {
    id: id as JobId,
    name: `Job${id}`,
    currentNa: 5,
    doseUcCm2: 350,
    scanStep: 8,
    minScanStep: 8,
    window: requireWindow(cassette, letter),
    placements,
    markers: TWO_MARKERS,
  };
}

function placementOf(
  id: number,
  stepId: number | null,
  x = 0,
  y = 0,
  chipMarks: AlignmentMarkers | null = null,
) {
  return {
    id: id as PlacementId,
    pattern: stepId === null ? null : ({ kind: "step", stepId: stepId as FlowStepId } as const),
    letter: "a",
    centerXUm: x,
    centerYUm: y,
    chipMarks,
  };
}

function layerOf(layer: number, datatype = 0) {
  return {
    layer,
    datatype,
    area_um2: 100,
    bbox: { xmin: 0, ymin: 0, xmax: 10, ymax: 10 },
  };
}

type StepPattern = Extract<Loading["patterns"][number], { kind: "step" }>;

function patternOf(stepId: number, letter: string, parts: Partial<StepPattern> = {}): StepPattern {
  return {
    kind: "step",
    stepId: stepId as FlowStepId,
    chipId: chipIdSchema.parse(1),
    chipName: "run A3",
    position: 1,
    layoutId: null,
    layoutName: null,
    layoutLayers: [],
    patternSvgFileId: null,
    exposedLayers: null,
    region: null,
    letter,
    ...parts,
  };
}

describe("which patterns the preview draws", () => {
  /**
   * `노광을 안 할 수도 있는거니까 시간 모자라서`. A placement whose step the list no
   * longer holds is a rectangle the machine will not shoot, and the figure that
   * drew it would tell somebody a pattern is going to be written when it is not.
   */
  it("draws only the placements whose pattern is still in the list", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a")],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11), placementOf(2, 22)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B")).map((p) => p.id)).toEqual([1]);
  });

  it("drops a placement whose flow step is gone", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a")],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, null)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))).toEqual([]);
  });

  it("draws nothing from a Job that shoots another window", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a")],
      jobs: [jobOf(1, "piece2", "A", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))).toEqual([]);
  });

  /** A Job keeps the ink its position in the loading gives it, which is the canvas's own rule. */
  it("inks each Job as the builder's drawing does", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a")],
      jobs: [
        jobOf(1, "piece2", "A", []),
        jobOf(2, "piece2", "B", [placementOf(1, 11)]),
      ],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].accent).toBe(jobAccent(1));
  });

  /**
   * The letter comes off the pattern list and not off the placement row, which is
   * the same source `PatternList` draws and the only one that cannot be stale.
   */
  it("names a pattern by the letter its list position gives it", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a"), patternOf(22, "b")],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 22)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].letter).toBe("b");
  });
});

describe("which layers the preview reveals", () => {
  it("reveals every layer the layout draws when the pick names none", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a", { layoutLayers: [layerOf(1), layerOf(2)] })],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].exposedKeys.toSorted()).toEqual([
      "1:0",
      "2:0",
    ]);
  });

  it("reveals only the layers the pick names", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(11, "a", {
          layoutLayers: [layerOf(1), layerOf(2)],
          exposedLayers: [{ layer: 2, datatype: 0 }],
        }),
      ],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].exposedKeys).toEqual(["2:0"]);
  });

  /**
   * 99 and 100 are the lab's align markers and field blocks. A pick that names
   * no layers writes the pattern layers and neither of
   * those: `마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까
   * 조심해!` So a figure captioned "what gets exposed" draws neither until
   * somebody has asked for one of them by name.
   */
  it("reveals neither template layer for a pick that names nothing", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a", { layoutLayers: [layerOf(1), layerOf(99), layerOf(100)] })],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].exposedKeys).toEqual(["1:0"]);
  });

  /**
   * THE OTHER HALF, WHICH THIS CASE USED TO DENY. `노광 시간에 포함이 될 수도
   * 안 될 수도 있으니까, 고를 수 있게 하고` makes the marker layer a thing the
   * person at the machine can ask the beam to write, and lib/beta/batch-exposure.ts
   * prices the same pick, so a figure that left it out would be the picture
   * disagreeing with the Batch's own minutes.
   */
  it("reveals the marker layer for a pick that names it", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(11, "a", {
          layoutLayers: [layerOf(1), layerOf(99)],
          exposedLayers: [{ layer: 99, datatype: 0 }],
        }),
      ],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].exposedKeys).toEqual(["99:0"]);
  });

  it("exposes nothing for a pick that names only the field blocks", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(11, "a", {
          layoutLayers: [layerOf(1), layerOf(100)],
          exposedLayers: [{ layer: 100, datatype: 0 }],
        }),
      ],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(patternsInWindow(loading, requireWindow("piece2", "B"))[0].exposedKeys).toEqual([]);
  });
});

describe("the panels the figure draws", () => {
  it("shows one window for a window view and every window for overview", () => {
    const loading = loadingOf("piece2");
    expect(previewPanes(loading, { kind: "window", letter: "B" }).map((p) => p.win.letter)).toEqual([
      "B",
    ]);
    expect(previewPanes(loading, { kind: "overview" }).map((p) => p.win.letter)).toEqual([
      "A",
      "B",
      "D",
    ]);
  });

  /** A window nobody has put anything in is still part of what the cassette carries. */
  it("keeps an empty window in the overview", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(11, "a")],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    const panes = previewPanes(loading, { kind: "overview" });
    expect(panes.map((pane) => pane.patterns.length)).toEqual([0, 1, 0]);
  });

  it("asks for each document once however many placements draw it", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(11, "a", { layoutLayers: [layerOf(1)], patternSvgFileId: 7 }),
        patternOf(22, "b", { layoutLayers: [layerOf(1)], patternSvgFileId: 7 }),
      ],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11), placementOf(2, 22)])],
    });
    expect(documentIdsOf(previewPanes(loading, { kind: "overview" }))).toEqual([7]);
  });

  /** A pattern writing nothing has no shapes to fetch, so its document is not asked for. */
  it("asks for no document for a pattern that exposes nothing", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(11, "a", {
          layoutLayers: [layerOf(99)],
          patternSvgFileId: 7,
        }),
      ],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 11)])],
    });
    expect(documentIdsOf(previewPanes(loading, { kind: "overview" }))).toEqual([]);
  });
});

describe("the select's own value", () => {
  it("reads a letter back as that window and anything else as overview", () => {
    const loading = loadingOf("piece2");
    expect(viewOfValue(loading, "D")).toEqual({ kind: "window", letter: "D" });
    expect(viewOfValue(loading, "overview")).toEqual({ kind: "overview" });
    // `piece1`'s D is a wafer seat, so the letter names no window of this cassette.
    expect(viewOfValue(loadingOf("piece1"), "D")).toEqual({ kind: "overview" });
  });

  it("round-trips every option the select offers", () => {
    const loading = loadingOf("piece2");
    for (const view of [
      { kind: "overview" } as const,
      ...loading.windows.map((win) => ({ kind: "window", letter: win.letter }) as const),
    ]) {
      expect(viewOfValue(loading, viewValue(view))).toEqual(view);
    }
  });
});

describe("how the panels are laid out", () => {
  it("draws one window at the same frame the builder's canvas uses", () => {
    const panes = previewPanes(loadingOf("piece2"), { kind: "window", letter: "B" });
    const laid = previewLayout(panes);
    const [, , spanX, spanY] = canvasFrame(requireWindow("piece2", "B")).viewBox.split(" ").map(Number);
    expect(laid.widthMm).toBe(spanX);
    expect(laid.heightMm).toBe(spanY);
    expect(laid.placed).toHaveLength(1);
  });

  /**
   * `배치는 왼쪽 위부터 시계 방향으로 A·B·C·D다. 그래서 위 줄이 A·B, 아래 줄이
   * D·C가 된다.` piece2's chip windows are A, B and D, so A and B share the top
   * row and D sits under A.
   */
  it("puts each window in its own seat of the cassette", () => {
    const laid = previewLayout(previewPanes(loadingOf("piece2"), { kind: "overview" }));
    const cellOf = (letter: string) => {
      const entry = laid.placed.find((placed) => placed.pane.win.letter === letter)!;
      const [minX, minY] = entry.frame.viewBox.split(" ").map(Number);
      return { x: minX + entry.offsetXMm, y: minY + entry.offsetYMm };
    };
    // A and B start at the two columns of one row; D is under A, in the second.
    expect(cellOf("A").x).toBe(0);
    expect(cellOf("B").x).toBe(57);
    expect(cellOf("D").x).toBe(0);
    expect(cellOf("A").y).toBe(0);
    expect(cellOf("B").y).toBeGreaterThan(0);
    expect(cellOf("D").y).toBe(41);
  });

  /**
   * ONE SCALE ACROSS THE FIGURE. A 28 mm window beside an 18 mm one keeps its
   * own height, and the shorter of the two is centred on the taller's axis
   * rather than hung from its top edge.
   */
  it("keeps each window's own height and centres a row on one axis", () => {
    const laid = previewLayout(previewPanes(loadingOf("piece2"), { kind: "overview" }));
    const midOf = (letter: string) => {
      const entry = laid.placed.find((placed) => placed.pane.win.letter === letter)!;
      const [, minY, , spanY] = entry.frame.viewBox.split(" ").map(Number);
      return minY + entry.offsetYMm + spanY / 2;
    };
    expect(laid.placed.map((entry) => entry.pane.win.heightUm)).toEqual([28_000, 18_000, 18_000]);
    expect(midOf("A")).toBe(midOf("B"));
    expect(midOf("D")).toBeGreaterThan(midOf("A"));
  });

  /**
   * Two columns of 57 mm, and a height of the two rows. The top row is the
   * 28 mm window's 41 and the bottom is the 18 mm window's 31.
   */
  it("draws every panel against one box that starts at the origin", () => {
    const laid = previewLayout(previewPanes(loadingOf("piece2"), { kind: "overview" }));
    expect(laid.viewBox).toBe("0 0 114 72");
  });

  /** piece1's two chip windows are both on the top row, so its overview has no second row. */
  it("gives a cassette with one row of windows one row of panels", () => {
    const laid = previewLayout(previewPanes(loadingOf("piece1"), { kind: "overview" }));
    expect(laid.placed.map((entry) => entry.pane.win.letter)).toEqual(["A", "B"]);
    expect(laid.viewBox).toBe("0 0 114 31");
  });

  /**
   * THE CLIP BOX HAS TO BE SMALLER THAN THE PANEL'S CELL OR IT CUTS NOTHING,
   * which is what this is here to hold. A single-window view is ONE cell, so a
   * clip box the size of the cell is the whole drawing and the figure paints
   * every overflowing millimetre out to its own edge. Measured on the harness
   * before this: window B at 1440 put the clip at the figure's own box to the
   * hundredth of a pixel, and `breaks-everything.gds` drew 170 px above the
   * window's rectangle and 170 below it.
   *
   * The window's own rectangle is the other bound. Clipping there would hide
   * the overflow rather than cut it, and an oversized pattern would read as one
   * that fits.
   */
  it("clips each panel to a band around its window, inside the panel's own cell", () => {
    for (const cassette of ["piece1", "piece2"] as const) {
      for (const view of [
        { kind: "overview" } as const,
        { kind: "window", letter: "B" } as const,
      ]) {
        const laid = previewLayout(previewPanes(loadingOf(cassette), view));
        const bleeds = laid.placed.map((placed) => {
          const [minX, minY, spanX, spanY] = placed.frame.viewBox.split(" ").map(Number);
          const { boxMm, frame } = placed;
          expect(boxMm.x).toBeGreaterThan(minX);
          expect(boxMm.y).toBeGreaterThan(minY);
          expect(boxMm.x + boxMm.width).toBeLessThan(minX + spanX);
          expect(boxMm.y + boxMm.height).toBeLessThan(minY + spanY);
          return [
            frame.leftMm - boxMm.x,
            frame.topMm - boxMm.y,
            boxMm.x + boxMm.width - (frame.leftMm + frame.widthMm),
            boxMm.y + boxMm.height - (frame.topMm + frame.heightMm),
          ];
        });
        // One bleed, on all four sides of every window of every view: a band
        // that differed per window would say something about the window rather
        // than about how far a reader is being shown past one.
        expect(new Set(bleeds.flat())).toEqual(new Set([bleeds[0][0]]));
        expect(bleeds[0][0]).toBeGreaterThan(0);
      }
    }
  });
});

describe("where a document's polygons land", () => {
  const frame = { centreXUm: 0, centreYUm: 0 };

  /**
   * THE PATTERN'S FRAME CENTRE GOES ON THE PLACEMENT'S COORDINATE, which is
   * `placementRect`'s rule. A frame centred on the layout's origin placed at the
   * window's origin therefore needs no translation at all.
   */
  it("needs no shift for a frame centred on the layout's origin at the window's origin", () => {
    expect(patternTransform(frame, { centerXUm: 0, centerYUm: 0 })).toBe(
      "scale(0.001) translate(0 0)",
    );
  });

  /** A window's y grows upward and the document's already grows down, so the placement's is the sign that turns. */
  it("turns the placement's y and leaves the document's alone", () => {
    expect(patternTransform(frame, { centerXUm: 3000, centerYUm: 4000 })).toBe(
      "scale(0.001) translate(3000 -4000)",
    );
  });

  /** A layout drawn away from its own origin is pulled back by its frame's centre before it is placed. */
  it("centres a frame that is off the layout's origin", () => {
    expect(patternTransform({ centreXUm: 1100, centreYUm: -2200 }, { centerXUm: 0, centerYUm: 0 })).toBe(
      "scale(0.001) translate(-1100 -2200)",
    );
  });

  /**
   * `이 영역의 크기가 곧 배치하는 패턴의 크기야.` A region that reaches further
   * up than the layer it holds puts its centre above the layer, so the layer's
   * shapes sit below the placement's coordinate: the layer at y -50..150 in a
   * region reaching 550 is centred 200 µm under it.
   */
  it("shifts the shapes inside a region that is not centred on them", () => {
    const loaded = patternFrame({
      layoutLayers: [
        { layer: 1, datatype: 0, bbox: { xmin: -100, ymin: -50, xmax: 300, ymax: 150 } },
      ],
      exposedLayers: null,
      region: { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 },
    });

    expect(patternTransform(loaded!, { centerXUm: 0, centerYUm: 0 })).toBe(
      "scale(0.001) translate(0 250)",
    );
  });

  /**
   * THE STORED FIGURE SURVIVES INTO THE DRAWING. Placements are snapped to a
   * 100 µm grid with three decimals kept, so a figure that is not a whole
   * micrometre is an ordinary row and a transform that rounded it would put the
   * polygons somewhere the placement list does not say they are.
   */
  it("keeps a fractional coordinate exactly", () => {
    expect(patternTransform(frame, { centerXUm: 100.125, centerYUm: -0.5 })).toBe(
      "scale(0.001) translate(100.125 0.5)",
    );
  });
});

describe("reading a pattern document", () => {
  it("takes the groups out of the analyzer's own document", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10.5 -20.5 21.0 41.0">' +
      '<g data-layer="1:0" class="gds-layer"><path d="M 0,0 L 1,1 Z" /></g></svg>';
    const frame = documentFrame(svg);
    expect(frame).not.toBeNull();
    expect(frame!.inner).toContain('data-layer="1:0"');
  });

  /**
   * The same shape `LayoutGridPreview` insists on, so a body this refuses is one
   * the chip page's figure would refuse too and the pattern stays on its
   * rectangle rather than vanishing.
   */
  it("refuses a body that is not one", () => {
    expect(documentFrame("")).toBeNull();
    expect(documentFrame("<html><body>login</body></html>")).toBeNull();
    expect(documentFrame('<svg viewBox="0 0 1"><g /></svg>')).toBeNull();
  });
});

/**
 * WHAT THE MAGNIFICATION PROMISES AND WHAT THE BAR UNDER IT SAYS.
 *
 * The two boxes every case here is written against were read off the running
 * page at 1440, so the figures are the reader's own and not a round number
 * chosen to make arithmetic tidy: the piece2 overview draws 114 mm in 760 px and
 * a single window draws 57 mm in 882.58 px.
 */
describe("magnifying the pattern preview", () => {
  const overview = { widthMm: 114, widthPx: 760 };
  const window = { widthMm: 57, widthPx: 882.58 };

  /**
   * The ceiling is stated as a length and is therefore a different NUMBER on
   * every box: the owner asked to reach a 100 nm scale bar, and this figure
   * draws a whole cassette on the overview and one window otherwise.
   */
  it("stops where the scale bar reads 100 nm", () => {
    const deepest = (view: typeof overview) => previewScaleBar(view, previewMaxScale(view))!;
    expect(deepest(overview).label).toBe("100 nm");
    expect(deepest(window).label).toBe("100 nm");
    expect(previewMaxScale(overview)).toBeCloseTo(135_000, 0);
    expect(previewMaxScale(window)).toBeCloseTo(58_125, 0);
  });

  /** A narrower reader is offered MORE magnification, because the same cassette is in fewer pixels. */
  it("offers a narrow screen a deeper zoom than a wide one", () => {
    expect(previewMaxScale({ widthMm: 114, widthPx: 324 })).toBeGreaterThan(
      previewMaxScale(overview),
    );
  });

  /**
   * NEVER BELOW 1, WHICH IS THE FIGURE'S OWN `minScale`. The resting view already
   * holds the whole drawing, so a ceiling under the floor would be a figure that
   * cannot be moved at all, and an unmeasured box is the state the first frame is
   * in.
   */
  it("offers no magnification before the box has been measured", () => {
    expect(previewMaxScale({ widthMm: 114, widthPx: 0 })).toBe(1);
    expect(previewScaleBar({ widthMm: 114, widthPx: 0 }, 1)).toBeNull();
  });

  /** The bar aims at 90 px and lands on a 1, 2 or 5 figure at or under it, never over. */
  it("rounds the bar down to a length somebody can divide by", () => {
    expect(previewScaleBar(overview, 1)).toEqual({
      um: 10000,
      px: expect.closeTo(66.67, 1),
      label: "10 mm",
    });
    expect(previewScaleBar(window, 1)!.label).toBe("5 mm");
    expect(previewScaleBar(overview, 1)!.px).toBeLessThanOrEqual(90);
  });

  /**
   * THE BAR SHRINKS AS THE DRAWING GROWS, which is the half of this that a
   * screenshot of one magnification cannot show. Ten times the zoom is a tenth
   * of the length across the same 90 px of screen.
   */
  it("reports a shorter length the further in the reader pulls", () => {
    expect(previewScaleBar(overview, 10)!.label).toBe("1 mm");
    expect(previewScaleBar(overview, 100)!.label).toBe("100 µm");
  });

  /** Nanometres once the bar is under a micrometre, and never a length shorter than the ceiling's. */
  it("reads nanometres near the ceiling and nothing under 100 nm", () => {
    const top = previewMaxScale(window);
    expect(previewScaleBar(window, top / 10)!.label).toBe("1 µm");
    expect(previewScaleBar(window, top / 5)!.label).toBe("500 nm");
    expect(previewScaleBar(window, top / 2)!.label).toBe("200 nm");
    expect(previewScaleBar(window, top)!.um).toBeGreaterThanOrEqual(0.1);
  });
});

/**
 * `패턴 미리보기 할 때 글로벌 마크(Job 설정 시 마크)랑 칩 마크 중심 위치 점으로
 * 찍어서 보여주기.` Where each dot goes, in the window's own micrometres; the
 * figure turns these into screen pixels.
 */
describe("the mark centres the preview dots", () => {
  const CHIP: AlignmentMarkers = {
    armUm: 50,
    widthUm: 2,
    p: { xUm: -400, yUm: 300 },
    q: { xUm: 400, yUm: 300 },
    r: null,
    s: null,
  };
  const windowB = { kind: "window", letter: "B" } as const;

  it("dots each Job's own markers where they sit in its window", () => {
    const loading = loadingOf("piece2", { jobs: [jobOf(1, "piece2", "B", [])] });

    expect(previewPanes(loading, windowB)[0].marks).toEqual([
      { key: "global-1-P", kind: "global", letter: "P", at: { xUm: -9000, yUm: 6000 } },
      { key: "global-1-Q", kind: "global", letter: "Q", at: { xUm: 9000, yUm: 6000 } },
    ]);
  });

  /* `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` Two placements
     of one pattern, two different sets, each about its own centre. */
  it("dots each placement's own chip marks about its own centre", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(10, "a")],
      jobs: [
        jobOf(1, "piece2", "B", [
          placementOf(1, 10, -10_000, 0, CHIP),
          placementOf(2, 10, 10_000, 4_000, { ...CHIP, p: { xUm: 0, yUm: -1_000 }, s: { xUm: 0, yUm: 0 } }),
        ]),
      ],
    });

    expect(
      previewPanes(loading, windowB)[0].marks.filter((mark) => mark.kind === "chip"),
    ).toEqual([
      { key: "chip-1-P", kind: "chip", letter: "P", at: { xUm: -10_400, yUm: 300 } },
      { key: "chip-1-Q", kind: "chip", letter: "Q", at: { xUm: -9_600, yUm: 300 } },
      { key: "chip-2-P", kind: "chip", letter: "P", at: { xUm: 10_000, yUm: 3_000 } },
      { key: "chip-2-Q", kind: "chip", letter: "Q", at: { xUm: 10_400, yUm: 4_300 } },
      { key: "chip-2-S", kind: "chip", letter: "S", at: { xUm: 10_000, yUm: 4_000 } },
    ]);
  });

  /* Not base.gds's set: a placement nobody gave chip marks has none. */
  it("dots no chip mark for a placement that has none", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(10, "a")],
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, 10)])],
    });

    expect(previewPanes(loading, windowB)[0].marks.map((mark) => mark.kind)).toEqual([
      "global",
      "global",
    ]);
  });

  it("dots nothing of a Job that shoots another window, nor of a pattern out of the list", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(10, "a")],
      jobs: [
        jobOf(1, "piece2", "D", [placementOf(1, 10, 0, 0, CHIP)]),
        jobOf(2, "piece2", "B", [placementOf(2, 11, 0, 0, CHIP)]),
      ],
    });

    expect(previewPanes(loading, windowB)[0].marks.map((mark) => mark.key)).toEqual([
      "global-2-P",
      "global-2-Q",
    ]);
  });

  it("gives every window of the overview its own marks", () => {
    const loading = loadingOf("piece2", {
      jobs: [jobOf(1, "piece2", "B", []), jobOf(2, "piece2", "D", [])],
    });

    expect(
      previewPanes(loading, { kind: "overview" }).map((pane) => [
        pane.win.letter,
        pane.marks.map((mark) => mark.key),
      ]),
    ).toEqual([
      ["A", []],
      ["B", ["global-1-P", "global-1-Q"]],
      ["D", ["global-2-P", "global-2-Q"]],
    ]);
  });
});

/**
 * THE POINTER'S PLACE IN WINDOW COORDINATES, which is the number a placement's
 * centre is typed in: micrometres from the window's centre, y up.
 *
 * Every point here is placed where the figure paints it, through `placementRect`
 * and the panel's own offset, so a reading that agrees with the typed centre is
 * a reading that agrees with the picture.
 */
describe("where the pointer is in a window", () => {
  const AT_REST: ZoomView = { scale: 1, x: 0, y: 0 };
  const WIDTH_PX = 760;

  function boxOf(laid: PreviewLayout) {
    return { width: WIDTH_PX, height: (WIDTH_PX * laid.heightMm) / laid.widthMm };
  }
  function restOf(laid: PreviewLayout): ViewBox {
    return { x: 0, y: 0, width: laid.widthMm, height: laid.heightMm };
  }
  function placedOf(laid: PreviewLayout, letter: string) {
    return laid.placed.find((placed) => placed.pane.win.letter === letter)!;
  }
  /** The box pixel at which the figure paints a placement centred at (x, y) µm in window `letter`. */
  function screenOf(laid: PreviewLayout, view: ZoomView, letter: string, xUm: number, yUm: number) {
    const placed = placedOf(laid, letter);
    const rect = placementRect({ centerXUm: xUm, centerYUm: yUm }, { widthUm: 2000, heightUm: 1000 });
    const drawn = {
      x: placed.offsetXMm + rect.x + rect.width / 2,
      y: placed.offsetYMm + rect.y + rect.height / 2,
    };
    const at = pinAt(view, boxOf(laid), restOf(laid), drawn);
    return { x: at.x, y: at.y };
  }
  /** The view that holds window point (x, y) µm at the middle of the box. */
  function lookingAt(laid: PreviewLayout, scale: number, letter: string, xUm: number, yUm: number): ZoomView {
    const at = screenOf(laid, { scale, x: 0, y: 0 }, letter, xUm, yUm);
    const box = boxOf(laid);
    return { scale, x: box.width / 2 - at.x, y: box.height / 2 - at.y };
  }

  const windowB = previewLayout(previewPanes(loadingOf("piece2"), { kind: "window", letter: "B" }));
  const overview = previewLayout(previewPanes(loadingOf("piece2"), { kind: "overview" }));

  it("reads a placement's typed centre in the window view, y up", () => {
    const reading = windowCursorReading(windowB, AT_REST, boxOf(windowB), screenOf(windowB, AT_REST, "B", 12_000, -4_000));
    expect(reading?.letter).toBe("B");
    expect(reading?.xUm).toBeCloseTo(12_000, 6);
    expect(reading?.yUm).toBeCloseTo(-4_000, 6);
  });

  it("puts a point higher on screen at a larger y", () => {
    const upper = windowCursorReading(windowB, AT_REST, boxOf(windowB), { x: 380, y: 100 });
    const lower = windowCursorReading(windowB, AT_REST, boxOf(windowB), { x: 380, y: 200 });
    expect(upper!.yUm).toBeGreaterThan(lower!.yUm);
  });

  it("reads (0, 0) at the window's centre", () => {
    const box = boxOf(windowB);
    const reading = windowCursorReading(windowB, AT_REST, box, { x: box.width / 2, y: box.height / 2 });
    expect(reading?.xUm).toBeCloseTo(0, 6);
    expect(reading?.yUm).toBeCloseTo(0, 6);
  });

  it("reads the window under the pointer in the overview, in that window's own coordinates", () => {
    for (const letter of ["A", "B", "D"]) {
      const reading = windowCursorReading(overview, AT_REST, boxOf(overview), screenOf(overview, AT_REST, letter, -15_000, 3_000));
      expect(reading?.letter).toBe(letter);
      expect(reading?.xUm).toBeCloseTo(-15_000, 6);
      expect(reading?.yUm).toBeCloseTo(3_000, 6);
    }
  });

  it("reads nothing in the overview between windows", () => {
    // B's window is 18 mm tall in a row 28 mm tall, so 11 mm above B's centre is cassette, not window.
    const between = screenOf(overview, AT_REST, "B", 0, 11_000);
    expect(windowCursorReading(overview, AT_REST, boxOf(overview), between)).toBeNull();
  });

  it("counts a point exactly on a window's edge as in the window", () => {
    const { widthUm, heightUm } = placedOf(overview, "B").pane.win;
    for (const [x, y] of [
      [widthUm / 2, 0],
      [-widthUm / 2, 0],
      [0, heightUm / 2],
      [0, -heightUm / 2],
      [widthUm / 2, heightUm / 2],
    ]) {
      const reading = windowCursorReading(overview, AT_REST, boxOf(overview), screenOf(overview, AT_REST, "B", x, y));
      expect(reading?.letter).toBe("B");
      expect(reading?.xUm).toBeCloseTo(x, 6);
      expect(reading?.yUm).toBeCloseTo(y, 6);
    }
    const past = screenOf(overview, AT_REST, "B", 0, heightUm / 2 + 50);
    expect(windowCursorReading(overview, AT_REST, boxOf(overview), past)).toBeNull();
  });

  it("reads the same point at every zoom and pan down to the 100 nm ceiling", () => {
    for (const laid of [windowB, overview]) {
      const ceiling = deepestScale((laid.widthMm * 1000) / WIDTH_PX);
      for (const scale of [1, 7.3, 250, ceiling]) {
        const view = lookingAt(laid, scale, "B", 1_200, 3_400);
        const reading = windowCursorReading(laid, view, boxOf(laid), screenOf(laid, view, "B", 1_200.25, 3_400.125));
        expect(reading?.letter).toBe("B");
        expect(reading?.xUm).toBeCloseTo(1_200.25, 3);
        expect(reading?.yUm).toBeCloseTo(3_400.125, 3);
      }
    }
  });

  it("earns decimals as the zoom deepens, at most three", () => {
    const decimalsAt = (scale: number) =>
      windowCursorReading(windowB, lookingAt(windowB, scale, "B", 0, 0), boxOf(windowB), {
        x: WIDTH_PX / 2,
        y: boxOf(windowB).height / 2,
      })!.decimals;
    // 57 mm over 760 px is 75 µm a pixel at rest, so 75x makes it 1 µm and 750x 0.1 µm.
    expect(decimalsAt(1)).toBe(0);
    expect(decimalsAt(70)).toBe(0);
    expect(decimalsAt(80)).toBe(1);
    expect(decimalsAt(800)).toBe(2);
    expect(decimalsAt(deepestScale(75))).toBe(3);
  });
});

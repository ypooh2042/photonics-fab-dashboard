import { describe, expect, it } from "vitest";
import { defaultWindowOf, requireWindow, type CassetteType } from "./cassette";
import type { JobId, Loading, LoadingChipId, PlacementId } from "./ebeam-jobs";
import { chipIdSchema, type FlowStepId } from "./flows";
import type { AlignmentMarkers } from "./alignment-markers";
import {
  backHref,
  belowFloor,
  builderOrigin,
  chipsInWindow,
  figureOf,
  jobsInWindow,
  layerRun,
  markerRun,
  mmText,
  umOfMm,
  reorderedBy,
  savedLoadingView,
  shownWindow,
} from "./loading-view";
import { jobAccent } from "./loading-canvas";
import { LOWER_MARKERS, TWO_MARKERS } from "./testing/marker-fixtures";

/**
 * What the builder's right-hand column is looking at, against the two mistakes
 * section 10 of docs/ebeam-job-builder-spec.md names as the easiest to make.
 *
 * The loadings below are built by hand rather than read, because every figure
 * here is a derivation over a shape and none of it touches the database.
 */

function loadingOf(cassette: CassetteType, parts: Partial<Loading> = {}): Loading {
  return {
    id: 1 as Loading["id"],
    name: "Batch1",
    cassetteType: cassette,
    slotId: null,
    flowStepId: null,
    mine: true,
    windows: [],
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
    // Every Job is born holding these, and nothing this module reads looks at
    // them: a marker is drawn by the canvas and is in none of these derivations.
    markers: TWO_MARKERS,
  };
}

function placementOf(
  id: number,
  stepId: number | null,
  letter: string | null,
  x = 0,
  y = 0,
  chipMarks: AlignmentMarkers | null = null,
) {
  return {
    id: id as PlacementId,
    pattern: stepId === null ? null : ({ kind: "step", stepId: stepId as FlowStepId } as const),
    letter,
    centerXUm: x,
    centerYUm: y,
    chipMarks,
  };
}

function patternOf(
  stepId: number,
  letter: string,
  region: { xminUm: number; yminUm: number; xmaxUm: number; ymaxUm: number } | null,
  layoutLayers: Loading["patterns"][number]["layoutLayers"] = [],
) {
  return {
    kind: "step" as const,
    stepId: stepId as FlowStepId,
    // `chipIdSchema` and not a cast: the brand exists so that only a parse can
    // make one, and a test that casts past it is the one caller that never has
    // to prove the rule holds.
    chipId: chipIdSchema.parse(1),
    chipName: "run A3",
    position: 1,
    layoutId: null,
    layoutName: null,
    layoutLayers,
    patternSvgFileId: null,
    exposedLayers: null,
    region,
    letter,
  };
}

describe("which window the canvas draws", () => {
  /**
   * `A는 카세트마다 다른 창입니다. piece1에서 8mm, piece2에서 28mm입니다. 글자가
   * 창을 가리키지 않습니다. (카세트, 글자) 쌍이 가리킵니다.`
   */
  it("resolves the reader's letter against the loading's own cassette", () => {
    expect(shownWindow(loadingOf("piece1"), "A").heightUm).toBe(8_000);
    expect(shownWindow(loadingOf("piece2"), "A").heightUm).toBe(28_000);
  });

  it("opens on the cassette's default when the reader has picked nothing", () => {
    expect(shownWindow(loadingOf("piece2"), null).letter).toBe("B");
    expect(shownWindow(loadingOf("piece1"), null).letter).toBe("A");
  });

  /**
   * A letter the new cassette has no window for. `piece2`'s D is an 18mm chip
   * window and `piece1`'s D is a 2" wafer seat, so a reader looking at D when
   * the cassette changes has to land somewhere rather than at nothing.
   */
  it("falls back when the letter is a wafer seat on this cassette", () => {
    expect(shownWindow(loadingOf("piece1"), "D").letter).toBe("A");
    expect(shownWindow(loadingOf("piece1"), "C").letter).toBe("A");
    expect(shownWindow(loadingOf("piece2"), "C").letter).toBe("B");
  });
});

describe("what the canvas is handed", () => {
  const piece2B = requireWindow("piece2", "B");

  /**
   * THE CANVAS DRAWS EVERY JOB IN THE WINDOW, which is the spec's fifth easy
   * mistake: `선택된 Job만 그리면 Job끼리 겹치는 것을 사용자가 볼 수 없습니다.`
   */
  it("hands over every Job that shoots the window, selected or not", () => {
    const loading = loadingOf("piece2", {
      patterns: [patternOf(10, "a", { xminUm: 0, yminUm: 0, xmaxUm: 1_000, ymaxUm: 1_000 })],
      jobs: [
        jobOf(1, "piece2", "B", [placementOf(1, 10, "a", 0, 0)]),
        jobOf(2, "piece2", "B", [placementOf(2, 10, "a", 500, 0)]),
      ],
    });
    const drawn = jobsInWindow(loading, piece2B, 1 as JobId);
    expect(drawn).toHaveLength(2);
    expect(drawn.map((job) => job.selected)).toEqual([true, false]);
    expect(drawn.flatMap((job) => job.placements)).toHaveLength(2);
  });

  it("leaves out a Job that shoots another window", () => {
    const loading = loadingOf("piece2", {
      jobs: [jobOf(1, "piece2", "B", []), jobOf(2, "piece2", "D", [])],
    });
    expect(jobsInWindow(loading, piece2B, null).map((job) => job.name)).toEqual(["Job1"]);
  });

  /**
   * The ink is the Job's position in the loading and not its position among the
   * Jobs of one window, so a Job keeps its colour whichever window is being
   * looked at.
   */
  it("keeps a Job's ink across windows", () => {
    const loading = loadingOf("piece2", {
      jobs: [jobOf(1, "piece2", "D", []), jobOf(2, "piece2", "B", [])],
    });
    expect(jobsInWindow(loading, piece2B, null)[0].accent).toBe(jobAccent(1));
  });

  /* `이 영역의 크기가 곧 배치하는 패턴의 크기야.` The footprint is the region
     the pick names, or the chosen layers' own box when it names none, and a
     pattern with neither has no box at all. */
  it("gives a placement the frame its own pattern loads", () => {
    const loading = loadingOf("piece2", {
      patterns: [
        patternOf(10, "a", { xminUm: -500, yminUm: 0, xmaxUm: 500, ymaxUm: 2_000 }),
        patternOf(11, "b", null),
        patternOf(12, "c", null, [
          { layer: 1, datatype: 0, area_um2: 1, bbox: { xmin: 100, ymin: 200, xmax: 400, ymax: 600 } },
        ]),
      ],
      jobs: [
        jobOf(1, "piece2", "B", [
          placementOf(1, 10, "a"),
          placementOf(2, 11, "b"),
          placementOf(3, 12, "c"),
        ]),
      ],
    });
    const drawn = jobsInWindow(loading, piece2B, null)[0].placements;
    expect(drawn[0].frame).toMatchObject({ widthUm: 1_000, heightUm: 2_000, centreXUm: 0, centreYUm: 1_000 });
    expect(drawn[1].frame).toBeNull();
    expect(drawn[2].frame).toMatchObject({ widthUm: 300, heightUm: 400, centreXUm: 250, centreYUm: 400 });
  });

  /**
   * A placement whose flow step is gone has no letter to write and no extent to
   * draw. It is kept in the placement list under `(사라진 패턴)` and counted by
   * `unresolvedPlacementCount`, which is 0051's own decision; what it must not
   * be is an empty box at the origin.
   */
  it("drops a placement whose pattern is gone rather than drawing an empty box", () => {
    const loading = loadingOf("piece2", {
      jobs: [jobOf(1, "piece2", "B", [placementOf(1, null, null), placementOf(2, 10, "a")])],
      patterns: [patternOf(10, "a", null)],
      unresolvedPlacementCount: 1,
    });
    expect(jobsInWindow(loading, piece2B, null)[0].placements.map((p) => p.letter)).toEqual(["a"]);
  });

  /* `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` Two placements
     of one pattern carry two sets, and a third carries none. */
  it("hands each placement its own chip marks, not its pattern's", () => {
    const one = { ...TWO_MARKERS, armUm: 50, p: { xUm: -400, yUm: 300 } };
    const two = { ...TWO_MARKERS, armUm: 80, q: { xUm: 900, yUm: -100 } };
    const loading = loadingOf("piece2", {
      patterns: [patternOf(10, "a", null)],
      jobs: [
        jobOf(1, "piece2", "B", [
          placementOf(1, 10, "a", -5_000, 0, one),
          placementOf(2, 10, "a", 5_000, 0, two),
          placementOf(3, 10, "a"),
        ]),
      ],
    });

    expect(jobsInWindow(loading, piece2B, null)[0].placements.map((p) => p.chipMarks)).toEqual([
      one,
      two,
      null,
    ]);
  });

  it("hands over the chips of this window, each keeping its own fill", () => {
    const loading = loadingOf("piece2", {
      chips: [
        {
          id: 1 as LoadingChipId,
          chipId: null,
          name: "chip1",
          window: requireWindow("piece2", "D"),
          widthUm: 22_000,
          centerXUm: 0,
          thicknessUm: null,
        },
        {
          id: 2 as LoadingChipId,
          chipId: null,
          name: "chip2",
          window: piece2B,
          widthUm: 22_000,
          centerXUm: 0,
          thicknessUm: null,
        },
      ],
    });
    const drawn = chipsInWindow(loading, piece2B);
    expect(drawn.map((chip) => chip.name)).toEqual(["chip2"]);
    // Its fill is its position in the loading, which is what the chip list's own
    // swatch paints, so the two cannot disagree about which rectangle is which row.
    expect(drawn[0].fill).toBe("hsl(47, 55%, 94%)");
  });
});

describe("the pattern order a drop sends", () => {
  it("lifts a member out and puts it back at the 1-based position", () => {
    expect(reorderedBy(["a", "b", "c"], 0, 3)).toEqual(["b", "c", "a"]);
    expect(reorderedBy(["a", "b", "c"], 2, 1)).toEqual(["c", "a", "b"]);
  });

  it("leaves the list alone for a drop back where it started", () => {
    expect(reorderedBy(["a", "b", "c"], 1, 2)).toEqual(["a", "b", "c"]);
  });

  it("is always a permutation, which is the only order the command accepts", () => {
    const list = ["a", "b", "c", "d"];
    for (let from = 0; from < list.length; from += 1) {
      for (let to = 1; to <= list.length; to += 1) {
        expect([...reorderedBy(list, from, to)].sort()).toEqual([...list].sort());
      }
    }
  });
});

describe("the scan step floor the page draws before it submits", () => {
  it("says so for a figure under the floor", () => {
    expect(belowFloor("7", 8)).toBe(true);
    expect(belowFloor("1", 8)).toBe(true);
  });

  /** `사용자가 더 큰 값을 넣는 것은 막지 않습니다`, and unit 1 measured 40 storing against a floor of 8. */
  it("says nothing for the floor itself or for a larger figure", () => {
    expect(belowFloor("8", 8)).toBe(false);
    expect(belowFloor("40", 8)).toBe(false);
  });

  /**
   * A box that fails `scan step은 자연수여야 합니다` is not below anything. The
   * command's own schema refuses it, and saying both at once would be one
   * mistake wearing two sentences.
   */
  it("says nothing about a box that is not a natural number at all", () => {
    for (const raw of ["", "  ", "abc", "0", "-3", "4.5"]) {
      expect(belowFloor(raw, 8)).toBe(false);
    }
  });

  it("says nothing while no floor has been answered yet", () => {
    expect(belowFloor("1", null)).toBe(false);
  });
});

/**
 * WHERE 돌아가기 GOES, read off the way in rather than off the browser's
 * history, which can leave the site.
 */
describe("the builder's way back", () => {
  const ownChip = (stepId: number) => (stepId === 7 ? 3 : null);

  it("returns a run's own way in to that run's page", () => {
    expect(backHref(builderOrigin(false, { slotId: 5, stepId: null }, ownChip))).toBe(
      "/slots/5",
    );
  });

  it("returns a step's way in to its chip's flow, opened on that step", () => {
    expect(backHref(builderOrigin(false, { slotId: null, stepId: 7 }, ownChip))).toBe(
      "/chips/3?step=7",
    );
  });

  it("prefers the step over the run when a Batch is filed under both", () => {
    expect(backHref(builderOrigin(false, { slotId: 5, stepId: 7 }, ownChip))).toBe(
      "/chips/3?step=7",
    );
  });

  it("falls to the run when the step is on a chip this reader cannot open", () => {
    expect(backHref(builderOrigin(false, { slotId: 5, stepId: 8 }, ownChip))).toBe(
      "/slots/5",
    );
  });

  it("returns the chip list's Job info to the chip list", () => {
    expect(backHref(builderOrigin(true, { slotId: null, stepId: 7 }, ownChip))).toBe("/chips");
  });

  it("returns a Batch filed under nothing to the home page", () => {
    expect(backHref(builderOrigin(false, { slotId: null, stepId: null }, ownChip))).toBe("/");
  });

  it("marks a saved Batch's link from the chip list, and only from there", () => {
    const saved = { id: 9, name: "Batch1", cassetteType: "piece2", jobNames: [] } as never;
    expect(savedLoadingView(saved).href).toBe("/loadings?batch=9");
    expect(savedLoadingView(saved, "chips").href).toBe("/loadings?batch=9&from=chips");
  });
});

/** What a row prints, with the run's non-breaking spaces read as the spaces a person sees. */
function seen(text: string | null): string | null {
  return text === null ? null : text.replaceAll("\u00a0", " ");
}

describe("what a JobMaker row says was chosen", () => {
  it("prints a figure to the micrometre and drops the zeros nobody typed", () => {
    expect(figureOf(12)).toBe("12");
    expect(figureOf(-9000)).toBe("-9000");
    expect(figureOf(0.5)).toBe("0.5");
    expect(figureOf(1.23456)).toBe("1.235");
    expect(figureOf(-0.0001)).toBe("0");
  });

  it("reads a chip centre typed in millimetres back as the same millimetres", () => {
    const stored = umOfMm("12.345");
    expect(stored).toBe(12345);
    expect(mmText(stored ?? Number.NaN)).toBe("12.345");
    expect(umOfMm("-3")).toBe(-3000);
    expect(umOfMm(" 0 ")).toBe(0);
    expect(mmText(22000)).toBe("22");
    expect(mmText(-500)).toBe("-0.5");
  });

  it("refuses a centre finer than a micrometre or not a number at all", () => {
    expect(umOfMm("1.2345")).toBeNull();
    expect(umOfMm("")).toBeNull();
    expect(umOfMm("abc")).toBeNull();
  });

  it("lists a Job's markers in letter order, set ones only, in micrometres", () => {
    expect(seen(markerRun(TWO_MARKERS))).toBe("P (-9000, 6000) · Q (9000, 6000) µm");
    expect(seen(markerRun({ ...TWO_MARKERS, ...LOWER_MARKERS }))).toBe(
      "P (-9000, 6000) · Q (9000, 6000) · R (-9000, -6000) · S (9000, -6000) µm",
    );
    expect(seen(markerRun({ ...TWO_MARKERS, s: { xUm: 1.5, yUm: 0 } }))).toBe(
      "P (-9000, 6000) · Q (9000, 6000) · S (1.5, 0) µm",
    );
  });

  it("says nothing for a placement with no chip marks", () => {
    expect(markerRun(null)).toBeNull();
  });

  it("names a pattern's chosen layers as layer/datatype in number order", () => {
    expect(
      seen(
        layerRun([
          { layer: 99, datatype: 0 },
          { layer: 2, datatype: 1 },
          { layer: 2, datatype: 0 },
        ]),
      ),
    ).toBe("2/0 · 2/1 · 99/0");
  });
});

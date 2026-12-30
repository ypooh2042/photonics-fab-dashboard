import type { AlignmentMarkers } from "../alignment-markers";
import { requireWindow, windowsOf, defaultWindowOf, type SeatLetter } from "../cassette";
import type { Job, Loading, LoadingChip, PatternSlot, Placement } from "../ebeam-jobs";
import { TWO_MARKERS } from "../testing/marker-fixtures";

/**
 * A Batch for the document tests, every name and figure in it made up.
 *
 * Built by hand and not through the database, because what these tests hold is
 * what a document says about an arrangement, and half the arrangements worth
 * asking about are ones the commands refuse to make.
 */

export function layer(number: number, half: number) {
  return {
    layer: number,
    datatype: 0,
    area_um2: 1000,
    bbox: { xmin: -half, ymin: -half / 2, xmax: half, ymax: half / 2 },
  } as unknown as PatternSlot["layoutLayers"][number];
}

/** A layer that is not centred on the layout's own origin. */
export function layerAcross(number: number, x: readonly [number, number], y: readonly [number, number]) {
  return { ...layer(number, 0), bbox: { xmin: x[0], ymin: y[0], xmax: x[1], ymax: y[1] } };
}

/**
 * A 14.8 mm square of waveguides, and the region somebody widened round it to
 * 20 mm by 18 mm. Seventeen up from window B's middle, or twenty beside that of a
 * 22 mm chip, the empty margin still touches and the waveguides are 0.6 mm or
 * 1.6 mm clear.
 */
export const SQUARE = layerAcross(1, [-7_400, 7_400], [-7_400, 7_400]);
export const WIDENED = { xminUm: -10_000, yminUm: -9_000, xmaxUm: 10_000, ymaxUm: 9_000 };

export function stepPattern(letter: string, stepId: number, over: Partial<PatternSlot> = {}): PatternSlot {
  return {
    kind: "step",
    stepId,
    chipId: 1,
    chipName: `chip-${letter}`,
    position: 3,
    layoutId: 1,
    layoutName: `coupler_${letter}.gds`,
    layoutLayers: [layer(1, 2000), layer(2, 1000)],
    patternSvgFileId: null,
    letter,
    exposedLayers: null,
    region: null,
    ...over,
  } as PatternSlot;
}

export function placed(
  pattern: PatternSlot,
  centerXUm: number,
  centerYUm: number,
  chipMarks: AlignmentMarkers | null = null,
): Placement {
  return {
    id: Math.round(centerXUm * 7 + centerYUm),
    pattern:
      pattern.kind === "step"
        ? { kind: "step", stepId: pattern.stepId, ...(pattern.line === undefined ? {} : { line: pattern.line }) }
        : { kind: "layout", layoutId: pattern.layoutId },
    letter: pattern.letter,
    centerXUm,
    centerYUm,
    chipMarks,
  } as Placement;
}

export function job(name: string, window: SeatLetter, placements: readonly Placement[], over: Partial<Job> = {}): Job {
  return {
    id: name.length,
    name,
    currentNa: 5,
    doseUcCm2: 350,
    scanStep: 8,
    minScanStep: 8,
    window: requireWindow("piece2", window),
    placements,
    markers: TWO_MARKERS,
    ...over,
  } as Job;
}

export function seatedChip(name: string, window: SeatLetter, over: Partial<LoadingChip> = {}): LoadingChip {
  return {
    id: name.length,
    name,
    window: requireWindow("piece2", window),
    widthUm: 20_000,
    centerXUm: 0,
    thicknessUm: 525,
    chipId: 1,
    ...over,
  } as LoadingChip;
}

export function loadingOf(over: Partial<Loading>): Loading {
  const jobs = over.jobs ?? [];
  return {
    id: 1,
    name: "Batch1",
    cassetteType: "piece2",
    slotId: null,
    flowStepId: null,
    mine: true,
    windows: windowsOf("piece2"),
    defaultWindow: defaultWindowOf("piece2"),
    chips: [],
    patterns: [],
    candidates: [],
    uploads: [],
    unanalyzedUploads: [],
    unresolvedPlacementCount: jobs.flatMap((one) => one.placements).filter((one) => one.pattern === null).length,
    ...over,
    jobs,
  } as Loading;
}

import { chipMarksAt, shownMarkers, type AlignmentMarkers, type MarkerLetter } from "../alignment-markers";
import type { CassetteWindow, SeatLetter } from "../cassette";
import type { Loading } from "../ebeam-jobs";
import { chipRect, markerCentre, placementCentre, placementRect, xTicks, yTicks, type CanvasRect } from "../loading-canvas";
import { chipsInWindow, jobsInWindow } from "../loading-view";

/**
 * One cassette window as the printed figure draws it: everything in it, in
 * millimetres, with y running down the page.
 *
 * THE SAME ARITHMETIC AS THE BUILDER'S OWN CANVAS. The rectangles, the ticks and
 * the one place the y axis turns over all come from loading-canvas.ts, so the
 * page a machine is set up from cannot put a placement on the other side of a
 * window from where the screen drew it.
 *
 * NOT ITS COLOURS. The screen tells Jobs apart by hue and this is printed in
 * black and white, so a Job is told apart by its line and its name.
 */

export interface FigureChip {
  readonly name: string;
  readonly rect: CanvasRect;
}

export interface FigurePlacement {
  readonly letter: string;
  readonly x: number;
  readonly y: number;
  /** Null where the pattern has no measured size, which leaves its letter and its centre. */
  readonly rect: CanvasRect | null;
  readonly chipMarks: readonly FigureMark[];
}

export interface FigureMark {
  readonly letter: MarkerLetter;
  readonly x: number;
  readonly y: number;
  readonly armMm: number;
}

export interface FigureJob {
  readonly name: string;
  readonly placements: readonly FigurePlacement[];
}

/** One set of alignment markers, and the Jobs that align on it. */
export interface FigureMarkers {
  readonly jobs: readonly string[];
  readonly marks: readonly FigureMark[];
}

export interface FigureView {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface WindowFigure {
  readonly letter: SeatLetter;
  /** The window's own rectangle, centred on the origin. */
  readonly window: CanvasRect;
  readonly chips: readonly FigureChip[];
  readonly jobs: readonly FigureJob[];
  readonly markers: readonly FigureMarkers[];
  readonly xTicks: readonly { readonly mm: number; readonly label: string | null }[];
  readonly yTicks: readonly { readonly mm: number }[];
  /** What part of the plane is drawn: the window, and whatever hangs over its edge. */
  readonly view: FigureView;
}

/** How far past the window the figure follows something placed off it, in windows. */
const OVERHANG_WINDOWS = 0.5;

function marksOf(
  markers: AlignmentMarkers,
  placed: readonly { readonly letter: MarkerLetter; readonly at: { readonly xUm: number; readonly yUm: number } }[],
): readonly FigureMark[] {
  return placed.map(({ letter, at }) => ({ letter, ...markerCentre(at), armMm: markers.armUm / 1000 }));
}

function markersOf(jobs: readonly { readonly name: string; readonly markers: AlignmentMarkers }[]): readonly FigureMarkers[] {
  const byMarks = new Map<string, FigureMarkers>();
  for (const job of jobs) {
    const marks = marksOf(job.markers, shownMarkers(job.markers));
    const key = JSON.stringify([marks, job.markers.widthUm]);
    byMarks.set(key, { jobs: [...(byMarks.get(key)?.jobs ?? []), job.name], marks });
  }
  return [...byMarks.values()];
}

const edgesOf = (rect: CanvasRect): FigureView => ({
  left: rect.x,
  top: rect.y,
  right: rect.x + rect.width,
  bottom: rect.y + rect.height,
});

const markEdges = (mark: FigureMark): FigureView => ({
  left: mark.x - mark.armMm,
  right: mark.x + mark.armMm,
  top: mark.y - mark.armMm,
  bottom: mark.y + mark.armMm,
});

/** The window grown to hold everything drawn, and never by more than half a window a side. */
function viewOf(win: CanvasRect, drawn: readonly FigureView[]): FigureView {
  const own = edgesOf(win);
  const roomX = win.width * OVERHANG_WINDOWS;
  const roomY = win.height * OVERHANG_WINDOWS;
  return {
    left: Math.max(own.left - roomX, Math.min(own.left, ...drawn.map((edge) => edge.left))),
    right: Math.min(own.right + roomX, Math.max(own.right, ...drawn.map((edge) => edge.right))),
    top: Math.max(own.top - roomY, Math.min(own.top, ...drawn.map((edge) => edge.top))),
    bottom: Math.min(own.bottom + roomY, Math.max(own.bottom, ...drawn.map((edge) => edge.bottom))),
  };
}

export function windowFigure(loading: Loading, win: CassetteWindow): WindowFigure {
  const chips = chipsInWindow(loading, win).map((chip) => ({ name: chip.name, rect: chipRect(win, chip) }));
  const drawnJobs = jobsInWindow(loading, win, null);
  const jobs = drawnJobs.map((job) => ({
    name: job.name,
    placements: job.placements.map((placement) => ({
      letter: placement.letter,
      ...placementCentre(placement),
      rect: placement.frame === null ? null : placementRect(placement, placement.frame),
      chipMarks:
        placement.chipMarks === null
          ? []
          : marksOf(placement.chipMarks, chipMarksAt(placement.chipMarks, placement)),
    })),
  }));
  const markers = markersOf(drawnJobs);
  const window: CanvasRect = {
    x: -win.widthUm / 2000,
    y: -win.heightUm / 2000,
    width: win.widthUm / 1000,
    height: win.heightUm / 1000,
  };
  const placements = jobs.flatMap((job) => job.placements);
  const drawn = [
    ...chips.map((chip) => edgesOf(chip.rect)),
    ...placements.map((one) => edgesOf(one.rect ?? { x: one.x, y: one.y, width: 0, height: 0 })),
    ...placements.flatMap((one) => one.chipMarks.map(markEdges)),
    ...markers.flatMap((set) => set.marks.map(markEdges)),
  ];
  return {
    letter: win.letter,
    window,
    chips,
    jobs,
    markers,
    xTicks: xTicks(win)
      .filter((tick) => tick.edge === "bottom")
      .map(({ mm, label }) => ({ mm, label })),
    yTicks: yTicks(win).map(({ mm }) => ({ mm })),
    view: viewOf(window, drawn),
  };
}

/** The letters of the placements whose centre the figure could not reach. */
export function placementsOffTheFigure(figure: WindowFigure): readonly string[] {
  const { left, right, top, bottom } = figure.view;
  return figure.jobs.flatMap((job) =>
    job.placements
      .filter(({ x, y }) => x < left || x > right || y < top || y > bottom)
      .map((placement) => `${job.name} ${placement.letter}`),
  );
}

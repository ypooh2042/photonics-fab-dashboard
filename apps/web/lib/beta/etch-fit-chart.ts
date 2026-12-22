import { fitPointOf, isInFit, type EtchFitGroup, type FitPoint, type FitRecord } from "./etch-fit";

/**
 * The graph of one group's fitted etch rate: depth against etch time, with the
 * line r·(t − t0) the fit drew through it.
 *
 * ACROSS IS A SHARE OF THE PLOT AND DOWN IS PIXELS. The graph takes its column's
 * width, which the server cannot know, and an svg scaled to fit would shrink its
 * words with it on a phone. So an `x` is 0 to 1 and the component prints it as a
 * percentage, while a `y` is a pixel from the top of a plot of one height.
 *
 * A record the fit left out is on the graph wherever it has a time and a depth,
 * marked `inFit: false`, so the graph and the table under it hold the same
 * records. The line ends at the last point of the fit, since past it nothing
 * measured says the rate still holds.
 *
 * A GROUP WITH NOTHING FITTED STILL HAS ITS POINTS AND AXES, because the graph
 * is where a record is put back in the fit.
 */

export const PLOT_HEIGHT = 200;
/** The plot on a 360px phone and at the graph's full 480px, which is where the label's place is tried. */
export const PLOT_WIDTHS: readonly number[] = [250, 420];

/** How far from a mark's centre a pointer still hits it. */
export const HIT_RADIUS = 12;

/** What the stylesheet keeps to the right of the plot, which a label may run into. */
const RIGHT_ROOM = 16;
/** An upper bound on one character of the label at 12px, so the text never outgrows the box it was tried in. */
const LABEL_CHARACTER = 7;
const LABEL_ASCENT = 10;
const LABEL_DESCENT = 3;
/** One line of the label to the next. */
export const LABEL_LINE = 15;
/** A marker's own radius with a hair of air. */
const POINT_CLEARANCE = 7;
const MAX_INTERVALS = 5;

/** A place on the plot: `x` a share of its width, `y` pixels down from its top. */
export interface PlotPlace {
  readonly x: number;
  readonly y: number;
}

export interface Tick {
  readonly value: number;
  /** Along the axis in its own unit: a share for the time axis, a pixel for the depth axis. */
  readonly at: number;
}

export interface FitChartPoint<R> extends PlotPlace, FitPoint {
  readonly record: R;
  readonly inFit: boolean;
}

/** The label's anchor on the line and the pixels its first line of text stands off it. */
export interface LabelPlace extends PlotPlace {
  readonly dx: number;
  readonly dy: number;
  readonly anchor: "start" | "end";
}

export interface FitLine {
  readonly from: PlotPlace;
  readonly to: PlotPlace;
}

export interface EtchFitChart<R> {
  readonly xTicks: readonly Tick[];
  readonly yTicks: readonly Tick[];
  /** The left-out ones first, so a point of the fit is drawn over them. */
  readonly points: readonly FitChartPoint<R>[];
  readonly leftOut: number;
  /** The rate's line and its label's place, or null where nothing was fitted. */
  readonly fitted: { readonly line: FitLine; readonly label: LabelPlace } | null;
}

/** 0 to the first 1, 2 or 5 step past the largest value, in at most MAX_INTERVALS steps of at least 1. */
function tickValues(largest: number): readonly number[] {
  const raw = Math.max(1, largest / MAX_INTERVALS);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= raw) ?? raw;
  const intervals = Math.max(1, Math.ceil(largest / step));
  return Array.from({ length: intervals + 1 }, (_, at) => at * step);
}

/** Beside the line's end first, then down the line, each side of it where a rising line cannot cross the text. `dy` is the nearest text line's: the first one's under the line, the last one's over it. */
const LABEL_TRIES: readonly { readonly along: number; readonly dx: number; readonly dy: number; readonly anchor: "start" | "end" }[] = [
  { along: 1, dx: 10, dy: 4, anchor: "start" },
  { along: 1, dx: -8, dy: -8, anchor: "end" },
  ...[0.75, 0.5, 0.25].flatMap((along) => [
    { along, dx: 10, dy: 16, anchor: "start" } as const,
    { along, dx: -8, dy: -8, anchor: "end" } as const,
  ]),
];

/** The first place that covers no point and stays on the drawing at every width tried, else the one that covers the fewest. */
function labelPlaceOf(
  line: FitLine,
  points: readonly PlotPlace[],
  text: readonly string[],
): LabelPlace {
  const width = Math.max(...text.map((said) => said.length)) * LABEL_CHARACTER;
  const below = (text.length - 1) * LABEL_LINE;
  const tried = LABEL_TRIES.map(({ along, dx, dy: nearest, anchor }) => {
    const dy = anchor === "end" ? nearest - below : nearest;
    const x = line.from.x + (line.to.x - line.from.x) * along;
    const y = line.from.y + (line.to.y - line.from.y) * along;
    const top = y + dy - LABEL_ASCENT;
    const bottom = y + dy + below + LABEL_DESCENT;
    const faults = PLOT_WIDTHS.map((plotWidth) => {
      const left = x * plotWidth + dx - (anchor === "end" ? width : 0);
      const right = left + width;
      if (left < 0 || right > plotWidth + RIGHT_ROOM || top < 0 || bottom > PLOT_HEIGHT) return points.length + 1;
      return points.filter(
        (point) =>
          point.x * plotWidth > left - POINT_CLEARANCE &&
          point.x * plotWidth < right + POINT_CLEARANCE &&
          point.y > top - POINT_CLEARANCE &&
          point.y < bottom + POINT_CLEARANCE,
      ).length;
    }).reduce((sum, count) => sum + count, 0);
    return { place: { x, y, dx, dy, anchor }, faults };
  });
  return tried.reduce((best, next) => (next.faults < best.faults ? next : best)).place;
}

/** The graph of a group, with the lines of text its line is labelled by, or null where no record has both a time and a depth. */
export function etchFitChartOf<R extends FitRecord>(
  group: Pick<EtchFitGroup<R>, "rate" | "records">,
  label: readonly string[],
): EtchFitChart<R> | null {
  const { rate } = group;
  const measured = group.records.flatMap((record) => {
    const point = fitPointOf(record.measurement);
    return point === null ? [] : [{ record, ...point, inFit: isInFit(record) }];
  });
  if (measured.length === 0) return null;
  const lastS = Math.max(0, ...measured.filter((point) => point.inFit).map((point) => point.durationS));
  const lastNm = rate === null ? 0 : (rate.rateNmPerMin * (lastS - rate.deadTimeS)) / 60;
  const times = tickValues(Math.max(...measured.map((point) => point.durationS)));
  const depths = tickValues(Math.max(lastNm, ...measured.map((point) => point.depthNm)));
  const across = (seconds: number) => seconds / times[times.length - 1];
  const down = (nm: number) => PLOT_HEIGHT * (1 - nm / depths[depths.length - 1]);

  const points = measured
    .map((point) => ({ ...point, x: across(point.durationS), y: down(point.depthNm) }))
    .sort((left, right) => Number(left.inFit) - Number(right.inFit));
  const line =
    rate === null
      ? null
      : { from: { x: across(rate.deadTimeS), y: down(0) }, to: { x: across(lastS), y: down(lastNm) } };
  return {
    xTicks: times.map((value) => ({ value, at: across(value) })),
    yTicks: depths.map((value) => ({ value, at: down(value) })),
    points,
    leftOut: points.filter((point) => !point.inFit).length,
    fitted: line === null ? null : { line, label: labelPlaceOf(line, points, label) },
  };
}

/** Every point whose centre is within the hit radius of the pressed one, itself included, on a plot drawn at this size. */
export function pointsNear<P extends PlotPlace>(
  points: readonly P[],
  pressed: PlotPlace,
  drawn: { readonly width: number; readonly height: number },
): readonly P[] {
  return points.filter(
    (point) =>
      Math.hypot((point.x - pressed.x) * drawn.width, ((point.y - pressed.y) / PLOT_HEIGHT) * drawn.height) <=
      HIT_RADIUS,
  );
}

import type { Job, Loading, PatternSlot, Placement } from "../ebeam-jobs";
import { patternKey } from "../loading-pattern-list";
import { patternFrame } from "../pattern-frame";

/**
 * Whether a placing is somewhere the beam can write a chip.
 *
 * A Batch keeps any coordinate somebody typed, so a pattern can be stored where
 * no part of it is on the window, or where all of it is beside the chip. The row
 * looks placed and exposes nothing. One that only hangs over an edge is how a
 * large pattern normally sits, so it is not one of these.
 *
 * THE PATTERN'S WHOLE BOX, which is `patternFrame`'s and the rectangle the
 * builder draws. A pattern nobody has measured has none, and is not judged.
 */

export type OffTarget = "off_window" | "off_chip";

interface Span {
  readonly from: number;
  readonly to: number;
}

const around = (centre: number, size: number): Span => ({ from: centre - size / 2, to: centre + size / 2 });

/** Whether these share more than an edge, to the nanometre a stored figure is good to. */
const meet = (...spans: readonly Span[]) =>
  Math.round((Math.min(...spans.map((span) => span.to)) - Math.max(...spans.map((span) => span.from))) * 1000) > 0;

/** Where a placing misses, or null where some of it lands. A window no chip is written into is judged by itself. */
export function offTargetOf(
  loading: Loading,
  job: Job,
  placement: Placement,
  pattern: PatternSlot,
): OffTarget | null {
  const frame = patternFrame(pattern);
  if (frame === null) return null;
  const x = around(placement.centerXUm, frame.widthUm);
  const y = around(placement.centerYUm, frame.heightUm);
  const across = around(0, job.window.widthUm);
  if (!meet(x, across) || !meet(y, around(0, job.window.heightUm))) return "off_window";
  // A chip fills its window's height, so only its width can be missed.
  const chips = loading.chips.filter((chip) => chip.window.letter === job.window.letter);
  return chips.length === 0 || chips.some((chip) => meet(x, across, around(chip.centerXUm, chip.widthUm)))
    ? null
    : "off_chip";
}

/** Every placing of a Batch that misses, as its Job and its letter, by where it misses. */
export function offTargetsIn(loading: Loading): Readonly<Record<OffTarget, readonly string[]>> {
  const listed = new Map(loading.patterns.map((pattern) => [patternKey(pattern), pattern]));
  const found = loading.jobs.flatMap((job) =>
    job.placements.flatMap((placement) => {
      const pattern = placement.pattern === null ? undefined : listed.get(patternKey(placement.pattern));
      const off = pattern === undefined ? null : offTargetOf(loading, job, placement, pattern);
      return pattern === undefined || off === null ? [] : [{ off, name: `${job.name} ${pattern.letter}` }];
    }),
  );
  const named = (off: OffTarget) => [...new Set(found.filter((one) => one.off === off).map((one) => one.name))];
  return { off_window: named("off_window"), off_chip: named("off_chip") };
}

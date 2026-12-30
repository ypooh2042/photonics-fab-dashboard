import type { Job, Loading, PatternSlot, Placement } from "../ebeam-jobs";
import { layerKey, type LayerId } from "../exposure-layer-pick";
import { patternKey } from "../loading-pattern-list";
import { patternFrame, patternShift, type PatternFrame } from "../pattern-frame";
import { sameGdsLayer } from "../slot-fit";
import type { RequirementSetName } from "../slot-requirements";
import { readLayers } from "./written-layers";

/**
 * Whether a placing is somewhere the beam can write a chip.
 *
 * A Batch keeps any coordinate somebody typed, so a pattern can be stored where
 * no part of it is on the window, or where all of it is beside the chip. The row
 * looks placed and exposes nothing. One that only hangs over an edge is how a
 * large pattern normally sits, so it is not one of these.
 *
 * EACH LAYER BY ITSELF, AND NEVER THE LOADED RECTANGLE ROUND THEM. A region may
 * be typed far wider than the shapes in it, and its empty margin can be over a
 * chip that none of the shapes are over. So a layer's measured box is moved as
 * `patternShift` moves the drawing, and only as much of it as the region loads
 * counts. The rectangle, `patternFrame`'s, answers only where there is no such
 * box: a file nobody has measured, or a region that holds none of the layer. A
 * pattern without a rectangle either is not judged.
 *
 * A LAYER'S BOX IS STILL A BOX. Shapes in two far corners with a chip between
 * them read as landing on it.
 */

export type OffTarget = "off_window" | "off_chip";

/** One placing, with everything its place is read against. */
export interface PlacedPattern {
  readonly loading: Loading;
  readonly job: Job;
  readonly placement: Placement;
  readonly pattern: PatternSlot;
}

interface Span {
  readonly from: number;
  readonly to: number;
}

const around = (centre: number, size: number): Span => ({ from: centre - size / 2, to: centre + size / 2 });
const moved = (span: Span, by: number): Span => ({ from: span.from + by, to: span.to + by });
const overlap = (...spans: readonly Span[]): Span => ({
  from: Math.max(...spans.map((span) => span.from)),
  to: Math.min(...spans.map((span) => span.to)),
});

/** Whether these share more than an edge, to the nanometre a stored figure is good to. */
const meet = (...spans: readonly Span[]) => {
  const shared = overlap(...spans);
  return Math.round((shared.to - shared.from) * 1000) > 0;
};

/** What the pattern loads of one layer, in the layout's coordinates, or its whole region where that is not known. */
function loadedPart({ region }: PatternFrame, pattern: PatternSlot, layer: LayerId | null) {
  const x = { from: region.xminUm, to: region.xmaxUm };
  const y = { from: region.yminUm, to: region.ymaxUm };
  const box = layer === null ? undefined : pattern.layoutLayers.find((one) => sameGdsLayer(one, layer))?.bbox;
  if (box === undefined) return { x, y };
  const across = { from: box.xmin, to: box.xmax };
  const up = { from: box.ymin, to: box.ymax };
  return meet(x, across) && meet(y, up) ? { x: overlap(x, across), y: overlap(y, up) } : { x, y };
}

/**
 * Where one layer of a placing misses, or null where some of it lands. Null for
 * the layer asks about the whole region. A window no chip is written into is
 * judged by itself.
 */
export function offTargetOf({ loading, job, placement, pattern }: PlacedPattern, layer: LayerId | null): OffTarget | null {
  const frame = patternFrame(pattern);
  if (frame === null) return null;
  const part = loadedPart(frame, pattern, layer);
  const shift = patternShift(frame, placement);
  const x = moved(part.x, shift.xUm);
  const across = around(0, job.window.widthUm);
  if (!meet(x, across) || !meet(moved(part.y, shift.yUm), around(0, job.window.heightUm))) return "off_window";
  // A chip fills its window's height, so only its width can be missed.
  const chips = loading.chips.filter((chip) => chip.window.letter === job.window.letter);
  return chips.length === 0 || chips.some((chip) => meet(x, across, around(chip.centerXUm, chip.widthUm)))
    ? null
    : "off_chip";
}

/** One way a placing misses, and the layers that do where others of it land or miss elsewhere. Null is all of it. */
export interface Miss {
  readonly off: OffTarget;
  readonly layers: readonly LayerId[] | null;
}

/**
 * How a placing misses, by the layers its Job writes: the question the first page
 * asks of each request, asked of the Batch, so the two pages cannot differ.
 *
 * WHERE THE PICK WRITES NOTHING THE FILE HOLDS, which is what a file replaced
 * after the pick leaves, there is no telling which layer was meant. Every layer
 * of the file is then asked, and the placing misses only where they all do, since
 * one of them landing may be the one.
 */
export function missesOf(placing: PlacedPattern, rules: RequirementSetName | null): readonly Miss[] {
  const { layoutLayers, exposedLayers } = placing.pattern;
  const { written } = readLayers(layoutLayers, rules, exposedLayers);
  const asked: readonly (LayerId | null)[] =
    written.length > 0 ? written : layoutLayers.length > 0 ? layoutLayers : [null];
  const judged = asked.map((layer) => ({ layer, off: offTargetOf(placing, layer) }));
  if (written.length === 0 && judged.some((one) => one.off === null)) return [];
  return (["off_window", "off_chip"] as const).flatMap((off): readonly Miss[] => {
    const missing = judged.filter((one) => one.off === off);
    if (missing.length === 0) return [];
    return [{ off, layers: missing.length === judged.length ? null : missing.flatMap((one) => one.layer ?? []) }];
  });
}

/** ` (2/0)` after what misses, or nothing where all of it does. */
export const missingLayers = ({ layers }: Miss) => (layers === null ? "" : ` (${layers.map(layerKey).join(", ")})`);

/** Every placing of a Batch that misses, as its Job, its letter and the layers, by where it misses. */
export function offTargetsIn(
  loading: Loading,
  rules: RequirementSetName | null,
): Readonly<Record<OffTarget, readonly string[]>> {
  const listed = new Map(loading.patterns.map((pattern) => [patternKey(pattern), pattern]));
  const found = loading.jobs.flatMap((job) =>
    job.placements.flatMap((placement) => {
      const pattern = placement.pattern === null ? undefined : listed.get(patternKey(placement.pattern));
      return pattern === undefined
        ? []
        : missesOf({ loading, job, placement, pattern }, rules).map((miss) => ({
            off: miss.off,
            name: `${job.name} ${pattern.letter}${missingLayers(miss)}`,
          }));
    }),
  );
  const named = (off: OffTarget) => [...new Set(found.filter((one) => one.off === off).map((one) => one.name))];
  return { off_window: named("off_window"), off_chip: named("off_chip") };
}

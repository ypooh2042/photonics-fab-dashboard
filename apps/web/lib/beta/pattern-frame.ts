import { figureLayerKeys, previewLayerKey, type LayerExtent } from "./exposure-layer-pick";
import type { PatternRegion, PickedLayer } from "./loading-pattern-list";

/**
 * WHERE A PATTERN IS, AS ONE ANSWER. The region of its layout a pick loads, how
 * big that is and which layout coordinate is the pattern's own (0, 0).
 *
 * `불러올 패턴 영역을 지정할 수 있도록 해줘 ... 근데 반드시 내가 지정한 레이어의
 * 패턴들을 포함할 수 있는 영역이어야 하고, 이 영역의 크기가 곧 배치하는 패턴의
 * 크기야.` So the region is the footprint the window canvas draws, its centre is
 * what a placement's `center_x_um`/`center_y_um` puts down, and the shapes keep
 * their layout coordinates inside it. A region reaching further on one side than
 * the shapes do moves the centre and so shifts the shapes inside the footprint.
 *
 * EVERY SURFACE THAT SIZES OR CENTRES A PATTERN ASKS `patternFrame`. The canvas
 * rectangle, the preview's polygons and their box all used to read the layout's
 * whole stored bbox, which spans the template's field blocks and markers; a pick
 * that names no region now gets the box its own layers need instead.
 *
 * Values only from pure modules, so this is safe in a client bundle.
 */

/** A pattern's region, its centre in layout micrometres and its size. */
export interface PatternFrame {
  readonly region: PatternRegion;
  readonly centreXUm: number;
  readonly centreYUm: number;
  readonly widthUm: number;
  readonly heightUm: number;
}

/**
 * To the nanometre.
 *
 * The analyzer multiplies database units by a float, so a stored edge can read
 * `12.345000000000001`. Prefilled into a box and typed back, that figure could
 * never equal the box it came from, so every box here lands on the nanometre and
 * an edge moves by at most half of one.
 */
function nm(um: number): number {
  const rounded = Math.round(um * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * The smallest box holding every layer this pick writes, or null when none of
 * them has been measured.
 *
 * WHICH LAYERS IS `figureLayerKeys`' ANSWER, the one the preview reveals by: the
 * layers the pick names less the field blocks, or the pattern layers when it
 * names none. So a box never holds a template layer the beam does not write, and
 * holds the marker layer once the pick names it.
 */
export function exposedBox(
  layoutLayers: readonly LayerExtent[],
  exposedLayers: readonly PickedLayer[] | null,
): PatternRegion | null {
  const written = figureLayerKeys(layoutLayers, exposedLayers ?? []);
  const boxes = layoutLayers
    .filter((entry) => written.has(previewLayerKey(entry)))
    .map((entry) => entry.bbox);
  if (boxes.length === 0) return null;
  return {
    xminUm: nm(Math.min(...boxes.map((box) => box.xmin))),
    yminUm: nm(Math.min(...boxes.map((box) => box.ymin))),
    xmaxUm: nm(Math.max(...boxes.map((box) => box.xmax))),
    ymaxUm: nm(Math.max(...boxes.map((box) => box.ymax))),
  };
}

/**
 * The pattern's frame: the region its pick names, or `exposedBox` when it names
 * none. Null for a pattern with neither, and for a box of no area, which is a
 * drawing nothing can be said about.
 */
export function patternFrame(pattern: {
  readonly layoutLayers: readonly LayerExtent[];
  readonly exposedLayers: readonly PickedLayer[] | null;
  readonly region: PatternRegion | null;
}): PatternFrame | null {
  const region = pattern.region ?? exposedBox(pattern.layoutLayers, pattern.exposedLayers);
  if (region === null) return null;
  const widthUm = region.xmaxUm - region.xminUm;
  const heightUm = region.ymaxUm - region.yminUm;
  if (!(widthUm > 0 && heightUm > 0)) return null;
  return {
    region,
    centreXUm: (region.xminUm + region.xmaxUm) / 2,
    centreYUm: (region.yminUm + region.ymaxUm) / 2,
    widthUm,
    heightUm,
  };
}

/**
 * How far a placement moves its pattern's shapes from where the layout draws
 * them, in micrometres with y upward. The frame's centre is what lands on the
 * placement's coordinate, so a shape off that centre stays off it by as much.
 */
export function patternShift(
  frame: { readonly centreXUm: number; readonly centreYUm: number },
  at: { readonly centerXUm: number; readonly centerYUm: number },
): { readonly xUm: number; readonly yUm: number } {
  return { xUm: at.centerXUm - frame.centreXUm, yUm: at.centerYUm - frame.centreYUm };
}

export type RegionEdge = "left" | "right" | "bottom" | "top";

export interface RegionShortfall {
  readonly edge: RegionEdge;
  readonly shortUm: number;
}

/**
 * Each edge of `region` that cuts into `needed`, and by how much, in the order
 * left, right, bottom, top. Empty is a region that holds them, an exact fit
 * included; a pattern that writes nothing is held by any region.
 */
export function regionShortfalls(
  region: PatternRegion,
  needed: PatternRegion | null,
): readonly RegionShortfall[] {
  if (needed === null) return [];
  const edges: readonly RegionShortfall[] = [
    { edge: "left", shortUm: nm(region.xminUm - needed.xminUm) },
    { edge: "right", shortUm: nm(needed.xmaxUm - region.xmaxUm) },
    { edge: "bottom", shortUm: nm(region.yminUm - needed.yminUm) },
    { edge: "top", shortUm: nm(needed.ymaxUm - region.ymaxUm) },
  ];
  return edges.filter((short) => short.shortUm > 0);
}

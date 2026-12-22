/**
 * A pattern document's layers, each cut into many paths that cover small areas.
 *
 * THE ANALYZER WRITES ONE `<path>` PER LAYER, and Chrome is slow to raster a few
 * huge paths. Measured on 2026-12-16 in headless Chrome with GPU raster, on a
 * seeded copy of the largest document the app serves (150,000 points in three
 * paths), three runs each: a drag at 30x spends about 400 ms of GPU-process time
 * a frame, shows 2 frames a second and trails the pointer by 580 ms, and fifteen
 * wheel ticks from 20x show 2 frames a second and lose nine of the ticks. Cut
 * into 120 paths, the same drag runs at 59 fps and trails by 13 ms, the fifteen
 * ticks run at 56 fps and all land, and a click or a drag at 1x costs what it
 * did.
 *
 * PAST SOME SIZE THE PATH IS NOT SLOW BUT GONE. Measured on 2026-12-16 with a
 * layout whose layer is one 38 MB path: headless Chrome
 * under GPU raster drew the layout figure's frame empty, with the group shown
 * and its path in the DOM, while software raster drew every shape. Cut by this
 * file the same layer is 1,614 paths, and GPU raster draws it. So both figures
 * that inject a pattern document cut it here, `loading-preview.ts` for the
 * JobMaker preview and `LayoutGridPreview` for the layout and chip figures.
 * The cut cost 2.2 s of script in Node for that document, once per arrival.
 *
 * THE SPEED COMES FROM HOW MANY PATHS THERE ARE, NOT FROM WHERE THEY ARE. Chrome
 * rasters a layer with multisampling only once it holds several anti-aliased
 * concave paths, and below that it fills them the slow way, which draws the
 * picture software raster draws. Settled by leaving the three paths alone and
 * adding six 200 um L shapes beside them, which took the same drag to 58 fps,
 * while six rectangles left it at 2. A round-robin split, every path spanning the
 * whole layer, was as fast as this one under GPU raster. Under software raster
 * there is no multisampling and splitting still helped: the drag went from
 * 12 fps to 45 with this split, and to 59 round-robin.
 *
 * WHAT IT COSTS ON SCREEN. Multisampling takes a few samples a pixel, so where
 * the pattern is finer than a pixel the GPU picture shows a crisp moire lattice
 * where the slow way showed an even tint. Under software raster, at 1x, 10x and
 * 30x, the split and unsplit pictures differ by at most 35 of 255 levels, and at
 * 1x the GPU pictures before and after differ in under 1% of pixels. The cut
 * itself runs once, when a document arrives: click to drawing went from 77 ms
 * to 159.
 *
 * THE SPLIT IS BY WHERE A POLYGON SITS AND NEVER THROUGH ONE. A ring is one
 * closed `M x,y l dx,dy ... z` subpath, and a polygon is a hull ring with the hole
 * rings written after it. A polygon lands whole in the chunk its hull's centre
 * falls in. The chunks come from halving the layer along its longer side at the
 * median polygon until a chunk holds no more than `LEAF_POINTS` points. Grouping
 * by area rather than round-robin is a choice the measurement does not settle:
 * where the document measured is densest its rings span most of its width, and a
 * layout dense with small shapes is where grouping by area would let a tile skip
 * the paths outside it. `LEAF_POINTS` is not tuned either.
 *
 * Each emitted path keeps every attribute of the one it replaces, and the chunks
 * of one layer share one colour, so the order they are drawn in does not matter.
 * The analyzer's polygons come from a merged region, so they do not overlap one
 * another, and with each hull keeping its holes every ring meets under `evenodd`
 * the rings it met before. A path it cannot read whole is left exactly as it
 * came, which is also what happens to a layer small enough that splitting it
 * buys nothing.
 */
export const LEAF_POINTS = 2048;

interface Ring {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly points: number;
  readonly area: number;
}

/** A hull and the holes the analyzer wrote straight after it, which move as one. */
interface Polygon {
  readonly rings: readonly Ring[];
  readonly x: number;
  readonly y: number;
  readonly points: number;
}

const PATH = /<path\b([^>]*?)\sd="([^"]*)"([^>]*)>/g;
const NUMBER = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/**
 * `M x,y l dx,dy ... z` and nothing else, read token by token. Anything another
 * writer might produce, an absolute `L`, a relative `m` that leans on the ring
 * before it, a curve, is refused, and one refused ring keeps its whole path.
 */
function readRing(text: string): Ring | null {
  const tokens = text.trim().split(/[\s,]+/);
  const last = tokens.length - 1;
  if (tokens[0] !== "M" || (tokens[last] !== "z" && tokens[last] !== "Z")) return null;
  const relative = tokens.length > 4 && tokens[3] === "l";
  const numbers = [tokens.slice(1, 3), tokens.slice(relative ? 4 : 3, last)].flat();
  if (!relative && numbers.length !== 2) return null;
  if (numbers.length % 2 !== 0 || !numbers.every((token) => NUMBER.test(token))) return null;
  const [startX, startY] = [Number(numbers[0]), Number(numbers[1])];
  let [x, y, twiceArea] = [startX, startY, 0];
  let [minX, maxX, minY, maxY] = [x, x, y, y];
  for (let i = 2; i < numbers.length; i += 2) {
    const [nextX, nextY] = [x + Number(numbers[i]), y + Number(numbers[i + 1])];
    twiceArea += x * nextY - nextX * y;
    [x, y] = [nextX, nextY];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  twiceArea += x * startY - startX * y;
  return {
    text: text.trim(),
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    points: numbers.length / 2,
    area: twiceArea / 2,
  };
}

/**
 * THE ANALYZER WRITES A HOLE AS ITS OWN RING, straight after its hull, and
 * `evenodd` is what cuts it out. A hole drawn in another path than its hull would
 * be filled instead, so it travels with the hull. KLayout winds every hull one
 * way and every hole the other, and a path starts with a hull, so a ring wound
 * against the first is a hole of the polygon before it.
 */
function readPolygons(d: string): readonly Polygon[] | null {
  const pieces = d.split(/(?=M)/).filter((piece) => piece.trim() !== "");
  const rings = pieces.map(readRing);
  if (!rings.every((ring): ring is Ring => ring !== null)) return null;
  const hull = Math.sign(rings.find((ring) => ring.area !== 0)?.area ?? 0);
  const groups: Ring[][] = [];
  for (const ring of rings) {
    const isHole = hull !== 0 && Math.sign(ring.area) === -hull && groups.length > 0;
    if (isHole) groups[groups.length - 1].push(ring);
    else groups.push([ring]);
  }
  return groups.map((group) => ({
    rings: group,
    x: group[0].x,
    y: group[0].y,
    points: group.reduce((total, ring) => total + ring.points, 0),
  }));
}

function span(polygons: readonly Polygon[], axis: "x" | "y"): number {
  let [low, high] = [Infinity, -Infinity];
  for (const polygon of polygons) {
    low = Math.min(low, polygon[axis]);
    high = Math.max(high, polygon[axis]);
  }
  return high - low;
}

function partition(polygons: readonly Polygon[]): readonly (readonly Polygon[])[] {
  const points = polygons.reduce((total, polygon) => total + polygon.points, 0);
  if (points <= LEAF_POINTS || polygons.length < 2) return [polygons];
  const axis = span(polygons, "x") >= span(polygons, "y") ? "x" : "y";
  const sorted = [...polygons].sort((a, b) => a[axis] - b[axis]);
  const half = Math.floor(sorted.length / 2);
  return [...partition(sorted.slice(0, half)), ...partition(sorted.slice(half))];
}

/** The document's group markup with every readable layer path split by area. */
export function chunkPatternPaths(inner: string): string {
  return inner.replace(PATH, (element: string, before: string, d: string, after: string) => {
    const polygons = readPolygons(d);
    if (polygons === null) return element;
    const chunks = partition(polygons);
    if (chunks.length < 2) return element;
    const body = (chunk: readonly Polygon[]) =>
      chunk.flatMap((polygon) => polygon.rings.map((ring) => ring.text)).join(" ");
    return chunks.map((chunk) => `<path${before} d="${body(chunk)}"${after}>`).join("");
  });
}

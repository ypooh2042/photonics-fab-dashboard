import { describe, expect, it } from "vitest";
import { documentFrame } from "./loading-preview";
import { LEAF_POINTS, chunkPatternPaths } from "./pattern-chunks";

const ATTRS = 'fill="#16a34a" fill-opacity="0.55" stroke-width="0" fill-rule="evenodd"';

/** A grating of `cols` by `rows` four-point rings at a 10 um pitch, as the analyzer spells one. */
function grating(cols: number, rows: number): string {
  const rings: string[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) rings.push(`M ${i * 10},${j * 10} l 2,0 0,5 -2,0 z`);
  }
  return rings.join(" ");
}

const layer = (d: string) => `<g data-layer="3:0" class="gds-layer"><path d="${d}" ${ATTRS} /></g>`;

function paths(markup: string): { attrs: string; rings: string[] }[] {
  return [...markup.matchAll(/<path\b([^>]*?)\sd="([^"]*)"([^>]*)>/g)].map((m) => ({
    attrs: `${m[1]}${m[3]}`.trim(),
    rings: m[2].split(/(?=M)/).map((ring) => ring.trim()).filter(Boolean),
  }));
}

function originsOf(rings: readonly string[]): { x: number; y: number }[] {
  return rings.map((ring) => {
    const [, x, y] = /^M ([-\d.]+),([-\d.]+)/.exec(ring)!;
    return { x: Number(x), y: Number(y) };
  });
}

describe("a pattern layer cut into paths that each cover a small area", () => {
  const d = grating(200, 40);
  const split = paths(chunkPatternPaths(layer(d)));

  it("splits a layer larger than one leaf into several paths", () => {
    expect(8000 * 4).toBeGreaterThan(LEAF_POINTS);
    expect(split.length).toBeGreaterThan(8);
  });

  it("keeps every ring exactly once and never cuts one", () => {
    const before = d.split(/(?=M)/).map((ring) => ring.trim()).sort();
    const after = split.flatMap((path) => path.rings).sort();
    expect(after).toEqual(before);
  });

  it("gives every path the attributes of the one it replaced", () => {
    for (const path of split) expect(path.attrs).toBe(`${ATTRS} /`);
  });

  it("holds no more than a leaf of points in any path, each over a fraction of the layer", () => {
    for (const path of split) {
      expect(path.rings.length * 4).toBeLessThanOrEqual(LEAF_POINTS);
      const origins = originsOf(path.rings);
      const width = Math.max(...origins.map((o) => o.x)) - Math.min(...origins.map((o) => o.x));
      const height = Math.max(...origins.map((o) => o.y)) - Math.min(...origins.map((o) => o.y));
      expect(width * height).toBeLessThan((1990 * 390) / 4);
    }
  });
});

describe("a polygon with a hole", () => {
  /**
   * The analyzer writes a hole as its own ring after the hull, wound the other
   * way, and `evenodd` cuts it out only while both sit in one path. This hull
   * spans the whole layer and the hole sits in a far corner, so splitting by
   * where each ring's centre falls would put them in different chunks.
   */
  const hull = "M -5,-5 l 2010,0 0,410 -2010,0 z";
  const hole = "M 1900,350 l 0,20 20,0 0,-20 z";
  const split = paths(chunkPatternPaths(layer(`${hull} ${hole} ${grating(200, 40)}`)));

  it("still splits the layer", () => {
    expect(split.length).toBeGreaterThan(8);
  });

  it("draws the hole in the same path as its hull", () => {
    const holder = split.find((path) => path.rings.includes(hull));
    expect(holder?.rings).toContain(hole);
  });
});

describe("a path it leaves exactly as it came", () => {
  it("leaves a layer that already fits in one leaf alone", () => {
    const small = layer(grating(10, 10));
    expect(chunkPatternPaths(small)).toBe(small);
  });

  it("leaves a path with a command it does not read alone, however large", () => {
    const curved = layer(`${grating(200, 40)} M 0,0 C 1,1 2,2 3,3 z`);
    expect(chunkPatternPaths(curved)).toBe(curved);
  });

  /**
   * The first cut of this read each ring with one regular expression, and on a
   * ring it could not match that expression backtracked through every way of
   * splitting the digits: 27 seconds for a ring of two points with a stray
   * command after them, measured on 2026-12-16, with the tab frozen meanwhile.
   */
  it("refuses a long ring it cannot read without stalling on it", () => {
    const pairs = Array.from({ length: 3000 }, (_, i) => `${1000 + i}.25,${2000 + i}.75`);
    const deltas = pairs.join(" ");
    const odd = layer(`${grating(200, 40)} M 0,0 l ${deltas} Q`);
    expect(chunkPatternPaths(odd)).toBe(odd);
  }, 1000);

  it("leaves markup with no path alone", () => {
    expect(chunkPatternPaths('<g class="gds-layer"></g>')).toBe('<g class="gds-layer"></g>');
  });
});

/**
 * THE COUNT IS THE FIX. Chrome rasters a layer with multisampling only once it
 * holds several anti-aliased concave paths, and the analyzer's one path a layer
 * keeps the preview below that, where every frame of a zoom or a drag fills each
 * path on the CPU. `pattern-chunks.ts` records the measurement.
 */
describe("the pattern preview reads its documents already cut", () => {
  it("hands the figure many paths rather than one path per layer", () => {
    const body = layer(grating(200, 40));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 2020 420">${body}</svg>`;
    const frame = documentFrame(svg);
    expect(frame).not.toBeNull();
    expect(paths(frame!.inner).length).toBeGreaterThan(8);
  });
});

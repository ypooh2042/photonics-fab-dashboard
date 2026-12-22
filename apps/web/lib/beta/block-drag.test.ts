import { describe, expect, it } from "vitest";
import { blockBox, dropBeforeBlock, dropPositionAt, edgeScrollStep } from "./block-drag";

/**
 * Rows 20px tall with no gap, which is the rail's own shape: three standalone
 * blocks, then a commission of three rows as one block.
 */
const ROWS = [0, 20, 40, 60, 80, 100].map((top) => ({ top, bottom: top + 20 }));
const BLOCKS = [ROWS[0], ROWS[1], ROWS[2], blockBox(ROWS[3], ROWS[4], ROWS[5])];

describe("a block's box", () => {
  it("spans every row of a commission, so the three move as one", () => {
    expect(blockBox(ROWS[3], ROWS[4], ROWS[5])).toEqual({ top: 60, bottom: 120 });
  });
});

describe("the position a drop means", () => {
  it("leaves a block where it is when it is dropped on itself", () => {
    expect(dropPositionAt(BLOCKS, 0, 10)).toBe(1);
    expect(dropPositionAt(BLOCKS, 2, 50)).toBe(3);
  });

  it("puts a block after one whose midpoint the pointer passed", () => {
    expect(dropPositionAt(BLOCKS, 0, 31)).toBe(2);
    expect(dropPositionAt(BLOCKS, 0, 51)).toBe(3);
  });

  it("puts a block before one whose midpoint the pointer has not reached", () => {
    expect(dropPositionAt(BLOCKS, 3, 9)).toBe(1);
    expect(dropPositionAt(BLOCKS, 3, 29)).toBe(2);
  });

  it("counts a commission's three rows as the one place they occupy", () => {
    expect(dropPositionAt(BLOCKS, 0, 119)).toBe(4);
    expect(dropPositionAt(BLOCKS, 0, 89)).toBe(3);
  });

  it("never names a position outside the block list", () => {
    expect(dropPositionAt(BLOCKS, 0, -500)).toBe(1);
    expect(dropPositionAt(BLOCKS, 0, 5000)).toBe(4);
    expect(dropPositionAt([], 0, 0)).toBe(1);
    // A `from` that names no block, which is what a list that changed under a
    // drag would hand this. Every midpoint then counts, and the clamp is the
    // only thing between that and a position the server would refuse.
    expect(dropPositionAt(BLOCKS, 9, 5000)).toBe(4);
  });

  /**
   * The one y where the rule has to choose, and the one the browser half of
   * this calls a toss-up. A midpoint is not passed, so a block resting exactly
   * on another's midpoint lands before it, and `<` stays `<`.
   */
  it("reads a pointer resting exactly on a midpoint as not having passed it", () => {
    expect(dropPositionAt(BLOCKS, 0, 30)).toBe(1);
    expect(dropPositionAt(BLOCKS, 0, 31)).toBe(2);
    expect(dropPositionAt(BLOCKS, 3, 10)).toBe(1);
    expect(dropPositionAt(BLOCKS, 3, 11)).toBe(2);
  });
});

describe("the row the insertion line sits above", () => {
  it("names the block that would follow the dragged one", () => {
    expect(dropBeforeBlock(4, 0, 2)).toBe(2);
    expect(dropBeforeBlock(4, 3, 1)).toBe(0);
  });

  it("is null at the end of the list, where the line goes under the last row", () => {
    expect(dropBeforeBlock(4, 0, 4)).toBeNull();
    expect(dropBeforeBlock(1, 0, 1)).toBeNull();
  });
});

/** A list 224px tall from y 100, which is the pattern list's own cap. */
const LIST = { start: 100, end: 324 };

describe("how far a held drag scrolls its list each frame", () => {
  it("leaves the list alone while the pointer is away from both ends", () => {
    expect(edgeScrollStep(212, LIST.start, LIST.end)).toBe(0);
  });

  it("scrolls toward whichever end the pointer is near", () => {
    expect(edgeScrollStep(LIST.end - 4, LIST.start, LIST.end)).toBeGreaterThan(0);
    expect(edgeScrollStep(LIST.start + 4, LIST.start, LIST.end)).toBeLessThan(0);
  });

  it("goes faster the deeper the pointer sits toward the edge", () => {
    const shallow = edgeScrollStep(LIST.end - 30, LIST.start, LIST.end);
    const deep = edgeScrollStep(LIST.end - 5, LIST.start, LIST.end);
    expect(shallow).toBeGreaterThan(0);
    expect(deep).toBeGreaterThan(shallow);
  });

  it("keeps its fastest pace past the edge rather than stopping", () => {
    const atEdge = edgeScrollStep(LIST.end, LIST.start, LIST.end);
    expect(edgeScrollStep(LIST.end + 200, LIST.start, LIST.end)).toBe(atEdge);
    expect(edgeScrollStep(LIST.start - 200, LIST.start, LIST.end)).toBe(-atEdge);
  });

  it("keeps a still middle on a list too short for two full bands", () => {
    expect(edgeScrollStep(130, 100, 160)).toBe(0);
    expect(edgeScrollStep(158, 100, 160)).toBeGreaterThan(0);
  });
});

describe("the drop after the list has scrolled under a still pointer", () => {
  it("counts the rows that scrolled up past the pointer", () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({ top: 100 + index * 36, bottom: 136 + index * 36 }));
    const pointer = 320;
    expect(dropPositionAt(rows, 0, pointer)).toBe(6);
    const scrolled = rows.map((row) => ({ top: row.top - 142, bottom: row.bottom - 142 }));
    expect(dropPositionAt(scrolled, 0, pointer)).toBe(10);
  });
});

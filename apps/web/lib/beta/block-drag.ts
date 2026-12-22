/**
 * Where a dragged block lands.
 *
 * The ordered unit of a flow is a block and not a step (lib/beta/flow-blocks.ts),
 * so dragging one row of a commission carries all three the same way the arrows
 * this replaced did. A block's extent on screen is therefore a span over its
 * rows rather than one row's box, which is the whole reason this module exists
 * as data instead of as arithmetic inside an event handler.
 *
 * Pure, and with no DOM import, so the rule a drop follows can be read and
 * tested without a browser. The browser half is then only reading rectangles.
 */

/** One block's vertical extent in the rail, in client pixels. */
export interface BlockBox {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The union of a block's rows, which is the box a drop is measured against.
 *
 * The first row is its own argument so that no row at all is a call that does
 * not compile. An empty array through `Math.min` and `Math.max` returns
 * `{ top: Infinity, bottom: -Infinity }`, which is a box every drop reads as
 * passed, and the caller would then need a guard for a state the signature can
 * refuse outright.
 */
export function blockBox(first: BlockBox, ...rest: readonly BlockBox[]): BlockBox {
  const rows = [first, ...rest];
  return {
    top: Math.min(...rows.map((row) => row.top)),
    bottom: Math.max(...rows.map((row) => row.bottom)),
  };
}

/**
 * The 1-based block position a drop at `y` means, for the block at 0-based
 * `from`.
 *
 * Measured against the midpoints of the *other* blocks, because the position
 * the wire carries is an index into the list with the dragged block already
 * lifted out, which is what movedBlockTo() does with it. Counting the midpoints
 * the pointer has passed is then the entire rule: it needs no separate case for
 * dragging up and dragging down, and a drop back where it started comes out as
 * the position the block already has, which the server treats as a no-op.
 */
export function dropPositionAt(boxes: readonly BlockBox[], from: number, y: number): number {
  const passed = boxes
    .filter((_, index) => index !== from)
    .filter((box) => (box.top + box.bottom) / 2 < y).length;
  return Math.min(passed + 1, Math.max(boxes.length, 1));
}

/**
 * The 0-based index of the block the insertion line is drawn above, or null
 * when the drop is past the last block.
 *
 * The same lifted-out list as above, read as the rail draws it rather than as
 * the wire carries it, so the line a reader sees and the position the server
 * gets cannot disagree.
 */
export function dropBeforeBlock(blockCount: number, from: number, toPosition: number): number | null {
  const others = Array.from({ length: blockCount }, (_, index) => index).filter((index) => index !== from);
  return others[toPosition - 1] ?? null;
}

/**
 * How many pixels a drag held near either end of its list scrolls the list in
 * one frame: negative toward the start, positive toward the end, zero between.
 *
 * A list that scrolls inside itself has rows a still pointer cannot reach, and
 * without this a grip held at its edge moved it by nothing. The pace grows with how
 * deep the pointer sits in the band and holds at its fastest past the edge,
 * because a reader who overshoots means "further", not "stop".
 */
export function edgeScrollStep(along: number, start: number, end: number): number {
  const band = Math.min(EDGE_SCROLL_BAND_PX, (end - start) / 4);
  if (band <= 0) return 0;
  const intoStart = start + band - along;
  const intoEnd = along - (end - band);
  const depth = intoStart > 0 ? -Math.min(intoStart / band, 1) : intoEnd > 0 ? Math.min(intoEnd / band, 1) : 0;
  return Math.round(depth * EDGE_SCROLL_MAX_PX);
}

/** How near either end the band reaches, in client pixels. */
const EDGE_SCROLL_BAND_PX = 48;
/** The fastest pace, one frame's worth, at the edge and past it. */
const EDGE_SCROLL_MAX_PX = 14;

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  blockBox,
  dropBeforeBlock,
  dropPositionAt,
  edgeScrollStep,
  type BlockBox,
} from "@/lib/beta/block-drag";

/**
 * A list's drag handle, for the builder's three lists and the layout shelf.
 *
 * `아 그리고 Job도 그렇고 칩도 그렇고 패턴 목록마냥 순서 바꿀 수 있도록 하는
 * 손잡이 넣어주고.` This was inline in PatternList.tsx and is a hook because three
 * copies of a pointer-capture gesture is three places for the keyboard half to
 * rot, and the keyboard half is the one a reader without a pointer depends on.
 *
 * THE DRAG IS THE FLOW EDITOR'S, NOT A SECOND ONE. lib/beta/block-drag.ts owns
 * where a drop lands and FlowEditor.tsx is the handle this copies: pointer
 * capture on a 20px grip, boxes read on every move because the list scrolls
 * under the gesture, and arrow keys on the same handle so the order is reachable
 * without a pointer. One row is one block here, which is the whole difference.
 *
 * `listRef` IS A CALLBACK, AND CALLERS DESTRUCTURE IT. Both halves are
 * `react-hooks/refs` findings and only one of them is a real defect.
 *
 * The callback is the honest half: the node is written outside render, where a
 * ref write belongs, and the hook keeps the element to itself rather than
 * handing every caller a `.current` to misread during render.
 *
 * The destructuring is a false positive worked around in the open. The rule
 * refuses `ref={reorder.listRef}` -- a property read off a hook's return value in
 * a `ref` position, which the React Compiler cannot tell from a `.current` read
 * however the property is spelled. Bisected on PatternList.tsx: with the `ref`
 * attribute removed the file lints clean and with it, and nothing else, it does
 * not; a stable callback does not help, and `const { listRef } = reorder` does.
 * So every caller writes that line, and a reader who inlines it will find the
 * gate at 13 and this paragraph. Nothing about it changes what runs.
 *
 * THE HANDLERS ARE ONE OBJECT AND THE ROW'S INDEX COMES OFF THE HANDLE. The hook
 * first offered `handleProps(index)`, which a row called while rendering, and
 * `react-hooks/refs` refused it: a function called during render that reaches a
 * ref is a render-phase ref read as far as the compiler can tell, and three lists
 * made that three lint errors over the baseline. Reading the index out of the
 * handle's own `data-reorder-index` fixes the shape rather than suppressing it,
 * and the attribute has to be there anyway for `drive press` to name a handle.
 * One object for the whole list rather than one per row is the small bonus.
 *
 * THE DROP POSITION IS MEASURED AGAIN AT THE RELEASE AND FALLS BACK TO THE
 * TRACKED ONE. Re-measuring is right: the list can scroll between the last move
 * and the release, and the preview is only ever a guess about where the pointer
 * was. What was wrong is what happened when re-measuring answered nothing -- a
 * row that unmounted mid-gesture gives `rowBoxes` a null, and the old handler
 * then returned, so a drag the reader watched the page acknowledge wrote
 * nothing at all and logged nothing either. The last position the moves agreed
 * on is a worse answer than a fresh measurement and a much better one than no
 * answer.
 *
 * THE LAYOUT SHELF ADDED THREE THINGS, each off by default so the builder's
 * lists are unchanged. `axis: "x"` measures along a row of cards and answers
 * the left and right arrows. `holdHandlers` go on a whole card rather than on a
 * grip: `카드-> 꾹 눌러서 드래그 이동`, so the drag starts only after the press
 * has stayed put for `HOLD_MS`, a press on one of the card's own controls is
 * left to that control, and the click that ends a drag is swallowed. `onEdge`
 * is called while the pointer sits near either end of the list, because the
 * shelf does not scroll by hand and a card could otherwise never be dropped on
 * a place out of view. Every scroll during a drag measures the drop again,
 * since the rows move under a pointer that does not.
 *
 * A LIST WITH NO `onEdge` SCROLLS ITSELF while a drag holds the pointer near
 * either end, every frame and faster the nearer the edge. The pattern list is
 * capped at 224px, and before this a row could only be dropped among the rows
 * in view: measured with ten patterns, row a carried to the bottom edge and held
 * there for 2.5 s left `scrollTop` at 0 and landed sixth. A list that does not
 * overflow ignores the scroll, so the Job and chip lists are unchanged.
 * `edgeScrollStep` holds the pace; the scroll listener above is what keeps the
 * drop right while the rows slide.
 */
export function useListReorder({
  count,
  editable,
  onMove,
  axis = "y",
  onEdge,
}: {
  readonly count: number;
  readonly editable: boolean;
  /** `toPosition` is 1-based, which is `dropPositionAt`'s own counting. */
  readonly onMove: (from: number, toPosition: number) => void;
  /** Which way the rows run. A row of cards is `x`. */
  readonly axis?: ReorderAxis;
  /** Called while a drag holds the pointer near the list's start or end. */
  readonly onEdge?: (direction: "back" | "forward") => void;
}): {
  readonly listRef: (node: HTMLElement | null) => void;
  readonly draggingAt: number | null;
  readonly dropBefore: number | null;
  /** The row the line is drawn after, which is only ever the last one: a drop past the end. */
  readonly dropAfter: number | null;
  readonly handlers: GripHandlers;
  readonly holdHandlers: HoldHandlers;
} {
  const listRef = useRef<HTMLElement | null>(null);
  // Stable, so React does not detach and reattach the list on every render.
  const setList = useCallback((node: HTMLElement | null) => {
    listRef.current = node;
  }, []);
  const [drag, setDrag] = useState<{ readonly from: number; readonly toPosition: number } | null>(
    null,
  );
  /** Where the pointer last was along the axis, so a scroll can measure the drop again without a move. */
  const lastAlong = useRef<number | null>(null);
  const pendingHold = useRef<PendingHold | null>(null);
  /** Set when a hold turns into a drag, so the click its release fires does not press the card. */
  const swallowClick = useRef(false);

  // On the window rather than on the handle, for FlowEditor's measured reason: a
  // drag is in flight whether or not the handle took focus, and Safari does not
  // focus a button on pointerdown.
  useEffect(() => {
    if (drag === null) return;
    const abandon = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrag(null);
    };
    window.addEventListener("keydown", abandon);
    return () => window.removeEventListener("keydown", abandon);
  }, [drag]);

  const dragging = drag !== null;
  const from = drag?.from ?? null;

  useEffect(() => {
    if (from === null) return;
    const remeasure = () => {
      const along = lastAlong.current;
      if (along === null) return;
      const toPosition = dropAt(listRef.current, count, axis, from, along);
      if (toPosition !== null) {
        setDrag((was) => (was === null || was.toPosition === toPosition ? was : { from: was.from, toPosition }));
      }
    };
    // Capture, so a scroll of the list itself is heard as well as the page's.
    window.addEventListener("scroll", remeasure, true);
    // A touch drag that is under way must not turn into a page scroll, which the
    // browser would answer with `pointercancel`. Only once the drag has started,
    // so a finger that is still deciding can scroll the page.
    const keepTouch = (event: TouchEvent) => event.preventDefault();
    window.addEventListener("touchmove", keepTouch, { passive: false });
    return () => {
      window.removeEventListener("scroll", remeasure, true);
      window.removeEventListener("touchmove", keepTouch);
    };
  }, [from, count, axis]);

  useEffect(() => {
    if (!dragging || onEdge === undefined) return;
    const timer = setInterval(() => {
      const list = listRef.current;
      const along = lastAlong.current;
      if (list === null || along === null) return;
      const box = list.getBoundingClientRect();
      const [start, end] = axis === "x" ? [box.left, box.right] : [box.top, box.bottom];
      const zone = Math.min(EDGE_ZONE_PX, (end - start) / 5);
      if (along < start + zone) onEdge("back");
      else if (along > end - zone) onEdge("forward");
    }, EDGE_REPEAT_MS);
    return () => clearInterval(timer);
  }, [dragging, onEdge, axis]);

  useEffect(() => {
    if (!dragging || onEdge !== undefined) return;
    let frame = requestAnimationFrame(function step() {
      const list = listRef.current;
      const along = lastAlong.current;
      if (list !== null && along !== null) {
        const box = list.getBoundingClientRect();
        const pace =
          axis === "x" ? edgeScrollStep(along, box.left, box.right) : edgeScrollStep(along, box.top, box.bottom);
        if (pace !== 0) list.scrollBy(axis === "x" ? { left: pace } : { top: pace });
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging, onEdge, axis]);

  useEffect(() => {
    const pending = pendingHold;
    return () => {
      if (pending.current !== null) clearTimeout(pending.current.timer);
    };
  }, []);

  function clearHold() {
    const pending = pendingHold.current;
    if (pending !== null) clearTimeout(pending.timer);
    pendingHold.current = null;
  }

  function alongOf(event: { readonly clientX: number; readonly clientY: number }): number {
    return axis === "x" ? event.clientX : event.clientY;
  }

  function positionAt(dragged: number, along: number): number | null {
    return dropAt(listRef.current, count, axis, dragged, along);
  }

  /** Which row this element moves, off the attribute the handle or the row writes. */
  function indexOf(element: HTMLElement): number | null {
    const raw = Number(element.dataset.reorderIndex);
    return Number.isInteger(raw) && raw >= 0 && raw < count ? raw : null;
  }

  function move(dragged: number, toPosition: number) {
    if (toPosition < 1 || toPosition > count) return;
    if (toPosition === dragged + 1) return;
    onMove(dragged, toPosition);
  }

  function follow(event: React.PointerEvent<HTMLElement>) {
    lastAlong.current = alongOf(event);
    if (drag === null) return;
    const toPosition = positionAt(drag.from, lastAlong.current);
    if (toPosition !== null && toPosition !== drag.toPosition) {
      setDrag({ from: drag.from, toPosition });
    }
  }

  function release(event: React.PointerEvent<HTMLElement>) {
    const held = drag;
    setDrag(null);
    lastAlong.current = null;
    if (held === null || held.from !== indexOf(event.currentTarget)) return;
    move(held.from, positionAt(held.from, alongOf(event)) ?? held.toPosition);
  }

  function abandon() {
    clearHold();
    lastAlong.current = null;
    setDrag(null);
  }

  const [backKey, forwardKey] = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  const dropBefore = drag === null ? null : dropBeforeBlock(count, drag.from, drag.toPosition);
  const lastOther = drag === null ? -1 : drag.from === count - 1 ? count - 2 : count - 1;

  return {
    listRef: setList,
    draggingAt: drag?.from ?? null,
    dropBefore,
    dropAfter: drag !== null && dropBefore === null && lastOther >= 0 ? lastOther : null,
    handlers: {
      onPointerDown: (event) => {
        const index = indexOf(event.currentTarget);
        if (index === null || !editable || drag !== null) return;
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        lastAlong.current = alongOf(event);
        setDrag({ from: index, toPosition: index + 1 });
      },
      onPointerMove: follow,
      onPointerUp: release,
      onPointerCancel: abandon,
      onLostPointerCapture: abandon,
      onKeyDown: (event) => {
        if (event.key === "Escape") {
          setDrag(null);
          return;
        }
        const index = indexOf(event.currentTarget);
        if (index === null) return;
        const toPosition = event.key === backKey ? index : event.key === forwardKey ? index + 2 : null;
        if (toPosition === null) return;
        // Before the editable check, not after it: an arrow swallowed by a write
        // in flight would otherwise scroll the list out from under the reader.
        // This is FlowEditor's own ordering and its own sentence.
        event.preventDefault();
        if (!editable) return;
        move(index, toPosition);
        // A row moved past the end of what its list shows is a focused control
        // nobody can see. After the commit, which an event handler's update has
        // had by the next frame.
        const handle = event.currentTarget;
        requestAnimationFrame(() => handle.scrollIntoView({ block: "nearest", inline: "nearest" }));
      },
    },
    holdHandlers: {
      onPointerDown: (event) => {
        swallowClick.current = false;
        const row = event.currentTarget;
        const index = indexOf(row);
        if (index === null || !editable || drag !== null) return;
        if (event.button !== 0 || !event.isPrimary) return;
        if (fromOwnControl(event)) return;
        clearHold();
        const { pointerId, clientX, clientY } = event;
        pendingHold.current = {
          x: clientX,
          y: clientY,
          timer: setTimeout(() => {
            pendingHold.current = null;
            try {
              row.setPointerCapture(pointerId);
            } catch {
              // The pointer went up between the timer and here; nothing is held.
              return;
            }
            window.getSelection()?.removeAllRanges();
            swallowClick.current = true;
            lastAlong.current = axis === "x" ? clientX : clientY;
            setDrag({ from: index, toPosition: index + 1 });
          }, HOLD_MS),
        };
      },
      onPointerMove: (event) => {
        if (fromOwnControl(event)) return;
        const pending = pendingHold.current;
        if (pending !== null) {
          // Moving before the hold is a selection or a scroll, not a drag.
          if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > HOLD_SLOP_PX) clearHold();
          return;
        }
        follow(event);
      },
      onPointerUp: (event) => {
        if (fromOwnControl(event)) return;
        clearHold();
        if (drag !== null) release(event);
      },
      onPointerCancel: abandon,
      onLostPointerCapture: () => {
        lastAlong.current = null;
        setDrag(null);
      },
      onClickCapture: (event) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      // A held press on the preview would otherwise start the browser's own
      // image drag on the first move, which cancels the pointer.
      onDragStart: (event) => event.preventDefault(),
      onContextMenu: (event) => {
        if (drag !== null || pendingHold.current !== null) event.preventDefault();
      },
    },
  };
}

export type ReorderAxis = "x" | "y";

interface PendingHold {
  readonly x: number;
  readonly y: number;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface GripHandlers {
  readonly onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: () => void;
  readonly onLostPointerCapture: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
}

interface HoldHandlers {
  readonly onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: () => void;
  readonly onLostPointerCapture: () => void;
  readonly onClickCapture: (event: React.MouseEvent<HTMLElement>) => void;
  readonly onDragStart: (event: React.DragEvent<HTMLElement>) => void;
  readonly onContextMenu: (event: React.MouseEvent<HTMLElement>) => void;
}

/** How long a press on a card has to stay put before it lifts the card. */
const HOLD_MS = 400;
/** How far a press may wander during the hold and still be one. */
const HOLD_SLOP_PX = 6;
/** How near either end of the list the pointer has to be for `onEdge` to fire. */
const EDGE_ZONE_PX = 72;
/** One card's smooth scroll is 300 ms, measured, so each step lands before the next. */
const EDGE_REPEAT_MS = 500;
/** What a press on a card leaves alone. */
const OWN_CONTROLS = "button, a, input, select, textarea, label, summary, [role='button']";

/** Each row's extent along the axis, or null when a row is missing. */
function rowBoxes(list: HTMLElement, count: number, axis: ReorderAxis): BlockBox[] | null {
  const boxes: BlockBox[] = [];
  for (let index = 0; index < count; index += 1) {
    const row = list.querySelector(`[data-reorder-row="${index}"]`);
    // A row the list is not drawing, which nothing should produce. Null rather
    // than a stand-in box, which FlowEditor's own comment argues: a box at the
    // top of the viewport reads as passed by every drop and would quietly send
    // the row to the end.
    if (row === null) return null;
    const rect = row.getBoundingClientRect();
    boxes.push(blockBox(axis === "x" ? { top: rect.left, bottom: rect.right } : rect));
  }
  return boxes;
}

/** The 1-based drop position for a pointer at `along`, measured now. */
function dropAt(
  list: HTMLElement | null,
  count: number,
  axis: ReorderAxis,
  dragged: number,
  along: number,
): number | null {
  const boxes = list === null ? null : rowBoxes(list, count, axis);
  return boxes === null ? null : dropPositionAt(boxes, dragged, along);
}

/** Whether a pointer event on a card came from one of its own controls, such as the pen, the can or a link. */
function fromOwnControl(event: React.PointerEvent<HTMLElement>): boolean {
  const control = event.target instanceof Element ? event.target.closest(OWN_CONTROLS) : null;
  return control !== null && control !== event.currentTarget && event.currentTarget.contains(control);
}

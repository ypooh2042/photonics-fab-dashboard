import { useCallback, useEffect, useRef, useState } from "react";
import { stripLeadingCard, stripReach } from "@/lib/beta/layout-shelf";

/**
 * One card and the gap beside it, taken off the two cards the browser laid out
 * rather than off the token they were laid out from.
 *
 * The token is a ceiling and the card takes the column below it, so a press
 * computed from it would overshoot by the difference at every width narrower
 * than one card. Reading it back is also what keeps the press and the snap
 * agreeing: both are then the same distance by construction.
 */
function stripStep(el: HTMLElement): number {
  const [first, second] = el.children;
  if (first instanceof HTMLElement && second instanceof HTMLElement) {
    return second.offsetLeft - first.offsetLeft;
  }
  return el.clientWidth;
}

/**
 * Where the reader is along a snapping row of cards, and whether each end is
 * spent. 내 레이아웃's shelf and 공정 장비's cards are the two rows.
 *
 * State and not a scroll-driven timeline, because two figures have to come out
 * of the same read: which card is at the leading edge, for the readout, and
 * whether either end is reached, for the arrows. Both are `scrollLeft` against a
 * step the browser resolved, and CSS can give neither to a React render.
 */
export function useStripPlace(total: number) {
  /**
   * THE TRACK IS STATE AND NOT A REF, BECAUSE TWO OBSERVERS HAVE TO FOLLOW IT
   * ACROSS A REMOUNT. The cards branch and the list branch are two subtrees, so
   * flipping the view unmounts this element and mounts a different one. A
   * `useRef` is one stable object across that, so an effect listing it never
   * re-runs, never disconnects from the dead node and never observes the live
   * one. Measured on master with three layouts at 1440: the cards opened with
   * 15 controls, the flip to list and back returned 3 cards carrying 0, and the
   * console said nothing either way.
   *
   * A callback ref is the signal React already has for this. It is called with
   * the node on mount and with null on unmount, so the element is a value that
   * changes when the element changes, and every effect below keys on it.
   */
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const forwardRef = useRef<HTMLButtonElement | null>(null);
  /**
   * Which arrow holds the reader's focus, and the only reason this is a ref
   * rather than state: it must not render, because nothing on screen depends on
   * it. What depends on it is where focus goes when that arrow stops existing.
   *
   * Set by each arrow's own `onFocus` and cleared by its `onBlur`, which is what
   * makes it true rather than guessed. Removing a focused element fires no blur
   * in Chromium, so the ref still names the arrow after React has unmounted it,
   * which is exactly the moment the effect below needs to know.
   */
  const holdingFocus = useRef<"back" | "forward" | null>(null);
  const [at, setAt] = useState({ leading: 0, canBack: false, canForward: total > 1 });

  const sync = useCallback(() => {
    const el = strip;
    if (!el) return;
    const step = stripStep(el);
    const next = {
      leading: stripLeadingCard(el.scrollLeft, step, total),
      ...stripReach(el.scrollLeft, el.clientWidth, el.scrollWidth),
    };
    // Smooth scrolling fires this every frame, so a new object per frame would
    // re-render the readout sixty times to print the same two characters.
    setAt((was) =>
      was.leading === next.leading && was.canBack === next.canBack && was.canForward === next.canForward
        ? was
        : next,
    );
  }, [total, strip]);

  useEffect(() => {
    const el = strip;
    if (!el) return;
    // Both answers are read from `clientWidth`, so a resize is the one event
    // besides a scroll that can change them. This is the whole of what the fixed
    // count needed a breakpoint for.
    //
    // No leading `sync()`. `observe` delivers once for the element it is given,
    // before the first paint, so the opening measurement is the observer's own
    // first callback rather than a second call beside it. The call used to be
    // here because the effect keyed on a ref and could not tell a mount from a
    // re-run; keying on the element makes the two the same thing.
    const watch = new ResizeObserver(sync);
    watch.observe(el);
    return () => watch.disconnect();
  }, [sync, strip]);

  const travel = useCallback((step: "back" | "forward") => {
    const el = strip;
    if (!el) return;
    // No `behavior`, so the stylesheet's `scroll-behavior` decides and the
    // existing `prefers-reduced-motion` block can zero it from one place.
    el.scrollBy({ left: (step === "forward" ? 1 : -1) * stripStep(el) });
  }, [strip]);

  /**
   * WHERE FOCUS GOES WHEN THE ARROW HOLDING IT STOPS EXISTING, which is the one
   * thing the owner's third refinement costs and the reason it is paid here
   * rather than in a stylesheet.
   *
   * An arrow is drawn only while its own direction is still travellable, so the
   * press that reaches an end removes the button under the reader's own finger. That is the defect `aria-disabled` was introduced to avoid, arriving
   * through a third door: measured with `disabled`, the press that reached the
   * end left `drive press` reporting the focused control as null, which is focus
   * on the document and a reader whose next Tab restarts at the top of the page.
   *
   * Three cheaper ways out are each worse. `opacity: 0` keeps the element
   * focusable, which is an invisible tab stop, and that is the defect this
   * surface already has a scar from. Hiding it only while unfocused is
   * brittle, because `:focus-visible` does not match a mouse click, so a click
   * to the end would hide the arrow under the pointer and the browser would blur
   * it. `visibility: hidden` and `inert` both make the element unfocusable, so
   * focus drops exactly as it did under `disabled` and the control vanishes from
   * under the press as well.
   *
   * So the arrow does have to go, and focus has to be moved on purpose. Both
   * arrows do one job in opposite directions, and a reader who has just pressed
   * forward to the end wants to go back, which is the control that remains.
   *
   * THE TRACK IS THE THIRD DESTINATION, for the case no press can reach: a
   * resize that stops the row overflowing takes both arrows with nobody having
   * pressed anything, so there is no surviving arrow to hand focus to. The track
   * takes `tabIndex={-1}`, which is focusable programmatically and adds no tab
   * stop, so nothing new appears in the keyboard path. It is also not an
   * arbitrary landing place: the track is the scroll container, so the arrow keys
   * there do what the arrows did. 왼쪽 끝이나 오른쪽 끝에 왔을 때엔 드라이브
   * 버튼 둘 중 하나가 안보이게 되어야 좋을듯.
   *
   * Keyed on the two reaches rather than on the refs, so it runs on the commit
   * that changed which arrows exist and not on every render.
   */
  useEffect(() => {
    const held = holdingFocus.current;
    if (held === null) return;
    const survivor = held === "back" ? forwardRef.current : backRef.current;
    const itself = held === "back" ? backRef.current : forwardRef.current;
    if (itself !== null) return;
    // Only when focus actually fell. A reader who had already tabbed away keeps
    // where they are, and a browser that does fire blur on removal has already
    // cleared the ref above.
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (!lost) return;
    holdingFocus.current = null;
    // `preventScroll`, because the strip is in the middle of a 300ms smooth
    // scroll and a focus scroll would fight the travel the press asked for.
    (survivor ?? strip)?.focus({ preventScroll: true });
  }, [at.canBack, at.canForward, strip]);

  /**
   * What the window did by putting its cursor back to zero. A new layout lands
   * at the front, so a designer who uploads from the far end of a long strip
   * would otherwise be left looking at the card that used to be there while the
   * one they just made sits off the leading edge.
   *
   * `instant` rather than the stylesheet's smooth, because `router.refresh()`
   * follows this immediately and an ease would be interrupted by the re-render
   * it is racing. One card at this container's smooth takes 300ms measured, and
   * the whole strip is nine of those.
   */
  const toStart = useCallback(() => {
    strip?.scrollTo({ left: 0, behavior: "instant" });
  }, [strip]);

  /**
   * An operation rather than the ref itself, and `react-hooks/immutability` is
   * what makes that the only shape: the component takes this hook's return
   * apart, so a write through `strip.holdingFocus.current` in an event handler
   * reads to the linter as mutating a local after render. Handing out the write
   * instead keeps the mutable scope inside the hook that reasons about it, which
   * is where it belongs anyway.
   */
  const holdFocus = useCallback((step: "back" | "forward" | null) => {
    holdingFocus.current = step;
  }, []);

  return { ref: setStrip, strip, backRef, forwardRef, sync, travel, toStart, holdFocus, ...at };
}

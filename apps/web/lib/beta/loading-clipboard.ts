import type { AlignmentMarkers } from "./alignment-markers";
import type { CassetteWindow, SeatLetter } from "./cassette";
import type { Placement } from "./ebeam-jobs";
import { fitTravelUm } from "./loading-canvas";
import { patternRef, type PatternRef } from "./loading-pattern-list";

/**
 * THE DRAWING'S OWN CLIPBOARD. `윈도우에서 패턴 누르고 Ctrl+C/V, Delete 했을때
 * 복사/붙여넣기, 삭제 가능하도록.`
 *
 * IT IS NOT THE SYSTEM CLIPBOARD. What is copied is a pattern reference, a
 * coordinate and the placement's chip marks, which mean nothing outside this
 * page, and the system clipboard would put a permission prompt in front of a
 * paste for no reader gain. It lives as long as the builder for one Batch does.
 */

/**
 * HOW FAR EACH PASTE STEPS FROM THE ONE BEFORE IT, right and down on the screen.
 *
 * NOT `DRAG_GRID_UM`, which is 100 µm and so 1.2 px at 12 px to the mm: a paste
 * that far from its source draws over it and reads as nothing having happened.
 * One millimetre is 12 px, which is plainly a second copy, and it is ten grid
 * steps, so a pasted group lands on the same grid a dragged one does.
 */
export const PASTE_STEP_UM = 1_000;

export interface CopiedPlacement {
  readonly pattern: PatternRef;
  readonly centerXUm: number;
  readonly centerYUm: number;
  /**
   * The source's chip marks, carried unchanged. They are measured from the
   * placement's own centre, so a copy that lands somewhere else holds them about
   * where it lands, which is the same marks on the same chip one step over.
   */
  readonly chipMarks: AlignmentMarkers | null;
}

export interface PlacementClipboard {
  /** The window the group was copied in, which is the one where a paste must not land on its source. */
  readonly from: SeatLetter;
  readonly placements: readonly CopiedPlacement[];
  /** How many times the group has been pasted into each window, which is what the next paste there steps from. */
  readonly pasted: Readonly<Partial<Record<SeatLetter, number>>>;
}

/** The chosen placements as a group, or null when none of them still names a pattern. */
export function copyPlacements(
  win: CassetteWindow,
  chosen: readonly Pick<Placement, "pattern" | "centerXUm" | "centerYUm" | "chipMarks">[],
): PlacementClipboard | null {
  const placements = chosen.flatMap((placement) =>
    placement.pattern === null
      ? []
      : [
          {
            pattern: patternRef(placement.pattern),
            centerXUm: placement.centerXUm,
            centerYUm: placement.centerYUm,
            chipMarks: placement.chipMarks,
          },
        ],
  );
  return placements.length === 0 ? null : { from: win.letter, placements, pasted: {} };
}

/**
 * Where the group lands in `into`, and the clipboard the next paste reads.
 *
 * In the window it was copied in, the n-th paste sits n steps from the source.
 * In any other window there is no source to hide behind, so the first paste
 * keeps the copied coordinates and only a repeat steps. Either way the group
 * moves by one delta and stops at the window's edge the way a dragged group
 * does, so its spacing survives the wall.
 */
export function pastePlacements(
  clip: PlacementClipboard,
  into: CassetteWindow,
): { readonly placements: readonly CopiedPlacement[]; readonly clipboard: PlacementClipboard } {
  const before = clip.pasted[into.letter] ?? 0;
  const steps = before + (into.letter === clip.from ? 1 : 0);
  const dxUm = fitTravelUm(
    steps * PASTE_STEP_UM,
    into.widthUm / 2,
    clip.placements.map((at) => at.centerXUm),
  );
  // Down the screen is down the window's own y, which points up.
  const dyUm = fitTravelUm(
    -steps * PASTE_STEP_UM,
    into.heightUm / 2,
    clip.placements.map((at) => at.centerYUm),
  );
  return {
    placements: clip.placements.map((at) => ({
      ...at,
      centerXUm: at.centerXUm + dxUm,
      centerYUm: at.centerYUm + dyUm,
    })),
    clipboard: { ...clip, pasted: { ...clip.pasted, [into.letter]: before + 1 } },
  };
}

export type PlacementKey = "copy" | "paste" | "delete";

/**
 * What a key press asks of the chosen placements, or null for a key this
 * drawing leaves alone.
 *
 * `code` AS WELL AS `key`, because a Korean input method in 한글 mode reports
 * the jamo printed on the key: Ctrl with the C key arrives as `ㅊ`. Command is
 * Control on a Mac. Shift or Alt with the letter is some other tool's chord.
 */
export function placementKey(event: {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}): PlacementKey | null {
  const command = event.ctrlKey || event.metaKey;
  if (!command) {
    if (event.altKey || event.shiftKey) return null;
    return event.key === "Delete" || event.key === "Backspace" ? "delete" : null;
  }
  if (event.altKey || event.shiftKey) return null;
  if (event.code === "KeyC" || event.key.toLowerCase() === "c") return "copy";
  if (event.code === "KeyV" || event.key.toLowerCase() === "v") return "paste";
  return null;
}

/**
 * Inputs that take no text. Choosing a Job is a radio, and measured on the
 * harness a paste right after it went nowhere while every input counted.
 */
const NOT_TYPED = new Set(["radio", "checkbox", "button", "submit", "reset", "range", "color", "file", "image"]);

/** Whether a key pressed with focus here is typing or a dialog's, which the drawing must not take. */
export function isTypingTarget(target: Element | null): boolean {
  if (target === null) return false;
  if (target.closest("dialog") !== null) return true;
  if (target.closest("textarea, select") !== null) return true;
  const input = target.closest("input");
  if (input !== null) return !NOT_TYPED.has((input.getAttribute("type") ?? "text").toLowerCase());
  return target.closest("[contenteditable]:not([contenteditable='false'])") !== null;
}

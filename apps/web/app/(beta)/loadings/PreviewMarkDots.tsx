"use client";

import { Pin } from "@/components/ZoomedSvg";
import { markerCentre } from "@/lib/beta/loading-canvas";
import type { PlacedPane } from "@/lib/beta/loading-preview";

/**
 * One window's mark centres, as dots over the preview.
 *
 * `패턴 미리보기 할 때 글로벌 마크(Job 설정 시 마크)랑 칩 마크 중심 위치 점으로
 * 찍어서 보여주기. 일정한 um 크기를 갖도록 하지 말고, 사용자가 화면에서 보았을 때
 * 확대/축소 여부와 상관없이 같은 크기를 갖도록.`
 *
 * PINNED IN SCREEN PIXELS, which is `Pin`'s `screen` arm: a dot is the same
 * size at rest, at the 100 nm ceiling, on one window and on the overview.
 * Pinned rather than drawn for the reason components/ZoomedSvg.tsx gives about
 * text, and because a dot inside the zoomed drawing would be a size in
 * micrometres, which is exactly what the owner ruled out.
 *
 * THE TWO KINDS ARE A SOLID DOT AND A RING, in the theme's body ink and canvas
 * colour, so they read apart without a legend and over a pale chip or a dark
 * polygon in either theme. The ring is the chip mark's, matching the ring the
 * builder's drawing puts at a chip cross's centre.
 *
 * LETTERED, because the builder's drawing letters every cross.
 *
 * A DOT PAST THE PANEL'S BAND IS NOT DRAWN, which is the rule `PaneMarks` keeps
 * for a pattern's letter: the pinned layer is not cut by the panel's clip, so a
 * dot past it would sit over the seat next door.
 */
export default function PreviewMarkDots({ placed }: { readonly placed: PlacedPane }) {
  const { pane, offsetXMm, offsetYMm, boxMm } = placed;

  return pane.marks.map((mark) => {
    const { x, y } = markerCentre(mark.at);
    const inside =
      x >= boxMm.x && x <= boxMm.x + boxMm.width && y >= boxMm.y && y <= boxMm.y + boxMm.height;
    if (!inside) return null;
    return (
      <Pin key={mark.key} x={offsetXMm + x} y={offsetYMm + y} screen>
        <circle r={DOT_RADIUS_PX} className={DOT_CLASS[mark.kind]} />
        <text x={LETTER_OFFSET_PX} y={-LETTER_OFFSET_PX} className="pattern-preview-mark-letter">
          {mark.letter}
        </text>
      </Pin>
    );
  });
}

const DOT_RADIUS_PX = 3.5;

/* Spelled whole, so lib/beta/design-system-classes.test.ts can find each rule. */
const DOT_CLASS = {
  global: "pattern-preview-mark pattern-preview-mark-global",
  chip: "pattern-preview-mark pattern-preview-mark-chip",
} as const;

/** Up and to the right of the dot, which is where the builder's drawing letters a cross. */
const LETTER_OFFSET_PX = 6;

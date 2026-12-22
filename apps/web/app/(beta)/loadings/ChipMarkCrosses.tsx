"use client";

import { useLanguage } from "@/components/LanguageContext";
import { chipMarksAt } from "@/lib/beta/alignment-markers";
import { markerCross } from "@/lib/beta/loading-canvas";
import type { DrawnJob } from "@/lib/beta/loading-view";

/**
 * One Job's placements' chip marks, as crosses about each placement.
 *
 * `패턴별 칩 마크 기능 추가. Job 설정 시 마크랑 동일한 기능. 다만 윈도우의 중심이
 * 아니라 패턴의 중심을 (0, 0)으로 하여 정하는 상대좌표임.` Each placement's own
 * set, because `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야`, so two
 * placements of one pattern can cross two different sets. The drawing is the
 * Job's own crosses again: `markerCross`, the Job's ink and the marker's letter,
 * mounted for the selected Job only and for the reason `WindowCanvas` gives its
 * markers.
 *
 * A RING AT THE CENTRE IS WHAT SAYS CHIP MARK. A chip cross and a Job's cross
 * are otherwise one picture, and one set of P and Q per placement beside the
 * Job's own P and Q would leave a reader to work out which is which from where
 * they sit. The pattern preview draws a chip mark's centre as the same ring.
 *
 * Not a control, like `JobMarkers`: one `role="img"` per placement, naming the
 * letters it drew.
 */
export default function ChipMarkCrosses({ job }: { readonly job: DrawnJob }) {
  const { t } = useLanguage();

  return job.placements.map((placement) => {
    if (placement.chipMarks === null) return null;
    const size = placement.chipMarks;
    const shown = chipMarksAt(size, placement);
    return (
      <g
        key={placement.id}
        role="img"
        aria-label={`${placement.letter} · ${t("betaLoadingChipMarks")} ${shown
          .map((mark) => mark.letter)
          .join(", ")}`}
      >
        {shown.map((mark) => {
          const cross = markerCross(size, mark.at);
          return (
            <g key={mark.letter}>
              <line
                x1={cross.x - cross.armMm}
                y1={cross.y}
                x2={cross.x + cross.armMm}
                y2={cross.y}
                stroke={job.accent}
                strokeWidth={cross.strokeMm}
              />
              <line
                x1={cross.x}
                y1={cross.y - cross.armMm}
                x2={cross.x}
                y2={cross.y + cross.armMm}
                stroke={job.accent}
                strokeWidth={cross.strokeMm}
              />
              <circle
                cx={cross.x}
                cy={cross.y}
                r={RING_MM}
                fill="none"
                stroke={job.accent}
                strokeWidth={RING_STROKE_MM}
              />
              <text
                x={cross.letterX}
                y={cross.letterY}
                fontSize={0.9}
                dominantBaseline="auto"
                fill={job.accent}
              >
                {mark.letter}
              </text>
            </g>
          );
        })}
      </g>
    );
  });
}

/** 3.6 px at the drawing's 12 px to the mm, which is the preview's dot at its own screen size. */
const RING_MM = 0.3;
const RING_STROKE_MM = 0.1;

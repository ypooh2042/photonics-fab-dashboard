import type { AlignmentMarkers, MarkerPos } from "../alignment-markers";

/**
 * A Job's alignment markers as the tests state them: a cross 3000 µm across on
 * a 5 µm stroke, P and Q on one long edge and R and S on the other.
 *
 * A FIXTURE AND NOT A DEFAULT. Marks are made and placed differently by
 * different people, so no production code seeds a Job or a step from these;
 * they are figures a test needs one of, written once so the drawing and
 * arithmetic cases agree. They are the same six 0052's column defaults hold, so
 * `ebeam-jobs.test.ts` can still say a Job born naming no markers comes back
 * holding them.
 */
export const TWO_MARKERS: AlignmentMarkers = {
  armUm: 1500,
  widthUm: 5,
  p: { xUm: -9000, yUm: 6000 },
  q: { xUm: 9000, yUm: 6000 },
  r: null,
  s: null,
};

/** R and S on the other long edge, for a case that ticks them on. */
export const LOWER_MARKERS: Readonly<Record<"r" | "s", MarkerPos>> = {
  r: { xUm: -9000, yUm: -6000 },
  s: { xUm: 9000, yUm: -6000 },
};

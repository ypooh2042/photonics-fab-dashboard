/**
 * How wide the rail may be once a designer drags the divider.
 *
 * Two floors and a ceiling, and the floor on the *detail* pane is the one worth
 * reading. A divider that can be dragged to either edge is a divider that can
 * hide the pane behind it, and the recovery from that is not obvious to anybody
 * who did it by accident. So the ceiling is whichever is smaller: the widest a
 * rail is worth being, or what leaves the detail pane its own floor.
 *
 * That floor is measured from the rail's right edge and not from the detail
 * pane's left one, so the divider's own 6px comes out of the detail pane at the
 * extreme. Measured in the browser at a 870px shell: End gives 550px of rail,
 * 6px of divider and 314px of detail. The alternative is this module knowing
 * the stylesheet's divider width, which is a second place for one number to
 * live.
 *
 * The rail's floor comes from what one row has to say: a position, a step name
 * and the summary after it. The stylesheet's own default is the start value and
 * stays there, so a designer who never touches the divider sees exactly what
 * they saw before.
 */

/** Narrower than this and a rail row's summary is unreadable. */
export const RAIL_MIN = 240;
/** Wider than this and the rail is a page with a sidebar on the right. */
export const RAIL_MAX = 560;
/** The detail pane's own floor, which is roughly one parameter box plus its label. */
export const DETAIL_MIN = 320;
/** The stylesheet's `--size-rail`, and so the width every flow opens at. */
export const RAIL_DEFAULT = 340;

export function railCeiling(shellWidth: number): number {
  return Math.max(Math.min(RAIL_MAX, shellWidth - DETAIL_MIN), RAIL_MIN);
}

/** A dragged or nudged width, in whole pixels, inside those bounds. */
export function clampRail(px: number, shellWidth: number): number {
  return Math.round(Math.min(Math.max(px, RAIL_MIN), railCeiling(shellWidth)));
}

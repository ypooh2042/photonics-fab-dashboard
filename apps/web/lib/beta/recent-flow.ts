import type { ChipSummary } from "./flows";
import { heroOf, type LayoutHero } from "./layout-hero";
import type { Layout, LayoutEntry } from "./layouts";

/**
 * Which of a designer's flows the workbench shows, and what it can draw of it.
 *
 * 가장 최근에 작업한 공정에 해당하는 레이아웃 이미지가 나와야 하고. So the
 * question is not which layout was uploaded last, which is what this surface
 * answered before: it is which flow was worked last, and then which layout that
 * flow was drawn from. Those two answers differ the moment a designer uploads a
 * file they have not put on a chip yet.
 *
 * PURE, OVER WHAT THE PAGE ALREADY READ. The page lists the designer's chips for
 * the card's count and their layouts for the other card's, so both lists are in
 * hand and nothing here issues a query. That also makes every case below
 * reachable from a test without a database.
 */
export type RecentFlow =
  /** The designer has no chip at all. Not an empty frame: the page says so and offers the way in. */
  | { readonly kind: "no-flow" }
  | { readonly kind: "flow"; readonly chip: ChipSummary; readonly hero: LayoutHero };

/**
 * The flow with the latest `updatedAt`, with the hero for its own layout.
 *
 * A FOLD AND NOT A SORT, because one pass is enough and a sort would have to
 * copy the list to stay pure. `>` keeps the earlier element on a tie, and
 * `listChips` hands them over newest-created first, so two flows modified in the
 * same second go to the newer chip rather than to whichever the comparator saw
 * last.
 *
 * The layout is looked up by the chip's own `layoutId` against the caller's own
 * layouts, so a layout somebody deleted is absent from that list and reads as a
 * flow with no layout. That is a lie about a different thing than drawing a
 * broken image would be, and the page says 레이아웃이 없습니다 either way; the
 * chips listing is where a tombstoned layout still gives its name. Only a ready
 * layout is looked for, because a chip cannot name one whose analysis has not
 * landed.
 */
export function recentFlow(chips: readonly ChipSummary[], layouts: readonly LayoutEntry[]): RecentFlow {
  const latest = chips.reduce<ChipSummary | null>(
    (best, chip) => (best === null || chip.updatedAt > best.updatedAt ? chip : best),
    null,
  );
  if (latest === null) return { kind: "no-flow" };
  const drawnFrom = layouts.find(
    (one): one is Layout => one.analysis === "ready" && one.id === latest.layoutId,
  );
  return { kind: "flow", chip: latest, hero: heroOf(drawnFrom ?? null) };
}

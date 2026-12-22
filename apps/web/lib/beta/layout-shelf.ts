/**
 * How the layouts page presents what the designer has uploaded: which shape the
 * records take, and where along the shelf the reader has got to.
 *
 * 레이아웃은 기본적으로 카드형으로 해서 가로나열. "<", ">" 버튼으로 레이아웃
 * 카드들 왔다갔다 할 수 있음. 카드형 보기와 목록 보기를 왔다갔다할 수 있는
 * 아이콘 버튼을 만들어서 적절한 위치에 배치.
 *
 * ONE FILE FOR BOTH SIDES, the way lib/beta/theme.ts holds the theme cookie for
 * the server that renders it and the client that writes it. Two spellings of one
 * cookie name is a bug that compiles.
 *
 * THE READER'S PLACE IS DERIVED AND NEVER STORED. A shelf that kept an index in
 * state would hold a second copy of a number the geometry already decides, and
 * the list changes under it: the reader deletes the layout they were looking at,
 * the page refreshes with one record fewer, and a stored index names a card past
 * the end. Reading it back out of `scrollLeft` on every scroll is what makes
 * that case arithmetic rather than an effect.
 */

import type { LayoutUser } from "./flows";
import type { LayoutEntry } from "./layouts";

/** The two shapes a reader can pick. */
export type LayoutView = "cards" | "list";

/**
 * A layout as this page shows it, which is the stored record and the flows drawn
 * from it.
 *
 * ONE RECORD AND NOT TWO STRUCTURES. The obvious build hands the shelf the
 * layouts it already had and a second map from layout id to chips beside it, and
 * then every render looks one up in the other by a key the two have to agree
 * about. Paired here instead, so the thing the card is handed is the thing the
 * card draws and there is no key for a slice or a reorder to lose.
 *
 * In any analysis state, because a layout still in the queue is on the shelf
 * from the moment its upload ends; the card says where its analysis stands.
 *
 * `usedBy` is on the pair rather than on `Layout` because lib/beta/layouts.ts
 * owns a stored row and knows nothing about chips. The join is this page's, so
 * it lives at this page's boundary.
 */
export interface ShelfLayout {
  readonly layout: LayoutEntry;
  readonly usedBy: readonly LayoutUser[];
  /**
   * What this record's controls are called, which is its shown name until two
   * records share one.
   *
   * D49. `layouts.original_filename` carries no UNIQUE and re-uploading a file
   * is correct behaviour rather than a mistake, so three uploads of
   * `grating-c.gds` gave the pen, the download and the can three identical
   * names each. All three are glyph-only, so the accessible name is the only
   * name they have, and a role query by name takes the first match.
   *
   * ON THE PAIR FOR THE REASON `usedBy` IS, which is where the fact lives.
   * Which records collide is a fact about the list and lib/beta/layouts.ts owns
   * a stored row, so the page that holds the whole list computes it and it
   * travels with the record it names rather than in a second map keyed on an id
   * the two would have to agree about.
   *
   * THE HEADING IS NOT THIS. A record's `h2` stays the shown name, because a
   * document outline naming a disambiguator would be describing the list rather
   * than the file. Only the controls take it.
   */
  readonly rowName: string;
  /**
   * What `rowName` says past the shown name, or null for a record that stands
   * alone.
   *
   * D182. The heading cannot take it, for the reason above, and a record whose
   * every visible fact matches its neighbour's is a record a reader cannot
   * point at: three uploads of one file drew three identical cards while their
   * cans answered to `#9`, `#10` and `#11`. So it is a fact, and the record
   * prints it with its other facts. `nameTail` in lib/beta/unique-names.ts is
   * where it comes from and why it is a read of the ladder rather than a
   * second one.
   */
  readonly rowTail: string | null;
}

export const LAYOUT_VIEW_COOKIE = "layoutView";

/** A year, which is the lifetime the language and theme cookies already take. */
const REMEMBER_FOR = 31536000;

/**
 * A guard at the boundary, because a cookie is whatever the reader's browser
 * sends. Unlike the theme there is no third state to fall into: a page has to
 * render in one shape or the other, and cards is the shape the owner asked for
 * by default, so anything unrecognised is cards.
 */
export function layoutViewChoice(cookie: string | undefined): LayoutView {
  return cookie === "list" ? "list" : "cards";
}

export function rememberLayoutView(view: LayoutView): void {
  document.cookie = `${LAYOUT_VIEW_COOKIE}=${view}; path=/; max-age=${REMEMBER_FOR}`;
}

/**
 * Which card is snapped to the shelf's leading edge.
 *
 * `1–3 / 5` was the readout the window carried and it cannot survive a shelf
 * whose card count varies by width: the 3 is the figure the whole shape removes,
 * so printing it would state the one number this page no longer knows. What it
 * does know at every width is which card the leading edge is against, so the
 * readout names that card out of the total and one arrow press moves it by one.
 *
 * Rounded rather than floored, because the step the caller measured is the
 * browser's own and a settled snap lands a fraction either side of it. The step
 * is one card and the gap beside it, 380 at 1440 and not the card's own 356, so
 * worked through: a strip resting at 759.4 floors to 1 and rounds to 2, and 2 is
 * the card the reader is looking at.
 */
export function stripLeadingCard(scrollLeft: number, step: number, total: number): number {
  if (step <= 0 || total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, Math.round(scrollLeft / step)));
}

/**
 * Whether the shelf can still travel each way.
 *
 * Both halves of the owner's second refinement come out of this one pair, which
 * is why there is no third field saying whether the shelf overflows at all. A
 * track no wider than its column rests at offset zero with its whole width
 * showing, so both answers are false and neither arrow is drawn; a track wider
 * than its column has at least one true answer at every offset. 레이아웃 수가
 * 화면 범위를 벗어나야 생겨야 하고, 왼쪽 끝이나 오른쪽 끝에 왔을 때엔 드라이브
 * 버튼 둘 중 하나가 안보이게 되어야 좋을듯 is therefore one rule rather than two:
 * each arrow exists exactly while its own direction is still travellable.
 */
export interface StripReach {
  readonly canBack: boolean;
  readonly canForward: boolean;
}

/**
 * Read off the geometry the browser resolved rather than off a count the server
 * guessed, which is the half of this a fixed count could not do.
 *
 * The 1px slack is the subpixel the layout leaves at the far end: a strip
 * scrolled fully right reports `scrollLeft + clientWidth` a fraction under
 * `scrollWidth`, and without the slack the forward arrow survives at the end of
 * a list it cannot move.
 */
export function stripReach(scrollLeft: number, clientWidth: number, scrollWidth: number): StripReach {
  return {
    canBack: scrollLeft > 1,
    canForward: scrollLeft + clientWidth < scrollWidth - 1,
  };
}

/**
 * The card's own dead space at one edge, which is `--space-md` plus the 1px
 * border `.layout-shelf > .record` draws.
 *
 * WRITTEN DOWN ONCE AND CHECKED AGAINST THE TOKEN, because the first version of
 * this said 16 and `--space-md` is 17. layout-shelf.test.ts recomputes both of
 * these from design-system.css for that reason, the way the test this file used
 * to carry recomputed the window's breakpoint from the tokens it was a sum of.
 */
const CARD_EDGE_PX = 18;

/** `--size-layout-card`: the 320px picture plus that dead space on both sides. */
const CARD_PX = 356;

/**
 * How much of a card the column has to show before the card offers its three
 * controls, as the share an `IntersectionObserver` rooted on the strip reports.
 *
 * BOTH BOUNDS LAND ON THE SAME CUT, and that is why this is a derivation rather
 * than a number somebody picked inside a range. A cut is harmless exactly while
 * it stays inside the card's own dead space, and it is harmful the moment it
 * leaves it, because the dead space is the same 18px at both edges: the name's
 * first glyph starts there, and app/(beta)/layouts/LayoutRecord.tsx records
 * that the three glyph cells end there too.
 *
 * So the figure is the cut of exactly that depth, admitted rather than refused,
 * and the two measured ends bracket it. Below: at 1920 the cut card reports
 * 0.843, is cut by 56px, and shows its three controls at 20, 10 and 0 of 20px;
 * at 1024 it reports 0.607 and shows all three at 0. Above: at 768 it reports
 * 0.955, is cut by 16px, and shows its whole name and all three controls, and
 * taking them off that card is the annoyance this rule exists to prevent.
 *
 * NOT A FIGURE UP NEAR 1, which is the mistake this replaced. The share is
 * continuous in the reader's width rather than clustered: a column of 380k + 356
 * cuts the trailing card by almost nothing, and a sweep found 0.994 at viewports
 * 782 and 1162 for a 2px cut, 0.989 at 780 and 1160 for 4px, and 0.983 at 1158
 * for 6px. At 0.99 every one of those loses its pen, download and can while
 * hiding nothing.
 *
 * NOT 1 either, and not for the reason it looks like. A card the column shows
 * whole reports exactly 1, and still does with the page zoomed: measured at nine
 * levels from 0.8 to 2, where the column and the card both resolve to fractions,
 * the lowest a whole card reported was 1. The reason to stay under 1 is the
 * bound above and not a subpixel.
 */
export const WHOLE_CARD_RATIO = (CARD_PX - CARD_EDGE_PX) / CARD_PX;

/**
 * Whether the strip is showing the whole of a card, from the share its own
 * observer reported.
 *
 * The comparison lives beside the figure rather than at the observer, so which
 * side of it counts is stated once and a test reads the rule rather than the
 * number.
 */
export function cardIsWhole(intersectionRatio: number): boolean {
  return intersectionRatio >= WHOLE_CARD_RATIO;
}

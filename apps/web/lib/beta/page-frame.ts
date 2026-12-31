/**
 * How wide a page's content is, and what sits above it.
 *
 * Two questions, one file, because they were one gap. Nothing on this surface
 * had ever answered either, so every page answered both by accident: each one
 * copied `product-tile-light`, inherited a 980px text column meant for
 * paragraphs, and got whatever header the layout happened to render. The
 * results are the two complaints the owner actually made, that the tabs look
 * like hand-written HTML and that the layout has no consistency, and they have
 * the same cause.
 *
 * R1 made an action's look a consequence of what it is for. R2 made a record's
 * look a consequence of how much of it you have to read. This is the same move
 * one level up: a page's frame is a consequence of what the page holds.
 */

import type { DictKey } from "@/lib/i18n";

/**
 * How much horizontal room the page's content gets.
 *
 * The test is what a reader's eye has to do. If they read along the line, the
 * line has a comfortable length and a longer one is harder rather than more
 * generous. If they scan down a list or work across an editor, the width is
 * what lets a record's facts sit beside its name instead of under it. And if
 * the page is not content in a column at all but a shell the window's own size
 * decides, there is nothing to measure and saying so is the answer.
 */
export type Measure =
  /** Paragraphs and forms. One column of words, at the doc's text width. */
  | "prose"
  /** Records and editors. The doc's product-grid width. */
  | "tool"
  /**
   * The window. A page that is its own shell rather than content inside a
   * tile: it sizes itself against the viewport and takes every pixel of it.
   */
  | "full";

export const MEASURES: readonly Measure[] = ["prose", "tool", "full"];

/**
 * THE WINDOW CONTRIBUTES NO CLASS, AND THAT IS THE HONEST SHAPE RATHER THAN A
 * GAP. `--layout-measure` is read by the tile's own grid track and by nothing
 * else on this surface, so a page that is not a tile has no track to set. A
 * `.page-full` would be a class a reader greps the stylesheet for and finds
 * nothing behind.
 *
 * What the third measure buys is the declaration, not a width. D147 asked that
 * every page name its own frame rather than inherit one by accident, and a page
 * that takes the window had no word to name. The test below pins that exactly
 * one measure is wordless, so a fourth added with no class fails there instead
 * of passing as another window.
 */
const FRAME: Readonly<Record<Measure, string>> = {
  prose: "page-prose",
  tool: "page-tool",
  full: "",
};

/** The class the element holding the page's content wears, which is empty for `full`. */
export function frameClass(measure: Measure): string {
  return FRAME[measure];
}

/**
 * One destination in the bar.
 *
 * `label` is the word on the link and the word the pill sits under, because the
 * name of where you are and the name of the link that got you there are the
 * same words. Keeping one string for both is what stops them drifting apart.
 */
export interface NavEntry {
  readonly href: string;
  readonly label: DictKey;
  /** Who sees it. The site admin sees all three kinds. */
  readonly audience: "everyone" | "catalog_editor" | "admin";
}

/** What the bar asks about its reader. The answers are session.ts's, which this file cannot import: the bar is a client component. */
export interface NavReader {
  readonly isAdmin: boolean;
  /** Whether the reader may edit the process items, the recipes and the units, which `canEditCatalog` decides. */
  readonly editsCatalog: boolean;
}

/**
 * The surfaces, in the owner's order: what a process is, when a machine is
 * free, what the designer drew, and the chip they are building. The two that not
 * everybody sees follow because they are a different job. 공정 장비 came on 12-19,
 * when the owner asked for the tab; it sits beside 공정 정보 because both are
 * the lab's standing reference, and that position is the root's default rather
 * than the owner's.
 *
 * There were four. 유의사항 관리 is gone, because 별도 탭을 만들지 말고 ...
 * 유의사항 페이지에서 "내용 수정" 버튼을 눌러서: a page of sentences read in one
 * place is edited in that place, and a destination in the bar for it was a
 * ninth way into a surface that has one.
 *
 * The order is his and not a derivation, which is why the last two are not a
 * block that can be moved as one: the roster's entry sits last among them
 * rather than first, which is where he put 계정 관리 when he named the pair.
 * This list is the only place the order is stated, so the bar, the
 * current-page lookup and the home tray cannot disagree about it.
 */
export const NAV: readonly NavEntry[] = [
  { href: "/steps", label: "betaStepsNav", audience: "everyone" },
  { href: "/equipment", label: "betaEquipmentNav", audience: "everyone" },
  { href: "/slots", label: "betaSlotsNav", audience: "everyone" },
  { href: "/layouts", label: "betaLayoutsNav", audience: "everyone" },
  { href: "/chips", label: "betaChipsNav", audience: "everyone" },
  { href: "/admin/catalog", label: "betaCatalogNav", audience: "catalog_editor" },
  /* The admin's own entry, and the one above is not: the operators edit the
     catalog too, and 계정 관리는 관리자 메뉴에서만.

     기존 "계정 관리" 탭 -> "관리자 메뉴" 탭으로 바꾸기. 여기 페이지 안에 단위
     관리/계정 관리가 있어서 그쪽에서 사이트 관리자가 관리할 수 있도록 함. The
     route has not moved and nor has the page it opens; what moved is what the
     word claims. This entry leads to the admin menu, whose strip reaches the
     roster, the units and the two catalog halves, so naming it after the roster
     was the bar promising one of the four.

     `betaAdminMenuLabel` AND NOT A SECOND KEY SAYING THE SAME WORD, because the
     string already names the strip this link opens. One destination, one
     string, which is `NavEntry` above: the name of where you are and the name
     of the link that got you there are the same words. The roster's own h1 is
     still 계정 관리, which is the split `betaCatalogNav` and
     `betaCatalogAdminHeading` already make one entry up and for the same
     reason: the bar's label names the whole surface and the heading names the
     half you are standing on. */
  { href: "/admin/accounts", label: "betaAdminMenuLabel", audience: "admin" },
];

export function visibleNav(reader: NavReader): readonly NavEntry[] {
  return NAV.filter((entry) => {
    switch (entry.audience) {
      case "everyone":
        return true;
      case "catalog_editor":
        return reader.editsCatalog;
      case "admin":
        return reader.isAdmin;
    }
  });
}

/**
 * The destinations the workbench offers as cards, which is two of the five a designer sees.
 *
 * 공정 정보와 공정 슬롯은 보여줄 필요 없고, 내 레이아웃과 내 공정 카드만. The
 * tray used to be every entry a designer sees, and that made the landing page a
 * second copy of the bar directly under the bar. The two it keeps are the two
 * the designer's own work lives in; 공정 정보 is a reference page and 공정 슬롯
 * is the facility's calendar, and both stay one press away in the bar on every
 * page of this surface, including this one.
 *
 * A FILTER OVER NAV AND NOT A LIST OF ITS OWN, so the cards cannot fall out of
 * order with the bar and cannot name a destination the bar does not have. The
 * hrefs are stated here because the subset is a decision and nothing derives
 * it; the order is still NAV's.
 */
const TRAY_HREFS: readonly string[] = ["/layouts", "/chips"];

export const HOME_TRAY: readonly NavEntry[] = NAV.filter((entry) => TRAY_HREFS.includes(entry.href));

/**
 * Which entry the reader is inside, by longest matching href rather than by
 * equality: `/chips/4` is still the chip flows surface, and marking
 * nothing there is how a nav comes to say the reader is nowhere.
 *
 * Longest wins so `/admin/accounts` cannot be claimed by a shorter prefix
 * if one is ever added above it.
 */
export function currentEntry(pathname: string): NavEntry | null {
  // JobMaker is reached from a chip, but lives outside the /chips segment.
  if (pathname === "/loadings" || pathname.startsWith("/loadings/")) {
    return NAV.find((entry) => entry.href === "/chips") ?? null;
  }
  const matches = NAV.filter((entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`));
  return matches.reduce<NavEntry | null>(
    (best, entry) => (best === null || entry.href.length > best.href.length ? entry : best),
    null,
  );
}

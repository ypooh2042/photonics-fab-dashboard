/**
 * Everything an admin manages, as the one strip that reaches all of it, and the
 * part of it a process operator manages.
 *
 * 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. The bar carried two flat
 * admin links and the catalog page carried a strip of its own tabs, so 계정 관리
 * was reachable only from the bar and the catalog's halves only from inside the
 * catalog. The owner's sentence names them together, and what he is describing
 * is the strip this file already had, with the accounts page in it.
 *
 * THE STRIP WAS ALREADY THE MENU AND THIS UNIT ONLY WIDENED IT. Nothing moved
 * route: /admin/catalog and /admin/accounts are the two they were, and
 * both bar entries stay, so `currentEntry` and every bookmark are untouched. The
 * strip is rendered on both pages instead of on one, which was the whole change.
 *
 * THE CATALOG'S THREE ARE THE OPERATORS' TOO, AND THE ROSTER IS NOT. The units
 * were 단위 관리는 사이트 관리자가 함 until the owner changed it: 아냐 단위 관리는
 * 열어줘도 되긴할듯. 계정 관리는 관리자 메뉴에서만, and then 아니 레시피 단위 보관하고
 * 약품 레지스트 공정항목 관리도 운영 권한자가 쓸수있게 해줘. `adminMenuFor` below
 * is that line, and session.ts's `canEditCatalog` is who it lets in.
 *
 * ONE CHOICE WORTH STATING: THE MENU IS DERIVED AND NOT LISTED. `ADMIN_MENU`
 * reads the catalog tabs back off `CATALOG_TAB_ORDER` and appends the accounts
 * page, so a fourth catalog role lands in the menu by arriving in that order
 * rather than by somebody remembering a second list.
 *
 * It began as the two halves the process catalog is managed in: 지금 이거 다 쓰고
 * 생각한 건데, 공정 항목 관리 탭과 공정 레시피 관리 탭을 분리하는게 어떨까 싶음.
 * 그게 관리가 더 편할듯. Four units gave four process types a recipe, and the one
 * admin page went from eight sections to thirteen. Thirteen is what made him ask.
 *
 * A TAB IS A CATALOG ROLE AND NOT A THING OF ITS OWN. `CATALOG_ROLES` in
 * step-registry.ts already says which of the fourteen catalogs is a recipe,
 * which is a material and which is a unit, so the tabs render
 * `catalogKeysOfRole` and this file holds no list of keys at all. The
 * alternative was a key list per tab, which is two lists to keep in step with
 * CATALOG_KEYS and the way a fifteenth vocabulary comes to be on no tab.
 *
 * ONE ROUTE AND A SEARCH PARAMETER, NOT TWO ROUTES. The precedent is the one
 * two-way split this surface already has: /slots/notices renders its
 * editor at `?edit=1` on the owner's 별도 탭을 만들지 말고. Two routes would
 * need a second gate, a second `offeredOptions` read and a redirect
 * to keep /admin/catalog alive, and this needs none of the four: the bare
 * URL the bar links to and a manager's bookmark is the default tab, so the
 * deep link keeps working by construction rather than by a redirect somebody
 * has to remember to test. `currentEntry` prefix-matching never comes into it
 * either, because the pathname does not move.
 *
 * The parameter's value is the role's own name, so the URL and the code say one
 * word. Anything else, including a missing parameter, reads as the default.
 */

import type { DictKey } from "@/lib/i18n";
import type { CatalogRole } from "@/lib/beta/step-registry";

/** What the page is called and what its one sentence says, per tab. A total record, so a third role could not reach the page without a name. */
export const CATALOG_TABS: Readonly<Record<CatalogRole, { readonly label: DictKey; readonly intro: DictKey }>> = {
  material: { label: "betaCatalogAdminHeading", intro: "betaCatalogAdminIntro" },
  recipe: { label: "betaCatalogRecipeAdminHeading", intro: "betaCatalogRecipeAdminIntro" },
  /**
   * The units a figure can be written in, which the third catalog role brought
   * with it and this record's totality then demanded.
   *
   * That demand is the shape working as designed. `CATALOG_ROLES` answered a
   * third kind of catalog, and because a tab IS a role, the question "what is
   * this tab called" became a type error here rather than a vocabulary nobody
   * could reach. Nothing about the route, the parameter or the default moved.
   */
  unit: { label: "betaCatalogUnitAdminHeading", intro: "betaCatalogUnitAdminIntro" },
};

/**
 * The tabs left to right, which is the owner's order and not a derivation:
 * 공정 항목 관리 탭과 공정 레시피 관리 탭.
 *
 * It is also the order somebody fills the page in, and that is what makes the
 * materials tab the default rather than a coin toss. A recipe's stage picks a
 * material out of another catalog, so a recipe cannot be written until its
 * vocabulary exists. The bar's own label is 공정 항목 관리 already, so the one
 * link into this surface lands where the work starts.
 *
 * THE UNITS COME LAST AND NOT IN THE MIDDLE, which keeps the order's own claim
 * true. The first two are in the order the work is done, and the units are
 * outside that order entirely: nothing on either of the other tabs draws on
 * them, so a manager can publish `mTorr` before or after every recipe the lab
 * has. Last is also where the owner put it, beside 계정 관리 rather than among
 * the 공정 pair.
 */
export const CATALOG_TAB_ORDER: readonly CatalogRole[] = ["material", "recipe", "unit"];

export const CATALOG_TAB_DEFAULT: CatalogRole = "material";

const CATALOG_TAB_PARAM = "tab";

/** Which tab a request is asking for. A value this file does not know is the default rather than a 404, because a mistyped parameter is a manager who still has a catalog to manage. */
export function catalogTabOf(raw: string | readonly string[] | undefined): CatalogRole {
  const asked = Array.isArray(raw) ? raw[0] : raw;
  return CATALOG_TAB_ORDER.find((role) => role === asked) ?? CATALOG_TAB_DEFAULT;
}

/** Where a tab lives. The default tab is the bare path, so the surface keeps one canonical URL and it is the one the bar and every old bookmark already hold. */
export function catalogTabHref(role: CatalogRole): string {
  return role === CATALOG_TAB_DEFAULT
    ? "/admin/catalog"
    : `/admin/catalog?${CATALOG_TAB_PARAM}=${role}`;
}

/** Where the roster is managed, named here so the menu and the bar hold one spelling of it. */
export const ACCOUNTS_HREF = "/admin/accounts";

/** One destination in the admin menu: the word on it and where it goes. */
export interface AdminMenuEntry {
  readonly label: DictKey;
  readonly href: string;
}

/**
 * The menu left to right: the three catalog tabs and then the roster.
 *
 * 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯, and 계정 관리 is last
 * because that is where the owner has put it twice. `NAV` already states the
 * same order for the two bar entries and says in its own words that the pair is
 * not a block to be moved as one.
 *
 * DERIVED FROM THE CATALOG TABS RATHER THAN LISTED BESIDE THEM, which is what
 * keeps a fourth catalog role from arriving on the catalog page and not in the
 * menu. The accounts entry is appended because it is the one destination that is
 * not a catalog role: it is a route of its own with its own page, so it has no
 * role to be read off and `catalogTabOf` must never resolve to it.
 *
 * ITS LABEL IS THE ONE WORD THE BAR NO LONGER SAYS, which is the half of the
 * owner's rename that lands here. 여기 페이지 안에 단위 관리/계정 관리가 있어서:
 * the bar entry now reads 관리자 메뉴 because it leads to all four of these, and
 * the roster is the one of the four that is 계정 관리, so `betaAccountNavAdmin`
 * belongs on this strip rather than up there. The two no longer share a string,
 * and that is the rename rather than a drift: `NavEntry`'s rule is that a
 * destination and the link to it say one word, and this entry's destination is
 * the roster where the bar entry's destination is the menu.
 */
export const ADMIN_MENU: readonly AdminMenuEntry[] = [
  ...CATALOG_TAB_ORDER.map((role) => ({
    label: CATALOG_TABS[role].label,
    href: catalogTabHref(role),
  })),
  { label: "betaAccountNavAdmin", href: ACCOUNTS_HREF },
];

/** The strip as one reader is shown it, with the word it goes by to a screen reader. */
export interface AdminMenuStrip {
  readonly label: DictKey;
  readonly entries: readonly AdminMenuEntry[];
}

/**
 * The strip for the site admin, or for an operator who is not one.
 *
 * The operator's has no roster on it, because the page behind that link would
 * send them home, and it is not called 관리자 메뉴, because it is not theirs. It
 * goes by the bar's own word for this surface.
 */
export function adminMenuFor(isAdmin: boolean): AdminMenuStrip {
  return isAdmin
    ? { label: "betaAdminMenuLabel", entries: ADMIN_MENU }
    : { label: "betaCatalogNav", entries: ADMIN_MENU.filter((entry) => entry.href !== ACCOUNTS_HREF) };
}

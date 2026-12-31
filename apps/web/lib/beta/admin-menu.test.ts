import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AdminMenu from "@/app/(beta)/AdminMenu";
import { dictionary } from "@/lib/i18n";
import {
  ACCOUNTS_HREF,
  ADMIN_MENU,
  CATALOG_TABS,
  CATALOG_TAB_DEFAULT,
  CATALOG_TAB_ORDER,
  adminMenuFor,
  catalogTabHref,
  catalogTabOf,
} from "./admin-menu";
import { currentEntry } from "./page-frame";
import { catalogKeysOfRole, type CatalogRole } from "./step-registry";

describe("the tabs the process catalog is managed in", () => {
  it("names every tab in both languages", () => {
    for (const role of CATALOG_TAB_ORDER) {
      for (const key of [CATALOG_TABS[role].label, CATALOG_TABS[role].intro]) {
        expect(dictionary[key].ko.trim(), `${key} in Korean`).not.toBe("");
        expect(dictionary[key].en.trim(), `${key} in English`).not.toBe("");
      }
    }
  });

  /**
   * The order is the owner's and the record is exhaustive, so what is left to
   * hold is that the two agree. A role missing from the order is a tab nothing
   * draws and a catalog nobody can reach.
   *
   * The third entry arrived with the third catalog role, and 단위 관리 is last
   * rather than in the middle for the reason CATALOG_TAB_ORDER states: the first
   * two are in the order the work is done and the units sit outside that order.
   */
  it("lists every role once in the owner's order", () => {
    expect([...CATALOG_TAB_ORDER]).toEqual(["material", "recipe", "unit"]);
    expect(CATALOG_TAB_ORDER).toContain(CATALOG_TAB_DEFAULT);
  });

  it("gives each tab at least one catalog to draw", () => {
    for (const role of CATALOG_TAB_ORDER) {
      expect(catalogKeysOfRole(role).length, role).toBeGreaterThan(0);
    }
  });

  /**
   * The default tab is the bare path, which is what keeps the one URL the bar
   * links to and every manager's bookmark pointing at a page rather than at a
   * redirect.
   */
  it("keeps the surface's old URL as the default tab", () => {
    expect(catalogTabHref("material")).toBe("/admin/catalog");
    expect(catalogTabHref("recipe")).toBe("/admin/catalog?tab=recipe");
    expect(catalogTabHref("unit")).toBe("/admin/catalog?tab=unit");
  });

  /** The parameter a tab's own href writes is the one the page reads back, so the strip cannot link somewhere the page does not resolve. */
  it("resolves the parameter each tab's href carries", () => {
    for (const role of CATALOG_TAB_ORDER) {
      const asked = new URL(catalogTabHref(role), "http://localhost").searchParams.get("tab");
      expect(catalogTabOf(asked ?? undefined), role).toBe(role);
    }
  });

  it("reads a missing or unknown tab as the default rather than as nothing", () => {
    expect(catalogTabOf(undefined)).toBe(CATALOG_TAB_DEFAULT);
    expect(catalogTabOf("")).toBe(CATALOG_TAB_DEFAULT);
    expect(catalogTabOf("recipes")).toBe(CATALOG_TAB_DEFAULT);
    expect(catalogTabOf("__proto__")).toBe(CATALOG_TAB_DEFAULT);
    // Next hands a repeated parameter back as an array, and ?tab=recipe&tab=x
    // is a URL somebody can type.
    expect(catalogTabOf(["recipe", "material"])).toBe("recipe");
    expect(catalogTabOf([])).toBe(CATALOG_TAB_DEFAULT);
  });

  it("round-trips every role through its own href", () => {
    const roles: readonly CatalogRole[] = ["material", "recipe", "unit"];
    for (const role of roles) {
      expect(catalogTabOf(role)).toBe(role);
    }
  });
});

/**
 * 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯.
 *
 * The menu is the catalog's own strip widened by one entry, and the claims worth
 * holding are that it is derived rather than listed, that the roster is on it,
 * and that the roster is not a tab.
 */
describe("the admin menu", () => {
  it("names every destination in both languages", () => {
    for (const entry of ADMIN_MENU) {
      expect(dictionary[entry.label].ko.trim(), `${entry.label} in Korean`).not.toBe("");
      expect(dictionary[entry.label].en.trim(), `${entry.label} in English`).not.toBe("");
    }
  });

  /**
   * The catalog tabs in their own order and then the roster, which is where the
   * owner has put 계정 관리 twice. A duplicate href would be two links the reader
   * cannot tell apart and would make `aria-current` mark both.
   */
  it("holds the catalog tabs in order and the roster last, each once", () => {
    expect(ADMIN_MENU.map((entry) => entry.href)).toEqual([
      "/admin/catalog",
      "/admin/catalog?tab=recipe",
      "/admin/catalog?tab=unit",
      ACCOUNTS_HREF,
    ]);
    expect(new Set(ADMIN_MENU.map((entry) => entry.href)).size).toBe(ADMIN_MENU.length);
  });

  /**
   * Derived and not listed, which is what keeps a fourth catalog role from
   * landing on the catalog page and not in the menu. Asserted as a relation
   * rather than as a copy of the list above, so a role added to the order fails
   * nothing here.
   */
  it("carries one entry per catalog tab plus exactly one that is not a tab", () => {
    expect(ADMIN_MENU.length).toBe(CATALOG_TAB_ORDER.length + 1);
    for (const role of CATALOG_TAB_ORDER) {
      expect(
        ADMIN_MENU.some(
          (entry) => entry.href === catalogTabHref(role) && entry.label === CATALOG_TABS[role].label,
        ),
        role,
      ).toBe(true);
    }
  });

  /**
   * The roster is a route of its own and must never resolve to a tab, which is
   * what would happen if somebody tried to give it a catalog role: the catalog
   * page would then render a tab with no catalog to draw.
   */
  it("keeps the roster off the catalog's own parameter", () => {
    expect(ACCOUNTS_HREF).not.toContain("?");
    expect(catalogTabOf("accounts")).toBe(CATALOG_TAB_DEFAULT);
  });

  /**
   * Both bar entries are still there, which is what makes this a widening rather
   * than a move: `currentEntry` marks the bar by longest matching href, and a
   * route dropped from NAV is a page the bar says the reader is not on.
   */
  it("leaves every menu destination reachable from the bar it was reachable from", () => {
    for (const href of [catalogTabHref(CATALOG_TAB_DEFAULT), ACCOUNTS_HREF]) {
      expect(currentEntry(href)?.href, href).toBe(href);
    }
  });
});

/**
 * 계정 관리는 관리자 메뉴에서만. The operators have the catalog's three and no
 * link to a page that would send them home, and the strip does not tell them
 * they are standing in the admin's menu.
 */
describe("the strip each reader is shown", () => {
  const drawn = (isAdmin: boolean) => {
    const html = renderToStaticMarkup(AdminMenu({ current: catalogTabHref("recipe"), isAdmin, lang: "ko" }));
    const nav = new JSDOM(html).window.document.querySelector("nav")!;
    const links = [...nav.querySelectorAll("a")];
    return {
      name: nav.getAttribute("aria-label"),
      words: links.map((link) => link.textContent),
      names: links.map((link) => link.getAttribute("aria-label")),
      current: links.filter((link) => link.getAttribute("aria-current") === "page").map((link) => link.textContent),
    };
  };

  it("leaves the admin's strip as it was", () => {
    expect(adminMenuFor(true).entries).toEqual(ADMIN_MENU);
    expect(drawn(true)).toEqual({
      name: "관리자 메뉴",
      words: ["공정 항목 관리", "공정 레시피 관리", "단위 관리", "계정 관리"],
      names: [
        "관리자 메뉴 · 공정 항목 관리",
        "관리자 메뉴 · 공정 레시피 관리",
        "관리자 메뉴 · 단위 관리",
        "관리자 메뉴 · 계정 관리",
      ],
      current: ["공정 레시피 관리"],
    });
  });

  it("gives an operator the three catalog tabs and never says 관리자 메뉴 or 계정 관리", () => {
    const strip = drawn(false);
    expect(strip.words).toEqual(["공정 항목 관리", "공정 레시피 관리", "단위 관리"]);
    expect(strip.current).toEqual(["공정 레시피 관리"]);
    for (const said of [strip.name, ...strip.names]) {
      expect(said).not.toContain("관리자 메뉴");
      expect(said).not.toContain("계정 관리");
    }
    expect(new Set(strip.names).size).toBe(3);
  });
});

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import { MEASURES, NAV, currentEntry, frameClass, visibleNav } from "./page-frame";

const STYLESHEET = readFileSync(
  path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
  "utf8",
);

const defines = (name: string) => new RegExp(`\\.${name}[\\s,:.{]`).test(STYLESHEET);

describe("how wide a page's content is", () => {
  it("gives the two tile measures two different widths, and the window none", () => {
    expect(frameClass("prose")).not.toBe(frameClass("tool"));
    expect(frameClass("full")).toBe("");
  });

  /**
   * The length is asserted beside the sweep so a measure cannot go blind by
   * contributing nothing: a fourth one added with no class would otherwise be
   * skipped here and read as another window.
   */
  it("names only classes the stylesheet actually defines", () => {
    const named = MEASURES.map(frameClass).filter((name) => name !== "");
    expect(named).toHaveLength(2);
    for (const name of named) expect(defines(name), name).toBe(true);
  });

  /**
   * D147 AND D213, AS A SWEEP RATHER THAN AS A SENTENCE. Both rows were written
   * off a hand count of which pages name a measure, and both went stale between
   * the count and the fix: D147 named `/about`, which was deleted, and the
   * page that was really missing a declaration was the flow editor the whole
   * time. A grep somebody has to remember to run is what let that happen twice.
   */
  it("has every page on the surface name its own measure", () => {
    const pages = readdirSync(path.resolve(import.meta.dirname, "../../app/(beta)"), {
      recursive: true,
      encoding: "utf8",
    }).filter((entry) => entry.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) {
      const source = readFileSync(path.resolve(import.meta.dirname, "../../app/(beta)", page), "utf8");
      expect(source.includes("frameClass("), page).toBe(true);
    }
  });

  it("resolves each class to a different width token", () => {
    const widthOf = (name: string) =>
      STYLESHEET.match(new RegExp(`\\.${name}\\s*\\{[^}]*--layout-measure:\\s*([^;]+);`))?.[1].trim();
    expect(widthOf("page-prose")).toBe("var(--layout-text-max)");
    expect(widthOf("page-tool")).toBe("var(--layout-tool-max)");
  });
});

describe("the bar's destinations", () => {
  it("names a dictionary key for every entry, in both languages", () => {
    for (const entry of NAV) {
      expect(dictionary[entry.label], entry.href).toBeDefined();
      expect(dictionary[entry.label].ko.length, entry.href).toBeGreaterThan(0);
      expect(dictionary[entry.label].en.length, entry.href).toBeGreaterThan(0);
    }
  });

  /**
   * The order is the owner's and nothing derives it, so nothing but this can
   * catch a reshuffle. Spelled out rather than compared against a sort, because
   * the admin entries are not a block: 계정 관리 is last of them and not first.
   *
   * There is no /admin/notices. 의뢰 시 유의사항 is edited at the page that
   * shows it. There is no /admin/presets either, which 0029 withdrew, so
   * the bar has two admin entries.
   */
  it("keeps the destinations in the order the owner gave them", () => {
    expect(NAV.map((entry) => entry.href)).toEqual([
      "/steps",
      "/equipment",
      "/slots",
      "/layouts",
      "/chips",
      "/admin/catalog",
      "/admin/accounts",
    ]);
  });

  /**
   * 기존 "계정 관리" 탭 -> "관리자 메뉴" 탭으로 바꾸기. The bar entry and the
   * strip it opens hold one string, which is `NavEntry`'s own rule, and the
   * roster's h1 holds a different one, which is the split `betaCatalogNav` and
   * `betaCatalogAdminHeading` already make: the bar's label names the whole
   * surface and the heading names the half you are standing on.
   *
   * Asserted through the keys rather than through the words, because the claim
   * is about which string names what. The words are held in both languages by
   * the sweep above.
   */
  it("names the admin entry after the menu it opens and not after the roster inside it", () => {
    const entry = NAV.find((candidate) => candidate.href === "/admin/accounts");
    expect(entry?.label).toBe("betaAdminMenuLabel");
    expect(entry?.label).not.toBe("betaAdminHeading");
    expect(dictionary.betaAdminMenuLabel.ko).not.toBe(dictionary.betaAdminHeading.ko);
    expect(dictionary.betaAdminMenuLabel.en).not.toBe(dictionary.betaAdminHeading.en);
  });

  /**
   * 아니 레시피 단위 보관하고 약품 레지스트 공정항목 관리도 운영 권한자가 쓸수있게
   * 해줘, and before it 계정 관리는 관리자 메뉴에서만. An admin edits the catalog
   * whether or not they hold the grant, which is session.ts's answer and arrives
   * here as `editsCatalog`.
   */
  it("shows a designer five destinations, an operator the catalog too, and the admin all seven", () => {
    const hrefs = (reader: Parameters<typeof visibleNav>[0]) => visibleNav(reader).map((entry) => entry.href);
    const designer = ["/steps", "/equipment", "/slots", "/layouts", "/chips"];
    expect(hrefs({ isAdmin: false, editsCatalog: false })).toEqual(designer);
    expect(hrefs({ isAdmin: false, editsCatalog: true })).toEqual([...designer, "/admin/catalog"]);
    expect(visibleNav({ isAdmin: true, editsCatalog: true })).toEqual(NAV);
  });

  it("keeps the flow menu active in JobMaker only on its route segment", () => {
    expect(currentEntry("/loadings")?.href).toBe("/chips");
    expect(currentEntry("/loadings/1")?.href).toBe("/chips");
    expect(currentEntry("/loadings-other")).toBeNull();
  });

  it("marks the entry a reader is on", () => {
    for (const entry of NAV) expect(currentEntry(entry.href), entry.href).toBe(entry);
  });

  it("marks the section a record inside it belongs to, which equality alone cannot", () => {
    expect(currentEntry("/chips/4")?.href).toBe("/chips");
    expect(currentEntry("/admin/catalog")?.href).toBe("/admin/catalog");
  });

  /**
   * The two pages under 공정 슬롯 that have no entry of their own, because each
   * is reached from one link on the month. Both of their headers claim the pill
   * still lights, and this is that claim rather than a sentence about it: an
   * entry added at either URL would make the link lead away from the section the
   * reader came from.
   */
  it("keeps the 공정 슬롯 pill lit on the pages reached from the month", () => {
    expect(currentEntry("/slots/notices")?.href).toBe("/slots");
    expect(currentEntry("/slots/timetables")?.href).toBe("/slots");
  });

  it("marks nothing on a page outside the sections, rather than guessing", () => {
    expect(currentEntry("/")).toBeNull();
    expect(currentEntry("/account")).toBeNull();
    expect(currentEntry("/chipsomething")).toBeNull();
  });
});

it("keeps room below the first tile while shortening the gap under navigation", () => {
  expect(STYLESHEET).toMatch(/main > :first-child\s*\{\s*padding-block: var\(--space-xl\) var\(--space-xxl\)/);
  expect(STYLESHEET).toMatch(/main > :first-child\s*\{\s*padding-block: var\(--space-lg\) var\(--space-xxl\)/);
});

it("centers pages without navigation and lets short viewports scroll", () => {
  const app = path.resolve(import.meta.dirname, "../../app");
  for (const page of ["(public)/login/page.tsx", "not-found.tsx"]) {
    expect(readFileSync(path.join(app, page), "utf8")).toContain('<main className="public-entry">');
  }
  expect(readFileSync(path.join(app, "(beta)/layout.tsx"), "utf8")).not.toContain("public-entry");
  const entry = STYLESHEET.match(/\.beta-root \.public-entry\s*\{([^}]+)\}/)?.[1];
  expect(entry).toContain("min-block-size: 100dvh");
  expect(entry).toContain("align-content: center");
  expect(STYLESHEET).toMatch(/\.public-entry > \.product-tile-light\s*\{\s*justify-items: center/);
});

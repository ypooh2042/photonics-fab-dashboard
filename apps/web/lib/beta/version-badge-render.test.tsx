import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import VersionBadge from "@/app/(beta)/VersionBadge";
import ChangelogHistory, { daysOf } from "@/app/(beta)/changelog/ChangelogHistory";
import type { Release } from "./changelog";

/**
 * The owner, 2026-12-21: 그 아이콘 누르면 업데이트 로그 볼 수 있게 하고, and
 * then 팝업이 아니라 업데이트 로그 페이지로 넘어가게 해서 그동안의 업뎃 사항 다
 * 확인할 수 있게 해줘.
 */

/** The separator between facts is a no-break space and a dot, so a line reads as a whole here. */
function textOf(node: Element): string {
  return (node.textContent ?? "").replace(/ /g, " ");
}

function documentOf(element: ReactElement, lang: "ko" | "en" = "ko"): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang={lang}>{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const RELEASES: readonly Release[] = [
  {
    version: "1.1",
    date: "2027-02-01",
    lines: [
      { kind: "fixed", ko: "슬롯 시간 고침", en: "Slot time fixed", date: "2027-02-03" },
      { kind: "added", ko: "장비 예약", en: "Equipment booking", date: "2027-02-03" },
      { kind: "changed", ko: "목록 정렬", en: "List order" },
    ],
  },
  { version: "1.0", date: "2027-01-10", lines: [{ kind: "changed", ko: "메인으로 이관", en: "Moved to main" }] },
];

describe("the version badge", () => {
  it("is a link to the update log page, showing the version as v-major.minor", () => {
    const doc = documentOf(<VersionBadge />);
    const link = doc.querySelector("a.global-nav-version");
    expect(link?.getAttribute("href")).toBe("/changelog");
    expect(link?.textContent).toMatch(/^v\d+\.\d+$/);
    expect(link?.getAttribute("aria-label")).toContain("업데이트 로그");
    expect(link?.getAttribute("aria-label")).toContain(link?.textContent ?? "?");
  });

  it("opens no dialog of its own", () => {
    const doc = documentOf(<VersionBadge />);
    expect(doc.querySelector("dialog, button.global-nav-version")).toBeNull();
  });

  it("draws no unseen dot before the browser has said what was read", () => {
    const doc = documentOf(<VersionBadge />);
    expect(doc.querySelector(".global-nav-version-dot")).toBeNull();
  });
});

describe("the update log page", () => {
  it("puts the newest version first, each with the day it began", () => {
    const doc = documentOf(<ChangelogHistory releases={RELEASES} lang="ko" />);
    expect([...doc.querySelectorAll("h2")].map(textOf)).toEqual(["v1.1 · 2027-02-01", "v1.0 · 2027-01-10"]);
  });

  it("heads each version's lines by the day they shipped, newest day first", () => {
    const doc = documentOf(<ChangelogHistory releases={RELEASES} lang="ko" />);
    const first = doc.querySelector("section");
    expect([...(first?.querySelectorAll("h3") ?? [])].map(textOf)).toEqual(["2027-02-03", "2027-02-01"]);
  });

  it("labels every line with its kind, new before fixed within a day", () => {
    const doc = documentOf(<ChangelogHistory releases={RELEASES} lang="ko" />);
    const day = doc.querySelector(".changelog-day");
    const items = [...(day?.querySelectorAll("li") ?? [])].map((li) =>
      [...li.querySelectorAll("span")].map((span) => span.textContent),
    );
    expect(items).toEqual([
      ["새 기능", "장비 예약"],
      ["고침", "슬롯 시간 고침"],
    ]);
  });

  it("reads in English when the site does", () => {
    const doc = documentOf(<ChangelogHistory releases={RELEASES} lang="en" />, "en");
    const items = [...doc.querySelectorAll("li")].map(textOf);
    expect(items).toContain("NewEquipment booking");
    expect(items).toContain("ChangedMoved to main");
  });

  it("files an undated line under its version's own day", () => {
    const [newest] = RELEASES;
    if (newest === undefined) throw new Error("no release");
    expect(daysOf(newest).map((day) => [day.day, day.lines.length])).toEqual([
      ["2027-02-03", 2],
      ["2027-02-01", 1],
    ]);
  });
});

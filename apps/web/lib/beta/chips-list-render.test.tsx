import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import BetaChipsPage from "@/app/(beta)/chips/page";
import { NO_SLOT } from "./step-commission";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: () => "ko" }));
vi.mock("./session", () => ({ requireActive: () => ({}) }));
vi.mock("./equipment", () => ({ listEquipmentByGroup: () => [] }));
vi.mock("./step-catalog", () => ({ offeredOptions: () => ({ substrate: [] }) }));
vi.mock("./layouts", () => ({ listLayouts: () => [] }));
vi.mock("./ebeam-jobs", () => ({ EXPOSURE_STEP: "ebeam_litho", savedLoadingsForSteps: () => new Map() }));
vi.mock("./flow-readout", () => ({ flowReadouts: () => new Map() }));
vi.mock("./flows", () => ({
  listChips: () => [1, 2].map((id) => ({
    id, name: "Test", tags: [], layout: null, createdAt: "2020-01-01 00:00:00",
    completedAt: id === 1 ? null : "2020-01-02 00:00:00",
    steps: [{ id, position: 1, stepType: "cleaning", done: true, standing: { runBy: "designer", slot: NO_SLOT } }],
  })),
  ownFlowSteps: () => new Map(),
  namedMaterials: () => [],
  listChipTags: () => [],
}));

it("qualifies the count only while final closure is on hold", async () => {
  const facts = Array.from((await listing()).querySelectorAll(".record-facts"), (p) =>
    p.textContent?.replaceAll("\u00a0", " "),
  );
  expect(facts).toEqual(expect.arrayContaining([
    expect.stringContaining("1/1 스텝 완료"), expect.stringContaining("1/1 완료"),
  ]));
});

async function listing() {
  const page = await BetaChipsPage();
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{page}</LanguageProvider>);
  return new JSDOM(html).window.document;
}

it("gives duplicate flow names distinct links to the same editors as their pens", async () => {
  const rows = (await listing()).querySelectorAll(".record");
  expect(rows).toHaveLength(2);
  const names = Array.from(rows, (row) => {
    const link = row.querySelector(".record-name a.text-link");
    const pen = row.querySelector(".record-controls a.icon-btn");
    expect(link?.textContent).toBe("Test");
    expect(link?.getAttribute("href")).toBe(pen?.getAttribute("href"));
    expect(pen?.getAttribute("aria-label")).toBe(link?.getAttribute("aria-label") + " · 공정 편집");
    return link?.getAttribute("aria-label");
  });
  expect(new Set(names).size).toBe(2);
});

it("pairs each title with just its facts so the taller progress spine cannot center it", async () => {
  const rows = (await listing()).querySelectorAll(".record");
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    const heading = row.querySelector(":scope > .flow-heading");
    expect(heading?.children).toHaveLength(2);
    expect(heading?.firstElementChild?.matches(".record-name")).toBe(true);
    expect(heading?.lastElementChild?.matches(".record-facts")).toBe(true);
  }
});

it("keeps the progress group before the pen in reading order", async () => {
  const row = (await listing()).querySelector(".record")!;
  const spine = row.querySelector(".step-spine")!;
  const pen = row.querySelector(".record-controls a.icon-btn")!;
  expect(spine.compareDocumentPosition(pen)).toBe(4);
});

it("reveals both delete answers without taking focus from the can", async () => {
  const view = new JSDOM("<!doctype html><body><div id=root></div></body>", { pretendToBeVisual: true }).window;
  const reveal = vi.fn();
  view.HTMLElement.prototype.scrollIntoView = reveal;
  vi.stubGlobal("window", view);
  vi.stubGlobal("self", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("requestAnimationFrame", view.requestAnimationFrame.bind(view));
  vi.stubGlobal("cancelAnimationFrame", view.cancelAnimationFrame.bind(view));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(view.document.getElementById("root")!);
  try {
    const page = await BetaChipsPage();
    await act(async () => root.render(<LanguageProvider initialLang="ko">{page}</LanguageProvider>));
    const can = view.document.querySelector<HTMLButtonElement>('button[aria-label$="칩 삭제"]')!;
    can.focus();
    await act(async () => can.click());
    expect(reveal.mock.contexts).toContain(view.document.querySelector(".record-confirm"));
    expect(view.document.activeElement).toBe(can);
    await act(async () => {
      can.dispatchEvent(new view.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(view.document.querySelector(".record-confirm")).toBeNull();
    expect(view.document.activeElement).toBe(can);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

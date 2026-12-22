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

it("keeps the progress group before the pen in reading order", async () => {
  const row = (await listing()).querySelector(".record")!;
  const spine = row.querySelector(".step-spine")!;
  const pen = row.querySelector(".record-controls a.icon-btn")!;
  expect(spine.compareDocumentPosition(pen)).toBe(4);
});

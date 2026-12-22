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

async function listing() {
  const page = await BetaChipsPage();
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{page}</LanguageProvider>);
  return new JSDOM(html).window.document;
}

it("keeps the progress group before the pen in reading order", async () => {
  const row = (await listing()).querySelector(".record")!;
  const spine = row.querySelector(".step-spine")!;
  const pen = row.querySelector(".record-controls a.icon-btn")!;
  expect(spine.compareDocumentPosition(pen)).toBe(4);
});

import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import EquipmentEtchMeasured from "@/app/(beta)/equipment/[id]/EquipmentEtchMeasured";
import { LanguageProvider } from "@/components/LanguageContext";
import type { Lang } from "@/lib/i18n";
import { listedChoice, typedChoice } from "./choice";
import { etchFitGroupsOf } from "./etch-fit";
import { deriveEtch, type EtchedFilm } from "./etch-measurement";
import type { MeasuredEtchRecord } from "./etch-records";
import { NBSP } from "./fact-run";
import type { CatalogOption, CatalogOptionId } from "./step-registry";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

/** The etcher's 식각 실측 section, rendered. Every figure is invented. */

const RECIPE = listedChoice(41);
const ZEP = listedChoice(7);
const STACK = listedChoice(31);
const FILM: EtchedFilm = { kind: "substrateTop", substrate: STACK, material: "Si3N4" };

function option(id: number, label: string, details: Record<string, unknown> = {}): CatalogOption {
  return { id: id as CatalogOptionId, label, labelEn: null, details } as unknown as CatalogOption;
}

const OPTIONS = new Map<CatalogOptionId, CatalogOption>([
  [41 as CatalogOptionId, option(41, "Fluorine etch", { etchRateNmPerMin: 70, selectivities: [{ resist: ZEP, ratio: 0.7 }] })],
  [7 as CatalogOptionId, option(7, "ZEP")],
  [31 as CatalogOptionId, option(31, "Nitride 300", { topMaterial: "Si3N4", topThicknessNm: 300 })],
]);

interface Spec {
  readonly stepId: number;
  readonly durationS: number;
  readonly after: number;
  readonly before?: number;
  readonly filmNm?: number;
  readonly film?: EtchedFilm | null;
  readonly choice?: boolean;
}

function record(spec: Spec): MeasuredEtchRecord {
  const readings = {
    durationS: spec.durationS,
    beforeStripNm: spec.before ?? null,
    afterStripNm: spec.after,
    maskStart: { nm: 300, from: "measured" as const },
    filmThickness: spec.filmNm === undefined ? null : { nm: spec.filmNm, from: "substrate" as const },
  };
  return {
    stepId: spec.stepId,
    chipName: `run ${spec.stepId}`,
    day: "2026-03-04",
    note: null,
    equipmentId: 2,
    fitChoice: spec.choice ?? null,
    measurement: {
      position: 3,
      context: {
        chipSizeMm: { width: 10, height: 12 },
        substrate: STACK,
        recipe: RECIPE,
        etchedFilm: spec.film === undefined ? FILM : spec.film,
        mask: { kind: "resist", material: ZEP },
      },
      readings,
      derivation: deriveEtch(readings),
    },
  };
}

function render(records: readonly MeasuredEtchRecord[], lang: Lang = "ko", editable = false): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang={lang}>
      <EquipmentEtchMeasured groups={etchFitGroupsOf(records)} options={OPTIONS} editable={editable} lang={lang} />
    </LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function textOf(node: Element | null | undefined): string {
  return node?.textContent?.replaceAll(NBSP, " ") ?? "";
}

describe("an etcher's 식각 실측 section", () => {
  it("is absent when nothing was measured on the machine", () => {
    expect(render([]).querySelector("h2")).toBeNull();
  });

  it("heads each group with its recipe and film, the fit with n and the recipe's own value beside it", () => {
    // 2 min each; 300 - (390 - 150) = 60 and 300 - (380 - 160) = 80 consumed.
    const document = render([
      record({ stepId: 1, durationS: 120, after: 150, before: 390 }),
      record({ stepId: 2, durationS: 120, after: 160, before: 380 }),
    ]);
    expect(textOf(document.querySelector("h2"))).toBe("식각 실측");
    expect(textOf(document.querySelector("h3"))).toBe("Fluorine etch · Nitride 300 최상층 (Si3N4)");
    const sums = [...document.querySelectorAll(".equipment-etch-fit")].map(textOf);
    // (150·2 + 160·2) / 8 = 77.5; (150 + 160) / (60 + 80) = 2.21.
    expect(sums).toEqual(["피팅 77.5 nm/min (n=2) · 레시피 값 70", "선택비 (ZEP) 피팅 2.21 (n=2) · 레시피 값 0.7"]);
  });

  it("reports the dead time when the records span two times", () => {
    // t = 1, 2, 3 min; A = 50, 150, 250: 100 nm/min after 30 s.
    const document = render([
      record({ stepId: 1, durationS: 60, after: 50 }),
      record({ stepId: 2, durationS: 120, after: 150 }),
      record({ stepId: 3, durationS: 180, after: 250 }),
    ]);
    expect(textOf(document.querySelector(".equipment-etch-fit"))).toBe("피팅 100 nm/min, 지연 30 s (n=3) · 레시피 값 70");
  });

  it("lists every record with its conditions and figures, a full etch with ≥ and its mark, and a record with no rate", () => {
    const document = render([
      record({ stepId: 1, durationS: 120, after: 150, before: 390 }),
      record({ stepId: 2, durationS: 120, after: 320, before: 500, filmNm: 300 }),
      record({ stepId: 3, durationS: 120, after: 150, before: 100 }),
    ]);
    const head = [...document.querySelectorAll("thead th")].map(textOf);
    expect(head).toEqual([
      "날짜",
      "공정 플로우",
      "칩 크기 (mm)",
      "기판",
      "마스크",
      "식각 막",
      "시간 (s)",
      "strip 전 (nm)",
      "strip 후 (nm)",
      "식각률 (nm/min)",
      "마스크 식각률 (nm/min)",
      "선택비",
      "비고",
    ]);
    const rows = [...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map(textOf));
    expect(rows).toEqual([
      ["2026-03-04", "run 1", "10 × 12", "Nitride 300", "ZEP", "Nitride 300 최상층 (Si3N4)", "120", "390", "150", "75", "30", "2.5", ""],
      // 300 nm film in 2 min; 300 - (500 - 320) = 120 consumed.
      ["2026-03-04", "run 2", "10 × 12", "Nitride 300", "ZEP", "Nitride 300 최상층 (Si3N4)", "120", "500", "320", "≥ 150", "60", "≥ 2.5", "full etch"],
      ["2026-03-04", "run 3", "10 × 12", "Nitride 300", "ZEP", "Nitride 300 최상층 (Si3N4)", "120", "100", "150", "", "", "", "계산 불가"],
    ]);
    expect(document.querySelector("table")?.parentElement?.className).toContain("step-desc-scroll");
  });

  it("keeps a record of unknown film in a group of its own, and says when nothing could be fitted", () => {
    const document = render([
      record({ stepId: 1, durationS: 120, after: 150 }),
      record({ stepId: 2, durationS: 120, after: 320, filmNm: 300, film: null }),
      record({ stepId: 3, durationS: 120, after: 100, film: { kind: "substrateTop", substrate: typedChoice("glass B"), material: null } }),
    ]);
    expect([...document.querySelectorAll("h3")].map(textOf)).toEqual([
      "Fluorine etch · Nitride 300 최상층 (Si3N4)",
      "Fluorine etch · 막 모름",
      "Fluorine etch · glass B 최상층",
    ]);
    expect(textOf(document.querySelectorAll(".equipment-etch-group")[1].querySelector(".equipment-etch-fit"))).toBe(
      "피팅 · 피팅할 기록 없음 · 레시피 값 70",
    );
  });

  it("draws each group as a graph between the fit and the table, with no line where nothing was fitted", () => {
    const document = render([
      record({ stepId: 1, durationS: 60, after: 50 }),
      record({ stepId: 2, durationS: 120, after: 150 }),
      record({ stepId: 3, durationS: 120, after: 320, filmNm: 300, film: null }),
    ]);
    const [fitted, unfitted] = document.querySelectorAll(".equipment-etch-group");
    const graph = fitted.querySelector('svg[role="img"]')!;
    expect(textOf(graph)).toContain("식각 시간 (s)");
    expect(textOf(graph)).toContain("깊이 (nm)");
    expect([...graph.querySelectorAll(".etch-fit-label > tspan")].map(textOf)).toEqual(["100 nm/min", "지연 30 s"]);
    expect(graph.getAttribute("aria-label")?.replaceAll(NBSP, " ")).toBe(
      "식각 시간에 따른 깊이 · 피팅 100 nm/min, 지연 30 s (n=2)",
    );
    expect(fitted.querySelector(".equipment-etch-fit")!.compareDocumentPosition(graph) & 4).toBe(4);
    expect(graph.compareDocumentPosition(fitted.querySelector("table")!) & 4).toBe(4);
    expect(fitted.querySelectorAll('.etch-fit-graph input[name="targetDepthNm"]')).toHaveLength(1);
    expect(unfitted.querySelectorAll("input")).toHaveLength(0);
    const bare = unfitted.querySelector('svg[role="img"]')!;
    expect(textOf(bare)).toContain("깊이 (nm)");
    expect(textOf(bare)).not.toContain("nm/min");
    expect(bare.getAttribute("aria-label")?.replaceAll(NBSP, " ")).toBe(
      "식각 시간에 따른 깊이 · 피팅 · 피팅할 기록 없음 · 피팅에서 뺀 기록 1",
    );
  });

  it("offers a press on every point to an equipment editor and to nobody else", () => {
    const records = [
      record({ stepId: 1, durationS: 60, after: 50 }),
      record({ stepId: 2, durationS: 120, after: 320, filmNm: 300 }),
    ];
    const reader = render(records);
    expect(reader.querySelectorAll("button")).toHaveLength(0);
    expect(textOf(reader.body)).not.toContain("점을 누르면");

    const editor = render(records, "ko", true);
    expect([...editor.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")?.replaceAll(NBSP, " "))).toEqual([
      "run 1 · 2026-03-04 · 60 s · 50 nm · 피팅에 쓴 기록",
      "run 2 · 2026-03-04 · 120 s · 320 nm · 피팅에서 뺀 기록",
    ]);
    expect(textOf(editor.body)).toContain("점을 누르면 그 기록을 피팅에 넣거나 뺄 수 있습니다.");
  });

  it("says in 비고 what a person decided, beside the automatic reason", () => {
    const document = render([
      record({ stepId: 1, durationS: 120, after: 150, choice: false }),
      record({ stepId: 2, durationS: 120, after: 320, filmNm: 300, choice: true }),
      record({ stepId: 3, durationS: 120, after: 150, choice: true }),
      record({ stepId: 4, durationS: 120, after: 320, filmNm: 300 }),
    ]);
    expect([...document.querySelectorAll("tbody tr")].map((row) => textOf(row.lastElementChild))).toEqual([
      "피팅 제외",
      "full etch · 피팅 포함",
      "",
      "full etch",
    ]);
  });

  it("names a point by its flow, day, time and depth", () => {
    const document = render([record({ stepId: 1, durationS: 120, after: 150 })]);
    const names = new Set([...document.querySelectorAll('svg[role="img"] title')].map(textOf));
    expect([...names]).toEqual(["run 1 · 2026-03-04 · 120 s · 150 nm"]);
  });

  it("explains the hollow points only when there are some, and counts them in the graph's own name", () => {
    const inFit = record({ stepId: 1, durationS: 120, after: 150 });
    expect(textOf(render([inFit]).body)).not.toContain("피팅에서 뺀 기록");

    const records = [inFit, record({ stepId: 2, durationS: 150, after: 320, filmNm: 300 })];
    const document = render(records);
    expect(textOf(document.querySelector(".etch-fit-legend"))).toBe("피팅에 쓴 기록피팅에서 뺀 기록");
    expect(document.querySelector('svg[role="img"]')?.getAttribute("aria-label")?.replaceAll(NBSP, " ")).toBe(
      "식각 시간에 따른 깊이 · 피팅 75 nm/min (n=1) · 피팅에서 뺀 기록 1",
    );
    const english = render(records, "en");
    expect(textOf(english.querySelector(".etch-fit-legend"))).toBe("In the fitLeft out of the fit");
    expect(textOf(english.querySelector('svg[role="img"]'))).toContain("Etch time (s)");
  });
});

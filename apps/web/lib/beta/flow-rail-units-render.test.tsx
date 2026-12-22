import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowEditor, { type StepView } from "@/app/(beta)/chips/[id]/FlowEditor";
import type { StepType } from "./step-registry";

/**
 * A rail row is one line that ends in an ellipsis, so what it cuts has to be
 * readable some other way: pointing at the line says all of it.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function step(stepType: StepType, plannedParams: Record<string, unknown>): StepView {
  return {
    id: 1,
    position: 1,
    commissionId: null,
    stepType,
    plannedParams,
    actualParams: null,
    done: false,
    materials: {},
    createdAt: "2026-01-05 01:00:00",
    nestedMaterials: {},
    equipment: null,
    measuringEquipment: null,
    requestFile: null,
    note: null,
    booking: null,
    rehearsals: null,
  };
}

function railLine(row: StepView): Element {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">
      <FlowEditor
        measureClass=""
        chip={{
          id: 1,
          name: "chip",
          layout: { kind: "none" },
          ebeamMode: "self_run",
          fixedChipSizeMm: null,
          closed: false,
          substrate: null,
          tags: [],
          tagsOffered: [],
          flowFinished: false,
          completionReview: { owed: [], fills: [], instruments: [] },
        }}
        steps={[row]}
        commissions={[]}
        offered={{}}
        namedDetails={[]}
        slots={[]}
        layouts={[]}
        layoutLayers={[]}
        layoutPatternFileId={null}
        machines={{}}
        etchFits={[]}
        openStepId={null}
      />
    </LanguageProvider>,
  );
  const line = new JSDOM(`<!doctype html><body>${html}</body>`).window.document.querySelector(".step-line");
  if (line === null) throw new Error("the rail drew no row");
  return line;
}

describe("a flow rail row's values", () => {
  it("carry their units, and are said whole when the line is pointed at", () => {
    const line = railLine(step("chip_prep", { chipWidthMm: 22, chipHeightMm: 20, substrateThicknessUm: 525 }));
    const said = "22 mm · 20 mm · 525 µm";
    expect(line.textContent?.replaceAll("\u00a0", " ")).toContain(said);
    expect(line.getAttribute("title")?.replaceAll("\u00a0", " ")).toBe(said);
  });

  it("put no empty tooltip on a step that holds none", () => {
    expect(railLine(step("chip_prep", {})).hasAttribute("title")).toBe(false);
  });

  /**
   * 값 없음 is what an empty row says aloud. It is true of a coat nobody has
   * opened, whose 아니오 is the form's default, and false of one that records it.
   */
  it("name a recorded yes or no only on a step that holds nothing else", () => {
    const text = (row: StepView) => railLine(row).textContent?.replaceAll("\u00a0", " ");
    const no = { dehydrationBake: "no", rfAshing: "no" };
    expect(text(step("resist_coating", {}))).toContain("값 없음");
    expect(text(step("resist_coating", no))).toContain(
      "Dehydration 베이크 여부 아니오 · RF ashing 여부 아니오",
    );
    expect(text(step("resist_coating", no))).not.toContain("값 없음");
    expect(text(step("resist_coating", { ...no, stages: [{ rpm: 4000 }] }))).toMatch(/· \? 4000 rpm$/);
  });
});

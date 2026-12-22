import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowEditor, { type StepView } from "@/app/(beta)/chips/[id]/FlowEditor";
import type { Lang } from "@/lib/i18n";
import type { StepType } from "@/lib/beta/step-registry";

/** The flow rail's badge counting the boxes a step still asks for, read off rendered markup. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function step(id: number, position: number, stepType: StepType): StepView {
  return {
    id,
    position,
    commissionId: null,
    stepType,
    plannedParams: {},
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

function railBadges(lang: Lang): string[] {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang={lang}>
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
        // A fresh custom step owes its name alone and a fresh deposition owes
        // its thickness and its film.
        steps={[step(1, 1, "custom"), step(2, 2, "cvd")]}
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
  const document = new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
  return [...document.querySelectorAll(".step-row .fact-warn")].map((node) => node.textContent ?? "");
}

describe("the flow rail's owed-box count", () => {
  it("reads 1 box missing and 2 boxes missing in English", () => {
    expect(railBadges("en")).toEqual(["1 box missing", "2 boxes missing"]);
  });

  it("reads as it always did in Korean", () => {
    expect(railBadges("ko")).toEqual(["1 칸 미입력", "2 칸 미입력"]);
  });
});

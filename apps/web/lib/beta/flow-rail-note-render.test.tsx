import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowEditor, { type StepView } from "@/app/(beta)/chips/[id]/FlowEditor";

/**
 * The flow rail names each step and what it holds, and never its note.
 *
 * `그 메모가 왼쪽 공정 스텝에 태그처럼 텍스트가 붙던데 이 기능 없애줘. 너무
 * 지저분해진다.` The note stays on the step itself, as 이 스텝 메모 in the detail
 * pane; the rail row is a line scanned down a column of names.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

const NOTE = "a note the designer wrote about this etch";

function etchStep(): StepView {
  return {
    id: 1,
    position: 1,
    commissionId: null,
    stepType: "etch",
    plannedParams: {},
    actualParams: null,
    done: false,
    materials: {},
    createdAt: "2026-01-05 01:00:00",
    nestedMaterials: {},
    equipment: null,
    measuringEquipment: null,
    requestFile: null,
    note: NOTE,
    booking: null,
    rehearsals: null,
  };
}

function railRowText(): string {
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
        steps={[etchStep()]}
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
  const rows = [...document.querySelectorAll(".step-row")];
  expect(rows).toHaveLength(1);
  return rows[0].textContent ?? "";
}

describe("the flow rail row", () => {
  it("leaves the step's note off the row", () => {
    const text = railRowText();
    expect(text).toContain("식각");
    expect(text).not.toContain(NOTE);
  });
});

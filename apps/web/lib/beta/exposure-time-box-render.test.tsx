import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ExposureTimeBox from "@/app/(beta)/chips/[id]/ExposureTimeBox";
import StepParamFields from "@/app/(beta)/StepParamFields";
import { estimateStepExposure } from "./exposure-estimate";
import type { LayoutLayer } from "./layout-analysis";

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const FINE: LayoutLayer = {
  layer: 1,
  datatype: 0,
  area_um2: 1_480_000,
  bbox: { xmin: -7400, ymin: -7400, xmax: 7400, ymax: 7400 },
};

const PARAMS = {
  exposures: [{ doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] }],
  beamCurrentNa: 5,
};

describe("the 예상 노광 시간 box", () => {
  it("shows the reserved minutes in a box nobody can type in", () => {
    const reservation = estimateStepExposure({ layers: [FINE], plannedParams: PARAMS });
    const doc = documentOf(<ExposureTimeBox reservation={reservation} />);
    const box = doc.querySelector<HTMLInputElement>('input[name="estimatedExposureMinutes"]');
    expect(doc.querySelector("label")?.textContent).toBe("예상 노광 시간 (분)");
    expect(box?.disabled).toBe(true);
    expect(box?.value).toBe("21");
  });

  it("is empty while the estimate has nothing to stand on", () => {
    const doc = documentOf(<ExposureTimeBox reservation={null} />);
    expect(
      doc.querySelector<HTMLInputElement>('input[name="estimatedExposureMinutes"]')?.value,
    ).toBe("");
  });

  it("sits immediately to the right of the beam current", () => {
    const doc = documentOf(
      <StepParamFields
        stepType="ebeam_litho"
        params={PARAMS}
        editable
        busy={false}
        after={{ beamCurrentNa: <ExposureTimeBox reservation={null} /> }}
        onSet={() => {}}
      />,
    );
    const names = [...doc.querySelectorAll("input, select, textarea")].map((box) =>
      box.getAttribute("name"),
    );
    expect(names.slice(names.indexOf("beamCurrentNa"), names.indexOf("beamCurrentNa") + 2)).toEqual(
      ["beamCurrentNa", "estimatedExposureMinutes"],
    );
  });
});

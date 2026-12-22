import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import MaterialPicker, { type OptionView } from "@/app/(beta)/chips/[id]/MaterialPicker";
import { FACT_SEPARATOR } from "./fact-run";
import type { MaterialView } from "./material-view";

function option(id: number, label: string, details: Readonly<Record<string, unknown>> = {}): OptionView {
  return { id, label, labelEn: null, pairedResistIds: [], details, spinCurve: null, imageFileId: null };
}

const OFFERED = {
  etch_chemistry: [option(21, "CF4 etch", { etches: "SiN" })],
  film: [option(11, "SiN"), option(12, "SiO2", { hardMask: true })],
};

function etchPicker(
  params: Readonly<Record<string, unknown>>,
  recordedInParams: Readonly<Record<string, MaterialView>> = {},
): Document {
  const element: ReactElement = (
    <MaterialPicker
      stepType="etch"
      chosen={{}}
      recorded={{}}
      recordedInParams={recordedInParams}
      offered={OFFERED}
      limitTo={{ film: [12] }}
      params={params}
      editable
      busy={false}
      onPick={() => {}}
      onSetParam={() => {}}
    />
  );
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function optionsOf(document: Document, name: string): readonly string[] {
  const select = document.querySelector(`select[name="${name}"]`);
  if (select === null) throw new Error(`no box ${name}`);
  return [...select.querySelectorAll("option")].map(
    (entry) => `${entry.getAttribute("value") ?? ""}=${entry.textContent}`,
  );
}

describe("an etch step's 식각 대상 막 box", () => {
  it("comes right after the etch recipe box", () => {
    const names = [...etchPicker({}).querySelectorAll("select")].map((box) => box.getAttribute("name"));
    expect(names.slice(names.indexOf("material_etch_chemistry"))).toEqual([
      "material_etch_chemistry",
      "param_targetFilm",
    ]);
  });

  it("is labelled 식각 대상 막 and offers every film, not only the hard masks", () => {
    const document = etchPicker({ maskType: "hardmask" });
    expect(document.body.textContent).toContain("식각 대상 막");
    expect(optionsOf(document, "param_targetFilm").filter((entry) => /^\d/.test(entry))).toEqual([
      "11=SiN",
      "12=SiO2",
    ]);
    expect(optionsOf(document, "material_film").filter((entry) => /^\d/.test(entry))).toEqual(["12=SiO2"]);
  });

  it("keeps reading a withdrawn film the step already names", () => {
    const document = etchPicker(
      { maskType: "hardmask", targetFilm: { kind: "listed", optionId: 13 } },
      { "13": { kind: "listed", id: 13 as never, label: "LN", labelEn: null } },
    );
    expect(optionsOf(document, "param_targetFilm")).toContain(`13=LN${FACT_SEPARATOR}지금은 제공 안 함`);
  });
});

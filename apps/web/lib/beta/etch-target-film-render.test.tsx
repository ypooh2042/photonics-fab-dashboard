import { act, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import MaterialPicker, { type OptionView } from "@/app/(beta)/chips/[id]/MaterialPicker";
import { FACT_SEPARATOR } from "./fact-run";
import { translate, type DictKey } from "@/lib/i18n";
import { describeLines, summarize } from "./flow-fields";
import { nameNestedChoice, type MaterialView } from "./material-view";

// Before react-dom loads, because its change plugin decides once, at import,
// whether a text box's `input` event exists, and without a DOM it never listens.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

function option(id: number, label: string, details: Readonly<Record<string, unknown>> = {}): OptionView {
  return { id, label, labelEn: null, pairedResistIds: [], details, spinCurve: null, imageFileId: null };
}

const OFFERED = {
  etch_chemistry: [option(21, "CF4 etch", { etches: "SiN" })],
  film: [option(11, "SiN"), option(12, "SiO2", { hardMask: true })],
};

const MATERIALS = ["Si", "Si3N4", "SiO2"];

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
      targetMaterials={MATERIALS}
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

function targetSelect(document: Document): HTMLSelectElement {
  const select = document.querySelector<HTMLSelectElement>('select[name="param_targetFilm"]');
  if (select === null) throw new Error("no 식각 대상 막 box");
  return select;
}
const offeredIn = (document: Document) => [...targetSelect(document).options].map((option) => option.text);
const selectedIn = (document: Document) => targetSelect(document).selectedOptions[0]?.text;

describe("an etch step's 식각 대상 막 box", () => {
  it("comes right after the etch recipe box", () => {
    const names = [...etchPicker({}).querySelectorAll("select")].map((box) => box.getAttribute("name"));
    expect(names.slice(names.indexOf("material_etch_chemistry"))).toEqual([
      "material_etch_chemistry",
      "param_targetFilm",
    ]);
  });

  it("is labelled 식각 대상 막 and offers the etch machines' materials and 기타, and no film", () => {
    const document = etchPicker({ maskType: "hardmask" });
    expect(document.body.textContent).toContain("식각 대상 막");
    expect(offeredIn(document)).toEqual(["선택 안 함", "Si", "Si3N4", "SiO2", "기타(직접입력)"]);
    expect(optionsOf(document, "material_film").filter((entry) => /^\d/.test(entry))).toEqual(["12=SiO2"]);
  });

  it("shows a stored material as the list's entry, with no free box, SiN as Si3N4", () => {
    for (const [text, shown] of [["Si", "Si"], ["Si3N4", "Si3N4"], ["SiN", "Si3N4"]] as const) {
      const document = etchPicker({ targetFilm: { kind: "typed", text } });
      expect(selectedIn(document)).toBe(shown);
      expect(document.querySelector('input[name="param_targetFilm_typed"]')).toBeNull();
    }
  });

  it("shows a stored name the list lacks as 기타 with the name in the free box", () => {
    const document = etchPicker({ targetFilm: { kind: "typed", text: "SiC" } });
    expect(selectedIn(document)).toBe("기타(직접입력)");
    expect(document.querySelector('input[name="param_targetFilm_typed"]')?.getAttribute("value")).toBe("SiC");
  });

  it("shows a film an older step names by its catalog id, by that film's name", () => {
    const document = etchPicker({ targetFilm: { kind: "listed", optionId: 11 } });
    expect(selectedIn(document)).toBe("SiN");
    expect(document.querySelector('input[name="param_targetFilm_typed"]')).toBeNull();
  });

  it("keeps reading a withdrawn film the step already names", () => {
    const document = etchPicker(
      { maskType: "hardmask", targetFilm: { kind: "listed", optionId: 13 } },
      { "13": { kind: "listed", id: 13 as never, label: "LN", labelEn: null } },
    );
    expect(optionsOf(document, "param_targetFilm")).toContain(`13=LN${FACT_SEPARATOR}지금은 제공 안 함`);
  });
});

/** The box over a parameter bag that takes what it is given, as the pane's draft does. */
function LivePicker({ onParams }: { onParams: (params: Readonly<Record<string, unknown>>) => void }) {
  const [params, setParams] = useState<Readonly<Record<string, unknown>>>({});
  return (
    <LanguageProvider initialLang="ko">
      <MaterialPicker
        stepType="etch"
        chosen={{}}
        recorded={{}}
        recordedInParams={{}}
        offered={OFFERED}
        params={params}
        editable
        busy={false}
        targetMaterials={MATERIALS}
        onPick={() => {}}
        onSetParam={(key, value) => {
          const next = { ...params, [key]: value };
          setParams(next);
          onParams(next);
        }}
      />
    </LanguageProvider>
  );
}

describe("answering 식각 대상 막", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stores a picked material by name, and lets a longer name be typed past one on the list", async () => {
    const view = new JSDOM("<!doctype html><body><div id=root></div></body>", { pretendToBeVisual: true }).window;
    vi.stubGlobal("window", view);
    vi.stubGlobal("self", view);
    vi.stubGlobal("document", view.document);
    vi.stubGlobal("HTMLElement", view.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const held: { params: Readonly<Record<string, unknown>> } = { params: {} };
    const root = createRoot(view.document.getElementById("root")!);
    const free = () => view.document.querySelector<HTMLInputElement>('input[name="param_targetFilm_typed"]');
    const pick = async (label: string) => {
      const select = targetSelect(view.document);
      const option = [...select.options].find((entry) => entry.text === label);
      if (option === undefined) throw new Error(`no option ${label}`);
      await act(async () => {
        select.value = option.value;
        select.dispatchEvent(new view.Event("change", { bubbles: true }));
      });
    };
    const type = async (text: string) => {
      const input = free();
      if (input === null) throw new Error(`no free box to type ${text} in`);
      const write = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")?.set;
      await act(async () => {
        write?.call(input, text);
        input.dispatchEvent(new view.Event("input", { bubbles: true }));
      });
    };
    try {
      await act(async () =>
        root.render(
          <LivePicker
            onParams={(params) => {
              held.params = params;
            }}
          />,
        ),
      );
      await pick("Si");
      expect(held.params.targetFilm).toEqual({ kind: "typed", text: "Si" });
      expect(selectedIn(view.document)).toBe("Si");
      expect(free()).toBeNull();

      await pick("기타(직접입력)");
      for (const text of ["S", "Si", "SiC"]) await type(text);
      expect(held.params.targetFilm).toEqual({ kind: "typed", text: "SiC" });
      expect(free()?.value).toBe("SiC");

      await pick("선택 안 함");
      expect(held.params.targetFilm).toBeUndefined();
      expect(free()).toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });
});

describe("the lines a flow is read as", () => {
  const t = (key: DictKey) => translate(key, "ko");
  const named = nameNestedChoice({ "11": { kind: "listed", id: 11 as never, label: "SiN", labelEn: null } }, "ko", t);

  it("say the target material with no 목록에 없음 behind it", () => {
    const params = { targetFilm: { kind: "typed", text: "Si3N4" } };
    expect(summarize("etch", params, t, named)).toBe("Si3N4");
    expect(describeLines([], "etch", params, t, named).join().replaceAll("\u00a0", " ")).toBe("식각 대상 막 Si3N4");
  });

  it("say a film an older step names by its catalog id by its name", () => {
    expect(summarize("etch", { targetFilm: { kind: "listed", optionId: 11 } }, t, named)).toBe("SiN");
  });
});

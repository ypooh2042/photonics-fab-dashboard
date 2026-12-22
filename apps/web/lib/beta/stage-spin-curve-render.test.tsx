import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import RecipeStagesField, { type RecipeStage, type StageOption } from "@/app/(beta)/RecipeStagesField";
import { listedChoice } from "./choice";
import type { CatalogKey, SpinCurve } from "./step-registry";

/**
 * A resist's spin curve inside the coat stage's popup, beside the RPM box.
 *
 * `그 스핀 커브를 공정 플로우 편집에서 스텝 편집할 때 볼 수 있도록 해줄 수 없나?
 * 그래야 RPM 정할때 편할 것 같아서.` The popup opens on the pen and the figure
 * follows the resist box, so this renders into a live document and presses
 * both rather than reading static markup, which holds a shut dialog.
 */

const CURVE: SpinCurve = [
  { rpm: 2000, thicknessNm: 600 },
  { rpm: 4000, thicknessNm: 420 },
];

function option(id: number, label: string, pictures: Partial<Pick<StageOption, "spinCurve" | "imageFileId">> = {}): StageOption {
  return { id, label, labelEn: null, details: {}, spinCurve: null, imageFileId: null, ...pictures };
}

const OFFERED: Readonly<Record<string, readonly StageOption[]>> = {
  resist: [option(11, "AZ5214E", { imageFileId: 7, spinCurve: CURVE }), option(12, "S1813")],
  cleaning_chemistry: [option(21, "Piranha (SPM)")],
};

let dom: JSDOM;
let root: Root;

beforeEach(() => {
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>");
  const view = dom.window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new view.Event("close"));
  };
  Object.assign(globalThis, {
    window: view,
    document: view.document,
    HTMLElement: view.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  root = createRoot(view.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  for (const key of ["window", "document", "HTMLElement", "IS_REACT_ACT_ENVIRONMENT"])
    Reflect.deleteProperty(globalThis, key);
});

function Card({ recipeCatalog, first }: { recipeCatalog: CatalogKey; first: RecipeStage }) {
  const [stages, setStages] = useState<readonly RecipeStage[]>([first]);
  return (
    <RecipeStagesField
      recipeCatalog={recipeCatalog}
      variant={null}
      stages={stages}
      offered={OFFERED}
      detailsByOption={new Map()}
      recorded={{}}
      editable
      busy={false}
      onChange={setStages}
    />
  );
}

function openStage(recipeCatalog: CatalogKey, first: RecipeStage): Document {
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <Card recipeCatalog={recipeCatalog} first={first} />
      </LanguageProvider>,
    ),
  );
  const pen = dom.window.document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
  if (pen === null) throw new Error("no pen on the card");
  act(() => pen.click());
  if (dom.window.document.querySelector("dialog[open]") === null) throw new Error("the pen opened nothing");
  return dom.window.document;
}

function captions(document: Document): readonly (string | null)[] {
  return [...document.querySelectorAll("dialog figcaption")].map((caption) => caption.textContent);
}

describe("a coat stage's popup", () => {
  it("draws the resist's photo and curve beside the boxes, each with its caption", () => {
    const document = openStage("coating_recipe", { resist: listedChoice(11) });
    expect(captions(document)).toEqual(["AZ5214E · 올린 스핀 커브 사진", "AZ5214E · 적어 넣은 점으로 그린 스핀 커브"]);
    expect(document.querySelector("dialog img")?.getAttribute("src")).toBe("/api/beta/catalog-files/7");
    expect(document.querySelector("dialog svg.spin-curve")).not.toBeNull();
    expect(document.querySelector('dialog input[name="rpm1"]')).not.toBeNull();
  });

  it("draws no figure, and holds no room for one, once the stage names a resist without a curve", () => {
    const document = openStage("coating_recipe", { resist: listedChoice(11) });
    expect(captions(document)).toHaveLength(2);
    const box = document.querySelector<HTMLSelectElement>('dialog select[name="resist1"]');
    if (box === null) throw new Error("no resist box in the popup");
    act(() => {
      box.value = "12";
      box.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    expect(box.value).toBe("12");
    expect(document.querySelector("dialog figure")).toBeNull();
    expect(document.querySelector("dialog img")).toBeNull();
    expect(document.querySelector(".recipe-stage-figures")).toBeNull();
  });

  it("draws nothing on a cleaning stage", () => {
    const document = openStage("cleaning_recipe", { cleaning_chemistry: listedChoice(21) });
    expect(document.querySelector("dialog figure")).toBeNull();
  });
});

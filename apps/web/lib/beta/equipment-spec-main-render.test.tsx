import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import EquipmentFormDialog from "@/app/(beta)/equipment/EquipmentFormDialog";
import { EMPTY_EQUIPMENT_FORM, type EquipmentFormValues } from "@/app/(beta)/equipment/equipment-form-values";

/** 카드에 표시 on the dialog's spec rows, pressed in a live document. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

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

function open(spec: EquipmentFormValues["spec"]): void {
  const initial = { ...EMPTY_EQUIPMENT_FORM, spec };
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <EquipmentFormDialog open target={{ kind: "add" }} initial={initial} groups={[]} onClose={() => {}} />
      </LanguageProvider>,
    ),
  );
}

/** Each row's box as it stands: on, off, or off and refused. */
function boxes(): string[] {
  return [...document.querySelectorAll<HTMLInputElement>('input[name^="specMain"]')].map((box) =>
    box.checked ? "on" : box.disabled ? "refused" : "off",
  );
}

const press = (selector: string) => act(() => document.querySelector<HTMLElement>(selector)!.click());
const row = (main: boolean) => ({ item: "a", value: "1", main });

describe("카드에 표시", () => {
  it("starts ticked on a new row until four are, and then unticked and refused", () => {
    open([]);
    for (let added = 0; added < 5; added += 1) press('button[aria-label="스펙 · 추가"]');
    expect(boxes()).toEqual(["on", "on", "on", "on", "refused"]);
  });

  it("opens to the other rows again once one of the four is unticked", () => {
    open([row(true), row(true), row(true), row(true), row(false)]);
    press('input[name="specMain2"]');
    expect(boxes()).toEqual(["on", "off", "on", "on", "off"]);
    press('input[name="specMain5"]');
    expect(boxes()).toEqual(["on", "refused", "on", "on", "on"]);
  });
});

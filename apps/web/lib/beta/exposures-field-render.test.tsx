import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ExposuresField, { type ExposureGroup } from "@/app/(beta)/chips/[id]/ExposuresField";
import type { MeasuredLayerView } from "@/app/(beta)/chips/[id]/ExposureLayersField";
import { LanguageProvider } from "@/components/LanguageContext";
import { NBSP } from "./fact-run";

/**
 * One layer at several doses, typed on the e-beam step's own card.
 *
 * `똑같은 레이어 여러 번 다른 도즈로 노광할 수 있도록 해줄 수 있어? 그니까 여러
 * 레이어 중복으로 노광 스텝에 둘 수 있도록.`
 */

function layer(id: number): MeasuredLayerView {
  return { layer: id, datatype: 0, areaUm2: 1_000_000 * id, bbox: { xmin: 0, ymin: 0, xmax: 100, ymax: 100 } };
}

const ONE_PATTERN = [layer(1), layer(99), layer(100)];
const TWO_PATTERNS = [layer(1), layer(2), layer(99), layer(100)];
const RECIPE_DOSE = 240;

let dom: JSDOM;
let root: Root;
let held: readonly ExposureGroup[];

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
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  root = createRoot(view.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const key of ["window", "document", "HTMLElement", "ResizeObserver", "IS_REACT_ACT_ENVIRONMENT"])
    Reflect.deleteProperty(globalThis, key);
});

function Card({ first, measured }: { first: readonly ExposureGroup[]; measured: readonly MeasuredLayerView[] }) {
  const [groups, setGroups] = useState(first);
  return (
    <ExposuresField
      groups={groups}
      measured={measured}
      patternFileId={null}
      doseDefault={RECIPE_DOSE}
      editable
      busy={false}
      onChange={(next) => {
        held = next;
        setGroups(next);
      }}
    />
  );
}

function show(first: readonly ExposureGroup[], measured: readonly MeasuredLayerView[]) {
  held = first;
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <Card first={first} measured={measured} />
      </LanguageProvider>,
    ),
  );
}

const page = () => dom.window.document;
const text = () => (page().body.textContent ?? "").replaceAll(NBSP, " ");

function press(name: string) {
  const found = [...page().querySelectorAll<HTMLElement>("button")].find(
    (one) => (one.getAttribute("aria-label") ?? one.textContent) === name,
  );
  if (found === undefined) throw new Error(`no button named ${name}`);
  act(() => found.click());
}

const row = (key: string) =>
  [...page().querySelectorAll<HTMLElement>(".layer-pick-row")].find((one) => one.textContent?.startsWith(key));

function tick(key: string) {
  act(() => row(key)!.querySelector("input")!.click());
}

const LAYER_1 = { layer: 1, datatype: 0 };
const LAYER_2 = { layer: 2, datatype: 0 };

describe("one layer at several doses on the e-beam card", () => {
  it("adds a dose that writes the whole pattern again, as many times as it is pressed", () => {
    show([{ doseUcCm2: 200 }], ONE_PATTERN);
    press("노광 도즈 · 도즈 추가");
    press("노광 도즈 · 도즈 추가");
    expect(held).toEqual([{ doseUcCm2: 200 }, { doseUcCm2: RECIPE_DOSE }, { doseUcCm2: RECIPE_DOSE }]);
    expect(page().querySelector(".notice-error")).toBeNull();
    expect(text()).toContain("여러 도즈로 노광하는 레이어: 1/0 (도즈 1, 도즈 2, 도즈 3)");
  });

  it("offers a layer another dose writes, says which dose that is, and stores it on both", () => {
    show(
      [
        { doseUcCm2: 200, layers: [LAYER_1] },
        { doseUcCm2: 300, layers: [LAYER_2] },
      ],
      TWO_PATTERNS,
    );
    expect(text()).not.toContain("여러 도즈로 노광하는 레이어");
    press("도즈 2 · 노광 레이어 고르기");
    expect(row("1/0")?.textContent).toContain("도즈 1에서도 노광");
    expect(row("2/0")?.textContent).not.toContain("에서도 노광");
    tick("1/0");
    press("확인");
    expect(held).toEqual([
      { doseUcCm2: 200, layers: [LAYER_1] },
      { doseUcCm2: 300, layers: [LAYER_1, LAYER_2] },
    ]);
    expect(text()).toContain("여러 도즈로 노광하는 레이어: 1/0 (도즈 1, 도즈 2)");
  });

  it("opens a new dose on a pattern layer nothing writes yet, and never on the marks", () => {
    show([{ doseUcCm2: 200, layers: [LAYER_1] }], TWO_PATTERNS);
    press("노광 도즈 · 도즈 추가");
    press("노광 도즈 · 도즈 추가");
    expect(held.map((group) => group.layers)).toEqual([[LAYER_1], [LAYER_2], [LAYER_2]]);
  });
});

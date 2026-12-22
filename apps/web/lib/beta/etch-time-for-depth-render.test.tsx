import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EtchTimeForDepth from "@/app/(beta)/equipment/[id]/EtchTimeForDepth";
import { LanguageProvider } from "@/components/LanguageContext";
import type { RateFit } from "./etch-fit";
import { NBSP } from "./fact-run";

/** The etch time for a depth typed under the fit graph, read off a live render. Every figure is invented. */

// Before react-dom loads, because its change plugin decides once, at import,
// whether a text box's `input` event exists, and without a DOM it never listens.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

/** 100 nm/min after 30 s, over etches of 60 to 180 s. */
const RATE: RateFit = { rateNmPerMin: 100, deadTimeS: 30, n: 3 };
const TIMES = [180, 60, 120];

let dom: JSDOM;
let root: Root;

beforeEach(() => {
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://localhost/equipment/3" });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    self: dom.window,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  root = createRoot(dom.window.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const key of ["window", "document", "HTMLElement", "self", "IS_REACT_ACT_ENVIRONMENT"])
    Reflect.deleteProperty(globalThis, key);
});

function show(rate = RATE, fittedTimesS: readonly number[] = TIMES) {
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <EtchTimeForDepth rate={rate} fittedTimesS={fittedTimesS} />
      </LanguageProvider>,
    ),
  );
}

function type(text: string) {
  const box = dom.window.document.querySelector<HTMLInputElement>('input[name="targetDepthNm"]')!;
  const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setValue.call(box, text);
    box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}

const said = (selector: string) =>
  dom.window.document.querySelector(selector)?.textContent?.replaceAll(NBSP, " ") ?? null;

describe("the etch time for a target depth", () => {
  it("asks for a depth in nm and says what typing one gives", () => {
    show();
    expect(said("label")).toBe("목표 깊이 (nm)");
    expect(said("output")).toBe("목표 깊이를 적으면 식각 시간을 계산합니다.");
  });

  it("answers in whole seconds as the depth is typed, the delay included", () => {
    show();
    type("100");
    expect(said("output")).toBe("식각 시간 90 s");
    type("101");
    expect(said("output")).toBe("식각 시간 91 s");
  });

  it.each(["", "0", "-50"])("has no time for %j", (text) => {
    show();
    type("100");
    type(text);
    expect(said("output")).toBe("목표 깊이를 적으면 식각 시간을 계산합니다.");
  });

  it("follows the fit when a record is put in or taken out, with the depth kept", () => {
    show();
    type("100");
    show({ rateNmPerMin: 60, deadTimeS: 0, n: 2 });
    expect(said("output")).toBe("식각 시간 100 s");
  });

  it("warns outside the times that were measured, and not at their ends", () => {
    const warning = "피팅에 쓴 기록은 60–180 s입니다. 이 시간은 그 밖이라 오차가 더 클 수 있습니다.";
    show();
    type("250");
    expect(said("output")).toBe("식각 시간 180 s");
    expect(said("p")).toBeNull();
    type("300");
    expect(said("p")).toBe(warning);
    type("20");
    expect(said("p")).toBe(warning);
  });

  it("names the one time a fit of one time was measured at", () => {
    show({ rateNmPerMin: 100, deadTimeS: 0, n: 2 }, [120, 120]);
    type("100");
    expect(said("p")).toBe("피팅에 쓴 기록은 120 s입니다. 이 시간은 그 밖이라 오차가 더 클 수 있습니다.");
  });
});

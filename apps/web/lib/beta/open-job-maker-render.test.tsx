import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OpenJobMakerButton from "@/app/(beta)/loadings/OpenJobMakerButton";
import { LanguageProvider } from "@/components/LanguageContext";
import { windowsOf } from "./cassette";
import { takeSuggestedBatch } from "./guide-seen";
import type { NamedLoading, RecommendationResult } from "./recommended-jobs";
import type { LeftOutReason } from "./recommended-loading";

/**
 * What 모의 JobMaker asks on the way in.
 *
 * `추천 Job 생성 기능은 모의 JobMaker를 들어갈 때 물어보는걸로 하자. 팝업 띄우고
 * 입력한 노광 정보를 바탕으로 추천 Job을 생성할거냐 물어보는거지.`
 */

const ASK = "입력한 노광 정보로 추천 Job을 생성할까요?";
const NOTHING = "만들 수 있는 Job이 없습니다.";
const CREATE = "생성";
const AS_IT_STANDS = "생성하지 않고 열기";
const CANCEL = "취소";

const WINDOW = windowsOf("piece1")[0]!;

const BATCH: NamedLoading = {
  name: "추천 Batch",
  cassetteType: "piece1",
  chips: [{ stepId: 7, chipId: 3, name: "chip A", window: WINDOW, widthUm: 22_000, centerXUm: 0 }],
  jobs: [
    {
      window: WINDOW,
      currentNa: 1,
      doseUcCm2: 240,
      scanStep: 4,
      markers: null,
      placements: [
        { stepId: 7, layers: null, centerXUm: 0, centerYUm: 0, widthUm: 1000, heightUm: 1000 },
      ],
    },
  ],
};

function answer(
  loadings: readonly NamedLoading[],
  leftOut: readonly LeftOutReason[] = [],
): RecommendationResult {
  return {
    recommendation: {
      loadings,
      leftOut: leftOut.map((reason) => ({ stepId: 7, chipName: "chip A", reason })),
      cautions: [],
    },
    unsized: [],
    batchId: null,
  };
}

let dom: JSDOM;
let root: Root;
let trail: string[];
let reply: (type: string) => Promise<Response>;

const ok = (body: unknown) => Promise.resolve(Response.json(body));

beforeEach(() => {
  trail = [];
  reply = () => ok(answer([BATCH]));
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://lab.example/" });
  const view = dom.window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new view.Event("close"));
  };
  // jsdom does not say how a page was reached, and the note asks.
  Object.assign(view.performance, { getEntriesByType: () => [{ type: "navigate" }] });
  // jsdom's own location cannot be replaced and refuses to navigate.
  const location = { assign: (href: string) => trail.push(`go ${href}`) };
  vi.stubGlobal(
    "window",
    new Proxy(view, {
      get: (target, key) => (key === "location" ? location : Reflect.get(target, key, target)),
    }),
  );
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    const { type } = JSON.parse(String(init.body)) as { type: string };
    trail.push(type);
    return reply(type);
  });
  root = createRoot(view.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  vi.unstubAllGlobals();
});

const popup = () => dom.window.document.querySelector("dialog[open]");
const heading = () => popup()?.querySelector("h2")?.textContent ?? null;
const presses = () =>
  [...(popup()?.querySelectorAll("button") ?? [])].map((one) => one.textContent);

async function press(name: string) {
  const within = popup() ?? dom.window.document;
  const found = [...within.querySelectorAll<HTMLElement>("button")].find(
    (one) => one.textContent === name,
  );
  if (found === undefined) throw new Error(`no button ${name}`);
  await act(async () => found.click());
}

async function enter(
  from: Parameters<typeof OpenJobMakerButton>[0]["from"] = { kind: "step", stepId: 7 },
) {
  await act(async () =>
    root.render(
      <LanguageProvider initialLang="ko">
        <OpenJobMakerButton from={from} onBeforeOpen={async () => void trail.push("save")} />
      </LanguageProvider>,
    ),
  );
  await press("모의 JobMaker");
}

describe("모의 JobMaker on the way in", () => {
  it("saves the page, then asks, and writes nothing yet", async () => {
    await enter();
    expect(heading()).toBe(ASK);
    expect(presses()).toEqual([CREATE, AS_IT_STANDS, CANCEL]);
    expect(trail).toEqual(["save", "preview"]);
  });

  it("creates and opens the Batch it made", async () => {
    await enter();
    reply = () => ok({ ...answer([BATCH]), batchId: 41 });
    await press(CREATE);
    expect(trail).toEqual(["save", "preview", "create", "go /loadings?batch=41"]);
  });

  it("tells the builder's guide which Batch was just made, and nothing when none was", async () => {
    await enter();
    await press(AS_IT_STANDS);
    expect(takeSuggestedBatch()).toBeNull();
    await press("모의 JobMaker");
    reply = () => ok({ ...answer([BATCH]), batchId: 41 });
    await press(CREATE);
    expect(takeSuggestedBatch()).toBe(41);
  });

  it("opens the builder as it stands without creating", async () => {
    await enter();
    await press(AS_IT_STANDS);
    expect(trail).toEqual(["save", "preview", "go /loadings?step=7"]);
    expect(popup()).toBeNull();
  });

  it("opens the slot's builder from a slot", async () => {
    await enter({ kind: "slot", slotId: 5 });
    await press(AS_IT_STANDS);
    expect(trail.at(-1)).toBe("go /loadings?slot=5");
  });

  it("stays on the page when cancelled", async () => {
    await enter();
    await press(CANCEL);
    expect(popup()).toBeNull();
    expect(trail).toEqual(["save", "preview"]);
  });

  it("lets a person in before the answer has come", async () => {
    reply = () => new Promise(() => {});
    await enter();
    await press(CREATE);
    expect(trail).toEqual(["save", "preview"]);
    await press(AS_IT_STANDS);
    expect(trail.at(-1)).toBe("go /loadings?step=7");
  });

  it("lets a person in after the answer has failed", async () => {
    reply = () => Promise.resolve(Response.json({ error: { code: "internal" } }, { status: 500 }));
    await enter();
    expect(popup()?.querySelector(".notice-error")).not.toBeNull();
    await press(AS_IT_STANDS);
    expect(trail.at(-1)).toBe("go /loadings?step=7");
  });

  it("says what is missing where there is no Job to make, and offers only the way in", async () => {
    reply = () => ok(answer([], ["no_dose"]));
    await enter();
    expect(heading()).toBe(NOTHING);
    expect(popup()?.textContent).toContain("노광 도즈가 적혀 있지 않습니다.");
    expect(presses()).toEqual([AS_IT_STANDS, CANCEL]);
    await press(AS_IT_STANDS);
    expect(trail).toEqual(["save", "preview", "go /loadings?step=7"]);
  });

  it("does not stop a person at a popup with nothing in it", async () => {
    reply = () => ok(answer([]));
    await enter({ kind: "slot", slotId: 5 });
    expect(popup()).toBeNull();
    expect(trail).toEqual(["save", "preview", "go /loadings?slot=5"]);
  });
});

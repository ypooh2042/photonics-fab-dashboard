import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowShare from "@/app/(beta)/chips/[id]/FlowShare";
import type { FlowShareView } from "./flow-shares-link";

/** 공유 and its popup, pressed. A refresh is the page handing down a new `share`, which `show` does here. */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const SHARE: FlowShareView = { token: "t".repeat(43), endsAt: "2026-02-04 10:00" };
const ADDRESS = `http://fab.test/share/${SHARE.token}`;

let view: JSDOM["window"];
let root: Root;
let answer: () => Response;
let before: () => Promise<readonly unknown[]>;
const posts: unknown[] = [];

const show = (share: FlowShareView | null) =>
  act(async () =>
    root.render(
      <LanguageProvider initialLang="ko">
        <FlowShare chipId={7} share={share} onBeforeAsk={() => before()} />
      </LanguageProvider>,
    ),
  );

const button = (label: string) => [...view.document.querySelectorAll("button")].find((one) => one.textContent === label);
const press = (label: string) => act(async () => button(label)?.click());
const said = () => view.document.querySelector("dialog")?.textContent ?? "";
const address = () => view.document.querySelector("input");

function clipboard(writeText: ((text: string) => Promise<void>) | null): void {
  vi.stubGlobal("navigator", writeText === null ? {} : { clipboard: { writeText } });
}

beforeEach(() => {
  view = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://fab.test/chips/7" }).window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new view.Event("close"));
  };
  // react-dom was loaded before there was a document, so it takes the old path for a focused input.
  Object.assign(view.HTMLInputElement.prototype, { attachEvent: () => {}, detachEvent: () => {} });
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init: RequestInit) => {
      posts.push(JSON.parse(String(init.body)));
      return answer();
    }),
  );
  posts.length = 0;
  refresh.mockClear();
  answer = () => Response.json({ share: SHARE });
  before = async () => [];
  root = createRoot(view.document.getElementById("root")!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("a flow with no link", () => {
  it("says what is shown, what is not and for how long, and makes one on the press", async () => {
    await show(null);
    await press("공유");
    expect(said()).toContain("GDS 원본, 다이싱 의뢰서, 모의 Job과 다른 공정은 보이지 않고");
    expect(said()).toContain("30일 동안");
    expect(address()).toBeNull();

    await press("링크 만들기");
    expect(posts).toEqual([{ type: "share", chipId: 7 }]);
    await show(SHARE);
    expect(address()?.value).toBe(ADDRESS);
    expect(said()).toContain("2026-02-04 10:00까지");
    expect(view.document.activeElement).toBe(address());
  });

  it("says why when the making is refused, and can be pressed again", async () => {
    answer = () => Response.json({ error: { code: "not_found" } }, { status: 404 });
    await show(null);
    await press("공유");
    await press("링크 만들기");
    expect(view.document.querySelector("[role=alert]")?.textContent).toBeTruthy();
    expect(button("링크 만들기")?.getAttribute("aria-disabled")).toBeNull();
  });

  it("sends one request for two presses", async () => {
    let release: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { release = resolve; })));
    await show(null);
    await press("공유");
    await press("링크 만들기");
    await press("만드는 중...");
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => release(Response.json({ share: SHARE })));
  });
});

describe("before the popup opens", () => {
  it("waits for what the page has not saved, then asks for the link as it is now", async () => {
    let saved: () => void = () => {};
    before = () => new Promise((resolve) => { saved = () => resolve([]); });
    await show(SHARE);
    await press("공유");
    expect(view.document.querySelector("dialog")?.hasAttribute("open")).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => saved());
    expect(view.document.querySelector("dialog")?.hasAttribute("open")).toBe(true);
    expect(refresh).toHaveBeenCalledOnce();
    expect(said()).not.toContain("저장되지 않은");
  });

  it("says the link leaves out a value that could not be saved", async () => {
    before = async () => [{ id: 1 }];
    await show(SHARE);
    await press("공유");
    expect(said()).toContain("아직 저장되지 않은 값이 있습니다");
  });
});

describe("a flow with a link", () => {
  it("copies the address and says so", async () => {
    const wrote = vi.fn(async () => {});
    clipboard(wrote);
    await show(SHARE);
    await press("공유");
    await press("링크 복사");
    expect(wrote).toHaveBeenCalledWith(ADDRESS);
    expect(view.document.querySelector("[role=status]")?.textContent).toBe("링크를 복사했습니다.");
    expect(posts).toEqual([]);
  });

  it.each([
    ["refuses", async () => { throw new Error("denied"); }],
    ["has no clipboard", null],
  ])("selects the address for the hand when the browser %s", async (_why, writeText) => {
    clipboard(writeText);
    await show(SHARE);
    await press("공유");
    await press("링크 복사");
    const box = address()!;
    expect(view.document.activeElement).toBe(box);
    expect(box.value.slice(box.selectionStart ?? 0, box.selectionEnd ?? 0)).toBe(ADDRESS);
    expect(view.document.querySelector("[role=status]")?.textContent).toContain("직접 복사하세요");
  });

  it("stops it, says so, and offers to make another", async () => {
    answer = () => Response.json({ share: null });
    await show(SHARE);
    await press("공유");
    await press("공유 중단");
    expect(posts).toEqual([{ type: "stop", chipId: 7 }]);
    await show(null);
    expect(view.document.querySelector("[role=status]")?.textContent).toBe("공유를 중단했습니다.");
    expect(view.document.activeElement).toBe(button("링크 만들기"));
  });
});

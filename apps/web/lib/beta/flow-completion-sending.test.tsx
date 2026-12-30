import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ChipCompletion from "@/app/(beta)/chips/[id]/ChipCompletion";
import FlowCompletionDialog from "@/app/(beta)/chips/FlowCompletionDialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

let view: JSDOM["window"];
let root: Root;
let answer: (response: Response) => void;
const onClose = vi.fn();

beforeEach(async () => {
  onClose.mockClear();
  view = new JSDOM("<!doctype html><body><div id=root></div></body>").window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new view.Event("close"));
  };
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
  root = createRoot(view.document.getElementById("root")!);
  await act(async () => root.render(
    <LanguageProvider initialLang="ko">
      <FlowCompletionDialog open chipId={1} subject="run A3" review={{ owed: [], fills: [], instruments: [] }} onClose={onClose} />
    </LanguageProvider>,
  ));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const press = (label: string) => act(async () => {
  [...view.document.querySelectorAll("button")].find((one) => one.textContent === label)!.click();
});

/** Both spellings of Escape: the key itself, and the close request a phone's back gesture makes. */
async function escapes(): Promise<readonly boolean[]> {
  const dialog = view.document.querySelector("dialog")!;
  const key = new view.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  const request = new view.Event("cancel", { cancelable: true });
  await act(async () => { dialog.dispatchEvent(key); dialog.dispatchEvent(request); });
  return [key.defaultPrevented, request.defaultPrevented];
}

it("cannot be put off while the closing is being sent", async () => {
  await press("공정 최종 완료");
  await press("나중에 하기");
  expect(onClose).not.toHaveBeenCalled();
  expect(await escapes()).toEqual([true, true]);
});

it("can be put off before the press, and again once the closing is refused", async () => {
  expect(await escapes()).toEqual([false, false]);
  await press("공정 최종 완료");
  await act(async () => answer(new Response("{}", { status: 500 })));
  expect(view.document.querySelector(".notice-error")?.textContent).toBe("서버 오류가 발생했습니다.");
  expect(await escapes()).toEqual([false, false]);
  await press("나중에 하기");
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps a failed direct completion out of the editor's action row", async () => {
  await act(async () => root.render(
    <LanguageProvider initialLang="ko">
      <ChipCompletion
        chipId={1}
        name="test"
        closed={false}
        flowFinished
        review={{ owed: [], fills: [], instruments: [] }}
        onBeforeAsk={async () => {}}
        onFilled={() => {}}
      />
    </LanguageProvider>,
  ));
  await press("공정 최종 완료");
  await act(async () => answer(new Response("{}", { status: 500 })));
  expect(view.document.querySelector("dialog[open] [role=alert]")?.textContent).toBe("서버 오류가 발생했습니다.");
  await press("닫기");
  expect(view.document.querySelector("dialog[open]")).toBeNull();
});

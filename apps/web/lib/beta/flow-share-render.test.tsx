import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowToolsMenu from "@/app/(beta)/chips/[id]/FlowToolsMenu";
import type { FlowShareView } from "./flow-shares-link";

/**
 * 공유 and its popup, pressed. `link` is what the server holds, so another tab is
 * a test moving it; `answer`, where a test sets one, speaks before the server does.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const SHARE: FlowShareView = { token: "t".repeat(43), endsAt: "2026-02-04 10:00" };
const NEXT: FlowShareView = { token: "n".repeat(43), endsAt: "2026-02-09 18:30" };
const addressOf = (share: FlowShareView) => `http://fab.test/share/${share.token}`;
const SEEN = { chipId: 7, createdAt: "2026-01-05 01:00:00" };

interface Sent {
  readonly type: "read" | "share" | "stop";
  readonly token?: string;
}

let view: JSDOM["window"];
let root: Root;
let link: FlowShareView | null;
let answer: (sent: Sent) => Response | Promise<Response> | undefined;
let before: () => Promise<readonly unknown[]>;
const posts: Sent[] = [];

function serve(sent: Sent): Response {
  if (sent.type === "share") link ??= NEXT;
  if (sent.type === "stop") {
    if (link !== null && link.token !== sent.token) return refusal("stale_state", 409);
    link = null;
  }
  return Response.json({ share: link });
}
const refusal = (code: string, status: number) => Response.json({ error: { code } }, { status });

const show = () =>
  act(async () =>
    root.render(
      <LanguageProvider initialLang="ko">
        <FlowToolsMenu {...SEEN} name="보기" hasJobs={false} flush={() => before()} />
      </LanguageProvider>,
    ),
  );
const asked = () => posts.map((sent) => sent.type);

const button = (label: string) => [...view.document.querySelectorAll("button")].find((one) => one.textContent === label);
const press = (label: string) => act(async () => button(label)?.click());
const said = () => view.document.querySelector("dialog[open]")?.textContent ?? "";
const address = () => view.document.querySelector("input");
const alert = () => view.document.querySelector("[role=alert]")?.textContent;
/** A promise the test settles when it wants to. */
function held<T>() {
  let settle: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => { settle = resolve; });
  return { promise, settle };
}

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
      const sent = JSON.parse(String(init.body)) as Sent;
      posts.push(sent);
      return (await answer(sent)) ?? serve(sent);
    }),
  );
  posts.length = 0;
  refresh.mockClear();
  link = null;
  answer = () => undefined;
  before = async () => [];
  root = createRoot(view.document.getElementById("root")!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("a flow with no link", () => {
  it("says what is shown, what is not and for how long, and makes one on the press", async () => {
    await show();
    await press("링크 공유");
    expect(said()).toContain("GDS 원본, 다이싱 의뢰서, 모의 Job, 다른 공정은 공유하지 않습니다");
    expect(said()).toContain("30일 동안");
    expect(address()).toBeNull();

    await press("링크 만들기");
    expect(posts).toEqual([
      { type: "read", ...SEEN },
      { type: "share", ...SEEN },
    ]);
    expect(address()?.value).toBe(addressOf(NEXT));
    expect(said()).toContain("2026-02-09 18:30까지");
    expect(view.document.activeElement).toBe(address());
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says why when the making is refused, and can be pressed again", async () => {
    answer = (sent) => (sent.type === "share" ? refusal("throttled", 429) : undefined);
    await show();
    await press("링크 공유");
    await press("링크 만들기");
    expect(alert()).toContain("시도가 너무 많습니다");
    expect(button("링크 만들기")?.getAttribute("aria-disabled")).toBeNull();
  });

  it("shows the link that was made and no error when only the answer was lost", async () => {
    answer = (sent) => {
      if (sent.type !== "share") return undefined;
      serve(sent);
      return refusal("internal", 500);
    };
    await show();
    await press("링크 공유");
    await press("링크 만들기");
    expect(asked()).toEqual(["read", "share", "read"]);
    expect(address()?.value).toBe(addressOf(NEXT));
    expect(alert()).toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("sends one request for two presses", async () => {
    const making = held<undefined>();
    answer = (sent) => (sent.type === "share" ? (making.promise as never) : undefined);
    await show();
    await press("링크 공유");
    await press("링크 만들기");
    await press("만드는 중...");
    expect(asked()).toEqual(["read", "share"]);
    await act(async () => making.settle(undefined));
    expect(address()?.value).toBe(addressOf(NEXT));
  });
});

describe("opening the popup", () => {
  it("shows the link the server has now, whatever another tab did since the page was drawn", async () => {
    link = SHARE;
    await show();
    await press("링크 공유");
    expect(address()?.value).toBe(addressOf(SHARE));
    await press("닫기");

    link = null;
    await press("링크 공유");
    expect(address()).toBeNull();
    expect(button("링크 만들기")).toBeDefined();
    await press("닫기");

    link = NEXT;
    await press("링크 공유");
    expect(address()?.value).toBe(addressOf(NEXT));
  });

  it("saves what the page has not, then reads, and shows no address until it has", async () => {
    const saving = held<readonly unknown[]>();
    const reading = held<undefined>();
    link = SHARE;
    before = () => saving.promise;
    answer = () => reading.promise as never;
    await show();
    await press("링크 공유");
    expect(said()).toContain("확인하는 중");
    expect(posts).toEqual([]);

    await act(async () => saving.settle([]));
    expect(asked()).toEqual(["read"]);
    expect(said()).toContain("확인하는 중");
    expect(address()).toBeNull();
    expect(button("링크 만들기")).toBeUndefined();

    await act(async () => reading.settle(undefined));
    expect(said()).not.toContain("확인하는 중");
    expect(address()?.value).toBe(addressOf(SHARE));
    expect(said()).not.toContain("저장되지 않은");
  });

  it("says so when the link cannot be read, shows none, and reads again on the press", async () => {
    link = SHARE;
    answer = () => refusal("internal", 500);
    await show();
    await press("링크 공유");
    expect(alert()).toContain("서버 오류");
    expect(address()).toBeNull();
    expect(button("링크 만들기")).toBeUndefined();

    answer = () => undefined;
    await press("다시 확인");
    expect(alert()).toBeUndefined();
    expect(address()?.value).toBe(addressOf(SHARE));
  });

  it("drops the answer to a popup that was closed before it came", async () => {
    const late = held<Response>();
    answer = () => late.promise;
    link = NEXT;
    await show();
    await press("링크 공유");
    await press("닫기");
    answer = () => undefined;
    await press("링크 공유");
    await act(async () => late.settle(Response.json({ share: SHARE })));
    expect(address()?.value).toBe(addressOf(NEXT));
  });

  it("reads after a write that is still out, so it cannot show the link that write stops", async () => {
    const stopping = held<undefined>();
    link = SHARE;
    answer = (sent) => (sent.type === "stop" ? (stopping.promise as never) : undefined);
    await show();
    await press("링크 공유");
    await press("공유 중단");
    await press("닫기");
    await press("링크 공유");
    expect(asked()).toEqual(["read", "stop"]);
    await act(async () => stopping.settle(undefined));
    expect(asked()).toEqual(["read", "stop", "read"]);
    expect(address()).toBeNull();
    expect(button("링크 만들기")?.getAttribute("aria-disabled")).toBeNull();
  });

  it("asks nothing more once it is closed, and learns what became of a lost press when it opens again", async () => {
    const making = held<Response>();
    answer = (sent) => (sent.type === "share" ? making.promise : undefined);
    await show();
    await press("링크 공유");
    await press("링크 만들기");
    await press("닫기");
    link = NEXT;
    await act(async () => making.settle(refusal("internal", 500)));
    expect(asked()).toEqual(["read", "share"]);
    expect(refresh).not.toHaveBeenCalled();

    await press("링크 공유");
    expect(asked()).toEqual(["read", "share", "read"]);
    expect(address()?.value).toBe(addressOf(NEXT));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("reads nothing when it is closed while the page is still saving", async () => {
    const saving = held<readonly unknown[]>();
    before = () => saving.promise;
    await show();
    await press("링크 공유");
    await press("닫기");
    await act(async () => saving.settle([]));
    expect(posts).toEqual([]);
  });

  it("says the link leaves out a value that could not be saved", async () => {
    before = async () => [{ id: 1 }];
    await show();
    await press("링크 공유");
    expect(said()).toContain("아직 저장되지 않은 값이 있습니다");
  });
});

describe("a flow with a link", () => {
  beforeEach(() => {
    link = SHARE;
  });

  it("copies the address and says so", async () => {
    const wrote = vi.fn(async () => {});
    clipboard(wrote);
    await show();
    await press("링크 공유");
    await press("링크 복사");
    expect(wrote).toHaveBeenCalledWith(addressOf(SHARE));
    expect(said()).toContain("링크를 복사했습니다.");
    expect(asked()).toEqual(["read"]);
  });

  it.each([
    ["refuses", async () => { throw new Error("denied"); }],
    ["has no clipboard", null],
  ])("selects the address for the hand when the browser %s", async (_why, writeText) => {
    clipboard(writeText);
    await show();
    await press("링크 공유");
    await press("링크 복사");
    const box = address()!;
    expect(view.document.activeElement).toBe(box);
    expect(box.value.slice(box.selectionStart ?? 0, box.selectionEnd ?? 0)).toBe(addressOf(SHARE));
    expect(said()).toContain("직접 복사하세요");
  });

  it("stops the one it shows, says so, and offers to make another", async () => {
    await show();
    await press("링크 공유");
    await press("공유 중단");
    expect(posts.at(-1)).toEqual({ type: "stop", ...SEEN, token: SHARE.token });
    expect(said()).toContain("공유를 중단했습니다.");
    expect(view.document.activeElement).toBe(button("링크 만들기"));
  });

  it("shows the newer link, and says nothing was stopped, when another tab had replaced it", async () => {
    await show();
    await press("링크 공유");
    link = NEXT;
    await press("공유 중단");
    expect(link).toBe(NEXT);
    expect(address()?.value).toBe(addressOf(NEXT));
    expect(said()).toContain("다른 창에서 새 링크가 만들어져");
    expect(said()).not.toContain("공유를 중단했습니다.");
    expect(alert()).toBeUndefined();
  });

  it("keeps the link and says why when the stopping fails", async () => {
    answer = (sent) => (sent.type === "stop" ? refusal("internal", 500) : undefined);
    await show();
    await press("링크 공유");
    await press("공유 중단");
    expect(address()?.value).toBe(addressOf(SHARE));
    expect(alert()).toContain("서버 오류");
  });

  it("shows no address once the flow itself is gone", async () => {
    await show();
    await press("링크 공유");
    answer = () => refusal("not_found", 404);
    await press("공유 중단");
    expect(address()).toBeNull();
    expect(alert()).toContain("찾을 수 없습니다");
  });
});

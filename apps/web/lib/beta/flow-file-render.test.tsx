import { JSDOM } from "jsdom";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowFileImport from "@/app/(beta)/chips/FlowFileImport";
import FlowFileDownload from "@/app/(beta)/chips/[id]/FlowFileDownload";
import type { FlowFileAnswer } from "./flow-file-preview";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const post = vi.fn();
vi.mock("./client", () => ({ postBeta: (path: string, body: unknown) => post(path, body) }));

const LAYOUTS = [
  { id: 11, name: "보기.gds", analysis: "ready" as const, layers: ["1/0", "2/0"] },
  { id: 12, name: "다른.gds", analysis: "ready" as const, layers: ["2/0"] },
];

const GOOD: Extract<FlowFileAnswer, { ok: true }> = {
  ok: true,
  more: 0,
  layouts: LAYOUTS,
  fingerprint: "seen",
  notices: [
    { where: "1번째 스텝(표면 세정) · 세정 용액", path: "steps[0]", says: "직접 입력으로 들어갑니다", value: '"새 용액"' },
    { where: "2번째 스텝(식각) · 레지스트", path: "steps[1]", says: "직접 입력으로 들어갑니다", value: '"새 막"' },
  ],
  preview: {
    name: "보기 플로우",
    facts: ["기판 보기"],
    layoutId: 11,
    steps: [
      { stepId: 1, position: 1, process: "표면 세정", done: false, planned: ["새 용액 90 °C"], measured: [], etchLine: null, note: null },
    ],
    layers: [{ where: "3번째 스텝 · 노광 도즈 1", key: "1/0" }],
  },
};

const BAD: FlowFileAnswer = {
  ok: false,
  more: 3,
  problems: [
    { where: "3번째 스텝(전자빔리소그래피)\u00a0· 도즈", path: "steps[2].params.exposures[0].doseUcCm2", says: "숫자여야 합니다", value: '"이백"' },
  ],
};

let host: HTMLElement;
let unmount: () => Promise<void>;
let view: JSDOM["window"];

async function show(children: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  unmount = async () => act(async () => root.unmount());
  await act(async () => root.render(<LanguageProvider initialLang="ko">{children}</LanguageProvider>));
}

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((one) => one.textContent === name);
  if (found === undefined) throw new Error(`no button ${name} in ${host.textContent}`);
  return found;
}

async function press(name: string) {
  await act(async () => button(name).click());
}

async function write(element: HTMLTextAreaElement | HTMLInputElement, text: string) {
  const proto = element.tagName === "TEXTAREA" ? view.HTMLTextAreaElement : view.HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(element, text);
    element.dispatchEvent(new view.Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  view = new JSDOM("<!doctype html><body></body>").window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new view.Event("close"));
  };
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  post.mockReset();
  push.mockReset();
  refresh.mockReset();
});

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});

describe("파일로 만들기", () => {
  it("checks a pasted text, shows what it makes and creates it under the name and layout chosen here", async () => {
    post.mockResolvedValueOnce({ ok: true, data: GOOD });
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    expect(button("검사").getAttribute("aria-disabled")).toBe("true");
    await write(host.querySelector("textarea")!, "{}");
    await press("검사");

    expect(post).toHaveBeenCalledWith("/api/beta/flows/file/check", { text: "{}" });
    expect(host.textContent).toContain("새 용액 90 °C");
    expect(host.querySelector("dialog label")?.textContent).toContain("플로우 이름");
    expect(host.querySelector(".completion-owed, input")?.tagName).toBe("UL");
    // One heading over every place it is true of.
    expect([...host.querySelectorAll(".completion-owed li")].map((group) => [...group.children].map((line) => line.textContent))).toEqual([
      ["직접 입력으로 들어갑니다", '1번째 스텝(표면 세정) · 세정 용액: "새 용액"', '2번째 스텝(식각) · 레지스트: "새 막"'],
    ]);
    expect(button("보기.gds").getAttribute("aria-pressed")).toBe("true");

    await write(host.querySelector('input[type="text"]')!, "고친 이름");
    await press("다른.gds");
    post.mockResolvedValueOnce({ ok: true, data: { chip: { id: 42 } } });
    await press("공정 플로우 추가");
    expect(post).toHaveBeenLastCalledWith("/api/beta/flows", {
      type: "create_chip_from_file",
      text: "{}",
      name: "고친 이름",
      layoutId: 12,
      fingerprint: "seen",
    });
    expect(push).toHaveBeenCalledWith("/chips/42");
  });

  async function checked(answer: FlowFileAnswer) {
    post.mockResolvedValueOnce({ ok: true, data: answer });
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    await write(host.querySelector("textarea")!, "{}");
    await press("검사");
  }

  it("warns of a layer the chosen layout does not draw, by the layout chosen now", async () => {
    await checked(GOOD);
    expect(host.textContent).not.toContain("고른 레이아웃에 없는");
    await press("다른.gds");
    expect(host.textContent?.match(/고른 레이아웃에 없는 레이어입니다/g)).toHaveLength(1);
    expect(host.textContent).toContain("3번째 스텝 · 노광 도즈 1: 1/0");
    await press("보기.gds");
    expect(host.textContent).not.toContain("고른 레이아웃에 없는");
  });

  it("sends no layout whose name it cannot show", async () => {
    await checked({ ...GOOD, preview: { ...GOOD.preview, layoutId: 99 } });
    expect(host.textContent).toContain("레이아웃 없음");
    post.mockResolvedValueOnce({ ok: true, data: { chip: { id: 1 } } });
    await press("공정 플로우 추가");
    expect(post).toHaveBeenLastCalledWith("/api/beta/flows", expect.objectContaining({ layoutId: null }));
  });

  it("says how many names it left out", async () => {
    await checked({ ...GOOD, more: 7 });
    expect(host.textContent).toContain("이 밖에 7곳");
  });

  it.each(["betaErrFlowFileChanged", "betaErrFlowFileInvalid"])(
    "shows what the file makes now, and asks again, when nothing was made for %s",
    async (key) => {
      await checked(GOOD);
      await write(host.querySelector('input[type="text"]')!, "고친 이름");
      await press("다른.gds");
      post.mockResolvedValueOnce({ ok: false, failure: { key } });
      post.mockResolvedValueOnce({
        ok: true,
        data: { ...GOOD, fingerprint: "new", preview: { ...GOOD.preview, steps: [{ ...GOOD.preview.steps[0], planned: ["새 용액 135 °C"] }] } },
      });
      await press("공정 플로우 추가");
      expect(push).not.toHaveBeenCalled();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("검사한 뒤 목록이 바뀌어");
      expect(host.textContent).toContain("135 °C");
      expect(host.textContent).not.toContain("90 °C");

      post.mockResolvedValueOnce({ ok: true, data: { chip: { id: 42 } } });
      await press("공정 플로우 추가");
      expect(post).toHaveBeenLastCalledWith("/api/beta/flows", {
        type: "create_chip_from_file",
        text: "{}",
        name: "고친 이름",
        layoutId: 12,
        fingerprint: "new",
      });
    },
  );

  it("lists what is wrong when the lists moved so far that the file no longer reads", async () => {
    await checked(GOOD);
    post.mockResolvedValueOnce({ ok: false, failure: { key: "betaErrFlowFileInvalid" } });
    post.mockResolvedValueOnce({ ok: true, data: BAD });
    await press("공정 플로우 추가");
    expect(host.textContent).toContain("검사한 뒤 목록이 바뀌어");
    expect(host.textContent).toContain("오류 4건");
  });

  it("offers no way to create from a file that is wrong, and copies every problem with its path", async () => {
    const written: string[] = [];
    vi.stubGlobal("navigator", { clipboard: { writeText: async (text: string) => void written.push(text) } });
    post.mockResolvedValueOnce({ ok: true, data: BAD });
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    await write(host.querySelector("textarea")!, "{}");
    await press("검사");

    expect(host.textContent).toContain("오류 4건");
    expect(host.querySelector("dialog")?.querySelector("ul, textarea")?.tagName).toBe("UL");
    expect(view.document.activeElement).toBe(host.querySelector("dialog h2"));
    expect([...host.querySelectorAll("button")].map((one) => one.textContent)).not.toContain("공정 플로우 추가");
    await press("오류 복사");
    expect(written[0]).toContain(
      '1. 3번째 스텝(전자빔리소그래피) · 도즈 (steps[2].params.exposures[0].doseUcCm2): 숫자여야 합니다. 지금 값: "이백"',
    );
    expect(written[0]).toContain("이 밖에 3곳이 더 있습니다");

    // A text that changed is not the one that was checked.
    await write(host.querySelector("textarea")!, "{ }");
    expect(host.textContent).not.toContain("오류 4건");
  });

  it("gives the problems to copy by hand where the browser refuses the clipboard", async () => {
    vi.stubGlobal("navigator", {});
    post.mockResolvedValueOnce({ ok: true, data: BAD });
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    await write(host.querySelector("textarea")!, "{}");
    await press("검사");
    await press("오류 복사");
    expect(host.querySelector<HTMLTextAreaElement>("textarea[readonly]")?.value).toContain("steps[2].params.exposures[0].doseUcCm2");
  });

  it("checks a picked file at once and does not read one past the limit", async () => {
    post.mockResolvedValueOnce({ ok: true, data: GOOD });
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    const pick = async (file: unknown) => {
      const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      await act(async () => input.dispatchEvent(new view.Event("change", { bubbles: true })));
    };
    const read = vi.fn();
    await pick({ size: 1_000_001, arrayBuffer: read });
    expect(read).not.toHaveBeenCalled();
    expect(host.textContent).toContain("파일은 1\u00a0MB까지");
    // 세정 in CP949, which is how an older Korean editor saves it.
    await pick(new Blob([new Uint8Array([0x22, 0xbc, 0xbc, 0xc1, 0xa4, 0x22])]));
    expect(post).not.toHaveBeenCalled();
    expect(host.textContent).toContain("UTF-8로 저장해서");
    expect(host.querySelector("textarea")?.value).toBe("");
    await pick(new Blob(["\uFEFF{}"]));
    expect(post).toHaveBeenCalledWith("/api/beta/flows/file/check", { text: "{}" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("새 용액 90 °C");
    expect(host.querySelector("dialog label")?.textContent).toContain("플로우 이름");
    expect(host.querySelector(".completion-owed, input")?.tagName).toBe("UL");
  });

  it("drops the answer to a text that was replaced while it was out", async () => {
    let answer: (value: unknown) => void = () => undefined;
    post.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await show(<FlowFileImport />);
    await press("파일로 만들기");
    await write(host.querySelector("textarea")!, "{}");
    await press("검사");
    await write(host.querySelector("textarea")!, "다른 글");
    await act(async () => answer({ ok: true, data: GOOD }));
    expect(host.querySelector("textarea")?.value).toBe("다른 글");
  });
});

describe("JSON 받기", () => {
  it("waits for the editor's save and asks for nothing while a value is unsaved", async () => {
    const fetched = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetched);
    let unsaved: readonly unknown[] = [{ id: 1 }];
    const order: string[] = [];
    await show(
      <FlowFileDownload
        chipId={7}
        name="보기"
        onBeforeDownload={async () => {
          order.push(`flush, ${fetched.mock.calls.length} fetched`);
          return unsaved;
        }}
      />,
    );
    await press("JSON 받기");
    expect(fetched).not.toHaveBeenCalled();
    expect(host.querySelector("dialog[open]")?.textContent).toContain(
      "아직 저장되지 않은 값이 있습니다. 저장된 뒤 다시 받아 주세요.",
    );
    await press("닫기");

    unsaved = [];
    await press("JSON 받기");
    expect(order).toEqual(["flush, 0 fetched", "flush, 0 fetched"]);
    expect(fetched).toHaveBeenCalledWith("/api/beta/flows/file/7");
    // A refusal is said here and leaves the designer on their page.
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("saves the text and says what it could not hold", async () => {
    const notices = [{ where: "1번째 스텝(식각) · 장비", path: null, says: "장비를 적지 못했습니다", value: '"식각기"' }];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ name: "보기", text: "{}\n", notices })));
    const saved: Blob[] = [];
    vi.stubGlobal("URL", { createObjectURL: (blob: Blob) => (saved.push(blob), "blob:x"), revokeObjectURL: () => undefined });
    view.HTMLAnchorElement.prototype.click = () => undefined;
    await show(<FlowFileDownload chipId={7} name="보기" onBeforeDownload={async () => []} />);
    await press("JSON 받기");
    expect(await saved[0].text()).toBe("{}\n");
    expect(host.querySelector('[role="status"]')?.textContent).toContain('1번째 스텝(식각) · 장비: "식각기"');
  });
});

// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowToolsMenu from "@/app/(beta)/chips/[id]/FlowToolsMenu";
import PdfDownloadButton from "@/app/(beta)/PdfDownloadButton";
import BatchBar from "@/app/(beta)/loadings/BatchBar";
import SlotHoldings from "@/app/(beta)/slots/SlotHoldings";
import { estimateBatchExposure } from "../batch-exposure";
import type { SlotContents } from "../bookings";
import { downloadPdf, fileNameIn } from "./download";
import { loadingOf, stepPattern } from "./loading-fixture";

/** The presses that ask for a PDF: what they send first, what they say while it is made, and what they say when it is not. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));

let host: HTMLDivElement;
let root: Root;
let saved: string[];
let asked: string[];
let answer: () => Promise<Response>;

const pdf = () =>
  new Response(new Blob(["%PDF-"]), {
    headers: { "content-disposition": `attachment; filename="_.pdf"; filename*=UTF-8''${encodeURIComponent("시험 칩.pdf")}` },
  });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  saved = [];
  asked = [];
  answer = async () => pdf();
  vi.stubGlobal("fetch", (path: string) => {
    asked.push(path);
    return answer();
  });
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
    saved.push(this.download);
  };
  // jsdom draws a dialog and does not open one.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const show = (element: ReactElement) =>
  act(() => root.render(<LanguageProvider initialLang="ko">{element}</LanguageProvider>));
const buttons = () => [...host.querySelectorAll("button")];
const press = (name: string, at = 0) =>
  act(async () => buttons().filter((one) => one.textContent === name)[at].click());
const alert = () => host.querySelector('[role="alert"]')?.textContent ?? null;

describe("the download itself", () => {
  it("saves the file under the name the server gave it", async () => {
    expect(await downloadPdf("/x")).toBeNull();
    expect(saved).toEqual(["시험 칩.pdf"]);
  });

  it("answers why there is no file", async () => {
    answer = async () => Response.json({ error: { code: "not_found" } }, { status: 404 });
    expect(await downloadPdf("/x")).toBe("betaErrNotFound");
    answer = async () => new Response("oops", { status: 500 });
    expect(await downloadPdf("/x")).toBe("betaPdfFailed");
    answer = async () => Promise.reject(new TypeError("offline"));
    expect(await downloadPdf("/x")).toBe("betaPdfOffline");
    expect(saved).toEqual([]);
  });

  it("reads no name out of a header without one", () => {
    expect(fileNameIn(null)).toBeNull();
    expect(fileNameIn("attachment; filename*=UTF-8''%E0%A4%A")).toBeNull();
  });
});

describe("a PDF button", () => {
  it("says it is busy, takes no second press, and comes back", async () => {
    let finish: (response: Response) => void = () => {};
    answer = () => new Promise((resolve) => (finish = resolve));
    show(<PdfDownloadButton path="/api/x" />);
    await press("플로우 PDF");
    expect(buttons()[0].textContent).toBe("만드는 중...");
    expect(buttons()[0].getAttribute("aria-busy")).toBe("true");
    await press("만드는 중...");
    expect(asked).toEqual(["/api/x"]);
    await act(async () => finish(pdf()));
    expect(buttons()[0].textContent).toBe("플로우 PDF");
    expect(alert()).toBeNull();
  });

  it("says why it failed and can be pressed again", async () => {
    answer = async () => new Response("", { status: 500 });
    show(<PdfDownloadButton path="/api/x" />);
    await press("플로우 PDF");
    expect(alert()).toBe("PDF를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.");
    answer = async () => pdf();
    await press("플로우 PDF");
    expect(alert()).toBeNull();
    expect(saved).toHaveLength(1);
  });
});

describe("the button of a Batch that is being saved", () => {
  const loading = loadingOf({ patterns: [stepPattern("a", 1)] });
  const bar = (saving: boolean) => (
    <BatchBar loading={loading} summaries={[]} answer={estimateBatchExposure({ jobs: [] })} busy={saving} run={async () => true} />
  );
  const button = () => buttons().find((one) => /PDF|저장 중/.test(one.textContent ?? ""));

  it("takes no press and says why, and gives the saved Batch once it is", async () => {
    show(bar(true));
    expect(button()?.textContent).toBe("저장 중...");
    expect(button()?.getAttribute("aria-disabled")).toBe("true");
    await act(async () => button()?.click());
    expect(asked).toEqual([]);
    show(bar(false));
    expect(button()?.textContent).toBe("Batch PDF");
    expect(asked).toEqual([]);
    await act(async () => button()?.click());
    expect(asked).toEqual(["/api/beta/ebeam-jobs/1/pdf"]);
  });
});

describe("the flow's menu", () => {
  it.each(["플로우 PDF", "JSON 받기"])("keeps %s progress outside the three menu rows and ignores a second press", async (item) => {
    let finish!: (response: Response) => void;
    answer = () => new Promise((resolve) => (finish = resolve));
    show(<FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs={false} flush={async () => []} />);
    expect(host.querySelector('[aria-haspopup="menu"]')?.getAttribute("aria-label")).toBe("보기 · 플로우 도구");
    const menu = host.querySelector('[role="menu"]')!;
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((row) => row.textContent))
      .toEqual(["플로우 PDF", "링크 공유", "JSON 받기"]);
    expect(menu.textContent).not.toContain("공정 최종 완료");
    const status = host.querySelector('[role="status"]')!;
    expect(menu.contains(status)).toBe(false);
    expect(status.textContent).toBe("");
    await press(item);
    expect(menu.querySelector('[aria-busy="true"]')?.textContent).toBe(item);
    expect(host.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toContain(item.includes("PDF") ? "PDF" : "JSON");
    await press(item);
    expect(asked).toHaveLength(1);
    await act(async () => finish(new Response("", { status: 500 })));
    expect(status.textContent).toBe("");
    expect(alert()).toBeTruthy();
  });

  it.each(["플로우 PDF", "JSON 받기"])("returns from %s to the browser's focus or falls back to ⁝", async (item) => {
    answer = async () => new Response("", { status: 500 });
    show(<><input /><FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs={false} flush={async () => []} /></>);
    const field = host.querySelector("input")!;
    const trigger = host.querySelector('[aria-haspopup="menu"]')!;
    for (const state of ["typing", "lost", "closing"]) {
      await press(item);
      // jsdom has no native restoration. Chromium can still have focus on
      // 닫기 at the close event and lose it only when React removes the row.
      const dismiss = host.querySelector<HTMLButtonElement>("dialog[open] button")!;
      if (state === "typing") field.focus();
      else dismiss.focus();
      if (state === "lost") dismiss.blur();
      await press("닫기");
      expect(document.activeElement).toBe(state === "typing" ? field : trigger);
    }
  });

  it("asks nothing where there is no saved Job, and sends the unsaved edits first", async () => {
    const order: string[] = [];
    answer = async () => {
      order.push("pdf");
      return pdf();
    };
    const flush = async () => {
      order.push("flush");
      return [];
    };
    show(<FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs={false} flush={flush} />);
    await press("플로우 PDF");
    expect(order).toEqual(["flush", "pdf"]);
    expect(host.querySelector('input[type="checkbox"]')).toBeNull();
    expect(saved).toHaveLength(1);
  });

  it("asks whether to put the Jobs in, with yes already chosen", async () => {
    show(<FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs flush={async () => []} />);
    await press("플로우 PDF");
    expect(asked).toEqual([]);
    expect(host.querySelector<HTMLInputElement>('input[name="pdfIncludeJobs"]')?.checked).toBe(true);
    await press("PDF 받기");
    expect(asked).toEqual(["/api/beta/flows/7/pdf?jobs=1"]);
  });

  it("leaves the Jobs out where the box is cleared", async () => {
    show(<FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs flush={async () => []} />);
    await press("플로우 PDF");
    await act(async () => host.querySelector<HTMLInputElement>('input[name="pdfIncludeJobs"]')?.click());
    await press("PDF 받기");
    expect(asked).toEqual(["/api/beta/flows/7/pdf?jobs=0"]);
  });

  it("downloads nothing while an edit could not be saved, and says so", async () => {
    show(<FlowToolsMenu chipId={7} createdAt="" name="보기" hasJobs={false} flush={async () => [{ id: 1 }]} />);
    await press("플로우 PDF");
    expect(asked).toEqual([]);
    expect(alert()).toBe("아직 저장되지 않은 값이 있습니다. 저장된 뒤 다시 받아 주세요.");
  });
});

describe("the slot's button", () => {
  const contents: SlotContents = { tier: "readable", holdings: [], seats: null };
  const words = () => host.textContent ?? "";

  it("is there for the 담당자 of a slot with a saved Batch", async () => {
    show(<SlotHoldings contents={contents} jobBuilderSlotId={4} hasSavedJobs lang="ko" />);
    await press("슬롯 Job PDF");
    expect(asked).toEqual(["/api/beta/slots/4/jobs-pdf"]);
  });

  it("gives way to where Jobs are made while none is saved", () => {
    show(<SlotHoldings contents={contents} jobBuilderSlotId={4} hasSavedJobs={false} lang="ko" />);
    expect(buttons().map((one) => one.textContent)).toEqual(["모의 JobMaker"]);
    expect(words()).toContain("아직 저장된 Job이 없습니다.");
  });

  it("is not drawn for a reader who does not run the slot", () => {
    show(<SlotHoldings contents={{ tier: "listed", holdings: [] }} jobBuilderSlotId={null} lang="ko" />);
    expect(buttons()).toEqual([]);
    expect(words()).not.toContain("Job");
  });
});

import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FeatureGuide from "@/app/(beta)/guide/FeatureGuide";
import GuideButton from "@/app/(beta)/guide/GuideButton";
import GuideDialog from "@/app/(beta)/guide/GuideDialog";
import { LanguageProvider } from "@/components/LanguageContext";
import { translate } from "@/lib/i18n";
import { GUIDE_DECKS, type GuideFeature } from "./guides";
import { GUIDE_READ, guideSeenKey, noteSuggestedBatch } from "./guide-seen";

/**
 * 기능 신규 이용자에 대한 팝업 형태의 사용법 안내서 제공. It opens by itself the
 * first time an account reaches a feature, and from the ? beside the heading
 * whenever it is asked for.
 */

const NEXT = "다음";
const BACK = "이전";
const DONE = "알겠습니다";

let dom: JSDOM;
let root: Root;
let client: typeof import("react-dom/client");

beforeEach(async () => {
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>", {
    url: "http://lab.example/",
    pretendToBeVisual: true,
  });
  const view = dom.window;
  view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new view.Event("close"));
  };
  // jsdom does not say how a page was reached, and the note of a Job just made asks.
  Object.assign(view.performance, { getEntriesByType: () => [{ type: "navigate" }] });
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", view.document);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("requestAnimationFrame", view.requestAnimationFrame.bind(view));
  vi.stubGlobal("cancelAnimationFrame", view.cancelAnimationFrame.bind(view));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // React asks the document what input events it supports as the module loads.
  client = await import("react-dom/client");
  root = client.createRoot(view.document.getElementById("root")!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  vi.unstubAllGlobals();
});

const popup = () => dom.window.document.querySelector("dialog[open]");
const heading = () => popup()?.querySelector("h2")?.textContent ?? null;
const first = (deck: keyof typeof GUIDE_DECKS) => translate(GUIDE_DECKS[deck][0].heading, "ko");
const help = () => dom.window.document.querySelector<HTMLElement>("[aria-haspopup=dialog]")!;
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 40))));

function page(
  { feature = "chips", readerId = 7, batchId }: { feature?: GuideFeature; readerId?: number; batchId?: number | null },
  children: ReactNode = null,
) {
  return (
    <LanguageProvider initialLang="ko">
      <FeatureGuide feature={feature} readerId={readerId} batchId={batchId}>
        <GuideButton />
        {children}
      </FeatureGuide>
    </LanguageProvider>
  );
}

/** Arrives at a page as a navigation does: whatever stood there goes, and this one mounts. */
async function arrive(asked: Parameters<typeof page>[0] = {}, children: ReactNode = null) {
  await act(async () => root.render(null));
  await act(async () => root.render(page(asked, children)));
  await settle();
}

async function press(name: string, detail = 1) {
  const found = [...(popup()?.querySelectorAll<HTMLElement>("button") ?? [])].find(
    (one) => (one.getAttribute("aria-label") ?? one.textContent) === name,
  );
  if (found === undefined) throw new Error(`no button ${name}`);
  await act(async () => {
    found.focus(); // A real press leaves the focus on what it pressed.
    found.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, detail }));
  });
}

async function escape() {
  await act(async () => (popup() as HTMLDialogElement).close());
}

describe("the guide on a first visit", () => {
  it.each(["chips", "layouts", "slots", "loadings"] as const)("opens %s at its first card", async (feature) => {
    await arrive({ feature });
    expect(heading()).toBe(first(feature));
  });

  it("stays away once it has been closed, whichever way it was closed", async () => {
    const ways = {
      cross: () => press("내 공정 안내 · 닫기"),
      escape,
      done: async () => {
        await press(NEXT);
        await press(NEXT);
        await press(DONE);
      },
    };
    for (const [readerId, close] of Object.values(ways).entries()) {
      await arrive({ readerId });
      expect(popup()).not.toBeNull();
      await close();
      expect(popup()).toBeNull();
      await arrive({ readerId });
      expect(popup()).toBeNull();
    }
  });

  it("is still there for the next account on the same browser", async () => {
    await arrive({ readerId: 7 });
    await escape();
    await arrive({ readerId: 8 });
    expect(heading()).toBe(first("chips"));
  });

  it("does not open where the browser cannot record the reading, and ? still does", async () => {
    dom.window.Storage.prototype.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    await arrive();
    expect(popup()).toBeNull();
    await act(async () => help().click());
    expect(heading()).toBe(first("chips"));
    await escape();
    expect(popup()).toBeNull();
  });

  it("gives way to another popup, and does not come late when that one shuts", async () => {
    await arrive({}, <dialog open id="other" />);
    expect(popup()?.id).toBe("other");
    await act(async () => popup()!.removeAttribute("open"));
    await settle();
    expect(popup()).toBeNull();
    await arrive();
    expect(heading()).toBe(first("chips"));
  });

  it("does not take the page from someone already typing", async () => {
    await arrive({}, <input autoFocus aria-label="칩 이름" />);
    expect(dom.window.document.activeElement?.tagName).toBe("INPUT");
    expect(popup()).toBeNull();
  });

  it("does not come down on someone who typed before the page was ready and moved on", async () => {
    await act(async () => root.unmount());
    const host = dom.window.document.getElementById("root")!;
    const element = page(
      {},
      <main>
        <input aria-label="태그 검색" value="" onChange={() => {}} />
        <button type="button">만든 날짜순</button>
      </main>,
    );
    host.innerHTML = renderToString(element);
    host.querySelector<HTMLInputElement>("main input")!.value = "xyz";
    await act(async () => {
      root = client.hydrateRoot(host, element);
    });
    await settle();
    expect(popup()).toBeNull();
    expect(host.querySelector<HTMLInputElement>("main input")!.value).toBe("xyz");
    await arrive();
    expect(heading()).toBe(first("chips"));
  });

  it("hydrates what the server drew, with no popup in it", async () => {
    await act(async () => root.unmount());
    const host = dom.window.document.getElementById("root")!;
    const element = page({});
    host.innerHTML = renderToString(element);
    expect(host.querySelector("dialog")?.hasAttribute("open")).toBe(false);
    expect(host.querySelector("dialog")?.childElementCount).toBe(0);
    const problems: unknown[] = [];
    await act(async () => {
      root = client.hydrateRoot(host, element, { onRecoverableError: (error) => problems.push(error) });
    });
    await settle();
    expect(problems).toEqual([]);
    expect(heading()).toBe(first("chips"));
  });
});

describe("the ? beside the heading", () => {
  it("is named for its feature and always opens the first card", async () => {
    await arrive();
    await press(NEXT);
    await escape();
    expect(help().getAttribute("aria-label")).toBe("내 공정 안내");
    await act(async () => help().click());
    expect(heading()).toBe(first("chips"));
  });

  it("holds the focus after the guide closes, though nobody pressed it", async () => {
    await arrive();
    await escape();
    expect(dom.window.document.activeElement).toBe(help());
  });
});

describe("the cards", () => {
  it.each(["ko", "en"] as const)("draws every card and marks its controls in %s", (lang) => {
    expect(GUIDE_DECKS.chips).toHaveLength(3);
    for (const deck of Object.values(GUIDE_DECKS)) {
      for (const card of deck) {
        const markup = renderToString(
          <LanguageProvider initialLang={lang}>
            <GuideDialog open name="Guide" cards={[card]} onClose={() => {}} />
          </LanguageProvider>,
        );
        const fragment = JSDOM.fragment(markup);
        const svg = fragment.querySelector(".guide-figure[aria-hidden=true] svg");
        expect(svg?.querySelector("text")).toBeTruthy();
        if (lang === "en") expect(svg?.textContent).not.toMatch(/[가-힣]/);
        const paragraphs = [...fragment.querySelectorAll(".guide-card p")];
        expect(paragraphs.map((p) => p.textContent)).toEqual(card.lines.map((key) => translate(key, lang)));
        if (card.figure === "slotBooking") {
          expect(paragraphs.flatMap((p) => [...p.querySelectorAll("strong")].map((s) => s.textContent))).toEqual(
            lang === "ko" ? ["슬롯 고르기", "확인", "이 슬롯에 예약"] : ["Pick a slot", "Confirm", "Book into this slot"],
          );
        }
      }
    }
  });

  it("start on the press that goes on", async () => {
    await arrive();
    expect(dom.window.document.activeElement?.textContent).toBe(NEXT);
  });

  it("read the new card out and keep the focus on a press that is there", async () => {
    await arrive();
    const spoken = popup()!.querySelector("h2")!.closest("[aria-live=polite]")!;
    await press(NEXT);
    expect(spoken.isConnected).toBe(true);
    expect(spoken.textContent).toContain(translate(GUIDE_DECKS.chips[1]!.heading, "ko"));
    expect(dom.window.document.activeElement?.textContent).toBe(NEXT);
    await press(NEXT);
    expect(spoken.textContent).toContain("실측값");
    expect(dom.window.document.activeElement?.textContent).toBe(DONE);
    await press(BACK);
    await press(BACK);
    expect(heading()).toBe(first("chips"));
    expect(dom.window.document.activeElement?.textContent).toBe(NEXT);
  });

  it("do not let a double click on 다음 close the last card unread", async () => {
    await arrive();
    await press(NEXT);
    await press(NEXT);
    await press(DONE, 2);
    expect(popup()).not.toBeNull();
    await press(DONE);
    expect(popup()).toBeNull();
  });

  it("puts the rules before uploading, then explains which layout to choose after adding marks", async () => {
    await arrive({ feature: "layouts" });
    expect(popup()?.textContent).toContain("1 / 3");
    expect(heading()).toContain("규약");
    expect(popup()?.querySelector(".guide-card strong")?.textContent).toBe(translate("betaLayoutRulesHeading", "ko"));
    await press(NEXT);
    expect(heading()).toBe(translate("betaGuideLayoutsUpload", "ko"));
    await press(NEXT);
    expect(popup()?.textContent).toContain("3 / 3");
    const marks = popup()?.querySelector(".guide-card");
    expect(marks?.querySelector("strong")?.textContent).toBe(translate("betaLayoutsMarks", "ko"));
    expect(marks?.textContent).toContain("새 레이아웃");
    expect(marks?.textContent).toContain("같은 좌표");
    await press(BACK);
    expect(popup()?.textContent).toContain("2 / 3");
    await press(NEXT);
    await press(DONE);
    expect(popup()).toBeNull();
  });
});

describe("모의 JobMaker", () => {
  const RESULT = first("suggestedJob");
  const MAKE = first("loadings");

  it("reads the result to someone who has just had it made, and from ? on that screen", async () => {
    noteSuggestedBatch(41);
    await arrive({ feature: "loadings", batchId: 41 });
    expect(heading()).toBe(RESULT);
    expect(popup()?.querySelector(".meta, .guide-progress")).toBeNull();
    expect(dom.window.document.activeElement?.textContent).toBe(DONE);
    await press(DONE);
    await act(async () => help().click());
    expect(heading()).toBe(RESULT);
  });

  it("is about making one again after a reload or a way back", async () => {
    noteSuggestedBatch(41);
    await arrive({ feature: "loadings", batchId: 41 });
    await escape();
    await arrive({ feature: "loadings", batchId: 41 });
    expect(popup()).toBeNull();
    await act(async () => help().click());
    expect(heading()).toBe(MAKE);
  });

  it("is about making one when the browser brings the page back whole", async () => {
    noteSuggestedBatch(41);
    await arrive({ feature: "loadings", batchId: 41 });
    await escape();
    const back = Object.assign(new dom.window.Event("pageshow"), { persisted: true });
    await act(async () => void dom.window.dispatchEvent(back));
    await act(async () => help().click());
    expect(heading()).toBe(MAKE);
  });

  it("does not take a Batch that is merely there for one just made", async () => {
    await arrive({ feature: "loadings", batchId: 41 });
    expect(heading()).toBe(MAKE);
  });

  it("forgets the result once another Batch is on screen", async () => {
    noteSuggestedBatch(41);
    await arrive({ feature: "loadings", batchId: 41 });
    await escape();
    await act(async () => root.render(page({ feature: "loadings", batchId: 42 })));
    await act(async () => root.render(page({ feature: "loadings", batchId: 41 })));
    await act(async () => help().click());
    expect(heading()).toBe(MAKE);
  });

  it("counts either set as the one reading", async () => {
    noteSuggestedBatch(41);
    await arrive({ feature: "loadings", batchId: 41 });
    await escape();
    await arrive({ feature: "loadings", batchId: null });
    expect(popup()).toBeNull();
  });
});

describe("the same guide in two tabs", () => {
  /** What another tab's reading looks like from here: the record is there and this tab is told. */
  async function readElsewhere() {
    const key = guideSeenKey(7, "chips");
    dom.window.localStorage.setItem(key, GUIDE_READ);
    const told = new dom.window.StorageEvent("storage", { key, newValue: GUIDE_READ });
    await act(async () => void dom.window.dispatchEvent(told));
  }

  it("closes the one that opened by itself, moving no focus and writing nothing", async () => {
    await arrive();
    const wrote = vi.spyOn(dom.window.Storage.prototype, "setItem");
    await readElsewhere();
    expect(popup()).toBeNull();
    expect(dom.window.document.activeElement).not.toBe(help());
    expect(wrote).toHaveBeenCalledOnce(); // The other tab's own.
    await act(async () => help().click());
    await escape();
    expect(dom.window.document.activeElement).toBe(help());
  });

  it("leaves one asked for from the ? where it is", async () => {
    await arrive();
    await escape();
    await act(async () => help().click());
    await readElsewhere();
    expect(heading()).toBe(first("chips"));
  });
});

/** The browser presses a button again for every repeat of a held Enter, unless the keydown is turned down. */
it("hears the first Enter and not its repeats, on the cards, the cross and the ?", async () => {
  const pressed = (on: Element, key: string, repeat: boolean) =>
    on.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key, repeat, bubbles: true, cancelable: true }));
  await arrive();
  const controls = [...popup()!.querySelectorAll("button"), help()];
  expect(controls.length).toBeGreaterThan(2);
  for (const control of controls) {
    expect(pressed(control, "Enter", false)).toBe(true);
    expect(pressed(control, "Enter", true)).toBe(false);
    expect(pressed(control, "Tab", true)).toBe(true);
  }
});

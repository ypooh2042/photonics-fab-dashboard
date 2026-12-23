import { readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimGuide,
  GUIDE_READ,
  GUIDE_SEEN_PREFIX,
  guideSeenKey,
  markGuideRead,
  noteSuggestedBatch,
  onGuideReadElsewhere,
  pageIsTaken,
  takeSuggestedBatch,
} from "./guide-seen";

let dom: JSDOM;

beforeEach(() => {
  dom = new JSDOM("", { url: "http://lab.example/" });
  vi.stubGlobal("window", dom.window);
  arrivedBy("navigate");
});

afterEach(() => {
  dom.window.close();
  vi.unstubAllGlobals();
});

/** Makes this document one the browser began `agoMs` ago in this way. jsdom knows neither. */
function arrivedBy(type: NavigationTimingType, agoMs = 0) {
  const performance = { now: () => agoMs, getEntriesByType: () => [{ type }] };
  Object.defineProperty(dom.window, "performance", { configurable: true, value: performance });
}

describe("which guides an account has read in this browser", () => {
  it("offers a guide until it is read, and not after", () => {
    expect(claimGuide(7, "chips")).toBe(true);
    expect(claimGuide(7, "chips")).toBe(true);
    markGuideRead(7, "chips");
    expect(claimGuide(7, "chips")).toBe(false);
  });

  it("keeps one person's reading from another's, and one feature's from another's", () => {
    markGuideRead(7, "chips");
    expect(claimGuide(8, "chips")).toBe(true);
    expect(claimGuide(77, "chips")).toBe(true);
    expect(claimGuide(7, "slots")).toBe(true);
  });

  it("takes a value it did not write as unread, and the next close mends it", () => {
    dom.window.localStorage.setItem(guideSeenKey(7, "chips"), '{"half":');
    expect(claimGuide(7, "chips")).toBe(true);
    markGuideRead(7, "chips");
    expect(claimGuide(7, "chips")).toBe(false);
  });

  it("offers nothing where the browser refuses to write", () => {
    dom.window.Storage.prototype.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(claimGuide(7, "chips")).toBe(false);
    expect(() => markGuideRead(7, "chips")).not.toThrow();
  });

  it("offers nothing where a write is dropped in silence", () => {
    dom.window.Storage.prototype.setItem = () => {};
    expect(claimGuide(7, "chips")).toBe(false);
  });

  it("offers nothing where writes begin to be dropped after a guide was left open", () => {
    expect(claimGuide(7, "chips")).toBe(true);
    dom.window.Storage.prototype.setItem = () => {};
    expect(claimGuide(7, "chips")).toBe(false);
    dom.window.Storage.prototype.removeItem = () => {};
    expect(claimGuide(7, "chips")).toBe(false);
  });

  it("offers nothing where reaching the storage throws", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("SecurityError");
      },
    });
    expect(claimGuide(7, "chips")).toBe(false);
    expect(() => markGuideRead(7, "chips")).not.toThrow();
  });
});

describe("the Batch 추천 Job 생성 has just made", () => {
  it("is told once", () => {
    noteSuggestedBatch(41);
    expect(takeSuggestedBatch()).toBe(41);
    expect(takeSuggestedBatch()).toBeNull();
  });

  it("waits for a page that is slow to arrive, and not for a later one", () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ["Date"] });
    try {
      noteSuggestedBatch(41);
      vi.advanceTimersByTime(90_000);
      arrivedBy("navigate", 89_990); // Left at once, a minute and a half on the way.
      expect(takeSuggestedBatch()).toBe(41);
      noteSuggestedBatch(41);
      vi.advanceTimersByTime(90_000);
      arrivedBy("navigate", 300); // Opened a minute and a half later.
      expect(takeSuggestedBatch()).toBeNull();
      expect(dom.window.sessionStorage).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is thrown away by a reload", () => {
    noteSuggestedBatch(41);
    arrivedBy("reload");
    expect(takeSuggestedBatch()).toBeNull();
    arrivedBy("navigate");
    expect(takeSuggestedBatch()).toBeNull();
  });

  it("is nobody's when nothing was made or the note is not an id", () => {
    expect(takeSuggestedBatch()).toBeNull();
    for (const broken of ["", "abc", "41", `-1@${Date.now()}`, `1.5@${Date.now()}`, "41@soon"]) {
      dom.window.sessionStorage.setItem("fab-suggested-batch", broken);
      expect(takeSuggestedBatch()).toBeNull();
    }
  });

  it("stops nobody where the browser keeps no session", () => {
    vi.stubGlobal("window", {
      get sessionStorage(): Storage {
        throw new Error("SecurityError");
      },
    });
    expect(() => noteSuggestedBatch(41)).not.toThrow();
    expect(takeSuggestedBatch()).toBeNull();
  });
});

describe("whether somebody already has the page", () => {
  const page = (markup: string) => {
    dom.window.document.body.innerHTML = `<header><a href="/chips">내 공정</a></header><main>${markup}</main>`;
    return dom.window.document;
  };
  const focus = (selector: string) => dom.window.document.querySelector<HTMLElement>(selector)!.focus();

  it("leaves the page to somebody whose focus is in it, and not to one still on the bar", () => {
    const untouched = page("<input><button>만든 날짜순</button>");
    expect(pageIsTaken(untouched)).toBe(false);
    focus("a");
    expect(pageIsTaken(untouched)).toBe(false);
    focus("button");
    expect(pageIsTaken(untouched)).toBe(true);
  });

  it.each(["input", "textarea"])("leaves it to somebody who typed in the %s and went elsewhere", (box) => {
    const typed = page(`<${box}></${box}>`);
    typed.querySelector<HTMLInputElement | HTMLTextAreaElement>(box)!.value = "xyz";
    expect(typed.activeElement).toBe(typed.body);
    expect(pageIsTaken(typed)).toBe(true);
  });

  it("does not take what the page itself filled in for typing", () => {
    expect(
      pageIsTaken(
        page('<input value="xyz"><input type="checkbox" checked><input type="radio"><textarea>메모</textarea>'),
      ),
    ).toBe(false);
  });
});

it("hears a reading of that guide by that account in another tab, and only that", () => {
  const heard = vi.fn();
  const stop = onGuideReadElsewhere(7, "chips", heard);
  const elsewhere = (key: string | null, newValue: string | null) =>
    dom.window.dispatchEvent(new dom.window.StorageEvent("storage", { key, newValue }));
  elsewhere(guideSeenKey(7, "chips"), "open");
  elsewhere(guideSeenKey(8, "chips"), GUIDE_READ);
  elsewhere(guideSeenKey(7, "slots"), GUIDE_READ);
  elsewhere(null, null);
  expect(heard).not.toHaveBeenCalled();
  elsewhere(guideSeenKey(7, "chips"), GUIDE_READ);
  expect(heard).toHaveBeenCalledOnce();
  stop();
  elsewhere(guideSeenKey(7, "chips"), GUIDE_READ);
  expect(heard).toHaveBeenCalledOnce();
});


/** The harness answers "read" for every account, so it has to spell the key and the value as this module does. */
it("is what the verification harness pre-answers", () => {
  const wrapper = readFileSync(
    path.resolve(import.meta.dirname, "../../../../.claude/skills/verify-fab-dashboard/playwright.mjs"),
    "utf8",
  );
  expect(guideSeenKey(7, "chips").startsWith(GUIDE_SEEN_PREFIX)).toBe(true);
  expect(wrapper).toContain(JSON.stringify(GUIDE_SEEN_PREFIX));
  expect(wrapper).toContain(JSON.stringify(GUIDE_READ));
});

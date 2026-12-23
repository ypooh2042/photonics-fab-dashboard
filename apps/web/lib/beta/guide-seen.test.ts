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
  takeSuggestedBatch,
} from "./guide-seen";

let dom: JSDOM;

beforeEach(() => {
  dom = new JSDOM("", { url: "http://lab.example/" });
  vi.stubGlobal("window", dom.window);
});

afterEach(() => {
  dom.window.close();
  vi.unstubAllGlobals();
});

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

  it("is nobody's when nothing was made or the note is not an id", () => {
    expect(takeSuggestedBatch()).toBeNull();
    for (const broken of ["", "abc", "-1", "1.5"]) {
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

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import {
  MAX_NOTICE_BODY,
  MAX_NOTICE_LINES,
  NOTICE_ATTACHMENTS,
  NOTICE_ATTACHMENT_RULES,
  NOTICE_LISTS,
  NOTICE_LIST_KEYS,
  NOTICE_LIST_RULES,
  markersBalanced,
  noticeLineSchema,
  noticeListAllows,
  noticeListClass,
  noticeLinesSchema,
  noticeListParamSchema,
  noticeSpans,
} from "./notice-lists";

/**
 * The emphasis marker and the four lists, with no database in sight.
 *
 * The marker's cases are the whole reason this file is first in the sequence.
 * It is the only thing on this surface that turns stored content into markup,
 * so what it can and cannot produce is the security property of the feature
 * rather than a formatting detail.
 */

const STYLESHEET = readFileSync(
  path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
  "utf8",
);

const text = (body: string) => noticeSpans(body).map((span) => span.text).join("");

describe("the emphasis marker", () => {
  it("leaves a sentence with no marker as one plain run", () => {
    expect(noticeSpans("칩 크기는 22mm x 22mm 고정입니다.")).toEqual([
      { bold: false, text: "칩 크기는 22mm x 22mm 고정입니다." },
    ]);
  });

  it("bolds the run between one pair", () => {
    expect(noticeSpans("의뢰 시에는 **반드시** 규약을 따릅니다.")).toEqual([
      { bold: false, text: "의뢰 시에는 " },
      { bold: true, text: "반드시" },
      { bold: false, text: " 규약을 따릅니다." },
    ]);
  });

  it("bolds every pair when a sentence has several", () => {
    expect(noticeSpans("**one** and **two** and **three**")).toEqual([
      { bold: true, text: "one" },
      { bold: false, text: " and " },
      { bold: true, text: "two" },
      { bold: false, text: " and " },
      { bold: true, text: "three" },
    ]);
  });

  /**
   * A marker at either end would otherwise leave an empty run, and an empty
   * <strong> is an element with no content that a screen reader still walks
   * into.
   */
  it("leaves no empty run at either end of the sentence", () => {
    expect(noticeSpans("**front** of it")).toEqual([
      { bold: true, text: "front" },
      { bold: false, text: " of it" },
    ]);
    expect(noticeSpans("end of **it**")).toEqual([
      { bold: false, text: "end of " },
      { bold: true, text: "it" },
    ]);
  });

  it("drops a pair with nothing inside it rather than rendering an empty strong", () => {
    expect(noticeSpans("a****b")).toEqual([
      { bold: false, text: "a" },
      { bold: false, text: "b" },
    ]);
  });

  it("renders nothing at all for an empty sentence", () => {
    expect(noticeSpans("")).toEqual([]);
  });

  /**
   * The point of the whole design. Nothing in a stored sentence can become
   * markup, because the renderer emits text nodes and React escapes them, so
   * the parser's job is only to preserve the characters.
   */
  it("carries HTML through as the characters that were stored", () => {
    const body = "<script>alert(1)</script> and <b>x</b>";
    expect(noticeSpans(body)).toEqual([{ bold: false, text: body }]);
    expect(text(body)).toBe(body);
  });

  it("preserves every character of a sentence it splits", () => {
    const body = "앞 **가운데** 뒤";
    expect(text(body)).toBe("앞 가운데 뒤");
  });
});

describe("whether the markers pair up", () => {
  it("accepts no markers, one pair and several pairs", () => {
    expect(markersBalanced("plain")).toBe(true);
    expect(markersBalanced("a **b** c")).toBe(true);
    expect(markersBalanced("**a** b **c**")).toBe(true);
  });

  it("accepts a pair with nothing inside it", () => {
    expect(markersBalanced("a****b")).toBe(true);
  });

  it("refuses an odd count, which is what a half-bolded page looks like", () => {
    expect(markersBalanced("a **b")).toBe(false);
    expect(markersBalanced("**a** b **c")).toBe(false);
  });
});

describe("the four lists", () => {
  it("names a dictionary heading for every list, in both languages", () => {
    for (const rule of NOTICE_LIST_RULES) {
      expect(dictionary[rule.headingKey].ko.length, rule.key).toBeGreaterThan(0);
      expect(dictionary[rule.headingKey].en.length, rule.key).toBeGreaterThan(0);
    }
  });

  it("keys every rule on itself, so a lookup cannot answer about another list", () => {
    for (const key of NOTICE_LIST_KEYS) expect(NOTICE_LISTS[key].key).toBe(key);
  });

  it("names only marker classes the stylesheet defines", () => {
    for (const rule of NOTICE_LIST_RULES) {
      expect(STYLESHEET, rule.key).toContain(`.${noticeListClass(rule.marker)} {`);
    }
  });

  /**
   * The owner's constraint written as a test. Each attachment is a fact about
   * one machine's work: base.gds, the e-beam field pitch and the dicing mark
   * about a layout, the two dicing request forms about the dicing saw, and
   * nothing at all about the oxide furnace or the e-beam cadence. The mark is
   * the one that reads as though it belongs under the dicing heading, and 0048
   * says why it does not.
   */
  it("allows each attachment on the one list its rule names and on no other", () => {
    expect(NOTICE_LISTS.layout_rules.attachments).toEqual(["base_gds", "field_pitch", "mark_gds"]);
    expect(NOTICE_LISTS.dicing.attachments).toEqual(["dicing_request_example_pptx", "dicing_request_example_pdf"]);
    for (const key of ["ebeam", "oxide"] as const) {
      expect(NOTICE_LISTS[key].attachments, key).toEqual([]);
    }

    for (const attachment of NOTICE_ATTACHMENTS) {
      const allowed = NOTICE_ATTACHMENT_RULES[attachment].listKey;
      for (const key of NOTICE_LIST_KEYS) {
        expect(noticeListAllows(key, attachment), `${key}/${attachment}`).toBe(key === allowed);
      }
    }
  });

  it("names a dictionary label for every attachment, in both languages", () => {
    for (const attachment of NOTICE_ATTACHMENTS) {
      const { labelKey } = NOTICE_ATTACHMENT_RULES[attachment];
      expect(dictionary[labelKey].ko.length, attachment).toBeGreaterThan(0);
      expect(dictionary[labelKey].en.length, attachment).toBeGreaterThan(0);
    }
  });
});

describe("what the write boundary accepts", () => {
  const line = (over: Record<string, unknown> = {}) => ({
    bodyKo: "한국어 문장",
    bodyEn: "An English sentence",
    attachment: null,
    ...over,
  });

  it("takes a line in both languages with no attachment", () => {
    expect(noticeLineSchema.parse(line())).toEqual(line());
  });

  it("refuses a blank body in either language", () => {
    expect(noticeLineSchema.safeParse(line({ bodyKo: "" })).success).toBe(false);
    expect(noticeLineSchema.safeParse(line({ bodyEn: "" })).success).toBe(false);
    expect(noticeLineSchema.safeParse(line({ bodyEn: "   " })).success).toBe(false);
  });

  it("refuses a body past the length bound and takes one at it", () => {
    expect(noticeLineSchema.safeParse(line({ bodyKo: "가".repeat(MAX_NOTICE_BODY) })).success).toBe(true);
    expect(noticeLineSchema.safeParse(line({ bodyKo: "가".repeat(MAX_NOTICE_BODY + 1) })).success).toBe(
      false,
    );
  });

  it("refuses an odd marker count", () => {
    expect(noticeLineSchema.safeParse(line({ bodyKo: "앞 **뒤" })).success).toBe(false);
    expect(noticeLineSchema.safeParse(line({ bodyEn: "front **back" })).success).toBe(false);
  });

  it("refuses an attachment nothing renders, and takes the two that do", () => {
    expect(noticeLineSchema.safeParse(line({ attachment: "pdf" })).success).toBe(false);
    for (const attachment of NOTICE_ATTACHMENTS) {
      expect(noticeLineSchema.safeParse(line({ attachment })).success, attachment).toBe(true);
    }
  });

  it("refuses a line that leaves the attachment field out, rather than defaulting it away", () => {
    expect(noticeLineSchema.safeParse({ bodyKo: "가", bodyEn: "a" }).success).toBe(false);
  });

  it("takes an empty list, because a list with no lines renders no section", () => {
    expect(noticeLinesSchema.parse({ lines: [] })).toEqual({ lines: [] });
  });

  it("refuses more lines than one list holds and takes that many", () => {
    const lines = (count: number) => ({ lines: Array.from({ length: count }, () => line()) });
    expect(noticeLinesSchema.safeParse(lines(MAX_NOTICE_LINES)).success).toBe(true);
    expect(noticeLinesSchema.safeParse(lines(MAX_NOTICE_LINES + 1)).success).toBe(false);
  });

  it("refuses a list key no build has heard of", () => {
    expect(noticeListParamSchema.safeParse({ listKey: "layout_rules" }).success).toBe(true);
    expect(noticeListParamSchema.safeParse({ listKey: "furnace" }).success).toBe(false);
  });
});

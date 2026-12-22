import { describe, expect, it } from "vitest";
import {
  blankDraft,
  changedLists,
  draftsOf,
  noticeProblem,
  sameLines,
  viewOf,
  type NoticeLineView,
} from "./notice-draft";
import { MAX_NOTICE_LINES, NOTICE_LIST_KEYS, type NoticeListKey } from "./notice-lists";

const line = (ko: string, attachment: NoticeLineView["attachment"] = null): NoticeLineView => ({
  bodyKo: ko,
  bodyEn: `en ${ko}`,
  attachment,
});

function listing(overrides: Partial<Record<NoticeListKey, readonly NoticeLineView[]>> = {}) {
  return Object.fromEntries(
    NOTICE_LIST_KEYS.map((key) => [key, overrides[key] ?? [line(`${key} 하나`)]]),
  ) as Readonly<Record<NoticeListKey, readonly NoticeLineView[]>>;
}

describe("whether a list still says what was stored", () => {
  it("calls an untouched list unchanged, which is what stops a press rewriting it", () => {
    expect(sameLines([line("하나"), line("둘")], [line("하나"), line("둘")])).toBe(true);
  });

  it("sees a reworded sentence", () => {
    expect(sameLines([line("하나")], [line("하나로")])).toBe(false);
  });

  it("sees a sentence reworded in the other language only", () => {
    const stored = [line("하나")];
    expect(sameLines([{ ...stored[0], bodyEn: "something else" }], stored)).toBe(false);
  });

  it("sees an attachment moved off a sentence", () => {
    expect(sameLines([line("하나", "base_gds")], [line("하나")])).toBe(false);
  });

  it("sees a swap of two sentences that between them say the same words", () => {
    expect(sameLines([line("하나"), line("둘")], [line("둘"), line("하나")])).toBe(false);
  });

  it("sees a sentence added and one removed", () => {
    expect(sameLines([line("하나"), line("둘")], [line("하나")])).toBe(false);
    expect(sameLines([], [line("하나")])).toBe(false);
  });

  it("calls two empty lists the same, so emptying a list twice is one write", () => {
    expect(sameLines([], [])).toBe(true);
  });

  it("ignores the client-side id, which no store has ever seen", () => {
    const stored = [line("하나"), line("둘")];
    expect(sameLines(draftsOf(stored).map(viewOf), stored)).toBe(true);
    expect(draftsOf(stored).map((draft) => draft.id)).not.toEqual(
      draftsOf(stored).map((draft) => draft.id),
    );
  });
});

describe("which lists one press sends", () => {
  it("sends nothing when nothing was touched, which is what makes a second press free", () => {
    const stored = listing();
    expect(changedLists(NOTICE_LIST_KEYS, stored, stored)).toEqual([]);
  });

  it("sends only the list that changed", () => {
    const stored = listing();
    const draft = { ...stored, oxide: [line("새 문장")] };
    expect(changedLists(NOTICE_LIST_KEYS, draft, stored)).toEqual(["oxide"]);
  });

  it("sends both lists when a change spans two sections, in registry order", () => {
    const stored = listing();
    const draft = { ...stored, dicing: [line("새 문장")], ebeam: [line("고친 문장")] };
    expect(changedLists(NOTICE_LIST_KEYS, draft, stored)).toEqual(["ebeam", "dicing"]);
  });
});

describe("the refusal a press can forecast", () => {
  it("passes a list every rule allows", () => {
    expect(noticeProblem("oxide", [line("하나"), line("둘")])).toBeNull();
  });

  it("passes an empty list, which renders no section rather than being illegal", () => {
    expect(noticeProblem("oxide", [])).toBeNull();
  });

  it("holds a list with a blank box in either language", () => {
    expect(noticeProblem("oxide", [{ bodyKo: "", bodyEn: "en", attachment: null }])).toBe("betaNoticeBlank");
    expect(noticeProblem("oxide", [{ bodyKo: "ko", bodyEn: "   ", attachment: null }])).toBe("betaNoticeBlank");
  });

  it("holds a list whose stars do not pair up", () => {
    expect(noticeProblem("oxide", [{ bodyKo: "**굵게", bodyEn: "en", attachment: null }])).toBe(
      "betaNoticeUnbalanced",
    );
    expect(noticeProblem("oxide", [{ bodyKo: "ko", bodyEn: "**bold", attachment: null }])).toBe(
      "betaNoticeUnbalanced",
    );
  });

  it("accepts stars that do pair up, so the only markup there is still works", () => {
    expect(noticeProblem("oxide", [{ bodyKo: "**굵게** 뒤", bodyEn: "**bold** after", attachment: null }])).toBeNull();
  });

  it("holds a list hanging one thing off two sentences", () => {
    expect(
      noticeProblem("layout_rules", [line("하나", "base_gds"), line("둘", "base_gds")]),
    ).toBe("betaNoticeAttachmentTwice");
  });

  it("allows the two different attachments on two sentences of the one list that has them", () => {
    expect(
      noticeProblem("layout_rules", [line("하나", "base_gds"), line("둘", "field_pitch")]),
    ).toBeNull();
  });

  /**
   * The rule the store used to hold a second copy of. It is unreachable from the
   * form, whose only attachment control is built from the list's own
   * `attachments`, so the generic refusal is the honest answer here.
   */
  it("holds an attachment on a list the registry does not allow it on", () => {
    expect(noticeProblem("oxide", [line("증착", "base_gds")])).toBe("betaErrInvalidInput");
  });

  it("holds a list longer than one may be", () => {
    const tooMany = Array.from({ length: MAX_NOTICE_LINES + 1 }, (_, index) => line(`문장 ${index}`));
    expect(noticeProblem("oxide", tooMany)).toBe("betaNoticeFull");
    expect(noticeProblem("oxide", tooMany.slice(1))).toBeNull();
  });

  it("names the blank before the unbalanced when a list has both", () => {
    expect(noticeProblem("oxide", [{ bodyKo: "", bodyEn: "**bold", attachment: null }])).toBe("betaNoticeBlank");
  });
});

describe("a blank line", () => {
  it("is empty in both languages and carries nothing, which is what the boxes open on", () => {
    const blank = blankDraft();
    expect(viewOf(blank)).toEqual({ bodyKo: "", bodyEn: "", attachment: null });
  });

  it("is held by the forecast until both boxes are filled", () => {
    expect(noticeProblem("oxide", [blankDraft()])).toBe("betaNoticeBlank");
  });

  it("gets an id no other line has, so a move keeps each box with its sentence", () => {
    expect(new Set([blankDraft().id, blankDraft().id, blankDraft().id]).size).toBe(3);
  });
});

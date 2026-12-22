import { describe, expect, it } from "vitest";
import { AccountError } from "./errors";
import {
  asNoticeEditorCaller,
  canEditNotices,
  type ActiveCaller,
  type NoticeEditorCaller,
} from "./session";

/**
 * 공정 관리자는 유의사항 페이지에서 "내용 수정" 버튼을 눌러서 내용을 수정할 수
 * 있도록 하는게 나을 듯. 일반 사용자는 버튼이 안 보이게 하고.
 */

function activeCaller(isSlotOperator: boolean, office: "admin" | "none" = "none"): ActiveCaller {
  return {
    userId: 1,
    username: "person_one",
    displayName: "Person One",
    displayNameEn: null,
    status: "active",
    office,
    isSlotOperator,
  } as unknown as ActiveCaller;
}

const designer = activeCaller(false);
const operator = activeCaller(true);
const admin = activeCaller(false, "admin");
const both = activeCaller(true, "admin");

describe("canEditNotices", () => {
  it("refuses an approved designer who holds neither capability", () => {
    expect(canEditNotices(designer)).toBe(false);
  });

  it("admits the slot operator, who is the 공정 관리자 whose procedure this is", () => {
    expect(canEditNotices(operator)).toBe(true);
  });

  it("admits the site admin who was never granted the capability", () => {
    expect(canEditNotices(admin)).toBe(true);
  });

  it("admits somebody holding both, which is neither half counted twice nor refused", () => {
    expect(canEditNotices(both)).toBe(true);
  });
});

describe("asNoticeEditorCaller", () => {
  it("refuses the designer with forbidden, which is the 403 the route answers", () => {
    expect(() => asNoticeEditorCaller(designer)).toThrow(AccountError);
    expect(() => asNoticeEditorCaller(designer)).toThrow("forbidden");
  });

  it("hands back the caller it was given for either capability", () => {
    expect(asNoticeEditorCaller(operator)).toBe(operator);
    expect(asNoticeEditorCaller(admin)).toBe(admin);
  });

  it("agrees with the predicate the page offers the button from, for every caller", () => {
    for (const caller of [designer, operator, admin, both]) {
      let narrowed = true;
      try {
        asNoticeEditorCaller(caller);
      } catch {
        narrowed = false;
      }
      expect(narrowed, caller.username).toBe(canEditNotices(caller));
    }
  });
});

describe("the brand", () => {
  it("will not let an unchecked ActiveCaller stand in for a notice editor", () => {
    const takesEditor = (editor: NoticeEditorCaller) => editor.userId;

    // @ts-expect-error an ActiveCaller has not been through the capability check
    expect(() => takesEditor(operator)).not.toThrow();
  });

  it("is a brand of its own rather than a narrowing of the office", () => {
    expect(asNoticeEditorCaller(operator).office).toBe("none");
  });
});

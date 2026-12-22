import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_NOTICE_BODY,
  MAX_NOTICE_LINES,
  NOTICE_ATTACHMENTS,
  NOTICE_ATTACHMENT_RULES,
  NOTICE_LISTS,
  NOTICE_LIST_KEYS,
} from "./notice-lists";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0028's constraints against notice-lists.ts, because the registry is a mirror
 * of them and a mirror that drifts is invisible in the worst way: the form
 * would offer an attachment the column refuses, or accept a list the column
 * has never heard of.
 *
 * Against a real migrated database rather than a hand-built table, since the
 * CHECK constraints and the partial unique index are the behavior under test.
 */

let fixture: MigratedDb;

function insert(
  listKey: string,
  position: number,
  over: { bodyKo?: string; bodyEn?: string; attachment?: string | null } = {},
) {
  fixture.db
    .prepare(
      `INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(listKey, position, over.bodyKo ?? "한국어", over.bodyEn ?? "English", over.attachment ?? null);
}

function clear(listKey: string) {
  fixture.db.prepare("DELETE FROM notice_lines WHERE list_key = ?").run(listKey);
}

function bodiesOf(listKey: string): { ko: string; en: string; attachment: string | null }[] {
  return (
    fixture.db
      .prepare("SELECT body_ko, body_en, attachment FROM notice_lines WHERE list_key = ? ORDER BY position")
      .all(listKey) as { body_ko: string; body_en: string; attachment: string | null }[]
  ).map((row) => ({ ko: row.body_ko, en: row.body_en, attachment: row.attachment }));
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("what the column accepts as a list", () => {
  it("accepts every key the registry names", () => {
    for (const key of NOTICE_LIST_KEYS) {
      clear(key);
      expect(() => insert(key, 0), key).not.toThrow();
    }
  });

  it("refuses a fifth list, which is the owner's constraint in the schema", () => {
    expect(() => insert("furnace", 0)).toThrow(/CHECK constraint failed/);
  });
});

describe("where an attachment may hang", () => {
  it("accepts each attachment on the one list its rule names", () => {
    for (const listKey of NOTICE_LIST_KEYS) {
      clear(listKey);
      for (const [index, attachment] of NOTICE_LISTS[listKey].attachments.entries()) {
        expect(() => insert(listKey, index, { attachment }), `${listKey}/${attachment}`).not.toThrow();
      }
    }
  });

  it("refuses an attachment on every other list, which is the paired half of the CHECK", () => {
    for (const attachment of NOTICE_ATTACHMENTS) {
      const allowed = NOTICE_ATTACHMENT_RULES[attachment].listKey;
      for (const key of NOTICE_LIST_KEYS.filter((candidate) => candidate !== allowed)) {
        clear(key);
        expect(() => insert(key, 0, { attachment }), `${key}/${attachment}`).toThrow(
          /CHECK constraint failed/,
        );
      }
    }
  });

  it("refuses an attachment nothing renders", () => {
    clear("layout_rules");
    expect(() => insert("layout_rules", 0, { attachment: "pdf" })).toThrow(/CHECK constraint failed/);
  });

  /** Two base.gds buttons on one page is not a state the lab has. */
  it("refuses the same attachment twice in one list", () => {
    clear("layout_rules");
    insert("layout_rules", 0, { attachment: "base_gds" });
    expect(() => insert("layout_rules", 1, { attachment: "base_gds" })).toThrow(/UNIQUE constraint failed/);
  });

  it("lets any number of lines carry no attachment at all", () => {
    clear("oxide");
    insert("oxide", 0);
    insert("oxide", 1);
    insert("oxide", 2);
    expect(bodiesOf("oxide")).toHaveLength(3);
  });
});

describe("the bounds the registry states", () => {
  it("refuses a body longer than MAX_NOTICE_BODY and takes one at it", () => {
    clear("oxide");
    expect(() => insert("oxide", 0, { bodyKo: "가".repeat(MAX_NOTICE_BODY) })).not.toThrow();
    expect(() => insert("oxide", 1, { bodyKo: "가".repeat(MAX_NOTICE_BODY + 1) })).toThrow(
      /CHECK constraint failed/,
    );
  });

  it("refuses a blank body in either language", () => {
    clear("oxide");
    expect(() => insert("oxide", 0, { bodyKo: "   " })).toThrow(/CHECK constraint failed/);
    expect(() => insert("oxide", 0, { bodyEn: "" })).toThrow(/CHECK constraint failed/);
  });

  /**
   * Positions are the array index of a whole-list replace, so they are
   * contiguous from zero and a bound on the position is the same statement as a
   * bound on the count.
   */
  it("refuses a position past MAX_NOTICE_LINES and a negative one", () => {
    clear("oxide");
    expect(() => insert("oxide", MAX_NOTICE_LINES - 1)).not.toThrow();
    expect(() => insert("oxide", MAX_NOTICE_LINES)).toThrow(/CHECK constraint failed/);
    expect(() => insert("oxide", -1)).toThrow(/CHECK constraint failed/);
  });

  it("refuses two lines at one position in one list, and allows the same position in two lists", () => {
    clear("oxide");
    clear("dicing");
    insert("oxide", 0);
    expect(() => insert("oxide", 0)).toThrow(/UNIQUE constraint failed/);
    expect(() => insert("dicing", 0)).not.toThrow();
  });
});

describe("what 0028 seeded", () => {
  it("fills every list the registry names", () => {
    for (const key of NOTICE_LIST_KEYS) expect(bodiesOf(key).length, key).toBeGreaterThan(0);
  });

  it("seeds the fifteen sentences the page shipped with, 0038's two and 0048's one", () => {
    expect(NOTICE_LIST_KEYS.flatMap((key) => bodiesOf(key))).toHaveLength(18);
    expect(bodiesOf("ebeam")).toHaveLength(3);
    expect(bodiesOf("layout_rules")).toHaveLength(7);
    expect(bodiesOf("oxide")).toHaveLength(3);
    expect(bodiesOf("dicing")).toHaveLength(5);
  });

  /**
   * The two sentences that were three dictionary keys each, because
   * `translate` returns a string and the dictionary holds no markup. Spelled
   * out here because these two are the only places the owner's wording and the
   * marker meet, so a transcription slip in the migration would show up as a
   * page that reads differently rather than as a failure anywhere else.
   */
  it("carries the marker on the two sentences that had a bold run", () => {
    expect(bodiesOf("ebeam")[2]).toEqual({
      ko: "전자빔 공정 의뢰 시에는 **반드시** 레이아웃 디자인 규약을 준수해야 합니다. 규약에 벗어난 레이아웃일 경우 담당자가 공정을 진행하지 않습니다.",
      en: "An e-beam commission **must** comply with the layout design rules. The process manager will not run a layout that departs from them.",
      attachment: null,
    });
    expect(bodiesOf("layout_rules")[1]).toEqual({
      ko: "레이아웃 디자인은 base.gds 위에서 디자인해 주셔야 합니다. **base.gds의 패턴은 수정하지 마세요.** 레이아웃을 완성한 뒤 base.gds와 병합하는 것을 추천합니다.",
      en: "Draw your layout on top of base.gds. **Do not modify the patterns in base.gds.** Merging with base.gds once your layout is finished is the recommended way.",
      attachment: "base_gds",
    });
  });

  it("hangs each of the rules list's three things off the rule that states it", () => {
    const rules = bodiesOf("layout_rules");
    expect(rules.map((rule) => rule.attachment)).toEqual([
      null,
      "base_gds",
      null,
      null,
      "field_pitch",
      null,
      "mark_gds",
    ]);
    expect(rules[4].ko).toContain("스티칭 에러");
    expect(rules[6].ko).toContain("다이싱 마크");
  });

  it("leaves every list with no attachment of its own free of them, as the registry says", () => {
    for (const key of NOTICE_LIST_KEYS) {
      if (NOTICE_LISTS[key].attachments.length > 0) continue;
      expect(
        bodiesOf(key).every((seeded) => seeded.attachment === null),
        key,
      ).toBe(true);
    }
  });

  /**
   * 0038 appends at the end of the dicing list rather than at a literal
   * position, so these two are last and each carries one document. A line holds
   * one attachment, which is why the example is two sentences.
   */
  it("hangs each dicing request form off a sentence of its own, at the end of the list", () => {
    expect(bodiesOf("dicing").map((line) => line.attachment)).toEqual([
      null,
      null,
      null,
      "dicing_request_example_pptx",
      "dicing_request_example_pdf",
    ]);
  });
});

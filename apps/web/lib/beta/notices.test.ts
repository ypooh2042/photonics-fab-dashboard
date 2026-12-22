import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountErrorCode } from "./errors";
import { NOTICE_LIST_KEYS, type NoticeAttachment } from "./notice-lists";
import type { NoticeEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The store, against a real migrated database, because what is under test is
 * one transaction and the constraints it writes through.
 *
 * The claim these cases defend is that the write is a whole-list replace. The
 * array index is the stored position, so a reorder is the same call as an edit,
 * the same body twice leaves the same rows, and neither a gap nor a duplicate
 * position is reachable through this module at all.
 */

type Modules = {
  readNotices: typeof import("./notices").readNotices;
  replaceNoticeLines: typeof import("./notices").replaceNoticeLines;
};

let fixture: MigratedDb;
let mod: Modules;
/** The site admin, who held this surface before the gate widened. */
let editor: NoticeEditorCaller;
/** The 공정 관리자, who holds the grant and not the office. notice-editor-caller.test.ts is where the gate itself is checked. */
let operator: NoticeEditorCaller;

function insertUser(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

const line = (ko: string, attachment: NoticeAttachment | null = null) => ({
  bodyKo: ko,
  bodyEn: `en ${ko}`,
  attachment,
});

function positionsOf(listKey: string): number[] {
  return (
    fixture.db
      .prepare("SELECT position FROM notice_lines WHERE list_key = ? ORDER BY position")
      .all(listKey) as { position: number }[]
  ).map((row) => row.position);
}

function auditRows(): { actor: string; action: string; entity_type: string; before_json: string; after_json: string }[] {
  return fixture.db
    .prepare(
      "SELECT actor, action, entity_type, before_json, after_json FROM audit_log WHERE action = 'notice_lines.replaced' ORDER BY id",
    )
    .all() as { actor: string; action: string; entity_type: string; before_json: string; after_json: string }[];
}

/**
 * The code, not the class. vi.resetModules gives the module under test its own
 * copy of errors.ts, so an instanceof check compares two different
 * AccountError constructors and fails on a refusal that is working.
 */
function expectRefusal(act: () => unknown, code: AccountErrorCode): void {
  try {
    act();
  } catch (error) {
    expect((error as { code: AccountErrorCode }).code).toBe(code);
    return;
  }
  expect.unreachable(`expected a ${code} refusal`);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const notices = await import("./notices");
  mod = { readNotices: notices.readNotices, replaceNoticeLines: notices.replaceNoticeLines };
  editor = {
    userId: insertUser("admin_one"),
    username: "admin_one",
    displayName: "Person admin_one",
    displayNameEn: null,
    status: "active",
    office: "admin",
    isSlotOperator: false,
  } as unknown as NoticeEditorCaller;
  operator = {
    userId: insertUser("operator_one"),
    username: "operator_one",
    displayName: "Person operator_one",
    displayNameEn: null,
    status: "active",
    office: "none",
    isSlotOperator: true,
  } as unknown as NoticeEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("reading the lists", () => {
  it("answers about every list the registry names, seeded", () => {
    const listing = mod.readNotices();
    expect(Object.keys(listing).sort()).toEqual([...NOTICE_LIST_KEYS].sort());
    for (const key of NOTICE_LIST_KEYS) expect(listing[key].length, key).toBeGreaterThan(0);
  });

  it("gives each list its lines in stored order", () => {
    mod.replaceNoticeLines(editor, "oxide", [line("첫째"), line("둘째"), line("셋째")]);
    expect(mod.readNotices().oxide.map((stored) => stored.bodyKo)).toEqual(["첫째", "둘째", "셋째"]);
  });

  it("answers with an empty array for a list that holds nothing", () => {
    mod.replaceNoticeLines(editor, "oxide", []);
    expect(mod.readNotices().oxide).toEqual([]);
    expect(mod.readNotices().dicing.length).toBeGreaterThan(0);
  });
});

describe("replacing a list", () => {
  /** Either capability stores, which is the gate the owner asked for, read at the store. */
  it("stores a list the 공정 관리자 sent, not only one the office sent", () => {
    mod.replaceNoticeLines(operator, "oxide", [line("관리자 문장")]);
    expect(mod.readNotices().oxide.map((stored) => stored.bodyKo)).toEqual(["관리자 문장"]);
  });

  it("stores the array's own order as the positions, from zero", () => {
    mod.replaceNoticeLines(editor, "dicing", [line("a"), line("b"), line("c"), line("d")]);
    expect(positionsOf("dicing")).toEqual([0, 1, 2, 3]);
  });

  it("reorders with no endpoint of its own, because the index is the position", () => {
    mod.replaceNoticeLines(editor, "dicing", [line("a"), line("b"), line("c")]);
    mod.replaceNoticeLines(editor, "dicing", [line("c"), line("a"), line("b")]);
    expect(mod.readNotices().dicing.map((stored) => stored.bodyKo)).toEqual(["c", "a", "b"]);
    expect(positionsOf("dicing")).toEqual([0, 1, 2]);
  });

  it("leaves the same rows when the same body is sent twice", () => {
    const body = [line("a"), line("b")];
    const first = mod.replaceNoticeLines(editor, "dicing", body);
    const second = mod.replaceNoticeLines(editor, "dicing", body);
    expect(second).toEqual(first);
    expect(positionsOf("dicing")).toEqual([0, 1]);
  });

  it("shortens a list without leaving a gap behind the lines it dropped", () => {
    mod.replaceNoticeLines(editor, "dicing", [line("a"), line("b"), line("c")]);
    mod.replaceNoticeLines(editor, "dicing", [line("a")]);
    expect(positionsOf("dicing")).toEqual([0]);
  });

  it("touches no other list", () => {
    const before = mod.readNotices();
    mod.replaceNoticeLines(editor, "oxide", [line("오직 하나")]);
    const after = mod.readNotices();
    expect(after.ebeam).toEqual(before.ebeam);
    expect(after.layout_rules).toEqual(before.layout_rules);
    expect(after.dicing).toEqual(before.dicing);
  });

  it("carries an attachment on the list that allows it", () => {
    const stored = mod.replaceNoticeLines(editor, "layout_rules", [
      line("규칙 하나"),
      line("규칙 둘", "base_gds"),
      line("규칙 셋", "field_pitch"),
    ]);
    expect(stored.map((rule) => rule.attachment)).toEqual([null, "base_gds", "field_pitch"]);
  });

  it("refuses an attachment on a list the registry does not allow it on", () => {
    expectRefusal(
      () => mod.replaceNoticeLines(editor, "oxide", [line("증착", "base_gds")]),
      "invalid_input",
    );
  });

  it("refuses the same attachment on two lines of one list", () => {
    expectRefusal(
      () =>
        mod.replaceNoticeLines(editor, "layout_rules", [
          line("하나", "base_gds"),
          line("둘", "base_gds"),
        ]),
      "invalid_input",
    );
  });

  /**
   * A refused write leaves the page as it was rather than emptying it, which is
   * the half of the transaction that matters: the DELETE runs before the
   * INSERTs, so a rule that fires after the delete would otherwise blank a list.
   */
  it("leaves the stored rows alone when it refuses", () => {
    const before = mod.readNotices().layout_rules;
    expectRefusal(
      () =>
        mod.replaceNoticeLines(editor, "layout_rules", [
          line("하나", "field_pitch"),
          line("둘", "field_pitch"),
        ]),
      "invalid_input",
    );
    expect(mod.readNotices().layout_rules).toEqual(before);
  });

  it("refuses a body the column will not hold, and keeps the list", () => {
    const before = mod.readNotices().oxide;
    expect(() => mod.replaceNoticeLines(editor, "oxide", [line("가".repeat(601))])).toThrow();
    expect(mod.readNotices().oxide).toEqual(before);
  });
});

describe("the trail", () => {
  it("writes one row per save, naming whoever saved it", () => {
    mod.replaceNoticeLines(editor, "oxide", [line("하나")]);
    const rows = auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].actor).toBe(`user:${editor.userId}`);
    expect(rows[0].entity_type).toBe("notice_lines");
  });

  /**
   * What makes the widened gate traceable. Any 공정 관리자 may now rewrite any
   * list, 레이아웃 디자인 규약 included, so the only record of who changed the
   * lab's procedure is this row, and it has to name the grant holder rather than
   * the office it used to be.
   */
  it("names the 공정 관리자 when the save was theirs rather than the office's", () => {
    mod.replaceNoticeLines(operator, "oxide", [line("관리자가 고친 문장")]);
    mod.replaceNoticeLines(editor, "dicing", [line("사이트 관리자가 고친 문장")]);
    expect(auditRows().map((row) => row.actor)).toEqual([
      `user:${operator.userId}`,
      `user:${editor.userId}`,
    ]);
  });

  it("records what the list said before and what it says now", () => {
    const before = mod.readNotices().oxide;
    mod.replaceNoticeLines(editor, "oxide", [line("하나")]);
    const row = auditRows()[0];
    expect(JSON.parse(row.before_json)).toEqual({ listKey: "oxide", lines: before });
    expect(JSON.parse(row.after_json)).toEqual({
      listKey: "oxide",
      lines: [{ bodyKo: "하나", bodyEn: "en 하나", attachment: null }],
    });
  });

  it("writes no row for a save it refused", () => {
    expectRefusal(
      () => mod.replaceNoticeLines(editor, "oxide", [line("증착", "field_pitch")]),
      "invalid_input",
    );
    expect(auditRows()).toHaveLength(0);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0048 against a rules list somebody has been editing.
 *
 * The file rebuilds notice_lines a second time to widen the same CHECK 0038
 * widened, so it is the shape of change that loses what the process manager
 * wrote, and it appends a sentence to the one list on this page the manager
 * works down in order. Both of those are properties of a conversion rather than
 * of a fresh install, which is why the fixture stops at 47 and edits before it
 * runs the file. schema-notice-lines.test.ts covers the fresh-install half.
 *
 * The widening itself is asserted here rather than only in
 * schema-notice-lines.test.ts, because that file reads the registry and the
 * column against each other: both move in one commit, so a value added to the
 * registry and left out of the CHECK would be a drift neither statement
 * reports. These cases name `mark_gds` as a literal.
 */

let fixture: PartialDb;

const EDITED = "레이아웃은 22mm 각이고, 그 안에 전부 들어와야 합니다.";
const ADDED = "담당자가 뒤에 덧붙인 문장";

function lines(listKey: string): { position: number; ko: string; attachment: string | null }[] {
  return (
    fixture.db
      .prepare("SELECT position, body_ko, attachment FROM notice_lines WHERE list_key = ? ORDER BY position")
      .all(listKey) as { position: number; body_ko: string; attachment: string | null }[]
  ).map((row) => ({ position: row.position, ko: row.body_ko, attachment: row.attachment }));
}

function insert(listKey: string, position: number, attachment: string | null, bodyKo = "한국어") {
  fixture.db
    .prepare(
      `INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
       VALUES (?, ?, ?, 'English', ?)`,
    )
    .run(listKey, position, bodyKo, attachment);
}

beforeEach(async () => {
  fixture = await createDbAtVersion(47);
  fixture.db
    .prepare("UPDATE notice_lines SET body_ko = ? WHERE list_key = 'layout_rules' AND position = 0")
    .run(EDITED);
});

afterEach(() => {
  fixture.close();
});

describe("0048 against the lines already there", () => {
  /**
   * The press on the column, in both directions, which is the whole reason a
   * page-and-a-route change moves the schema at all. The file's own INSERT is
   * what proves the widened side: a value the CHECK still refused would roll
   * the migration back rather than land a row.
   */
  it("refuses the mark before it runs and carries it after", async () => {
    expect(() => insert("layout_rules", 19, "mark_gds")).toThrow(/CHECK constraint failed/);

    await fixture.applyRest();

    expect(lines("layout_rules").filter((line) => line.attachment === "mark_gds")).toHaveLength(1);
  });

  /** The paired half, which the dicing list fails even though the saw is what the mark is for. */
  it("leaves the mark unwritable on every other list", async () => {
    await fixture.applyRest();

    for (const listKey of ["ebeam", "oxide", "dicing"]) {
      expect(() => insert(listKey, 19, "mark_gds"), listKey).toThrow(/CHECK constraint failed/);
    }
  });

  it("carries every sentence through the rebuild, the edited one included", async () => {
    const before = lines("layout_rules");
    await fixture.applyRest(48);

    expect(lines("layout_rules").slice(0, before.length)).toEqual(before);
    expect(lines("layout_rules")[0].ko).toBe(EDITED);
  });

  /**
   * At the end of the list the admin left, which is what the subquery in the
   * file buys. A literal 6 would collide with a seventh rule the process
   * manager had added, and the page has been editable since 0028.
   */
  it("appends its sentence after whatever the rules list already held", async () => {
    insert("layout_rules", 6, null, ADDED);

    await fixture.applyRest();

    const rules = lines("layout_rules");
    expect(rules.map((line) => [line.position, line.attachment])).toEqual([
      [0, null],
      [1, "base_gds"],
      [2, null],
      [3, null],
      [4, "field_pitch"],
      [5, null],
      [6, null],
      [7, "mark_gds"],
    ]);
    expect(rules[6].ko).toBe(ADDED);
  });

  /** The reader's language is a cookie, so one language alone is a blank line for half the lab. */
  it("writes the sentence in both languages, naming the mark in each", async () => {
    await fixture.applyRest();

    const row = fixture.db
      .prepare("SELECT body_ko, body_en FROM notice_lines WHERE attachment = 'mark_gds'")
      .get() as { body_ko: string; body_en: string };

    expect(row.body_ko).toContain("다이싱 마크");
    expect(row.body_en).toContain("dicing mark");
  });

  /** One mark button per page, which is the partial index the rebuild recreates. */
  it("keeps the mark to one sentence in the list", async () => {
    await fixture.applyRest();

    expect(() => insert("layout_rules", 19, "mark_gds")).toThrow(/UNIQUE constraint failed/);
  });

  /** Nothing references notice_lines, which is what makes the DROP in this file safe. */
  it("leaves no foreign key violation behind, which the runner also checks", async () => {
    await fixture.applyRest();
    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });
});

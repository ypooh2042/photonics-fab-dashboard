import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0038 against a notice table somebody has been editing.
 *
 * The file rebuilds notice_lines to widen a CHECK, which is the shape of change
 * that loses what the process manager wrote. Read against the live database
 * read-only before the migration was written: layout_rules position 5 is no
 * longer the sentence 0028 seeded, so the rows that have to survive this are
 * not the rows a fresh install has.
 *
 * The fixture stops at 37, edits the lines the way the live page has been
 * edited, and then runs the file, so what is asserted is a conversion of
 * somebody's content and not a fresh install. schema-notice-lines.test.ts
 * covers the fresh-install half.
 *
 * `applyRest` runs every file above 37 and not only this one, so a later
 * migration that appends a sentence of its own shows up here. 0048 does, which
 * is why the rules list is read as a prefix below. The property this file is
 * about is that nothing already stored is lost or moved, and a prefix check is
 * that property; a length equality was only ever a proxy for it.
 */

let fixture: PartialDb;

const EDITED = "하나의 노광 스텝에 도즈를 여러 개 지정할 수 있습니다.";

function lines(listKey: string): { position: number; ko: string; attachment: string | null }[] {
  return (
    fixture.db
      .prepare("SELECT position, body_ko, attachment FROM notice_lines WHERE list_key = ? ORDER BY position")
      .all(listKey) as { position: number; body_ko: string; attachment: string | null }[]
  ).map((row) => ({ position: row.position, ko: row.body_ko, attachment: row.attachment }));
}

beforeEach(async () => {
  fixture = await createDbAtVersion(37);
  fixture.db
    .prepare("UPDATE notice_lines SET body_ko = ? WHERE list_key = 'layout_rules' AND position = 5")
    .run(EDITED);
});

afterEach(() => {
  fixture.close();
});

describe("0038 against the lines already there", () => {
  it("carries every sentence through the rebuild, the edited one included", async () => {
    const before = lines("layout_rules");
    await fixture.applyRest();
    expect(lines("layout_rules").slice(0, before.length)).toEqual(before);
    expect(lines("layout_rules")[5].ko).toBe(EDITED);
  });

  it("keeps base.gds and the pitch hanging off the rules they hung off", async () => {
    await fixture.applyRest();
    expect(lines("layout_rules").map((line) => line.attachment).slice(0, 6)).toEqual([
      null,
      "base_gds",
      null,
      null,
      "field_pitch",
      null,
    ]);
  });

  /**
   * At the end of the list the admin left, which is what the subquery in the
   * file buys. A literal 3 and 4 would collide with a fourth dicing sentence
   * the process manager had added, and the page has been editable since 0028.
   */
  it("appends its two sentences after whatever the dicing list already held", async () => {
    fixture.db
      .prepare(
        `INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
         VALUES ('dicing', 3, '담당자가 추가한 문장', 'A sentence the manager added', NULL)`,
      )
      .run();

    await fixture.applyRest();

    expect(lines("dicing").map((line) => [line.position, line.attachment])).toEqual([
      [0, null],
      [1, null],
      [2, null],
      [3, null],
      [4, "dicing_request_example_pptx"],
      [5, "dicing_request_example_pdf"],
    ]);
  });

  it("leaves the dicing request forms unwritable on any other list", async () => {
    await fixture.applyRest();
    for (const listKey of ["ebeam", "layout_rules", "oxide"]) {
      for (const attachment of ["dicing_request_example_pptx", "dicing_request_example_pdf"]) {
        expect(
          () =>
            fixture.db
              .prepare(
                `INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
                 VALUES (?, 19, '한국어', 'English', ?)`,
              )
              .run(listKey, attachment),
          `${listKey}/${attachment}`,
        ).toThrow(/CHECK constraint failed/);
      }
    }
  });

  /** Nothing references notice_lines, which is what makes the DROP in this file safe. */
  it("leaves no foreign key violation behind, which the runner also checks", async () => {
    await fixture.applyRest();
    expect(fixture.db.pragma("foreign_key_check")).toEqual([]);
  });
});

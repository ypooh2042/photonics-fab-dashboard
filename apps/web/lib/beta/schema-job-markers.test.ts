import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0052 against a loading somebody has already built.
 *
 * Three of its four parts are conversions rather than additions, and a
 * conversion is only provable against rows that were there first: the markers
 * have to arrive on a Job made before the columns existed, and the two orders
 * and the curated flag have to come out of a document written the old way and
 * land where the new read looks. So the fixture stops at 51 and writes a
 * loading the way unit 233 wrote one.
 *
 * THE FOUR MARKER CENTRES ARE WRITTEN OUT AS LITERALS. They are
 * `data/design-rules/base.gds`'s own crosses, and a case reading them back off
 * the schema would pass against a table holding any four numbers.
 * base-gds-fit.probe.test.ts records the same centres from the analyzer's
 * reading of that file.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

let fixture: PartialDb;

/** Unit 233's document: two picks with layers, the curated flag, a chip order and a Job order. */
const TAGGED = JSON.stringify([
  { pattern: 2, layers: [{ layer: 1, datatype: 0 }] },
  { pattern: 1, layers: null },
  { curated: true },
  { chips: [3, 1] },
  { jobs: [2, 3, 1] },
]);

/** Every batch written before the picker: an order hint over the live set, as bare numbers. */
const LEGACY = JSON.stringify([2, 1]);

function seed(): void {
  fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active')`,
    )
    .run();
  fixture.db.prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (1, 'c', 'self_run')").run();
  fixture.db
    .prepare(
      `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
       VALUES (1, 1, 'ebeam_litho', '{}', '{}'), (1, 2, 'ebeam_litho', '{}', '{}')`,
    )
    .run();
  for (const [name, document] of [
    ["Batch1", TAGGED],
    ["Batch2", LEGACY],
  ] as const) {
    fixture.db
      .prepare(
        `INSERT INTO ebeam_batches (owner_user_id, slot_id, name, cassette_type, pattern_order)
         VALUES (1, NULL, ?, 'piece2', ?)`,
      )
      .run(name, document);
  }
  for (const n of [1, 2, 3]) {
    fixture.db
      .prepare(
        `INSERT INTO loading_chips (batch_id, cassette_type, chip_id, name, window_key, width_um, center_x_um)
         VALUES (1, 'piece2', NULL, ?, 'B', 22000, 0)`,
      )
      .run(`chip${n}`);
    fixture.db
      .prepare(
        `INSERT INTO ebeam_jobs (batch_id, cassette_type, name, current_na, dose_uc_cm2, scan_step, window_key)
         VALUES (1, 'piece2', ?, 5, 350, 8, 'B')`,
      )
      .run(`Job${n}`);
  }
}

function names(sql: string): string[] {
  return (fixture.db.prepare(sql).all() as { name: string }[]).map((row) => row.name);
}

beforeEach(async () => {
  fixture = await createDbAtVersion(51);
  seed();
});

afterEach(() => {
  fixture.close();
});

describe("the alignment markers", () => {
  /**
   * The owner's own instruction, as a schema: `마커는 기본적으로 P, Q 마커가
   * 들어가고 ... 추가로 R, S 마커까지 설정 가능함`. So a Job that existed before
   * this file has P and Q at base.gds's centres and no R or S at all.
   */
  it("gives every Job already there P and Q at base.gds's own centres and no R or S", async () => {
    await fixture.applyRest();

    expect(
      fixture.db
        .prepare(
          `SELECT marker_arm_um, marker_width_um,
                  marker_p_x_um, marker_p_y_um, marker_q_x_um, marker_q_y_um,
                  marker_r_x_um, marker_r_y_um, marker_s_x_um, marker_s_y_um
             FROM ebeam_jobs WHERE name = 'Job1'`,
        )
        .get(),
    ).toEqual({
      marker_arm_um: 1500,
      marker_width_um: 5,
      marker_p_x_um: -9000,
      marker_p_y_um: 6000,
      marker_q_x_um: 9000,
      marker_q_y_um: 6000,
      marker_r_x_um: null,
      marker_r_y_um: null,
      marker_s_x_um: null,
      marker_s_y_um: null,
    });
  });

  /**
   * HALF A MARKER IS NOT A STATE, and this is the half of that rule the database
   * holds. SQLite cannot add a table constraint with ALTER TABLE, so each pair's
   * second column carries a CHECK naming its sibling; this is the case that says
   * the trick works rather than merely parsing.
   */
  it("refuses a marker with one coordinate and takes one with both", async () => {
    await fixture.applyRest();
    const set = (sql: string) => () => fixture.db.prepare(sql).run();

    expect(set("UPDATE ebeam_jobs SET marker_r_x_um = 1500 WHERE id = 1")).toThrow(
      /CHECK constraint failed/,
    );
    expect(set("UPDATE ebeam_jobs SET marker_s_y_um = -6000 WHERE id = 1")).toThrow(
      /CHECK constraint failed/,
    );
    expect(
      set("UPDATE ebeam_jobs SET marker_r_x_um = -9000, marker_r_y_um = -6000 WHERE id = 1"),
    ).not.toThrow();
  });

  /** The two figures the owner stated, as the refusals they are. A marker with no size is not drawable. */
  it("refuses an arm or a width that is not positive", async () => {
    await fixture.applyRest();
    const set = (sql: string) => () => fixture.db.prepare(sql).run();

    expect(set("UPDATE ebeam_jobs SET marker_arm_um = 0 WHERE id = 1")).toThrow(
      /CHECK constraint failed/,
    );
    expect(set("UPDATE ebeam_jobs SET marker_width_um = -5 WHERE id = 1")).toThrow(
      /CHECK constraint failed/,
    );
  });

  /**
   * THE WHOLE POINT OF THE SHAPE, as one assertion. `마커는 노광하는 패턴이 아니고
   * 그냥 윈도우에 표시만 되면 되는거니까 조심해!` A marker is ten scalars on a Job
   * row, so there is no table a placement query could pick one up from, and
   * turning a marker into something exposed would mean writing a new table first.
   *
   * THE COLUMN LIST IS WRITTEN OUT ON PURPOSE AND `layout_id` IS 0053'S. A
   * placement names one pattern source, and 0053 made an uploaded layout the
   * second thing it may name; the claim here is unchanged, because neither
   * column is a marker and a marker still has no row anywhere. A later column
   * will land on this assertion too, which is the property it is for: nothing
   * reaches this table without somebody saying what it is.
   *
   * THE TEN `chip_mark_` COLUMNS ARE 0057's, AND THEY ARE MARKERS ON THE ROW.
   * `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` So a placement
   * query now reads a placement's chip marks, as scalars beside its centre. What
   * still holds is that a mark is no row and names no step, layout or layer, so
   * it adds nothing a count of placements or a pattern lookup could shoot;
   * batch-exposure.test.ts prices a placement with marks against one without.
   *
   * `pattern_line` IS 0075's AND SAYS WHICH LINE of the pattern list the row's
   * source is on. It names no second source, so a row still shoots one pattern.
   */
  it("puts no marker table anywhere and leaves the placements untouched", async () => {
    await fixture.applyRest();

    expect(
      fixture.db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name LIKE '%marker%'")
        .all(),
    ).toEqual([]);
    expect(
      (
        fixture.db.prepare("SELECT name FROM pragma_table_info('loading_placements')").all() as {
          name: string;
        }[]
      ).map((column) => column.name),
    ).toEqual([
      "id",
      "job_id",
      "flow_step_id",
      "center_x_um",
      "center_y_um",
      "created_at",
      "layout_id",
      "chip_mark_arm_um",
      "chip_mark_width_um",
      "chip_mark_p_x_um",
      "chip_mark_p_y_um",
      "chip_mark_q_x_um",
      "chip_mark_q_y_um",
      "chip_mark_r_x_um",
      "chip_mark_r_y_um",
      "chip_mark_s_x_um",
      "chip_mark_s_y_um",
      "pattern_line",
    ]);
  });
});

describe("filing a loading under a flow step", () => {
  /**
   * NOT BACKFILLED, DELIBERATELY. Filing the loadings that already exist would
   * mean picking one step out of however many each of them shoots, and the read
   * that answers the pane unions this column with the placement one so those
   * loadings keep answering through their patterns.
   */
  it("leaves every loading already there unfiled", async () => {
    await fixture.applyRest();

    expect(
      fixture.db.prepare("SELECT COUNT(*) AS n FROM ebeam_batches WHERE flow_step_id IS NULL").get(),
    ).toEqual({ n: 2 });
  });

  /**
   * `loading_placements.flow_step_id`'s own action, for the reason stated there: a
   * designer deleting their flow must not reach into an operator's rehearsal and
   * delete it. What is left is an unfiled loading.
   */
  it("unfiles a loading rather than deleting it when the step goes", async () => {
    await fixture.applyRest();
    fixture.db.prepare("UPDATE ebeam_batches SET flow_step_id = 1 WHERE id = 1").run();

    fixture.db.prepare("DELETE FROM flow_steps WHERE id = 1").run();

    expect(fixture.db.prepare("SELECT flow_step_id FROM ebeam_batches WHERE id = 1").get()).toEqual({
      flow_step_id: null,
    });
  });
});

describe("pattern_order unpacked", () => {
  /**
   * The conversion this fixture exists for. `orderedBy` put the rows the document
   * named first, in its order, and everything else after by id, so chip3 then
   * chip1 then the chip the document never named is the order a reader was
   * looking at before the migration and has to still be looking at after it.
   */
  it("carries both orders onto the rows exactly as the document ordered them", async () => {
    await fixture.applyRest();

    expect(names("SELECT name FROM loading_chips ORDER BY sort_order, id")).toEqual([
      "chip3",
      "chip1",
      "chip2",
    ]);
    expect(names("SELECT name FROM ebeam_jobs ORDER BY sort_order, id")).toEqual([
      "Job2",
      "Job3",
      "Job1",
    ]);
  });

  it("moves the curated flag out of the document and onto the batch", async () => {
    await fixture.applyRest();

    expect(
      fixture.db
        .prepare("SELECT name, pattern_list_curated FROM ebeam_batches ORDER BY id")
        .all(),
    ).toEqual([
      { name: "Batch1", pattern_list_curated: 1 },
      { name: "Batch2", pattern_list_curated: 0 },
    ]);
  });

  /**
   * What is left is one shape rather than five. The tagged members and the bare
   * numbers both come out as a pick, in the order the document held them, and
   * a pick's layers come back as an array rather than as a string holding one.
   */
  it("rewrites both old member shapes into one list of picks", async () => {
    await fixture.applyRest();

    const stored = fixture.db
      .prepare("SELECT name, pattern_list FROM ebeam_batches ORDER BY id")
      .all() as { name: string; pattern_list: string }[];

    expect(stored.map((row) => [row.name, JSON.parse(row.pattern_list)])).toEqual([
      [
        "Batch1",
        [
          { stepId: 2, layers: [{ layer: 1, datatype: 0 }] },
          { stepId: 1, layers: null },
        ],
      ],
      [
        "Batch2",
        [
          { stepId: 2, layers: null },
          { stepId: 1, layers: null },
        ],
      ],
    ]);
  });

  /**
   * The rename has to carry 0051's CHECK with it or the document's one guaranteed
   * property is gone. SQLite rewrites a column's name inside its own CHECK, and
   * this is the case that says so about this database rather than about the
   * release notes.
   */
  it("keeps the array constraint under the column's new name", async () => {
    await fixture.applyRest();

    expect(() =>
      fixture.db.prepare("UPDATE ebeam_batches SET pattern_list = '{\"a\":1}' WHERE id = 1").run(),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      fixture.db.prepare("UPDATE ebeam_batches SET pattern_list = 'not json' WHERE id = 1").run(),
    ).toThrow(/CHECK constraint failed/);
  });
});

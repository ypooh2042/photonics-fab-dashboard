import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0057: a placement's own chip marks, as ten nullable columns that are all there
 * or all absent.
 *
 * `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` What has to be
 * shown is the database refusing a half set on its own, because the command is
 * not the only writer a table ever has, and that a placement made before the
 * columns reads as one with none.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

let fresh: MigratedDb;
let old: PartialDb;

type AnyDb = MigratedDb["db"];

function seedPlacement(db: AnyDb): void {
  db.prepare(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active')`,
  ).run();
  db.prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (1, 'c', 'self_run')").run();
  db.prepare(
    `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
     VALUES (1, 1, 'ebeam_litho', '{}', '{}')`,
  ).run();
  db.prepare(
    `INSERT INTO ebeam_batches (owner_user_id, slot_id, flow_step_id, name, cassette_type, pattern_list)
     VALUES (1, NULL, 1, 'Batch1', 'piece2', '[]')`,
  ).run();
  db.prepare(
    `INSERT INTO ebeam_jobs (batch_id, cassette_type, name, current_na, dose_uc_cm2, scan_step, window_key)
     VALUES (1, 'piece2', 'Job1', 2, 300, 4, 'B')`,
  ).run();
  db.prepare(
    "INSERT INTO loading_placements (job_id, flow_step_id, center_x_um, center_y_um) VALUES (1, 1, -600, 0)",
  ).run();
}

/** The whole set P and Q need, which every refusal below takes one piece away from. */
const WHOLE = `chip_mark_arm_um = 50, chip_mark_width_um = 2,
               chip_mark_p_x_um = -400, chip_mark_p_y_um = 300,
               chip_mark_q_x_um = 400, chip_mark_q_y_um = 300`;

function marks(db: AnyDb): Record<string, number | null> {
  return db
    .prepare(
      `SELECT chip_mark_arm_um, chip_mark_width_um, chip_mark_p_x_um, chip_mark_p_y_um,
              chip_mark_q_x_um, chip_mark_q_y_um, chip_mark_r_x_um, chip_mark_r_y_um,
              chip_mark_s_x_um, chip_mark_s_y_um
         FROM loading_placements WHERE id = 1`,
    )
    .get() as Record<string, number | null>;
}

const NONE = {
  chip_mark_arm_um: null,
  chip_mark_width_um: null,
  chip_mark_p_x_um: null,
  chip_mark_p_y_um: null,
  chip_mark_q_x_um: null,
  chip_mark_q_y_um: null,
  chip_mark_r_x_um: null,
  chip_mark_r_y_um: null,
  chip_mark_s_x_um: null,
  chip_mark_s_y_um: null,
};

describe("0057 on a loading that already holds placements", () => {
  beforeEach(async () => {
    old = await createDbAtVersion(56);
  });
  afterEach(() => old.close());

  it("reads a placement made before the columns as one with no chip marks, where it was", async () => {
    seedPlacement(old.db);

    await old.applyRest();

    expect(marks(old.db)).toEqual(NONE);
    expect(
      old.db.prepare("SELECT job_id, flow_step_id, center_x_um, center_y_um FROM loading_placements").all(),
    ).toEqual([{ job_id: 1, flow_step_id: 1, center_x_um: -600, center_y_um: 0 }]);
  });
});

describe("what a placement's chip marks may be", () => {
  beforeEach(async () => {
    fresh = await createMigratedDb();
    seedPlacement(fresh.db);
  });
  afterEach(() => fresh.close());

  const set = (assignments: string) => () =>
    fresh.db.prepare(`UPDATE loading_placements SET ${assignments} WHERE id = 1`).run();

  it("takes a whole set, with R and S each whole or absent", () => {
    expect(set(WHOLE)).not.toThrow();
    expect(set("chip_mark_s_x_um = 400, chip_mark_s_y_um = -300")).not.toThrow();

    expect(marks(fresh.db)).toEqual({
      ...NONE,
      chip_mark_arm_um: 50,
      chip_mark_width_um: 2,
      chip_mark_p_x_um: -400,
      chip_mark_p_y_um: 300,
      chip_mark_q_x_um: 400,
      chip_mark_q_y_um: 300,
      chip_mark_s_x_um: 400,
      chip_mark_s_y_um: -300,
    });
  });

  it("refuses any one of the six without the rest", () => {
    for (const column of [
      "chip_mark_arm_um",
      "chip_mark_width_um",
      "chip_mark_p_x_um",
      "chip_mark_p_y_um",
      "chip_mark_q_x_um",
      "chip_mark_q_y_um",
    ]) {
      expect(set(`${column} = 7`), column).toThrow(/CHECK constraint failed/);
    }
    expect(marks(fresh.db)).toEqual(NONE);
  });

  it("refuses a whole set with one of the six taken back out", () => {
    set(WHOLE)();

    expect(set("chip_mark_q_y_um = NULL")).toThrow(/CHECK constraint failed/);
    expect(set("chip_mark_arm_um = NULL")).toThrow(/CHECK constraint failed/);
  });

  it("refuses half of R or S, and an R or S with no set around it", () => {
    set(WHOLE)();
    expect(set("chip_mark_r_x_um = 1")).toThrow(/CHECK constraint failed/);
    expect(set("chip_mark_s_y_um = 1")).toThrow(/CHECK constraint failed/);

    set(`chip_mark_arm_um = NULL, chip_mark_width_um = NULL, chip_mark_p_x_um = NULL,
         chip_mark_p_y_um = NULL, chip_mark_q_x_um = NULL, chip_mark_q_y_um = NULL`)();
    expect(set("chip_mark_r_x_um = 1, chip_mark_r_y_um = 1")).toThrow(/CHECK constraint failed/);
  });

  it("refuses an arm or a width that is not positive, as the Job's own columns do", () => {
    expect(set(WHOLE.replace("chip_mark_arm_um = 50", "chip_mark_arm_um = 0"))).toThrow(
      /CHECK constraint failed/,
    );
    expect(set(WHOLE.replace("chip_mark_width_um = 2", "chip_mark_width_um = -2"))).toThrow(
      /CHECK constraint failed/,
    );
  });
});

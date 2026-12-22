import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0053 against a loading somebody has already placed patterns in.
 *
 * The column is an addition, so what has to be shown is not that it arrives but
 * what it says about the rows that were there first: every placement anybody
 * has made names a flow step, so the new column has to come up NULL on all of
 * them and the placement has to keep resolving through the step it already
 * names. A backfill is the one thing that could make that wrong, which is why
 * the first case reads a row written before the column existed rather than one
 * written after.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

let fresh: MigratedDb;
let old: PartialDb;

type AnyDb = MigratedDb["db"];

function seedOwner(db: AnyDb): void {
  db.prepare(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active')`,
  ).run();
  db.prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (1, 'c', 'self_run')").run();
  db.prepare(
    `INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
     VALUES (1, 1, 'ebeam_litho', '{}', '{}')`,
  ).run();
}

function seedLayout(db: AnyDb): number {
  db.prepare(
    `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
     VALUES (1, 'one.gds', 1024, 'not-a-real-digest', 'gds')`,
  ).run();
  return Number(
    db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id)
         VALUES (1, 'one.gds', '[]', -100, -100, 100, 100, 1, NULL)`,
      )
      .run().lastInsertRowid,
  );
}

function seedJob(db: AnyDb, patternColumn: "pattern_order" | "pattern_list"): void {
  db.prepare(
    `INSERT INTO ebeam_batches (owner_user_id, slot_id, flow_step_id, name, cassette_type, ${patternColumn})
     VALUES (1, NULL, 1, 'Batch1', 'piece2', '[]')`,
  ).run();
  db.prepare(
    `INSERT INTO ebeam_jobs (batch_id, cassette_type, name, current_na, dose_uc_cm2, scan_step, window_key)
     VALUES (1, 'piece2', 'Job1', 2, 300, 4, 'B')`,
  ).run();
}

function placementRows(db: AnyDb): { id: number; flow_step_id: number | null; layout_id: number | null }[] {
  return db.prepare("SELECT id, flow_step_id, layout_id FROM loading_placements ORDER BY id").all() as {
    id: number;
    flow_step_id: number | null;
    layout_id: number | null;
  }[];
}

describe("0053 on a loading that already holds placements", () => {
  beforeEach(async () => {
    old = await createDbAtVersion(52);
  });
  afterEach(() => old.close());

  it("leaves a placement made before the column on its own step, with no layout", async () => {
    seedOwner(old.db);
    seedJob(old.db, "pattern_list");
    old.db
      .prepare("INSERT INTO loading_placements (job_id, flow_step_id, center_x_um, center_y_um) VALUES (1, 1, -600, 0)")
      .run();

    await old.applyRest();

    expect(placementRows(old.db)).toEqual([{ id: 1, flow_step_id: 1, layout_id: null }]);
  });
});

describe("what a placement may name", () => {
  beforeEach(async () => {
    fresh = await createMigratedDb();
    seedOwner(fresh.db);
    seedJob(fresh.db, "pattern_list");
  });
  afterEach(() => fresh.close());

  it("takes a layout in place of a flow step", () => {
    const layoutId = seedLayout(fresh.db);
    fresh.db
      .prepare("INSERT INTO loading_placements (job_id, layout_id, center_x_um, center_y_um) VALUES (1, ?, 0, 0)")
      .run(layoutId);

    expect(placementRows(fresh.db)).toEqual([{ id: 1, flow_step_id: null, layout_id: layoutId }]);
  });

  it("refuses a placement that claims to be both at once", () => {
    const layoutId = seedLayout(fresh.db);
    expect(() =>
      fresh.db
        .prepare(
          "INSERT INTO loading_placements (job_id, flow_step_id, layout_id, center_x_um, center_y_um) VALUES (1, 1, ?, 0, 0)",
        )
        .run(layoutId),
    ).toThrow(/CHECK constraint failed/);

    fresh.db
      .prepare("INSERT INTO loading_placements (job_id, flow_step_id, center_x_um, center_y_um) VALUES (1, 1, 0, 0)")
      .run();
    expect(() => fresh.db.prepare("UPDATE loading_placements SET layout_id = ? WHERE id = 1").run(layoutId)).toThrow(
      /CHECK constraint failed/,
    );
  });

  /* The hole 0051 argues for, reached from the other source: a deleted layout
     leaves the placement standing with nothing named, which is what the surface
     draws as `(사라진 패턴)` and counts in the summary. */
  it("keeps the placement when its layout is deleted, naming nothing", () => {
    const layoutId = seedLayout(fresh.db);
    fresh.db
      .prepare("INSERT INTO loading_placements (job_id, layout_id, center_x_um, center_y_um) VALUES (1, ?, 0, 0)")
      .run(layoutId);

    fresh.db.prepare("DELETE FROM layouts WHERE id = ?").run(layoutId);

    expect(placementRows(fresh.db)).toEqual([{ id: 1, flow_step_id: null, layout_id: null }]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/**
 * 0075: which line of the pattern list a placement is on, from the second on.
 *
 * What has to be shown is that a placement made before the column goes on naming
 * the first line, and that the database refuses a stored 1, which would be a
 * second spelling of it.
 */

let old: PartialDb;

beforeEach(async () => {
  old = await createDbAtVersion(74);
  old.db.exec(
    `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active');
     INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (1, 'c', 'self_run');
     INSERT INTO flow_steps (chip_id, position, step_type, planned_params, planned_materials)
       VALUES (1, 1, 'ebeam_litho', '{}', '{}');
     INSERT INTO ebeam_batches (owner_user_id, slot_id, flow_step_id, name, cassette_type, pattern_list)
       VALUES (1, NULL, 1, 'Batch1', 'piece2', '[]');
     INSERT INTO ebeam_jobs (batch_id, cassette_type, name, current_na, dose_uc_cm2, scan_step, window_key)
       VALUES (1, 'piece2', 'Job1', 2, 300, 4, 'B');
     INSERT INTO loading_placements (job_id, flow_step_id, center_x_um, center_y_um) VALUES (1, 1, -600, 0);`,
  );
  await old.applyRest();
});
afterEach(() => old.close());

describe("0075 on a loading that already holds a placement", () => {
  const rows = () =>
    old.db.prepare("SELECT flow_step_id, pattern_line, center_x_um FROM loading_placements").all();

  it("leaves it on the first line, where it was", () => {
    expect(rows()).toEqual([{ flow_step_id: 1, pattern_line: null, center_x_um: -600 }]);
  });

  it("takes a second line and refuses a written first", () => {
    old.db.prepare("UPDATE loading_placements SET pattern_line = 2").run();
    expect(() => old.db.prepare("UPDATE loading_placements SET pattern_line = 1").run()).toThrow(
      /CHECK/,
    );
    expect(rows()).toEqual([{ flow_step_id: 1, pattern_line: 2, center_x_um: -600 }]);
  });
});

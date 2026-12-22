import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0056, which lets a layout carry a conversion the queue has yet to run and lets
 * a conversion the analyzer refused be the reason a layout failed.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

type AnyDb = MigratedDb["db"];

function seedOwner(db: AnyDb): void {
  db.prepare(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active')`,
  ).run();
}

function seedFile(db: AnyDb, name: string, kind: "gds" | "png" | "svg"): number {
  return Number(
    db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (1, ?, 1024, 'not-a-real-digest', ?)`,
      )
      .run(name, kind).lastInsertRowid,
  );
}

const MEASURED = { layers_json: "[]", bbox_xmin_um: 0, bbox_ymin_um: 0, bbox_xmax_um: 1, bbox_ymax_um: 1 };
const CONVERSION = JSON.stringify({ layers: [{ layer: 1, datatype: 0 }], isolationGapUm: 5 });

describe("0056 on layouts stored before it", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(55);
    seedOwner(old.db);
  });
  afterEach(() => old.close());

  it("keeps every row and column, the shelf order and the chips that name a layout", async () => {
    const gds = seedFile(old.db, "one.gds", "gds");
    const png = seedFile(old.db, "one.png", "png");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id, tone, sort_order, created_at)
         VALUES (1, 'one.gds', '[{"layer":1}]', -100, -50, 100, 50, ?, ?, 'positive', 7, '2026-01-02 03:04:05')`,
      )
      .run(gds, png);
    const waiting = seedFile(old.db, "two.gds", "gds");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, gds_file_id, analysis_state, sort_order)
         VALUES (1, 'two.gds', ?, 'waiting', 3)`,
      )
      .run(waiting);
    old.db.prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode, layout_id) VALUES (1, 'c', 'self_run', 1)").run();
    const before = old.db.prepare("SELECT * FROM layouts ORDER BY id").all();

    await old.applyRest();

    const after = old.db.prepare("SELECT * FROM layouts ORDER BY id").all() as Record<string, unknown>[];
    // applyRest runs every later migration too, and 0061 adds align_marks_json, NULL on every row.
    expect(
      after.map(({ pending_conversion_json, align_marks_json, ...rest }) => [pending_conversion_json, align_marks_json, rest]),
    ).toEqual(before.map((row) => [null, null, row]));
    expect(old.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(old.db.prepare("SELECT layout_id FROM chips").get()).toEqual({ layout_id: 1 });
    expect(
      (old.db.prepare("PRAGMA index_list(layouts)").all() as { name: string; unique: number }[])
        .map((index) => [index.name, index.unique])
        .sort(),
    ).toEqual([
      ["idx_layouts_gds_file", 1],
      ["idx_layouts_owner", 0],
    ]);
    old.db.prepare("DELETE FROM layouts WHERE id = 1").run();
    expect(old.db.prepare("SELECT layout_id FROM chips").get()).toEqual({ layout_id: null });
  });
});

describe("a conversion on a layout row", () => {
  let fresh: MigratedDb;
  let gds: number;

  beforeEach(async () => {
    fresh = await createMigratedDb();
    seedOwner(fresh.db);
    gds = seedFile(fresh.db, "one.gds", "gds");
  });
  afterEach(() => fresh.close());

  function insert(columns: Record<string, unknown>): void {
    const row = { owner_user_id: 1, original_filename: "one.gds", gds_file_id: gds, ...columns };
    const names = Object.keys(row);
    fresh.db
      .prepare(`INSERT INTO layouts (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  }

  it("is taken on a row still on its way, and a refusal is a reason a layout may fail for", () => {
    for (const columns of [
      { analysis_state: "waiting", pending_conversion_json: CONVERSION },
      { analysis_state: "analyzing", pending_conversion_json: CONVERSION },
      { analysis_state: "failed", analysis_failure: "conversion_refused", pending_conversion_json: CONVERSION },
      { analysis_state: "failed", analysis_failure: "analyzer_unreachable", pending_conversion_json: CONVERSION },
    ]) {
      insert(columns);
      fresh.db.prepare("DELETE FROM layouts").run();
    }
  });

  it.each([
    ["a ready layout still holding a conversion", { analysis_state: "ready", ...MEASURED, pending_conversion_json: CONVERSION }],
    ["a conversion that is not JSON", { analysis_state: "waiting", pending_conversion_json: "gap 5" }],
    ["a failure the card cannot print", { analysis_state: "failed", analysis_failure: "conversion_timed_out" }],
  ])("refuses %s", (_what, columns) => {
    expect(() => insert(columns)).toThrow(/constraint failed/);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0054, which gives every layout an analysis state.
 *
 * Two questions. Whether a layout that exists before the file comes out of it
 * exactly as it went in and ready, along with the chips and placements that
 * point at them. And whether the table now
 * refuses each state lib/beta/layout-analysis-state.ts calls illegal, which is
 * the whole of the reason the state is a column with CHECKs rather than a
 * convention the reader keeps.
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

function seedFile(db: AnyDb, name: string, kind: "gds" | "svg"): number {
  return Number(
    db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (1, ?, 1024, 'not-a-real-digest', ?)`,
      )
      .run(name, kind).lastInsertRowid,
  );
}

describe("0054 on layouts that were uploaded before it", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(53);
    seedOwner(old.db);
  });
  afterEach(() => old.close());

  it("keeps every column and calls each one ready, deleted or not", async () => {
    const gds = seedFile(old.db, "one.gds", "gds");
    const svg = seedFile(old.db, "one.svg", "svg");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id, pattern_svg_file_id, tone, created_at)
         VALUES (1, 'one.gds', '[{"layer":1}]', -100, -50, 100, 50, ?, ?, ?, 'positive', '2026-01-02 03:04:05')`,
      )
      .run(gds, svg, svg);
    const gone = seedFile(old.db, "two.gds", "gds");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, deleted_at)
         VALUES (1, 'two.gds', '[]', 0, 0, 1, 1, ?, '2026-01-03 00:00:00')`,
      )
      .run(gone);
    const before = old.db.prepare("SELECT * FROM layouts ORDER BY id").all();

    await old.applyRest();

    const after = old.db.prepare("SELECT * FROM layouts ORDER BY id").all() as Record<string, unknown>[];
    // `toMatchObject`, because `applyRest` runs every later migration as well,
    // and a column one of them adds is not a column 0054 lost.
    expect(after.map(({ analysis_state, analysis_failure, ...rest }) => [analysis_state, analysis_failure, rest])).toMatchObject(
      before.map((row) => ["ready", null, row]),
    );
  });

  it("leaves the chips and placements that name a layout naming it, and their SET NULL still fires", async () => {
    const gds = seedFile(old.db, "one.gds", "gds");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
         VALUES (1, 'one.gds', '[]', 0, 0, 1, 1, ?)`,
      )
      .run(gds);
    old.db.prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode, layout_id) VALUES (1, 'c', 'self_run', 1)").run();

    await old.applyRest();

    expect(old.db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(old.db.prepare("SELECT layout_id FROM chips").get()).toEqual({ layout_id: 1 });
    const targets = ["chips", "loading_placements"].map(
      (table) =>
        (old.db.prepare(`PRAGMA foreign_key_list(${table})`).all() as { table: string; from: string }[]).find(
          (key) => key.from === "layout_id",
        )?.table,
    );
    expect(targets).toEqual(["layouts", "layouts"]);
    expect(
      old.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE sql LIKE '%layouts_new%'").get(),
    ).toEqual({ n: 0 });

    old.db.prepare("DELETE FROM layouts WHERE id = 1").run();
    expect(old.db.prepare("SELECT layout_id FROM chips").get()).toEqual({ layout_id: null });
  });
});

describe("the states a layout row may hold", () => {
  let fresh: MigratedDb;
  let gds: number;
  let svg: number;

  beforeEach(async () => {
    fresh = await createMigratedDb();
    seedOwner(fresh.db);
    gds = seedFile(fresh.db, "one.gds", "gds");
    svg = seedFile(fresh.db, "one.svg", "svg");
  });
  afterEach(() => fresh.close());

  function insert(columns: Record<string, unknown>): void {
    const row = { owner_user_id: 1, original_filename: "one.gds", gds_file_id: gds, ...columns };
    const names = Object.keys(row);
    fresh.db
      .prepare(`INSERT INTO layouts (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  }

  const MEASURED = { layers_json: "[]", bbox_xmin_um: 0, bbox_ymin_um: 0, bbox_xmax_um: 1, bbox_ymax_um: 1 };

  it("takes each legal one", () => {
    for (const columns of [
      { analysis_state: "waiting" },
      { analysis_state: "analyzing" },
      { analysis_state: "failed", analysis_failure: "analyzer_unreachable" },
      { analysis_state: "ready", ...MEASURED, svg_file_id: svg, pattern_svg_file_id: svg },
    ]) {
      insert(columns);
      fresh.db.prepare("DELETE FROM layouts").run();
    }
  });

  it.each([
    ["no state and no measurement", {}],
    ["a state the machine does not have", { analysis_state: "queued" }],
    ["waiting with a measurement", { analysis_state: "waiting", ...MEASURED }],
    ["analyzing with a picture", { analysis_state: "analyzing", svg_file_id: 2 }],
    ["waiting with a failure", { analysis_state: "waiting", analysis_failure: "internal" }],
    ["failed without saying why", { analysis_state: "failed" }],
    ["failed for a reason the card cannot print", { analysis_state: "failed", analysis_failure: "oom" }],
    ["ready without layers", { analysis_state: "ready", ...MEASURED, layers_json: null }],
    ["ready without an extent", { analysis_state: "ready", ...MEASURED, bbox_xmax_um: null }],
  ])("refuses %s", (_what, columns) => {
    expect(() => insert(columns)).toThrow(/constraint failed/);
  });

  /* The old INSERT, which the running service still sends between the
     migration and the restart that deploys this code. */
  it("takes a row written the old way, with the measurement and no state, as ready", () => {
    insert({ ...MEASURED, svg_file_id: svg });
    expect(fresh.db.prepare("SELECT analysis_state, analysis_failure FROM layouts").get()).toEqual({
      analysis_state: "ready",
      analysis_failure: null,
    });
  });

  it("refuses an update that would land in an illegal state", () => {
    insert({ analysis_state: "analyzing" });
    expect(() => fresh.db.prepare("UPDATE layouts SET analysis_state = 'ready'").run()).toThrow(/CHECK constraint failed/);
    expect(() => fresh.db.prepare("UPDATE layouts SET analysis_state = 'failed'").run()).toThrow(
      /CHECK constraint failed/,
    );
  });
});

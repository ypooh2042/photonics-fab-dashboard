import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0041 adds `layouts.pattern_svg_file_id`, and every layout anybody has stored
 * predates it. An ALTER cannot lose a row the way a table rebuild can, so what
 * the second block below is really for is the other half: the column has to
 * arrive on those rows as NULL and the figure's fallback has to be reachable
 * from it, because NULL is the only thing a live row can say until the backfill
 * has run.
 */

let fresh: MigratedDb;
let old: PartialDb;

function insertOwner(db: MigratedDb["db"], username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Designer ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

/**
 * Every column a layouts row had before 0041, named rather than taken off
 * `SELECT *`, so the case below reads the old shape and not the new one.
 */
const COLUMNS_BEFORE_0041 = `id, owner_user_id, original_filename, layers_json,
  bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
  gds_file_id, svg_file_id, created_at, deleted_at`;

function insertFile(db: MigratedDb["db"], owner: number, relativePath: string, kind: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
         VALUES (?, ?, 1024, 'not-a-real-digest', ?)`,
      )
      .run(owner, relativePath, kind).lastInsertRowid,
  );
}

/** The columns a row written before 0041 names, which is every column but the new one. */
function insertLayoutTheOldWay(db: MigratedDb["db"], owner: number, gds: number, svg: number | null): number {
  return Number(
    db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id)
         VALUES (?, 'ring.gds', '[]', -100, -100, 100, 100, ?, ?)`,
      )
      .run(owner, gds, svg).lastInsertRowid,
  );
}

beforeEach(async () => {
  fresh = await createMigratedDb();
  old = await createDbAtVersion(40);
});

afterEach(() => {
  fresh.close();
  old.close();
});

describe("where a layout's per-layer document is recorded", () => {
  it("takes a layout_files row, which is what the download route serves the bytes from", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const gds = insertFile(fresh.db, owner, "a1b2c3_ring.gds", "gds");
    const preview = insertFile(fresh.db, owner, "d4e5f6_ring.png", "png");
    const pattern = insertFile(fresh.db, owner, "a7b8c9_ring.layers.svg", "svg");

    fresh.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id, pattern_svg_file_id)
         VALUES (?, 'ring.gds', '[]', -100, -100, 100, 100, ?, ?, ?)`,
      )
      .run(owner, gds, preview, pattern);

    expect(
      fresh.db.prepare("SELECT svg_file_id, pattern_svg_file_id FROM layouts").get(),
    ).toEqual({ svg_file_id: preview, pattern_svg_file_id: pattern });
  });

  it("refuses an id that is not a layout_files row, so the column cannot point at nothing", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const gds = insertFile(fresh.db, owner, "a1b2c3_ring.gds", "gds");
    const id = insertLayoutTheOldWay(fresh.db, owner, gds, null);

    expect(() =>
      fresh.db.prepare("UPDATE layouts SET pattern_svg_file_id = 9999 WHERE id = ?").run(id),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  /**
   * The restrict account retirement has to respect, now on a third column.
   * deleteLayoutRows is what makes retirement delete the layouts first, and it
   * is only a refusal while every column that names a file is restricting.
   */
  it("refuses to drop a layout_files row a layout names as its pattern document", () => {
    const owner = insertOwner(fresh.db, "designer_one");
    const gds = insertFile(fresh.db, owner, "a1b2c3_ring.gds", "gds");
    const pattern = insertFile(fresh.db, owner, "a7b8c9_ring.layers.svg", "svg");
    const id = insertLayoutTheOldWay(fresh.db, owner, gds, null);
    fresh.db.prepare("UPDATE layouts SET pattern_svg_file_id = ? WHERE id = ?").run(pattern, id);

    expect(() => fresh.db.prepare("DELETE FROM layout_files WHERE id = ?").run(pattern)).toThrow(
      /FOREIGN KEY constraint failed/,
    );

    fresh.db.prepare("DELETE FROM layouts WHERE id = ?").run(id);
    expect(() => fresh.db.prepare("DELETE FROM layout_files WHERE id = ?").run(pattern)).not.toThrow();
  });
});

describe("adding the column over layouts somebody already stored", () => {
  it("carries every row and everything it said, and the new column arrives NULL", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const gds = insertFile(old.db, owner, "a1b2c3_ring.gds", "gds");
    const preview = insertFile(old.db, owner, "d4e5f6_ring.png", "png");
    insertLayoutTheOldWay(old.db, owner, gds, preview);
    const withoutPreview = insertFile(old.db, owner, "f0e1d2_plain.gds", "gds");
    insertLayoutTheOldWay(old.db, owner, withoutPreview, null);
    const before = old.db.prepare(`SELECT ${COLUMNS_BEFORE_0041} FROM layouts ORDER BY id`).all();

    await old.applyRest();

    // Every column the rows already had, unchanged. Read back as the old shape
    // rather than against a literal, so the case stays about what the ALTER did
    // and not about what the baseline holds.
    expect(old.db.prepare(`SELECT ${COLUMNS_BEFORE_0041} FROM layouts ORDER BY id`).all()).toEqual(before);
    expect(old.db.prepare("SELECT pattern_svg_file_id FROM layouts ORDER BY id").all()).toEqual([
      { pattern_svg_file_id: null },
      { pattern_svg_file_id: null },
    ]);
  });

  it("leaves a carried row able to take a document, which is what the backfill does to it", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const gds = insertFile(old.db, owner, "a1b2c3_ring.gds", "gds");
    const id = insertLayoutTheOldWay(old.db, owner, gds, null);

    await old.applyRest();

    const pattern = insertFile(old.db, owner, "a7b8c9_ring.layers.svg", "svg");
    old.db.prepare("UPDATE layouts SET pattern_svg_file_id = ? WHERE id = ?").run(pattern, id);

    expect(old.db.prepare("SELECT pattern_svg_file_id FROM layouts WHERE id = ?").get(id)).toEqual({
      pattern_svg_file_id: pattern,
    });
  });
});

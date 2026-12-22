import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/**
 * 0014 rebuilds layout_files to let kind be 'png'. A rebuild is the one kind of
 * migration that can silently lose what is already there, so the second block
 * below runs it against a database that was stopped at 0013 and written to the
 * old way, which is what every live database looks like to this file.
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

function insertFile(
  db: MigratedDb["db"],
  owner: number,
  relativePath: string,
  kind: string,
  deletedAt: string | null = null,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind, deleted_at)
         VALUES (?, ?, 1024, 'not-a-real-digest', ?, ?)`,
      )
      .run(owner, relativePath, kind, deletedAt).lastInsertRowid,
  );
}

beforeEach(async () => {
  fresh = await createMigratedDb();
  old = await createDbAtVersion(13);
});

afterEach(() => {
  fresh.close();
  old.close();
});

describe("what kind of file layout_files admits", () => {
  it("takes a PNG preview, which is what a dense layout now gets", () => {
    const owner = insertOwner(fresh.db, "designer_one");

    expect(() => insertFile(fresh.db, owner, "chip.png", "png")).not.toThrow();
  });

  it("still takes the three kinds that predate the PNG", () => {
    const owner = insertOwner(fresh.db, "designer_one");

    for (const kind of ["gds", "svg", "derived"]) {
      expect(() => insertFile(fresh.db, owner, `chip.${kind}`, kind)).not.toThrow();
    }
  });

  it("still refuses a kind nothing stores, so the download route cannot meet one", () => {
    const owner = insertOwner(fresh.db, "designer_one");

    for (const kind of ["jpeg", "PNG", "", "oas"]) {
      expect(() => insertFile(fresh.db, owner, `chip-${kind}.bin`, kind)).toThrow(
        /CHECK constraint failed/,
      );
    }
  });
});

describe("rebuilding layout_files over rows somebody already owns", () => {
  it("carries every row, tombstones included, and what each one said", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const gds = insertFile(old.db, owner, "a1b2c3_ring.gds", "gds");
    insertFile(old.db, owner, "d4e5f6_ring.svg", "svg");
    insertFile(old.db, owner, "gone_ring.svg", "svg", "2026-01-01 00:00:00");
    const before = old.db.prepare("SELECT * FROM layout_files ORDER BY id").all();

    await old.applyRest();

    expect(old.db.prepare("SELECT * FROM layout_files ORDER BY id").all()).toEqual(before);
    expect(
      old.db.prepare("SELECT kind FROM layout_files WHERE id = ?").get(gds),
    ).toEqual({ kind: "gds" });
  });

  it("leaves the layout that points at a carried row pointing at it", async () => {
    const owner = insertOwner(old.db, "designer_one");
    const gds = insertFile(old.db, owner, "a1b2c3_ring.gds", "gds");
    const svg = insertFile(old.db, owner, "d4e5f6_ring.svg", "svg");
    old.db
      .prepare(
        `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                              bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                              gds_file_id, svg_file_id)
         VALUES (?, 'ring.gds', '[]', -100, -100, 100, 100, ?, ?)`,
      )
      .run(owner, gds, svg);

    await old.applyRest();

    expect(old.db.prepare("SELECT gds_file_id, svg_file_id FROM layouts").all()).toEqual([
      { gds_file_id: gds, svg_file_id: svg },
    ]);
    // The restrict that makes account retirement delete the layouts first. It
    // lives on the layouts row, but it is only a refusal while the row it names
    // is still in the rebuilt table.
    expect(() => old.db.prepare("DELETE FROM layout_files WHERE id = ?").run(gds)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it("keeps both indexes, so a live path is still one per owner and a deleted one is free", async () => {
    const owner = insertOwner(old.db, "designer_one");
    insertFile(old.db, owner, "chip.gds", "gds");
    insertFile(old.db, owner, "reused.svg", "svg", "2026-01-01 00:00:00");

    await old.applyRest();

    expect(() => insertFile(old.db, owner, "chip.gds", "gds")).toThrow(/UNIQUE constraint failed/);
    expect(() => insertFile(old.db, owner, "reused.svg", "png")).not.toThrow();
  });
});

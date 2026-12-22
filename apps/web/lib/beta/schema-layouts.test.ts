import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

let fixture: MigratedDb;

function insertOwner(): number {
  const result = fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES ('designer_one', 'Designer One', 'one@example.test', 'not-a-real-hash', 'active')`,
    )
    .run();
  return Number(result.lastInsertRowid);
}

function insertFile(owner: number, relativePath: string, kind = "gds"): number {
  const result = fixture.db
    .prepare(
      `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
       VALUES (?, ?, 1024, 'not-a-real-digest', ?)`,
    )
    .run(owner, relativePath, kind);
  return Number(result.lastInsertRowid);
}

function insertLayout(owner: number, gdsFileId: number, overrides: Record<string, unknown> = {}) {
  const row = {
    owner_user_id: owner,
    original_filename: "ring.gds",
    layers_json: '[{"layer":1,"datatype":0,"area_um2":12.5}]',
    bbox_xmin_um: -100,
    bbox_ymin_um: -100,
    bbox_xmax_um: 100,
    bbox_ymax_um: 100,
    gds_file_id: gdsFileId,
    svg_file_id: null,
    ...overrides,
  };
  return fixture.db
    .prepare(
      `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                            bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um,
                            gds_file_id, svg_file_id)
       VALUES (@owner_user_id, @original_filename, @layers_json,
               @bbox_xmin_um, @bbox_ymin_um, @bbox_xmax_um, @bbox_ymax_um,
               @gds_file_id, @svg_file_id)`,
    )
    .run(row);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the layouts migration", () => {
  it("records a layout against its owner and its stored GDS", () => {
    const owner = insertOwner();
    const result = insertLayout(owner, insertFile(owner, "ring.gds"));

    const row = fixture.db
      .prepare("SELECT owner_user_id, original_filename, bbox_xmax_um, deleted_at FROM layouts WHERE id = ?")
      .get(Number(result.lastInsertRowid));

    expect(row).toEqual({
      owner_user_id: owner,
      original_filename: "ring.gds",
      bbox_xmax_um: 100,
      deleted_at: null,
    });
  });

  it("refuses a bbox whose maximum is below its minimum", () => {
    const owner = insertOwner();
    const gds = insertFile(owner, "ring.gds");

    expect(() => insertLayout(owner, gds, { bbox_xmax_um: -200 })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a layer analysis that is not JSON", () => {
    const owner = insertOwner();
    const gds = insertFile(owner, "ring.gds");

    expect(() => insertLayout(owner, gds, { layers_json: "two layers" })).toThrow(/CHECK constraint failed/);
  });

  it("refuses a second layout pointing at the same stored GDS", () => {
    const owner = insertOwner();
    const gds = insertFile(owner, "ring.gds");
    insertLayout(owner, gds);

    expect(() => insertLayout(owner, gds)).toThrow(/UNIQUE constraint failed/);
  });

  // The coupling that account retirement has to respect. Retirement deletes the
  // layout_files rows, and this is what makes it have to delete the layouts
  // first rather than leaving one pointing at bytes nobody owns.
  it("refuses to drop a layout_files row a layout still points at", () => {
    const owner = insertOwner();
    const gds = insertFile(owner, "ring.gds");
    insertLayout(owner, gds);

    expect(() => fixture.db.prepare("DELETE FROM layout_files WHERE id = ?").run(gds)).toThrow(
      /FOREIGN KEY constraint failed/,
    );

    fixture.db.prepare("DELETE FROM layouts WHERE gds_file_id = ?").run(gds);
    expect(() => fixture.db.prepare("DELETE FROM layout_files WHERE id = ?").run(gds)).not.toThrow();
  });

  it("lets two owners each hold a layout of the same filename", () => {
    const first = insertOwner();
    const second = Number(
      fixture.db
        .prepare(
          `INSERT INTO users (username, display_name, email, password_hash, status)
           VALUES ('designer_two', 'Designer Two', 'two@example.test', 'not-a-real-hash', 'active')`,
        )
        .run().lastInsertRowid,
    );

    insertLayout(first, insertFile(first, "ring.gds"));
    expect(() => insertLayout(second, insertFile(second, "ring.gds"))).not.toThrow();
  });

  /**
   * 0050. The column exists because the conversion writes a second row whose
   * only meaningful difference from the first is this value, and the three
   * assertions are the three things that decision rests on: the absence is
   * storable, the pair is the vocabulary, and nothing else is.
   */
  it("takes a tone of either resist tone, takes none at all, and takes nothing else", () => {
    const owner = insertOwner();

    insertLayout(owner, insertFile(owner, "ring.gds"));
    const stated = (tone: string) =>
      fixture.db
        .prepare("UPDATE layouts SET tone = ? WHERE original_filename = 'ring.gds'")
        .run(tone);

    // Every row that existed when this applied arrives as NULL, and the
    // migration states that NULL means nobody said rather than negative.
    expect(
      fixture.db.prepare("SELECT tone FROM layouts WHERE original_filename = 'ring.gds'").get(),
    ).toEqual({ tone: null });

    expect(() => stated("positive")).not.toThrow();
    expect(() => stated("negative")).not.toThrow();
    // `n_type` is the lab's spoken form and is deliberately not the schema's.
    expect(() => stated("n_type")).toThrow(/CHECK constraint failed/);
  });
});

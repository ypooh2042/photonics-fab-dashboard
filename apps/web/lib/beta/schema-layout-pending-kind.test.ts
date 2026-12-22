import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";
import { pendingConversionSchema } from "./layouts";

/**
 * 0059, which tags the conversion a layout waits on with its kind, now that
 * 정렬 마크 추가 is a second kind of it beside the tone conversion.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

function seed(db: PartialDb["db"]): void {
  db.prepare(
    `INSERT INTO users (username, display_name, email, password_hash, status)
     VALUES ('designer_one', 'Designer one', 'designer_one@lab.example', 'not-a-real-hash', 'active')`,
  ).run();
  const insertFile = db.prepare(
    `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
     VALUES (1, ?, 1024, 'not-a-real-digest', 'gds')`,
  );
  const insertLayout = db.prepare(
    `INSERT INTO layouts (owner_user_id, original_filename, gds_file_id, analysis_state, pending_conversion_json)
     VALUES (1, ?, ?, 'waiting', ?)`,
  );
  const pending = JSON.stringify({ layers: [{ layer: 1, datatype: 0 }], isolationGapUm: 5 });
  insertLayout.run("waits.gds", Number(insertFile.run("waits.gds").lastInsertRowid), pending);
  insertLayout.run("plain.gds", Number(insertFile.run("plain.gds").lastInsertRowid), null);
}

describe("0059 on conversions stored before it", () => {
  let old: PartialDb;

  beforeEach(async () => {
    old = await createDbAtVersion(58);
    seed(old.db);
  });
  afterEach(() => old.close());

  function pendingOf(name: string): string | null {
    return (
      old.db.prepare("SELECT pending_conversion_json AS p FROM layouts WHERE original_filename = ?").get(name) as {
        p: string | null;
      }
    ).p;
  }

  it("names a waiting conversion a tone conversion, which the queue then reads as one", async () => {
    await old.applyRest();

    const stored = JSON.parse(pendingOf("waits.gds") ?? "null");
    expect(stored).toEqual({ kind: "tone", layers: [{ layer: 1, datatype: 0 }], isolationGapUm: 5 });
    expect(pendingConversionSchema.parse(stored)).toEqual(stored);
  });

  it("leaves a layout that waits on nothing waiting on nothing", async () => {
    await old.applyRest();

    expect(pendingOf("plain.gds")).toBeNull();
  });
});

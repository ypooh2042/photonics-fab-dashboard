import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/** 0069 and 0071 through SQL: direct use, the sample sizes, the substrates and an etch machine's materials. */

type Db = MigratedDb["db"];

function insertPerson(db: Db, username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertMachine(db: Db, group: string, name: string, institution: string | null, by: number): number {
  return Number(
    db
      .prepare("INSERT INTO equipment (group_key, name, institution, created_by_user_id) VALUES (?, ?, ?, ?)")
      .run(group, name, institution, by).lastInsertRowid,
  );
}

function insertOption(db: Db, catalog: string, label: string, by: number): number {
  return Number(
    db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES (?, ?, ?)")
      .run(catalog, label, by).lastInsertRowid,
  );
}

describe("the columns and tables", () => {
  let fixture: MigratedDb;
  let creator: number;

  beforeEach(async () => {
    fixture = await createMigratedDb();
    creator = insertPerson(fixture.db, "operator_one");
  });

  afterEach(() => {
    fixture.close();
  });

  it("starts a new machine as direct use, and takes only 0 or 1", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", "Fab A", creator);
    expect(fixture.db.prepare("SELECT direct_use FROM equipment WHERE id = ?").get(rie)).toEqual({ direct_use: 1 });
    expect(() => fixture.db.prepare("UPDATE equipment SET direct_use = 2 WHERE id = ?").run(rie)).toThrow(/CHECK/);
  });

  it("holds any of the five sizes together, each once, and lets them go with the machine", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", null, creator);
    const add = fixture.db.prepare("INSERT INTO equipment_sample_sizes (equipment_id, size) VALUES (?, ?)");
    for (const size of ["piece", "4in", "6in", "8in", "12in"]) add.run(rie, size);
    expect(() => add.run(rie, "4in")).toThrow(/UNIQUE|PRIMARY KEY/);
    expect(() => add.run(rie, "2in")).toThrow(/CHECK/);
    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(rie);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_sample_sizes").get()).toEqual({ n: 0 });
  });

  it("holds each substrate once, the three kinds only, and lets them go with the machine", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", null, creator);
    const add = fixture.db.prepare("INSERT INTO equipment_substrates (equipment_id, substrate) VALUES (?, ?)");
    add.run(rie, "glass");
    add.run(rie, "silicon");
    expect(() => add.run(rie, "glass")).toThrow(/UNIQUE|PRIMARY KEY/);
    expect(() => add.run(rie, "quartz")).toThrow(/CHECK/);
    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(rie);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_substrates").get()).toEqual({ n: 0 });
  });

  it("holds each etch material once whatever its case, and refuses a blank one", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", null, creator);
    const add = fixture.db.prepare("INSERT INTO equipment_etch_materials (equipment_id, material) VALUES (?, ?)");
    add.run(rie, "Si3N4");
    expect(() => add.run(rie, "si3n4")).toThrow(/UNIQUE|PRIMARY KEY/);
    expect(() => add.run(rie, " ")).toThrow(/CHECK/);
    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(rie);
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_etch_materials").get()).toEqual({ n: 0 });
  });
});

describe("0069 over a database at 0068", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("marks the NNFC and L2K plus machines as not direct use, by the institution exactly as stored", async () => {
    partial = await createDbAtVersion(68);
    const owner = insertPerson(partial.db, "operator_two");
    const nnfc = insertMachine(partial.db, "etch", "ICP", "NNFC", owner);
    const laser = insertMachine(partial.db, "custom", "fs laser", "L2K plus", owner);
    const ours = insertMachine(partial.db, "etch", "RIE", "Fab A", owner);
    const unnamed = insertMachine(partial.db, "dicing", "Saw", null, owner);
    const lower = insertMachine(partial.db, "cvd", "PECVD", "nnfc", owner);
    await partial.applyRest();

    expect(partial.db.prepare("SELECT id, direct_use FROM equipment ORDER BY id").all()).toEqual([
      { id: nnfc, direct_use: 0 },
      { id: laser, direct_use: 0 },
      { id: ours, direct_use: 1 },
      { id: unnamed, direct_use: 1 },
      { id: lower, direct_use: 1 },
    ]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });

  it("drops an etch machine's film links, which 식각 가능 물질 replaces, and keeps every other link", async () => {
    partial = await createDbAtVersion(68);
    const owner = insertPerson(partial.db, "operator_three");
    const rie = insertMachine(partial.db, "etch", "RIE", null, owner);
    const pecvd = insertMachine(partial.db, "cvd", "PECVD", null, owner);
    const sin = insertOption(partial.db, "film", "SiN", owner);
    const cf4 = insertOption(partial.db, "etch_chemistry", "CF4", owner);
    const link = partial.db.prepare("INSERT INTO equipment_capabilities (equipment_id, option_id) VALUES (?, ?)");
    link.run(rie, sin);
    link.run(rie, cf4);
    link.run(pecvd, sin);
    await partial.applyRest();

    expect(
      partial.db.prepare("SELECT equipment_id, option_id FROM equipment_capabilities ORDER BY equipment_id, option_id").all(),
    ).toEqual([
      { equipment_id: rie, option_id: cf4 },
      { equipment_id: pecvd, option_id: sin },
    ]);
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
  });
});

describe("0071 over a database at 0070", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("turns 어디까지 into the sizes it meant, leaves an unstated one unstated, and drops the column", async () => {
    partial = await createDbAtVersion(70);
    const owner = insertPerson(partial.db, "operator_four");
    const upTo = partial.db.prepare("UPDATE equipment SET max_sample_size = ? WHERE id = ?");
    const six = insertMachine(partial.db, "etch", "RIE", null, owner);
    upTo.run("6in", six);
    const pieces = insertMachine(partial.db, "cmp", "CMP", null, owner);
    upTo.run("piece", pieces);
    const twelve = insertMachine(partial.db, "cvd", "PECVD", null, owner);
    upTo.run("12in", twelve);
    insertMachine(partial.db, "dicing", "Saw", null, owner);
    await partial.applyRest();

    expect(
      partial.db
        .prepare("SELECT equipment_id, group_concat(size, ' ') AS sizes FROM equipment_sample_sizes GROUP BY equipment_id")
        .all()
        .map((row) => {
          const { equipment_id, sizes } = row as { equipment_id: number; sizes: string };
          return [equipment_id, sizes.split(" ").sort()];
        }),
    ).toEqual([
      [six, ["4in", "6in", "piece"]],
      [pieces, ["piece"]],
      [twelve, ["12in", "4in", "6in", "8in", "piece"]],
    ]);
    const columns = partial.db.pragma("table_info(equipment)") as { name: string }[];
    expect(columns.map((column) => column.name)).not.toContain("max_sample_size");
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/** 0064 through SQL, so the table and the column hold without lib/beta in front of them. */

type Db = MigratedDb["db"];

let fixture: MigratedDb;
let creator: number;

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

function insertMachine(db: Db, group: string, name: string, by: number): number {
  return Number(
    db
      .prepare("INSERT INTO equipment (group_key, name, created_by_user_id) VALUES (?, ?, ?)")
      .run(group, name, by).lastInsertRowid,
  );
}

function insertOption(db: Db, catalog: string, label: string, by: number): number {
  return Number(
    db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, created_by_user_id) VALUES (?, ?, ?)")
      .run(catalog, label, by).lastInsertRowid,
  );
}

function link(db: Db, machine: number, option: number): void {
  db.prepare("INSERT INTO equipment_capabilities (equipment_id, option_id) VALUES (?, ?)").run(machine, option);
}

function setMethod(db: Db, machine: number, method: string | null): void {
  db.prepare("UPDATE equipment SET deposition_method = ? WHERE id = ?").run(method, machine);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  creator = insertPerson(fixture.db, "operator_one");
});

afterEach(() => {
  fixture.close();
});

describe("equipment_capabilities", () => {
  it("holds a machine's link to an option once, and refuses a machine or an option that does not exist", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", creator);
    const film = insertOption(fixture.db, "film", "SiN", creator);
    link(fixture.db, rie, film);

    expect(fixture.db.prepare("SELECT equipment_id, option_id FROM equipment_capabilities").all()).toEqual([
      { equipment_id: rie, option_id: film },
    ]);
    expect(() => link(fixture.db, rie, film)).toThrow(/UNIQUE|PRIMARY KEY/);
    expect(() => link(fixture.db, rie + 100, film)).toThrow(/FOREIGN KEY constraint failed/);
    expect(() => link(fixture.db, rie, film + 100)).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("goes with its machine", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", creator);
    link(fixture.db, rie, insertOption(fixture.db, "film", "SiN", creator));
    fixture.db.prepare("DELETE FROM equipment WHERE id = ?").run(rie);

    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_capabilities").get()).toEqual({ n: 0 });
  });

  it("keeps an option a machine links from being erased under it", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", creator);
    const film = insertOption(fixture.db, "film", "SiN", creator);
    link(fixture.db, rie, film);

    expect(() => fixture.db.prepare("DELETE FROM step_catalog_options WHERE id = ?").run(film)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it("is indexed by option, which is how a recipe's pins and a retire's count are read", () => {
    const indexes = fixture.db.prepare("PRAGMA index_list(equipment_capabilities)").all() as { name: string }[];
    const leading = indexes.filter(
      (index) =>
        (fixture.db.prepare(`PRAGMA index_info(${index.name})`).all() as { name: string; seqno: number }[]).find(
          (column) => column.seqno === 0,
        )?.name === "option_id",
    );
    expect(leading).toHaveLength(1);
  });
});

describe("equipment.deposition_method", () => {
  it("is NULL on a machine nobody stated it for", () => {
    const evaporator = insertMachine(fixture.db, "metal_deposition", "Evaporator", creator);
    expect(fixture.db.prepare("SELECT deposition_method FROM equipment WHERE id = ?").get(evaporator)).toEqual({
      deposition_method: null,
    });
  });

  it("takes either method on a metal deposition machine and nothing else", () => {
    const evaporator = insertMachine(fixture.db, "metal_deposition", "Evaporator", creator);
    setMethod(fixture.db, evaporator, "ebeam");
    setMethod(fixture.db, evaporator, "sputter");
    expect(() => setMethod(fixture.db, evaporator, "thermal")).toThrow(/CHECK constraint failed/);
  });

  it("is refused on a machine of any other process", () => {
    const rie = insertMachine(fixture.db, "etch", "RIE 1", creator);
    expect(() => setMethod(fixture.db, rie, "ebeam")).toThrow(/CHECK constraint failed/);
  });
});

describe("0064 over a database at 0063", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("keeps every machine, with no method and no links", async () => {
    partial = await createDbAtVersion(63);
    const owner = insertPerson(partial.db, "operator_two");
    const evaporator = insertMachine(partial.db, "metal_deposition", "Evaporator", owner);
    const rie = insertMachine(partial.db, "etch", "RIE 1", owner);
    await partial.applyRest();

    expect(partial.db.prepare("SELECT id, deposition_method FROM equipment ORDER BY id").all()).toEqual([
      { id: evaporator, deposition_method: null },
      { id: rie, deposition_method: null },
    ]);
    expect(partial.db.prepare("SELECT COUNT(*) AS n FROM equipment_capabilities").get()).toEqual({ n: 0 });
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});

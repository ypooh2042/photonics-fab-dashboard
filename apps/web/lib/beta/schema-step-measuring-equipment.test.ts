import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb, type PartialDb } from "./testing/migrated-db";

/** 0065 through SQL, so the column holds without lib/beta in front of it. */

let fixture: MigratedDb;
let stepId: number;
let creator: number;

function insertPerson(db: MigratedDb["db"], username: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertStep(db: MigratedDb["db"], owner: number): number {
  const chip = Number(
    db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'run A3')").run(owner).lastInsertRowid,
  );
  return Number(
    db
      .prepare("INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, 1, 'etch', '{}')")
      .run(chip).lastInsertRowid,
  );
}

function measuringOf(id: number): unknown {
  return fixture.db.prepare("SELECT measured_equipment_id FROM flow_steps WHERE id = ?").get(id);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  creator = insertPerson(fixture.db, "designer_one");
  stepId = insertStep(fixture.db, creator);
});

afterEach(() => {
  fixture.close();
});

describe("flow_steps.measured_equipment_id", () => {
  it("is NULL on a step nobody named a measuring machine for", () => {
    expect(measuringOf(stepId)).toEqual({ measured_equipment_id: null });
  });

  it("holds a machine and refuses an id no machine has", () => {
    const sem = Number(
      fixture.db
        .prepare("INSERT INTO equipment (group_key, name, created_by_user_id) VALUES ('measurement', 'SEM 1', ?)")
        .run(creator).lastInsertRowid,
    );
    fixture.db.prepare("UPDATE flow_steps SET measured_equipment_id = ? WHERE id = ?").run(sem, stepId);
    expect(measuringOf(stepId)).toEqual({ measured_equipment_id: sem });

    expect(() =>
      fixture.db.prepare("UPDATE flow_steps SET measured_equipment_id = ? WHERE id = ?").run(sem + 100, stepId),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("is indexed, because a machine's 사용 이력 is read by it", () => {
    const indexes = fixture.db.prepare("PRAGMA index_list(flow_steps)").all() as { name: string }[];
    const covering = indexes.filter((index) =>
      (fixture.db.prepare(`PRAGMA index_info(${index.name})`).all() as { name: string }[]).some(
        (column) => column.name === "measured_equipment_id",
      ),
    );
    expect(covering).toHaveLength(1);
  });
});

describe("0065 over a database at 0064", () => {
  let partial: PartialDb;

  afterEach(() => {
    partial.close();
  });

  it("keeps an existing step, its machine included, and leaves it with no measuring machine", async () => {
    partial = await createDbAtVersion(64);
    const owner = insertPerson(partial.db, "designer_two");
    const existing = insertStep(partial.db, owner);
    const rie = Number(
      partial.db
        .prepare("INSERT INTO equipment (group_key, name, created_by_user_id) VALUES ('etch', 'RIE 1', ?)")
        .run(owner).lastInsertRowid,
    );
    partial.db.prepare("UPDATE flow_steps SET equipment_id = ? WHERE id = ?").run(rie, existing);
    await partial.applyRest();

    expect(
      partial.db
        .prepare("SELECT step_type, equipment_id, measured_equipment_id FROM flow_steps WHERE id = ?")
        .get(existing),
    ).toEqual({ step_type: "etch", equipment_id: rie, measured_equipment_id: null });
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SLOT_STEP_TYPES, STEP_TYPE_RULES } from "./slot-step-types";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0024 against a database built the way a fresh install is built, through SQL
 * rather than through the module that remembers the rules.
 *
 * The cardinality is the case worth having here and nowhere else. `담당자는
 * 1명` is a property of the index, so a test that asked lib/beta for it would
 * be testing the sentence rather than the constraint, and the sentence is the
 * half that can drift.
 */

let fixture: MigratedDb;

function insertPerson(username: string, status = "active"): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', ?)`,
      )
      .run(username, `Person ${username}`, `${username}@lab.example`, status).lastInsertRowid,
  );
}

function name(stepType: string, userId: number, namedBy = userId) {
  return fixture.db
    .prepare("INSERT INTO equipment_owners (step_type, user_id, named_by) VALUES (?, ?, ?)")
    .run(stepType, userId, namedBy);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the equipment_owners table", () => {
  it("records who named somebody, and when", () => {
    const admin = insertPerson("admin_one");
    const owner = insertPerson("owner_one");

    name("cvd", owner, admin);

    expect(
      fixture.db.prepare("SELECT step_type, user_id, named_by FROM equipment_owners").get(),
    ).toEqual({ step_type: "cvd", user_id: owner, named_by: admin });
    expect(
      fixture.db.prepare("SELECT named_at IS NOT NULL AS stamped FROM equipment_owners").get(),
    ).toEqual({ stamped: 1 });
  });

  it("refuses a machine the lab does not have", () => {
    const owner = insertPerson("owner_one");

    expect(() => name("sputter", owner)).toThrow(/CHECK constraint failed/);
  });

  it("refuses a row naming an account that does not exist", () => {
    const owner = insertPerson("owner_one");

    expect(() => name("cvd", 9999)).toThrow(/FOREIGN KEY constraint failed/);
    expect(() => name("cvd", owner, 9999)).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("refuses the same person twice on one machine", () => {
    const owner = insertPerson("owner_one");
    name("ebeam_litho", owner);

    expect(() => name("ebeam_litho", owner)).toThrow(/UNIQUE constraint failed/);
  });

  it("lets one person run more than one machine", () => {
    const owner = insertPerson("owner_one");

    name("cvd", owner);
    name("dicing", owner);

    expect(
      fixture.db.prepare("SELECT COUNT(*) AS n FROM equipment_owners WHERE user_id = ?").get(owner),
    ).toEqual({ n: 2 });
  });

  it("holds the person who named a retired account, because 0002 keeps that row", () => {
    const admin = insertPerson("admin_one");
    const owner = insertPerson("owner_one");
    name("cvd", owner, admin);

    fixture.db
      .prepare(
        `UPDATE users SET username = NULL, password_hash = NULL, status = 'deleted',
                          deleted_at = datetime('now') WHERE id = ?`,
      )
      .run(admin);

    expect(
      fixture.db
        .prepare(
          `SELECT u.status FROM equipment_owners e JOIN users u ON u.id = e.named_by WHERE e.user_id = ?`,
        )
        .get(owner),
    ).toEqual({ status: "deleted" });
  });
});

/**
 * The cardinality, read off the index rather than off any sentence about it.
 *
 * Both directions matter and only one of them is obvious. A schema that refused
 * every second row would also pass the oxide case, and it would make `이빔
 * 공정의 경우는 여러 명 지정이 가능` impossible.
 */
describe("how many people one machine holds", () => {
  it("refuses a second person on a machine the registry calls sole", () => {
    const first = insertPerson("owner_one");
    const second = insertPerson("owner_two");

    for (const stepType of SLOT_STEP_TYPES.filter((type) => STEP_TYPE_RULES[type].owners === "sole")) {
      name(stepType, first);
      expect(() => name(stepType, second)).toThrow(/UNIQUE constraint failed/);
    }

    expect(SLOT_STEP_TYPES.filter((type) => STEP_TYPE_RULES[type].owners === "sole")).toEqual([
      "cvd",
      "dicing",
    ]);
  });

  it("takes as many as the lab names on a machine the registry calls several", () => {
    const first = insertPerson("owner_one");
    const second = insertPerson("owner_two");
    const third = insertPerson("owner_three");

    for (const stepType of SLOT_STEP_TYPES.filter((type) => STEP_TYPE_RULES[type].owners === "several")) {
      name(stepType, first);
      name(stepType, second);
      name(stepType, third);
      expect(
        fixture.db
          .prepare("SELECT COUNT(*) AS n FROM equipment_owners WHERE step_type = ?")
          .get(stepType),
      ).toEqual({ n: 3 });
    }

    expect(SLOT_STEP_TYPES.filter((type) => STEP_TYPE_RULES[type].owners === "several")).toEqual([
      "ebeam_litho",
    ]);
  });

  it("frees the machine again once the person is un-named", () => {
    const first = insertPerson("owner_one");
    const second = insertPerson("owner_two");
    name("cvd", first);

    fixture.db.prepare("DELETE FROM equipment_owners WHERE step_type = 'cvd' AND user_id = ?").run(first);

    expect(() => name("cvd", second)).not.toThrow();
  });
});

describe("the slot's own owner column", () => {
  it("takes an account id, and refuses one no account answers to", () => {
    const operator = insertPerson("op_one");
    const owner = insertPerson("owner_one");
    const slot = Number(
      fixture.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date,
                              beam_current_na, requirement_set, in_charge_user_id)
           VALUES (?, 'ebeam_litho', 240, '2026-11-24', 5, 'kanc_ebeam_v1', ?)`,
        )
        .run(operator, owner).lastInsertRowid,
    );

    expect(fixture.db.prepare("SELECT in_charge_user_id FROM slots WHERE id = ?").get(slot)).toEqual({
      in_charge_user_id: owner,
    });
    expect(() =>
      fixture.db.prepare("UPDATE slots SET in_charge_user_id = 9999 WHERE id = ?").run(slot),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  /**
   * The case the whole migration had to get right, and the one no fresh
   * database can ask. Every slot in the live database was opened before this
   * column existed, so the question is what the migration does to a row that
   * is already there, and the answer has to be nothing but an extra NULL.
   */
  it("leaves a slot stored before it existed exactly as it was, with nobody named", async () => {
    const old = await createDbAtVersion(23);
    try {
      const operator = Number(
        old.db
          .prepare(
            `INSERT INTO users (username, display_name, email, password_hash, status)
             VALUES ('legacy_op', 'Operator legacy', 'legacy@lab.example', 'not-a-real-hash', 'active')`,
          )
          .run().lastInsertRowid,
      );
      // Version 23's own columns, which still had a start instant. 0043 is what
      // turns it into the day below.
      old.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, on_date,
                              beam_current_na, operator_memo, requirement_set)
           VALUES (?, 'ebeam_litho', '2026-11-24 05:00:00', 240, NULL, 5, '5 nA', 'kanc_ebeam_v1')`,
        )
        .run(operator);

      await old.applyRest();

      expect(
        old.db
          .prepare(
            `SELECT opened_by, step_type, duration_minutes, on_date, beam_current_na,
                    operator_memo, requirement_set, in_charge_user_id
               FROM slots`,
          )
          .get(),
      ).toEqual({
        opened_by: operator,
        step_type: "ebeam_litho",
        on_date: "2026-11-24",
        duration_minutes: 240,
        beam_current_na: 5,
        operator_memo: "5 nA",
        requirement_set: "kanc_ebeam_v1",
        in_charge_user_id: null,
      });
    } finally {
      old.close();
    }
  });
});

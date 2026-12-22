import type Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The slots and bookings migrations against a database built the way a fresh
 * install is built. These cases go through SQL rather than through
 * lib/beta/slots.ts on purpose: the point of a CHECK is that it holds when a
 * route forgets, so a proof that routed every insert through the module that
 * remembers would prove the wrong thing.
 */

let fixture: MigratedDb;

/** An e-beam day, with the 가용시간 on the half-hour grid 0043 still demands. */
const RATIONED = { duration_minutes: 240, on_date: "2026-11-24" };

function insertOperator(username = "op_one"): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `Operator ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
}

function insertSlot(openedBy: number, overrides: Record<string, unknown> = {}) {
  const row = {
    opened_by: openedBy,
    step_type: "ebeam_litho",
    ...RATIONED,
    beam_current_na: 5,
    operator_memo: null,
    requirement_set: "kanc_ebeam_v1",
    ...overrides,
  };
  return fixture.db
    .prepare(
      `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date,
                          beam_current_na, operator_memo, requirement_set)
       VALUES (@opened_by, @step_type, @duration_minutes, @on_date,
               @beam_current_na, @operator_memo, @requirement_set)`,
    )
    .run(row);
}

/** The other member: a day that rations nothing. */
const DATED = {
  step_type: "cvd",
  duration_minutes: null,
  on_date: "2026-11-24",
  beam_current_na: null,
  requirement_set: null,
} as const;

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the slots migration", () => {
  it("records a slot against the person who opened it", () => {
    const operator = insertOperator();
    const result = insertSlot(operator, { operator_memo: "5 nA, focus checked on the Au grid" });

    expect(
      fixture.db
        .prepare(
          `SELECT opened_by, step_type, duration_minutes, on_date,
                  beam_current_na, operator_memo, requirement_set, closed_at
             FROM slots WHERE id = ?`,
        )
        .get(Number(result.lastInsertRowid)),
    ).toEqual({
      opened_by: operator,
      step_type: "ebeam_litho",
      duration_minutes: 240,
      on_date: "2026-11-24",
      beam_current_na: 5,
      operator_memo: "5 nA, focus checked on the Au grid",
      requirement_set: "kanc_ebeam_v1",
      closed_at: null,
    });
  });

  it("opens with no memo and no requirement set, which is the honest empty slot", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { operator_memo: null, requirement_set: null })).not.toThrow();
  });

  it("has dropped every column the operator is no longer asked for", () => {
    const columns = (
      fixture.db.prepare("SELECT name FROM pragma_table_info('slots')").all() as { name: string }[]
    ).map((row) => row.name);
    expect(columns).not.toContain("equipment");
    expect(columns).not.toContain("ends_at");
    expect(columns).not.toContain("guaranteed_spec");
    expect(columns).not.toContain("capacity_minutes");
    // 0043. `뭐하러 시간을 넣었어. 그냥 날짜만 하자.`
    expect(columns).not.toContain("starts_at");
    expect(columns).toContain("duration_minutes");
    expect(columns).toContain("on_date");
    expect(columns).toContain("operator_memo");
  });

  /**
   * Every slot carries a day, which is 0043's one shape change and the thing
   * every reader of this table now rests on.
   *
   * Asserted against the column rather than against a row, because the point is
   * that there is no way to write a slot without one.
   */
  it("gives on_date a NOT NULL, so no slot can exist without a day", () => {
    const column = (
      fixture.db.prepare("SELECT name, \"notnull\" FROM pragma_table_info('slots')").all() as {
        name: string;
        notnull: number;
      }[]
    ).find((row) => row.name === "on_date");
    expect(column?.notnull).toBe(1);

    const operator = insertOperator();
    expect(() => insertSlot(operator, { on_date: null })).toThrow(/NOT NULL constraint failed/);
  });
});

/**
 * THE SPLIT UNIT 13 MADE, ON THE AXIS UNIT 148 MOVED IT TO. A slot is a day, and
 * whether that day hands out a fixed number of minutes is a property of the
 * process, so a row that disagrees with its own step type about it is a state
 * this table may not hold. The pairing is the only thing that holds it against a
 * route that does not consult the registry, which is what slot-schedule.ts and
 * the form consult instead.
 *
 * ONE CHECK WHERE 0025 HELD THREE, and the cases below are the same refusals.
 * 0025 said "an e-beam row has a start", "a start pairs with a length" and "a
 * start and a day are exclusive"; substituting the first into the second gives
 * what 0043 states directly, and the third became `on_date NOT NULL` above.
 */
describe("which days ration minutes", () => {
  it("takes an e-beam day with an allowance and a CVD day without one", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator)).not.toThrow();
    expect(() => insertSlot(operator, DATED)).not.toThrow();
    expect(() => insertSlot(operator, { ...DATED, step_type: "dicing" })).not.toThrow();
  });

  const rationing = /CHECK constraint failed: \(step_type IN \('ebeam_litho'\)\) = \(duration_minutes IS NOT NULL\)/;

  /**
   * THE HALF THAT KEEPS EVERY E-BEAM RESERVATION MEASURABLE. An e-beam day with
   * no 가용시간 would be a day with nothing to ration, and `remainingMinutes`
   * would have no denominator.
   */
  it("refuses an e-beam day that rations nothing", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { duration_minutes: null })).toThrow(rationing);
  });

  /**
   * AND THE HALF THAT KEEPS `슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식`
   * TRUE. A CVD or dicing day cannot acquire a ceiling, so the booking triggers
   * cannot start demanding minutes of a request into one.
   */
  it("refuses a CVD day that carries an allowance", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { ...DATED, duration_minutes: 240 })).toThrow(rationing);
    expect(() => insertSlot(operator, { ...DATED, step_type: "dicing", duration_minutes: 30 })).toThrow(
      rationing,
    );
  });
});

/**
 * `사용시간은 30분단위로 조정.`
 *
 * The form's `step` attribute and the zod refusal both say this as well. These
 * are the cases that hold when neither of those runs.
 *
 * `시작: 시간을 30분단위로 가자` used to be here beside it, as a rule about the
 * minute of a stored instant. There is no instant, so the grid applies to one
 * value now.
 */
describe("the half-hour grid", () => {
  it("takes an allowance that is a whole number of half hours and refuses the rest", () => {
    const operator = insertOperator();
    for (const minutes of [30, 60, 90, 240]) {
      expect(() => insertSlot(operator, { duration_minutes: minutes })).not.toThrow();
    }
    for (const minutes of [1, 29, 45, 100]) {
      expect(() => insertSlot(operator, { duration_minutes: minutes })).toThrow(
        /CHECK constraint failed: duration_minutes IS NULL OR/,
      );
    }
  });

  /**
   * Nothing is lost with the window's own `ends_at > starts_at`: a day that
   * rations no usable time cannot be written at all, because the smallest legal
   * allowance is a half hour.
   */
  it("refuses an allowance of no minutes, which could hold no exposure", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { duration_minutes: 0 })).toThrow(
      /CHECK constraint failed: duration_minutes IS NULL OR/,
    );
  });
});

/**
 * The pairing that makes a beam current a property of the step type. This is
 * the one constraint the owner asked to be proved at the database, because it
 * is the one that still holds the day a new route forgets to look.
 */
describe("the beam-current pairing", () => {
  it("refuses an e-beam slot with no beam current", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { beam_current_na: null })).toThrow(
      /CHECK constraint failed: \(step_type IN \('ebeam_litho'\)\) = \(beam_current_na IS NOT NULL\)/,
    );
  });

  it("refuses a CVD slot that carries a beam current", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { ...DATED, beam_current_na: 5 })).toThrow(
      /CHECK constraint failed: \(step_type IN \('ebeam_litho'\)\) = \(beam_current_na IS NOT NULL\)/,
    );
  });

  /**
   * `전자빔 전류: 콤보박스 선택으로, 500pA, 1nA, 2nA, 5nA, 10nA, 20nA.`
   *
   * 500 pA is 0.5 nA, which is the one member of the set that is not an integer
   * and so the one the column had to be checked against.
   */
  it("takes exactly the six currents the owner named", () => {
    const operator = insertOperator();
    for (const na of [0.5, 1, 2, 5, 10, 20]) {
      expect(() => insertSlot(operator, { beam_current_na: na })).not.toThrow();
    }
    for (const na of [0.1, 0.4, 0.6, 3, 7, 15, 25]) {
      expect(() => insertSlot(operator, { beam_current_na: na })).toThrow(
        /CHECK constraint failed: beam_current_na IS NULL OR beam_current_na IN/,
      );
    }
  });

  it("refuses a beam current that is not a current", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { beam_current_na: 0 })).toThrow(/CHECK constraint failed/);
    expect(() => insertSlot(operator, { beam_current_na: -5 })).toThrow(/CHECK constraint failed/);
  });
});

describe("the stored date", () => {
  /**
   * BOTH REASONS THE FORMAT IS A CONSTRAINT, NOW ASKED OF ONE COLUMN.
   *
   * There were two of these describes' worth of cases, one per column, because a
   * slot's day lived in a timestamp on some rows and in a date on others. 0043
   * leaves one column and so one rule.
   *
   * The first reason is the ordering: a text comparison over this column is a
   * chronological one only while every value is the same fixed width, and
   * `listOpenSlots` compares it against the lab's today as text. The second is
   * the reason a GLOB of digit classes was not enough. `2026-02-31` is shaped
   * exactly like a date and is not one; it renders as 3 March on the card, and
   * `9999-99-99` makes Intl throw inside a server component, which takes the
   * page down for every reader rather than for the row's owner.
   */
  it("refuses a day that is not a calendar date, however well shaped it is", () => {
    const operator = insertOperator();
    for (const onDate of [
      "tuesday",
      "2026-02-31",
      "9999-99-99",
      "2026-13-01",
      "2026-02-29",
      "2026-11-24 00:00:00",
      "2026-11-24T09:00",
      "26-11-24",
    ]) {
      expect(() => insertSlot(operator, { on_date: onDate }), onDate).toThrow(
        /CHECK constraint failed: on_date IS strftime/,
      );
    }
    expect(() => insertSlot(operator, { on_date: "2028-02-29" })).not.toThrow();
  });

  it("refuses a close stamp that is not a timestamp", () => {
    const operator = insertOperator();
    insertSlot(operator);
    expect(() => fixture.db.prepare("UPDATE slots SET closed_at = 'later'").run()).toThrow(
      /CHECK constraint failed: closed_at IS NULL OR closed_at IS strftime/,
    );
    expect(() => fixture.db.prepare("UPDATE slots SET closed_at = '2026-02-31 01:00:00'").run()).toThrow(
      /CHECK constraint failed: closed_at IS NULL OR closed_at IS strftime/,
    );
  });
});

describe("the step type and its requirement set", () => {
  it("refuses a step type outside the three a grant holder may open", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { step_type: "anneal", requirement_set: null })).toThrow(
      /CHECK constraint failed: step_type IN \('ebeam_litho', 'cvd', 'dicing'\)/,
    );
  });

  it("refuses a requirement set name no constant answers to", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { requirement_set: "kanc_ebeam_v2" })).toThrow(
      /CHECK constraint failed: requirement_set IS NULL OR/,
    );
  });

  it("refuses an e-beam requirement set on a slot that is not e-beam", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { ...DATED, requirement_set: "kanc_ebeam_v1" })).toThrow(
      /CHECK constraint failed/,
    );
  });
});

describe("what a slot's operator passes on", () => {
  it("refuses a blank memo, so NULL is the only way to say nothing", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { operator_memo: "   " })).toThrow(
      /CHECK constraint failed: operator_memo IS NULL OR/,
    );
  });

  it("caps the memo rather than letting one person store a document", () => {
    const operator = insertOperator();
    expect(() => insertSlot(operator, { operator_memo: "x".repeat(2000) })).not.toThrow();
    expect(() => insertSlot(operator, { operator_memo: "x".repeat(2001) })).toThrow(
      /CHECK constraint failed: operator_memo IS NULL OR/,
    );
  });
});

/**
 * THE INVARIANT THAT SPANS TWO ROWS, which is why it is a trigger and not a
 * CHECK. A booking holds minutes exactly when the slot it names has minutes to
 * give, and a CHECK cannot read the slot.
 */
describe("what a booking holds", () => {
  function chipStep(ownerId: number, position: number, stepType: string): number {
    const chipId = Number(
      fixture.db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'chip')").run(ownerId)
        .lastInsertRowid,
    );
    return Number(
      fixture.db
        .prepare("INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, ?, ?, '{}')")
        .run(chipId, position, stepType).lastInsertRowid,
    );
  }

  function book(stepId: number, slotId: number, bookedBy: number, minutes: number | null) {
    return fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, ?)")
      .run(stepId, slotId, bookedBy, minutes);
  }

  it("takes minutes in a window and nothing in a date slot", () => {
    const operator = insertOperator();
    const windowSlot = Number(insertSlot(operator).lastInsertRowid);
    const dateSlot = Number(insertSlot(operator, DATED).lastInsertRowid);

    expect(() => book(chipStep(operator, 1, "ebeam_litho"), windowSlot, operator, 40)).not.toThrow();
    expect(() => book(chipStep(operator, 1, "cvd"), dateSlot, operator, null)).not.toThrow();
  });

  /**
   * `슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식.` Nothing counts the
   * bookings in a date slot, so a second one is not a special case: it is what
   * happens when nothing is counting.
   */
  it("takes as many bookings into one date slot as arrive", () => {
    const operator = insertOperator();
    const dateSlot = Number(insertSlot(operator, DATED).lastInsertRowid);

    for (const position of [1, 2, 3, 4]) {
      expect(() => book(chipStep(operator, position, "cvd"), dateSlot, operator, null)).not.toThrow();
    }
    expect(
      fixture.db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE slot_id = ?").get(dateSlot),
    ).toEqual({ n: 4 });
  });

  it("refuses a figure in a slot that rations nothing", () => {
    const operator = insertOperator();
    const dateSlot = Number(insertSlot(operator, DATED).lastInsertRowid);

    expect(() => book(chipStep(operator, 1, "cvd"), dateSlot, operator, 40)).toThrow(/rations them/);
  });

  it("refuses a booking with no figure in a window", () => {
    const operator = insertOperator();
    const windowSlot = Number(insertSlot(operator).lastInsertRowid);

    expect(() => book(chipStep(operator, 1, "ebeam_litho"), windowSlot, operator, null)).toThrow(
      /rations them/,
    );
  });

  it("refuses an update that would move a window's booking into a date slot", () => {
    const operator = insertOperator();
    const windowSlot = Number(insertSlot(operator).lastInsertRowid);
    const dateSlot = Number(insertSlot(operator, DATED).lastInsertRowid);
    const step = chipStep(operator, 1, "ebeam_litho");
    book(step, windowSlot, operator, 40);

    expect(() =>
      fixture.db.prepare("UPDATE bookings SET slot_id = ? WHERE flow_step_id = ?").run(dateSlot, step),
    ).toThrow(/rations them/);
  });

  /** The sum every remaining-minutes read does, over a slot whose bookings hold none. */
  it("sums a date slot's bookings to zero rather than to null", () => {
    const operator = insertOperator();
    const dateSlot = Number(insertSlot(operator, DATED).lastInsertRowid);
    book(chipStep(operator, 1, "cvd"), dateSlot, operator, null);

    expect(
      fixture.db
        .prepare("SELECT COALESCE(SUM(reserved_minutes), 0) AS m FROM bookings WHERE slot_id = ?")
        .get(dateSlot),
    ).toEqual({ m: 0 });
  });
});

/**
 * THE ROWS THAT WERE ALREADY THERE.
 *
 * Every case above runs 0013 against an empty slots table, which a migration
 * that mangled or dropped a row would pass. These run it against a database
 * somebody has been using: built to 0011, written to the way the old columns
 * wanted, then carried across.
 *
 * Three shapes, because the old table could hold three the new one cannot take
 * as they stand. A window already on the half hour, which has to come through
 * untouched. A window off it, which 0013 floors and rounds up rather than
 * refusing, in the direction that cannot shorten what was promised. And a CVD
 * row opened as a window, which becomes the lab-local day it started on.
 *
 * Asserted against the top of the stack and not against 0013's own schema,
 * because applyRest runs every file there is.
 */
describe("carrying the rows a database already holds", () => {
  it("carries each of the three shapes the old columns could hold", async () => {
    const fresh = await createDbAtVersion(11);
    try {
      const operator = Number(
        fresh.db
          .prepare(
            `INSERT INTO users (username, display_name, email, password_hash, status)
             VALUES ('legacy_op', 'Operator legacy', 'legacy@lab.example', 'not-a-real-hash', 'active')`,
          )
          .run().lastInsertRowid,
      );
      const old = fresh.db.prepare(
        `INSERT INTO slots (opened_by, step_type, equipment, starts_at, ends_at, beam_current_na,
                            capacity_minutes, guaranteed_spec, requirement_set)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const onGrid = Number(
        old.run(operator, "ebeam_litho", "MACHINE-A", "2026-11-24 05:00:00", "2026-11-24 07:00:00",
                10, 30, "what was promised", "kanc_ebeam_v1").lastInsertRowid,
      );
      const offGrid = Number(
        old.run(operator, "ebeam_litho", "MACHINE-A", "2026-11-24 05:17:00", "2026-11-24 06:00:00",
                2, 40, null, null).lastInsertRowid,
      );
      // 16:00 UTC is the 25th in the lab, which is the whole reason the
      // conversion is lab-local rather than a bare date() of the stored value.
      const cvdWindow = Number(
        old.run(operator, "cvd", "MACHINE-B", "2026-11-24 16:00:00", "2026-11-24 20:00:00",
                null, 120, "a note", null).lastInsertRowid,
      );
      // THE SAME BOUNDARY ON THE ARM 0043 CONVERTS, which is the row this case
      // gained with that file. 0013 sent the CVD row above through its own
      // lab-local conversion and left every e-beam row as a stored instant, so
      // until 0043 no e-beam row had ever been dated at all. 15:30 UTC is half
      // past midnight on the 25th in the lab, and a bare `date()` of the stored
      // text would file this slot on the 24th: a day earlier than the operator
      // opened it for, which is the defect the whole conversion is written
      // against.
      const lateEbeam = Number(
        old.run(operator, "ebeam_litho", "MACHINE-A", "2026-11-24 15:30:00", "2026-11-24 16:00:00",
                20, 30, null, "kanc_ebeam_v1").lastInsertRowid,
      );

      await fresh.applyRest();
      const row = (id: number) =>
        fresh.db
          .prepare(
            `SELECT step_type, duration_minutes, on_date,
                    beam_current_na, operator_memo, requirement_set FROM slots WHERE id = ?`,
          )
          .get(id);

      expect(row(onGrid)).toEqual({
        step_type: "ebeam_litho",
        duration_minutes: 120,
        // 05:00 UTC is 14:00 on the same day in the lab, so this row's day does
        // not move and the 가용시간 0013 derived comes through untouched.
        on_date: "2026-11-24",
        beam_current_na: 10,
        operator_memo: "what was promised",
        requirement_set: "kanc_ebeam_v1",
      });
      expect(row(offGrid)).toMatchObject({
        duration_minutes: 60,
        on_date: "2026-11-24",
      });
      expect(row(cvdWindow)).toMatchObject({
        step_type: "cvd",
        duration_minutes: null,
        on_date: "2026-11-25",
        operator_memo: "a note",
      });
      expect(row(lateEbeam)).toMatchObject({
        step_type: "ebeam_litho",
        duration_minutes: 30,
        on_date: "2026-11-25",
      });
    } finally {
      fresh.close();
    }
  });

  /**
   * 0043'S CONVERSION ACROSS A WHOLE LAB DAY, one row per half hour, against a
   * real migrated database.
   *
   * The case above holds four hand-picked instants. This one holds every half
   * hour of one UTC day and asserts the day each lands on in the lab, which is
   * what makes the rule visible rather than the examples: every instant from
   * 15:00 UTC onwards belongs to the next lab day, and everything before it to
   * the same one. Get the offset's sign wrong and 48 of these move; get the
   * magnitude wrong and the boundary lands somewhere other than 15:00.
   *
   * scripts/check-slot-day-migration.ts asks the same question of real rows
   * through lib/beta/lab-time.ts, which reads the offset out of the zone
   * database. This asks it of the SQL, so the two statements of the lab's offset
   * are checked from both sides.
   */
  it("dates every half hour of a UTC day on the lab day it belongs to", async () => {
    const fresh = await createDbAtVersion(42);
    try {
      const operator = Number(
        fresh.db
          .prepare(
            `INSERT INTO users (username, display_name, email, password_hash, status)
             VALUES ('sweep_op', 'Operator sweep', 'sweep@lab.example', 'not-a-real-hash', 'active')`,
          )
          .run().lastInsertRowid,
      );
      const insert = fresh.db.prepare(
        `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, beam_current_na, requirement_set)
         VALUES (?, 'ebeam_litho', ?, 30, 20, 'kanc_ebeam_v1')`,
      );
      const expected = new Map<number, string>();
      for (let halfHour = 0; halfHour < 48; halfHour += 1) {
        const at = new Date(Date.UTC(2026, 10, 24) + halfHour * 30 * 60_000);
        const stored = at.toISOString().slice(0, 19).replace("T", " ");
        const id = Number(insert.run(operator, stored).lastInsertRowid);
        // 15:00 UTC is midnight in the lab, so from there on the day is the 25th.
        expected.set(id, halfHour >= 30 ? "2026-11-25" : "2026-11-24");
      }

      await fresh.applyRest();

      const dated = fresh.db
        .prepare("SELECT id, on_date FROM slots ORDER BY id")
        .all() as { id: number; on_date: string }[];
      expect(dated).toHaveLength(48);
      for (const { id, on_date } of dated) {
        expect(on_date, `slot ${id}`).toBe(expected.get(id));
      }
    } finally {
      fresh.close();
    }
  });

  /**
   * The one row this file refuses to carry, and refusing is the point. 0006 put
   * no set on the beam current, so a slot can already hold a value the owner's
   * six do not include. Snapping it to the nearest member would change what the
   * lab runs the work at, so the file fails and rolls back whole, which is what
   * the migration runner's transaction is for.
   */
  it("refuses to carry a slot whose beam current is not one of the six, and loses nothing", async () => {
    const fresh = await createDbAtVersion(11);
    try {
      const operator = Number(
        fresh.db
          .prepare(
            `INSERT INTO users (username, display_name, email, password_hash, status)
             VALUES ('legacy_odd', 'Operator odd', 'odd@lab.example', 'not-a-real-hash', 'active')`,
          )
          .run().lastInsertRowid,
      );
      // 0.1 nA is a tenth, which the old form's number box stepped by and the
      // owner's six do not include.
      fresh.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, equipment, starts_at, ends_at, beam_current_na, capacity_minutes)
           VALUES (?, 'ebeam_litho', 'MACHINE-A', '2026-11-24 05:00:00', '2026-11-24 09:00:00', 0.1, 180)`,
        )
        .run(operator);

      await expect(fresh.applyRest()).rejects.toThrow(/CHECK constraint failed/);
      expect(fresh.db.prepare("SELECT beam_current_na AS na, equipment AS e FROM slots").get()).toEqual({
        na: 0.1,
        e: "MACHINE-A",
      });
      expect(
        fresh.db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version >= 13").get(),
      ).toEqual({ n: 0 });
    } finally {
      fresh.close();
    }
  });
});

/**
 * WHAT 0023 DOES TO A DATABASE THAT IS ALREADY IN USE.
 *
 * The block above stops at 0013's conversion and asks whether a row survived
 * it. These ask the same question of the collapse: a database at 22 is one the
 * lab has been opening slots in, every window in it carries a budget that may
 * be anything at or under its length, and that column is about to go.
 *
 * At 22 rather than at 11, so the rows are written the way 0013 wants them and
 * the only file under test is the one that drops the column.
 */
describe("collapsing a window's two numbers into one", () => {
  function legacyOperator(db: Database.Database, username: string): number {
    return Number(
      db
        .prepare(
          `INSERT INTO users (username, display_name, email, password_hash, status)
           VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
        )
        .run(username, `Operator ${username}`, `${username}@lab.example`).lastInsertRowid,
    );
  }

  /**
   * The case the whole migration is about: a window giving out far less than it
   * was open for. The length survives because it is the number the operator
   * typed, and the slot now offers every minute of it.
   *
   * THE SLOT IS CLOSED, which is not incidental. A 12-step rebuild carries rows
   * by naming columns twice, and a column left out of either list is dropped in
   * silence: the row still arrives, foreign_key_check still passes, and every
   * other assertion here still holds. Measured on a copy with closed_at and
   * created_at struck from the INSERT ... SELECT, a closed slot came back with
   * closed_at NULL, which reopens it and starts it taking commissions again,
   * and the whole suite stayed green. So the stamps are asserted rather than
   * assumed, and the row is closed so that closed_at has a value to lose.
   *
   * IT NOW GUARDS TWO REBUILDS RATHER THAN ONE. `applyRest` runs every file
   * there is, so this row passes through 0023, 0025 and 0043, and each of those
   * names every column twice. The hazard above is the same for all three, and
   * the 가용시간 this case was written for is exactly the figure 0043 must not
   * lose: it is the denominator of every e-beam reservation, so a rebuild that
   * dropped it would make the e-beam column unlimited.
   */
  it("keeps the allowance, the stamps and the closure of a slot it carries", async () => {
    const fresh = await createDbAtVersion(22);
    try {
      const operator = legacyOperator(fresh.db, "legacy_split");
      fresh.db
        .prepare(
          `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, capacity_minutes,
                              beam_current_na, requirement_set, closed_at, created_at)
           VALUES (?, 'ebeam_litho', '2026-11-24 05:00:00', 240, 30, 5, 'kanc_ebeam_v1',
                   '2026-11-23 01:02:03', '2026-11-20 04:05:06')`,
        )
        .run(operator);

      await fresh.applyRest();

      expect(
        fresh.db
          .prepare("SELECT on_date AS o, duration_minutes AS d, closed_at AS c, created_at AS m FROM slots")
          .get(),
      ).toEqual({
        // 05:00 UTC is 14:00 the same day in the lab, so 0043 dates this row on
        // the day its instant always belonged to.
        o: "2026-11-24",
        d: 240,
        c: "2026-11-23 01:02:03",
        m: "2026-11-20 04:05:06",
      });
      expect(
        (fresh.db.prepare("SELECT name FROM pragma_table_info('slots')").all() as { name: string }[]).map(
          (row) => row.name,
        ),
      ).not.toContain("capacity_minutes");
    } finally {
      fresh.close();
    }
  });

  /**
   * The rebuild drops both bookings triggers and writes them again against the
   * column that is left, so the pairing they carry is checked rather than
   * assumed from the fact that the file ran at all.
   *
   * The bookings written before the migration are here too, because a 12-step
   * rebuild of the table they reference is exactly where a row goes missing.
   */
  it("carries the bookings it already held and still pairs a new one against the slot", async () => {
    const fresh = await createDbAtVersion(22);
    try {
      const operator = legacyOperator(fresh.db, "legacy_booked");
      const openSlot = (sql: string) => Number(fresh.db.prepare(sql).run(operator).lastInsertRowid);
      const windowSlot = openSlot(
        `INSERT INTO slots (opened_by, step_type, starts_at, duration_minutes, capacity_minutes,
                            beam_current_na, requirement_set)
         VALUES (?, 'ebeam_litho', '2026-11-24 05:00:00', 240, 120, 5, 'kanc_ebeam_v1')`,
      );
      const dateSlot = openSlot(
        "INSERT INTO slots (opened_by, step_type, on_date) VALUES (?, 'cvd', '2026-11-24')",
      );
      const step = (stepType: string) => {
        const chipId = Number(
          fresh.db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'chip')").run(operator)
            .lastInsertRowid,
        );
        return Number(
          fresh.db
            .prepare(
              "INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, 1, ?, '{}')",
            )
            .run(chipId, stepType).lastInsertRowid,
        );
      };
      const book = (stepId: number, slotId: number, minutes: number | null) =>
        fresh.db
          .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, ?)")
          .run(stepId, slotId, operator, minutes);
      book(step("ebeam_litho"), windowSlot, 40);
      book(step("cvd"), dateSlot, null);

      await fresh.applyRest();

      expect(
        fresh.db.prepare("SELECT slot_id AS s, reserved_minutes AS m FROM bookings ORDER BY id").all(),
      ).toEqual([
        { s: windowSlot, m: 40 },
        { s: dateSlot, m: null },
      ]);

      expect(() => book(step("ebeam_litho"), windowSlot, 30)).not.toThrow();
      expect(() => book(step("cvd"), dateSlot, null)).not.toThrow();
      expect(() => book(step("ebeam_litho"), windowSlot, null)).toThrow(/rations them/);
      expect(() => book(step("cvd"), dateSlot, 30)).toThrow(/rations them/);
    } finally {
      fresh.close();
    }
  });
});

/**
 * The coupling account retirement has to survive. 0002 keeps a users row alive
 * through its own deletion so every table that attributes work stays joinable,
 * and a slot is such a table. U1 shipped a foreign key regression of exactly
 * this kind, so this is checked rather than assumed, and it is checked again
 * here because 0013 rebuilt the table and a rebuild is where a reference goes
 * missing.
 */
describe("a slot opened by someone the lab retired", () => {
  it("stays joined to the retired person, name and all", () => {
    const operator = insertOperator();
    insertSlot(operator);

    fixture.db
      .prepare(
        `UPDATE users SET status = 'deleted', username = NULL, password_hash = NULL,
                          deleted_at = datetime('now') WHERE id = ?`,
      )
      .run(operator);

    expect(
      fixture.db
        .prepare(
          `SELECT u.display_name, u.status, s.step_type
             FROM slots s JOIN users u ON u.id = s.opened_by`,
        )
        .get(),
    ).toEqual({ display_name: "Operator op_one", status: "deleted", step_type: "ebeam_litho" });
  });

  it("refuses to drop the users row the slot attributes it to", () => {
    const operator = insertOperator();
    insertSlot(operator);

    expect(() => fixture.db.prepare("DELETE FROM users WHERE id = ?").run(operator)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });
});

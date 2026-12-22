import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0027's pair against a database built the way a fresh install is built.
 *
 * Through SQL rather than through lib/beta/bookings.ts, for the reason
 * schema-slots.test.ts gives about the same table: the point of a CHECK is that
 * it holds when a route forgets, so routing every write through the module that
 * remembers would prove the wrong thing. The module's own half is in
 * bookings.test.ts, where the deferral command writes this pair.
 */

let fixture: MigratedDb;

const WINDOW = { on_date: "2026-11-24", duration_minutes: 240 };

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

function insertSlot(openedBy: number, onDate = WINDOW.on_date): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date, duration_minutes, beam_current_na, requirement_set)
         VALUES (?, 'ebeam_litho', ?, ?, 5, 'kanc_ebeam_v1')`,
      )
      .run(openedBy, onDate, WINDOW.duration_minutes).lastInsertRowid,
  );
}

function insertStep(ownerId: number): number {
  const chipId = Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name, ebeam_mode) VALUES (?, 'chip', 'self_run')")
      .run(ownerId).lastInsertRowid,
  );
  return Number(
    fixture.db
      .prepare("INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, 1, 'ebeam_litho', '{}')")
      .run(chipId).lastInsertRowid,
  );
}

function book(stepId: number, slotId: number, bookedBy: number, deferral: { from: number | null; at: string | null }) {
  return fixture.db
    .prepare(
      `INSERT INTO bookings (flow_step_id, slot_id, booked_by, reserved_minutes,
                             deferred_from_slot_id, deferred_at)
       VALUES (?, ?, ?, 40, ?, ?)`,
    )
    .run(stepId, slotId, bookedBy, deferral.from, deferral.at);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the run a booking was moved out of", () => {
  it("takes a booking that has never moved, which is every booking the table already holds", () => {
    const operator = insertOperator();
    const slotId = insertSlot(operator);

    expect(() => book(insertStep(operator), slotId, operator, { from: null, at: null })).not.toThrow();
    expect(fixture.db.prepare("SELECT deferred_from_slot_id, deferred_at FROM bookings").get()).toEqual({
      deferred_from_slot_id: null,
      deferred_at: null,
    });
  });

  it("takes the run and the moment together", () => {
    const operator = insertOperator();
    const broken = insertSlot(operator);
    const next = insertSlot(operator, "2026-12-08");

    expect(() =>
      book(insertStep(operator), next, operator, { from: broken, at: "2026-11-24 06:00:00" }),
    ).not.toThrow();
    expect(fixture.db.prepare("SELECT deferred_from_slot_id, deferred_at FROM bookings").get()).toEqual({
      deferred_from_slot_id: broken,
      deferred_at: "2026-11-24 06:00:00",
    });
  });

  /** One fact, two columns, and neither half writable on its own. */
  it("refuses a run with no moment and a moment with no run", () => {
    const operator = insertOperator();
    const broken = insertSlot(operator);
    const next = insertSlot(operator, "2026-12-08");

    expect(() => book(insertStep(operator), next, operator, { from: broken, at: null })).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => book(insertStep(operator), next, operator, { from: null, at: "2026-11-24 06:00:00" })).toThrow(
      /CHECK constraint failed/,
    );
  });

  /** The form closed_at and created_at already carry, so one timestamp shape holds across the schema. */
  it("refuses a moment that is not the stored shape", () => {
    const operator = insertOperator();
    const broken = insertSlot(operator);
    const next = insertSlot(operator, "2026-12-08");

    expect(() => book(insertStep(operator), next, operator, { from: broken, at: "2026-11-24T06:00" })).toThrow(
      /CHECK constraint failed/,
    );
  });

  /**
   * The direction an UPDATE reaches, which is the one that matters here: the
   * deferral command writes both columns in one statement, and this is what
   * refuses a later caller that clears half of them.
   */
  it("refuses an update that leaves the two disagreeing", () => {
    const operator = insertOperator();
    const broken = insertSlot(operator);
    const next = insertSlot(operator, "2026-12-08");
    book(insertStep(operator), next, operator, { from: broken, at: "2026-11-24 06:00:00" });

    expect(() => fixture.db.prepare("UPDATE bookings SET deferred_at = NULL").run()).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => fixture.db.prepare("UPDATE bookings SET deferred_from_slot_id = NULL").run()).toThrow(
      /CHECK constraint failed/,
    );
    expect(() =>
      fixture.db.prepare("UPDATE bookings SET deferred_from_slot_id = NULL, deferred_at = NULL").run(),
    ).not.toThrow();
  });

  /**
   * ADD COLUMN AND NOT A REBUILD, read off the database rather than off the
   * file. Both triggers 0025 recreated are still on the table, which is what a
   * rebuild would have had to drop and put back.
   */
  it("leaves the triggers on the table alone", () => {
    expect(
      fixture.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'bookings' ORDER BY name")
        .all(),
    ).toEqual([
      { name: "bookings_hold_matches_slot_insert" },
      { name: "bookings_hold_matches_slot_update" },
    ]);
  });

  /** No ON DELETE clause, matching slot_id beside it, because closing a slot is a tombstone. */
  it("points at slots with no cascade, like the column it sits beside", () => {
    const keys = fixture.db.pragma("foreign_key_list(bookings)") as { from: string }[];
    expect(keys.find((key) => key.from === "deferred_from_slot_id")).toMatchObject({
      table: "slots",
      to: "id",
      on_delete: "NO ACTION",
    });
  });
});

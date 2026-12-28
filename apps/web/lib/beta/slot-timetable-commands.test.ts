import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCaller } from "./session";
import { slotSchedule } from "./slot-step-types";
import {
  DEFAULT_SLOT_TIMETABLE_SCHEDULES,
  SLOT_TIMETABLE_KEYS,
  SLOT_TIMETABLE_SHAPES,
  staleOccurrences,
  strandedOccurrences,
  type SlotTimetable,
} from "./slot-timetables";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The site admin rescheduling a standing run, against a real migrated database,
 * because what the command is for is a row and because 0040's CHECKs are the
 * backstop every refusal here is paired with.
 */

type Modules = {
  timetableCommandSchema: typeof import("./slot-timetable-commands").timetableCommandSchema;
  runTimetableCommand: typeof import("./slot-timetable-commands").runTimetableCommand;
  runPlacementNow: typeof import("./slot-timetable-commands").runPlacementNow;
  readTimetableBoard: typeof import("./slot-timetable-commands").readTimetableBoard;
  timetablePlacementSchema: typeof import("./slot-timetable-commands").timetablePlacementSchema;
  setTimetablePlacement: typeof import("./slot-timetable-commands").setTimetablePlacement;
  haltedRunsFor: typeof import("./slot-timetable-commands").haltedRunsFor;
  readTimetableSchedules: typeof import("./slot-timetable-schedules").readTimetableSchedules;
  placeTimetableSlots: typeof import("./slot-placement").placeTimetableSlots;
  placementHorizon: typeof import("./slot-placement").placementHorizon;
};

let fixture: MigratedDb;
let mod: Modules;

function insertPerson(username: string, isSlotOperator: boolean): ActiveCaller {
  const id = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, `이름 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  if (isSlotOperator) {
    fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(id, id);
  }
  return {
    userId: id,
    username,
    displayName: `이름 ${username}`,
    displayNameEn: `Person ${username}`,
    status: "active",
    office: "none",
    isSlotOperator,
  } as unknown as ActiveCaller;
}

/**
 * The site admin, WITHOUT the grant, which is the reader every command below has
 * to work for: the office and the grant are independent, so an admin who held
 * both would prove nothing about which one was read.
 */
function insertAdmin(username: string): ActiveCaller {
  return { ...insertPerson(username, false), office: "admin" } as unknown as ActiveCaller;
}

function parse(input: unknown) {
  return mod.timetableCommandSchema.safeParse(input);
}

function send(caller: ActiveCaller, input: unknown) {
  const parsed = parse(input);
  if (!parsed.success) throw new Error(`the schema refused ${JSON.stringify(input)}`);
  return mod.runTimetableCommand(caller, parsed.data);
}

function auditRows() {
  return fixture.db
    .prepare(
      `SELECT actor, action, entity_type, entity_id, before_json, after_json
         FROM audit_log WHERE action = 'slot_timetable.rescheduled' ORDER BY id`,
    )
    .all() as {
    actor: string;
    action: string;
    entity_type: string;
    entity_id: number | null;
    before_json: string;
    after_json: string;
  }[];
}

const DICING = { timetable: "chip_dicing", anchorDate: "2026-11-19", everyWeeks: 1 };
const WINDOW = {
  timetable: "ebeam_window",
  anchorDate: "2026-11-25",
  everyWeeks: 3,
  durationMinutes: 90,
  beamCurrentNa: 10,
  ebeamLoadingCount: 2,
};

/**
 * The clock is frozen so the board's own cut stays put: listPlacedOccurrences
 * offers only occurrences from the lab's today onward, so every date below would
 * drop out of it once 2026-11-20 passed. slot-placement.test.ts carries the same
 * freeze and the measurement that forced it.
 */
const TODAY = "2026-11-20";
const TODAY_AT_NOON = "2026-11-20T03:00:00.000Z";

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(TODAY_AT_NOON));
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const commands = await import("./slot-timetable-commands");
  const schedules = await import("./slot-timetable-schedules");
  const placement = await import("./slot-placement");
  const { labToday } = await import("./lab-time");
  expect(labToday()).toBe(TODAY);
  mod = {
    timetableCommandSchema: commands.timetableCommandSchema,
    runTimetableCommand: commands.runTimetableCommand,
    runPlacementNow: commands.runPlacementNow,
    readTimetableBoard: commands.readTimetableBoard,
    timetablePlacementSchema: commands.timetablePlacementSchema,
    setTimetablePlacement: commands.setTimetablePlacement,
    haltedRunsFor: commands.haltedRunsFor,
    readTimetableSchedules: schedules.readTimetableSchedules,
    placeTimetableSlots: placement.placeTimetableSlots,
    placementHorizon: placement.placementHorizon,
  };
});

afterEach(() => {
  fixture.close();
  vi.useRealTimers();
});

describe("what the request may say", () => {
  /**
   * The arms are derived from the registry, so this is what keeps a fifth run
   * from landing in neither of them or in both.
   */
  it("partitions every run into exactly one arm, by whether its days ration minutes", () => {
    for (const key of SLOT_TIMETABLE_KEYS) {
      // A bare cadence is all an unrationed run's arm asks for and is not enough
      // for a rationed run's, so this is which arm the key belongs to.
      const takesABareCadence = parse({ timetable: key, anchorDate: "2026-11-20", everyWeeks: 2 }).success;
      // And the fullest payload, which both arms accept, lands in only one of
      // them: the unrationed arm has no field to keep an allowance in.
      const full = parse({ ...WINDOW, timetable: key });
      const keptTheAllowance = full.success && "durationMinutes" in full.data;

      expect([takesABareCadence, keptTheAllowance], key).toEqual(
        slotSchedule(SLOT_TIMETABLE_SHAPES[key].stepType) === "rationed" ? [false, true] : [true, false],
      );
    }
  });

  it("refuses a run this build has never heard of", () => {
    expect(parse({ timetable: "cvd_oxide_hp", anchorDate: "2026-11-20", everyWeeks: 2 }).success).toBe(false);
  });

  it("refuses a cadence that is not a positive whole number of weeks", () => {
    for (const everyWeeks of [0, -1, 2.5, "2", null]) {
      expect(parse({ ...DICING, everyWeeks }).success, String(everyWeeks)).toBe(false);
    }
  });

  it("refuses an anchor the calendar does not have", () => {
    for (const anchorDate of ["2026-02-31", "2026-2-3", "금요일", "", "2026-11-19T00:00"]) {
      expect(parse({ ...DICING, anchorDate }).success, anchorDate).toBe(false);
    }
  });

  /**
   * TWO CASES RETIRED HERE, AND THE RULE THEY SHARED MOVED ONE FIELD ALONG.
   *
   * They were about `timeOfDay`. One refused a start off the half hour and an
   * hour the clock does not have, because 0025's own CHECK reached the window a
   * schedule placed and a schedule the form accepted would otherwise have rolled
   * a placement run back later. The other took the `10:00:00` an
   * `<input type="time">` may post and stored it without the seconds. Unit 148
   * removed the field: `뭐하러 시간을 넣었어. 그냥 날짜만 하자.`
   *
   * Neither rule is unguarded. The grid is still enforced, on 가용시간, by the
   * case below, and the pairing a schedule has to satisfy is now about that
   * field too, which the partition case above holds.
   */
  it("refuses an allowance that is not a positive multiple of thirty minutes", () => {
    for (const durationMinutes of [0, -30, 45, 1, 30.5]) {
      expect(parse({ ...WINDOW, durationMinutes }).success, String(durationMinutes)).toBe(false);
    }
  });

  it("refuses a current the machine does not run at", () => {
    for (const beamCurrentNa of [0, 15, 25, null]) {
      expect(parse({ ...WINDOW, beamCurrentNa }).success, String(beamCurrentNa)).toBe(false);
    }
    for (const beamCurrentNa of [0.5, 1, 2, 5, 10, 20]) {
      expect(parse({ ...WINDOW, beamCurrentNa }).success, String(beamCurrentNa)).toBe(true);
    }
  });

  /**
   * `settable` and not `required`, so saying nobody has decided is an answer and
   * leaving the field out is not: that would clear a figure the operator never
   * touched.
   */
  it("takes a window run that names no loading count, but not one that omits the field", () => {
    expect(parse({ ...WINDOW, ebeamLoadingCount: null }).success).toBe(true);
    const withoutField: Record<string, unknown> = { ...WINDOW };
    delete withoutField.ebeamLoadingCount;
    expect(parse(withoutField).success).toBe(false);
    expect(parse({ ...WINDOW, ebeamLoadingCount: 0 }).success).toBe(false);
  });

  /**
   * The arm has no such field, so the value cannot reach a column that refuses
   * it.
   *
   * It posted a `timeOfDay` until unit 148, which neither arm has now. The
   * allowance is the field that took its place in the rationed arm and the one
   * an unrationed run's slots still cannot carry, so it is what this posts.
   */
  it("drops an allowance posted at an unrationed run rather than storing it", () => {
    const parsed = parse({ ...DICING, durationMinutes: 30, beamCurrentNa: 20 });
    expect(parsed.success && parsed.data).toEqual(DICING);
  });
});

describe("storing a new schedule", () => {
  it("stores every field a window run states and answers with the run as it stands", () => {
    const admin = insertAdmin("admin_one");
    const stored = send(admin, WINDOW);

    expect(stored).toEqual({
      ...SLOT_TIMETABLE_SHAPES.ebeam_window,
      anchorDate: "2026-11-25",
      everyWeeks: 3,
      durationMinutes: 90,
      beamCurrentNa: 10,
      ebeamLoadingCount: 2,
    });
    expect(mod.readTimetableSchedules(fixture.db).ebeam_window).toEqual({
      anchorDate: "2026-11-25",
      everyWeeks: 3,
      durationMinutes: 90,
      beamCurrentNa: 10,
      ebeamLoadingCount: 2,
    });
  });

  it("changes the one run it was asked about and leaves the other three alone", () => {
    const admin = insertAdmin("admin_one");
    send(admin, DICING);

    const schedules = mod.readTimetableSchedules(fixture.db);
    expect(schedules.chip_dicing).toEqual({
      ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
      anchorDate: "2026-11-19",
      everyWeeks: 1,
    });
    for (const key of ["cvd_oxide_lp", "cvd_oxide_pe", "ebeam_window"] as const) {
      expect(schedules[key], key).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES[key] });
    }
  });

  it("converges rather than failing quietly when the row is not there", () => {
    const admin = insertAdmin("admin_one");
    fixture.db.prepare("DELETE FROM slot_timetable_schedules WHERE timetable_key = 'chip_dicing'").run();

    send(admin, DICING);

    expect(mod.readTimetableSchedules(fixture.db).chip_dicing.anchorDate).toBe("2026-11-19");
    expect(
      fixture.db
        .prepare("SELECT count(*) n FROM slot_timetable_schedules WHERE timetable_key = 'chip_dicing'")
        .get(),
    ).toEqual({ n: 1 });
  });

  it("stores the same thing twice over, which is one row and two trail entries", () => {
    const admin = insertAdmin("admin_one");
    send(admin, DICING);
    send(admin, DICING);

    expect(
      fixture.db.prepare("SELECT count(*) n FROM slot_timetable_schedules").get(),
    ).toEqual({ n: SLOT_TIMETABLE_KEYS.length });
    expect(auditRows()).toHaveLength(2);
  });
});

/**
 * 정기 run 일정 고치기는 사이트 관리자 전용 권한으로 넣어주고. The office and not the
 * grant, on every command here: each case below sends all three as one person.
 */
describe("who may change the standing runs", () => {
  const HALT = { timetable: "chip_dicing", placing: false } as const;

  it("takes the site admin, who holds no grant", () => {
    const admin = insertAdmin("admin_one");
    expect(admin.isSlotOperator).toBe(false);
    expect(() => send(admin, DICING)).not.toThrow();
    expect(() => mod.setTimetablePlacement(admin, HALT)).not.toThrow();
    expect(() => mod.runPlacementNow(admin)).not.toThrow();
  });

  it("refuses the grant on its own, and a designer, and changes nothing", () => {
    for (const caller of [insertPerson("manager_one", true), insertPerson("designer_one", false)]) {
      expect(() => send(caller, DICING), caller.username).toThrow(/forbidden/);
      expect(() => mod.setTimetablePlacement(caller, HALT), caller.username).toThrow(/forbidden/);
      expect(() => mod.runPlacementNow(caller), caller.username).toThrow(/forbidden/);
    }
    expect(mod.readTimetableSchedules(fixture.db).chip_dicing).toEqual({
      ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
    });
    expect(fixture.db.prepare("SELECT count(*) AS n FROM audit_log").get()).toEqual({ n: 0 });
    expect(fixture.db.prepare("SELECT count(*) AS n FROM slots").get()).toEqual({ n: 0 });
    expect(
      fixture.db.prepare("SELECT count(*) AS n FROM slot_timetable_schedules WHERE placement_enabled = 0").get(),
    ).toEqual({ n: 0 });
  });
});

describe("stopping a run and starting it again", () => {
  const halt = (admin: ActiveCaller, placing: boolean) =>
    mod.setTimetablePlacement(admin, { timetable: "ebeam_window", placing });
  const halted = () =>
    (
      fixture.db
        .prepare("SELECT timetable_key AS k FROM slot_timetable_schedules WHERE placement_enabled = 0")
        .all() as { k: string }[]
    ).map((row) => row.k);
  const switchRows = () =>
    fixture.db
      .prepare(
        `SELECT actor, entity_type, entity_id, before_json, after_json
           FROM audit_log WHERE action = 'slot_timetable.placement_set' ORDER BY id`,
      )
      .all() as { actor: string; entity_type: string; entity_id: null; before_json: string; after_json: string }[];

  it("takes the state asked for and nothing looser", () => {
    const takes = (input: unknown) => mod.timetablePlacementSchema.safeParse(input).success;
    expect(takes({ timetable: "ebeam_window", placing: false })).toBe(true);
    for (const input of [
      { timetable: "ebeam_window" },
      { timetable: "ebeam_window", placing: 0 },
      { timetable: "ebeam_window", placing: "false" },
      { timetable: "cvd_oxide_hp", placing: false },
      { placing: false },
    ]) {
      expect(takes(input), JSON.stringify(input)).toBe(false);
    }
  });

  it("records the change once, however many times the same state is sent", () => {
    const admin = insertAdmin("admin_one");
    expect(halt(admin, false)).toEqual({ timetable: "ebeam_window", placing: false, closed: 0 });
    expect(halt(admin, false)).toEqual({ timetable: "ebeam_window", placing: false, closed: 0 });
    expect(halted()).toEqual(["ebeam_window"]);

    const rows = switchRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor: `user:${admin.userId}`,
      entity_type: "slot_timetable_schedules",
      entity_id: null,
    });
    expect(JSON.parse(rows[0].before_json)).toEqual({ timetable: "ebeam_window", placing: true });
    expect(JSON.parse(rows[0].after_json)).toEqual({
      timetable: "ebeam_window",
      placing: false,
      closedSlotIds: [],
    });

    halt(admin, true);
    halt(admin, true);
    expect(switchRows()).toHaveLength(2);
    expect(halted()).toEqual([]);
  });

  it("records nothing when a run that is placing is asked to place", () => {
    halt(insertAdmin("admin_one"), true);
    expect(switchRows()).toEqual([]);
  });

  /** A second window left open on the old page posts a schedule with no word about the switch. */
  it("stays stopped through a schedule save, and the save is what a restart places by", () => {
    const admin = insertAdmin("admin_one");
    halt(admin, false);
    send(admin, WINDOW);
    expect(halted()).toEqual(["ebeam_window"]);

    const stopped = mod.runPlacementNow(admin);
    expect(stopped.halted).toEqual(["ebeam_window"]);
    const dates = () =>
      (
        fixture.db
          .prepare("SELECT placed_for_date AS d FROM slots WHERE placed_by_timetable = 'ebeam_window' ORDER BY d")
          .all() as { d: string }[]
      ).map((row) => row.d);
    expect(dates()).toEqual([]);

    halt(admin, true);
    const resumed = mod.runPlacementNow(admin);
    expect(resumed.halted).toEqual([]);
    expect(dates().slice(0, 2)).toEqual(["2026-11-25", "2026-12-16"]);
    expect(resumed.placed).toBe(dates().length);
    expect(resumed.already).toBe(stopped.placed);
  });

  it("tells the people who open slots which runs are stopped, and nobody else", () => {
    const admin = insertAdmin("admin_one");
    const manager = insertPerson("manager_one", true);
    const designer = insertPerson("designer_one", false);
    expect(mod.haltedRunsFor(manager)).toEqual([]);

    halt(admin, false);
    mod.setTimetablePlacement(admin, { timetable: "cvd_oxide_lp", placing: false });
    expect(mod.haltedRunsFor(manager)).toEqual(["cvd_oxide_lp", "ebeam_window"]);
    expect(mod.haltedRunsFor(admin)).toEqual(["cvd_oxide_lp", "ebeam_window"]);
    expect(mod.haltedRunsFor(designer)).toEqual([]);
  });
});

/**
 * `그래 함께 닫는 방향으로 가자.` A stop closes what the run still offers and nobody
 * has reserved. Everything it must leave alone stands beside it in one scene.
 */
describe("what a stop closes", () => {
  function insertDicingBooking(slotId: number, bookedBy: number): number {
    const chipId = Number(
      fixture.db.prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, '칩 하나')").run(bookedBy)
        .lastInsertRowid,
    );
    const stepId = Number(
      fixture.db
        .prepare("INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, 1, 'dicing', '{}')")
        .run(chipId).lastInsertRowid,
    );
    return Number(
      fixture.db
        .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by) VALUES (?, ?, ?)")
        .run(stepId, slotId, bookedBy).lastInsertRowid,
    );
  }

  const stop = (admin: ActiveCaller, placing = false) =>
    mod.setTimetablePlacement(admin, { timetable: "chip_dicing", placing });
  const dicing = (date: string) =>
    (
      fixture.db
        .prepare("SELECT id FROM slots WHERE placed_by_timetable = 'chip_dicing' AND placed_for_date = ?")
        .get(date) as { id: number }
    ).id;
  const openIds = () =>
    (fixture.db.prepare("SELECT id FROM slots WHERE closed_at IS NULL ORDER BY id").all() as { id: number }[]).map(
      (row) => row.id,
    );
  const trail = () =>
    (
      fixture.db
        .prepare("SELECT after_json FROM audit_log WHERE action = 'slot_timetable.placement_set' ORDER BY id")
        .all() as { after_json: string }[]
    ).map((row) => JSON.parse(row.after_json));

  /**
   * Dicing on 11-20 (today), 12-04 and 12-18, with a day already gone, one named
   * for a gone day and moved ahead, one reserved, one opened by hand, and the
   * other three runs' slots.
   */
  function scene() {
    const admin = insertAdmin("admin_one");
    const designer = insertPerson("designer_one", false);
    const manager = insertPerson("manager_one", true);
    mod.placeTimetableSlots(fixture.db, "2026-11-20", "2026-12-18");
    const place = (forDate: string, onDate: string) =>
      Number(
        fixture.db
          .prepare(
            `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
             VALUES ('dicing', ?, 'chip_dicing', ?)`,
          )
          .run(onDate, forDate).lastInsertRowid,
      );
    const gone = place("2026-11-06", "2026-11-06");
    const movedAhead = place("2026-10-23", "2026-12-07");
    const byHand = Number(
      fixture.db
        .prepare("INSERT INTO slots (opened_by, step_type, on_date) VALUES (?, 'dicing', '2026-12-10')")
        .run(manager.userId).lastInsertRowid,
    );
    const reserved = dicing("2026-12-04");
    const bookingId = insertDicingBooking(reserved, designer.userId);
    const empties = [dicing("2026-11-20"), dicing("2026-12-18"), movedAhead].sort((a, b) => a - b);
    return { admin, designer, gone, byHand, reserved, bookingId, empties };
  }

  it("closes the run's empty slots from today on and nothing else", () => {
    const { admin, gone, byHand, reserved, empties } = scene();
    const before = openIds();

    expect(stop(admin)).toEqual({ timetable: "chip_dicing", placing: false, closed: empties.length });

    const after = openIds();
    expect(before.filter((id) => !after.includes(id))).toEqual(empties);
    expect(after).toEqual(expect.arrayContaining([gone, byHand, reserved]));
  });

  it("names what it closed on the one trail row the stop writes", () => {
    const { admin, empties } = scene();
    stop(admin);
    expect(trail()).toEqual([{ timetable: "chip_dicing", placing: false, closedSlotIds: empties }]);
  });

  /** The reservation was withdrawn after the stop, so the slot is empty and open, and a second stop is not a stop. */
  it("closes nothing on a second stop, even a slot emptied in between", () => {
    const { admin, reserved, bookingId } = scene();
    stop(admin);
    fixture.db.prepare("DELETE FROM bookings WHERE id = ?").run(bookingId);

    expect(stop(admin)).toEqual({ timetable: "chip_dicing", placing: false, closed: 0 });
    expect(openIds()).toContain(reserved);
    expect(trail()).toHaveLength(1);
  });

  it("opens nothing on a restart, and the next placement skips the named days it closed", () => {
    const { admin, empties } = scene();
    stop(admin);
    const standing = openIds();

    expect(stop(admin, true)).toEqual({ timetable: "chip_dicing", placing: true, closed: 0 });
    expect(openIds()).toEqual(standing);
    expect(trail()[1]).toEqual({ timetable: "chip_dicing", placing: true });

    const run = mod.placeTimetableSlots(fixture.db, "2026-11-20", "2027-01-01");
    const laid = run.records.filter((row) => row.timetable === "chip_dicing");
    expect(laid.filter((row) => row.outcome === "already").map((row) => row.onDate)).toEqual(
      expect.arrayContaining(["2026-11-20", "2026-12-18"]),
    );
    expect(laid.filter((row) => row.outcome === "placed").length).toBeGreaterThan(0);
    expect(openIds().filter((id) => empties.includes(id))).toEqual([]);
  });
});

/**
 * RUNNING THE PLACER FROM THE PAGE, which is the other half of why a save here
 * used to reach the calendar nowhere.
 *
 * Measured on this machine: the generator is in no crontab, no systemd timer and
 * no route, so `npm run slots:place` typed into a shell was the only thing that
 * ever laid a slot. Somebody who moved a run and opened the month saw nothing
 * different and had nothing anywhere saying why.
 */
describe("laying the slots the standing runs call for, now", () => {
  function placedRows() {
    return fixture.db
      .prepare(
        `SELECT placed_by_timetable, placed_for_date FROM slots
          WHERE placed_by_timetable IS NOT NULL ORDER BY placed_for_date, placed_by_timetable`,
      )
      .all() as { placed_by_timetable: string; placed_for_date: string }[];
  }

  it("lays the horizon from the lab's today and reports what it did", () => {
    const admin = insertAdmin("admin_one");
    const summary = mod.runPlacementNow(admin);

    expect(summary.from).toBe(TODAY);
    expect(summary.through).toBe(mod.placementHorizon(TODAY));
    expect(summary.placed).toBe(placedRows().length);
    expect(summary.already).toBe(0);
    expect(summary.placed).toBeGreaterThan(0);
  });

  /**
   * THE PROPERTY THE BUTTON NEEDS NO QUESTION IN FRONT OF IT FOR. Every
   * occurrence in the horizon is offered to the database and 0025's unique index
   * keeps the new ones, so a second press writes nothing and says so.
   */
  it("writes nothing on a second press, and says every date was already there", () => {
    const admin = insertAdmin("admin_one");
    const first = mod.runPlacementNow(admin);
    const after = placedRows();

    const second = mod.runPlacementNow(admin);
    expect(second.placed).toBe(0);
    expect(second.already).toBe(first.placed);
    expect(placedRows()).toEqual(after);
  });

  /** A save and then a press, which is the pair this page exists to make possible. */
  it("lays the dates a rescheduled run names rather than the ones it used to", () => {
    const admin = insertAdmin("admin_one");
    mod.runPlacementNow(admin);
    send(admin, { timetable: "chip_dicing", anchorDate: "2026-11-19", everyWeeks: 2 });
    mod.runPlacementNow(admin);

    const dicing = placedRows()
      .filter((row) => row.placed_by_timetable === "chip_dicing")
      .map((row) => row.placed_for_date);
    // The anchor moved to a Thursday, so the run's dates do: 2026-11-19 itself
    // is behind the lab's today and the placer never lays a day nobody can book
    // into, which is why the first Thursday it offers is a fortnight on.
    expect(dicing).toContain("2026-12-03");
    expect(dicing).toContain("2026-12-17");
    expect(dicing).not.toContain("2026-11-19");
    // The Fridays it laid before the save stay exactly where they were, which is
    // the lab's decision and is what the form's stranded count is about.
    expect(dicing).toContain("2026-11-20");
    expect(dicing).toContain("2026-12-04");
  });

  /**
   * NO AUDIT ROW, which is deliberate and is the one asymmetry with the save.
   * A placement is the standing runs going out as already decided, every value
   * in it comes from the registry and the schedule rows, and each placed slot
   * carries its run and its date, which is the record. The CLI writes no row
   * either, so a trail recording one of the two callers would say the calendar
   * was filled by hand whenever a person pressed the button.
   */
  it("leaves no trail of its own, exactly as the shell command leaves none", () => {
    const admin = insertAdmin("admin_one");
    mod.runPlacementNow(admin);
    expect(
      fixture.db.prepare("SELECT count(*) AS n FROM audit_log").get() as { n: number },
    ).toEqual({ n: 0 });
  });
});

describe("the trail a reschedule leaves", () => {
  /**
   * 0040 carries no updated_at, following 0028's call about notice_lines, so
   * this row is the only record of what a run used to go out on.
   */
  it("records who changed which run, with the whole schedule on both sides", () => {
    const admin = insertAdmin("admin_one");
    send(admin, DICING);

    const rows = auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor: `user:${admin.userId}`,
      entity_type: "slot_timetable_schedules",
      entity_id: null,
    });
    expect(JSON.parse(rows[0].before_json)).toEqual({
      timetable: "chip_dicing",
      schedule: { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing },
    });
    expect(JSON.parse(rows[0].after_json)).toEqual({
      timetable: "chip_dicing",
      schedule: {
        ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
        anchorDate: "2026-11-19",
        everyWeeks: 1,
      },
    });
  });

  /**
   * WHY THE RUN IS ONLY IN THE PAYLOAD, which is the one awkward thing about
   * this row and is deliberate.
   *
   * A reader of the trail wants to filter by run and has to parse JSON to do
   * it. The column that would hold it is declared INTEGER and a run is named by
   * a word, so filling it would mean either a schema change for one row's
   * convenience or text in an integer column, which is what 0040's own `typeof`
   * clauses exist against. recordNoticeAudit decided the same for the same
   * column and a list named by a word.
   *
   * This reads the declared type rather than asserting the null alone, so a
   * later migration that makes the column text fails here and the next person
   * is sent to audit.ts to reconsider rather than finding a null nobody
   * explained.
   */
  it("leaves entity_id null because the column is an integer and a run is a word", () => {
    const admin = insertAdmin("admin_one");
    send(admin, DICING);

    const column = (
      fixture.db.pragma("table_info(audit_log)") as { name: string; type: string }[]
    ).find((row) => row.name === "entity_id");
    expect(column?.type).toBe("INTEGER");
    expect(auditRows()[0].entity_id).toBe(null);
    expect(JSON.parse(auditRows()[0].after_json).timetable).toBe("chip_dicing");
  });

  /** Read inside the write's transaction, so a second press cannot record the first press's state as its own. */
  it("records each press against what was stored just before it", () => {
    const admin = insertAdmin("admin_one");
    send(admin, DICING);
    send(admin, { ...DICING, everyWeeks: 4 });

    const rows = auditRows();
    expect(JSON.parse(rows[1].before_json).schedule.everyWeeks).toBe(1);
    expect(JSON.parse(rows[1].after_json).schedule.everyWeeks).toBe(4);
  });
});

/**
 * What the form renders over. It computes its two numbers in the browser from
 * these rows, how many occurrences an edit would strand and how many of those
 * are reserved, so the rows being the right ones is what makes them true.
 */
describe("the board the form is drawn from", () => {
  function bookInto(designer: ActiveCaller, timetable: string, placedForDate: string) {
    const slotId = (
      fixture.db
        .prepare(
          `SELECT id FROM slots WHERE placed_by_timetable = ? AND placed_for_date = ?`,
        )
        .get(timetable, placedForDate) as { id: number }
    ).id;
    const chipId = Number(
      fixture.db
        .prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, ?)")
        .run(designer.userId, `칩 ${placedForDate}`).lastInsertRowid,
    );
    const stepId = Number(
      fixture.db
        .prepare(
          `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
           VALUES (?, 1, 'dicing', '{}')`,
        )
        .run(chipId).lastInsertRowid,
    );
    fixture.db
      .prepare("INSERT INTO bookings (flow_step_id, slot_id, booked_by) VALUES (?, ?, ?)")
      .run(stepId, slotId, designer.userId);
  }

  it("carries each run with its stored schedule and the occurrences it has placed", () => {
    const admin = insertAdmin("admin_one");
    mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");

    const board = mod.readTimetableBoard(admin);
    expect(board.today).toBe(TODAY);
    expect(board.runs.map((run) => run.timetable.key)).toEqual([...SLOT_TIMETABLE_KEYS]);

    const dicing = board.runs.find((run) => run.timetable.key === "chip_dicing");
    expect(dicing?.timetable.anchorDate).toBe(DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing.anchorDate);
    expect(dicing?.placed.map((occurrence) => occurrence.placedForDate)).toEqual([
      "2026-11-20",
      "2026-12-04",
      "2026-12-18",
    ]);
    expect(dicing?.placed.every((occurrence) => occurrence.bookings === 0)).toBe(true);
  });

  it("counts the reservations on each occurrence, which is the number that matters", () => {
    const admin = insertAdmin("admin_one");
    const designer = insertPerson("designer_one", false);
    mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");
    bookInto(designer, "chip_dicing", "2026-12-04");
    bookInto(designer, "chip_dicing", "2026-12-04");

    const dicing = mod
      .readTimetableBoard(admin)
      .runs.find((run) => run.timetable.key === "chip_dicing");
    expect(dicing?.placed.map(({ placedForDate, bookings }) => ({ placedForDate, bookings }))).toEqual([
      { placedForDate: "2026-11-20", bookings: 0 },
      { placedForDate: "2026-12-04", bookings: 2 },
      { placedForDate: "2026-12-18", bookings: 0 },
    ]);
  });

  /**
   * THE VALUES EACH PLACED SLOT HOLDS, which is what makes the form's second
   * number possible. A dicing slot holds none of the four and an e-beam window
   * holds all four, so a schedule that names a figure its own slots do not is a
   * state staleOccurrences can see.
   *
   * The time is the lab's clock and not the stored UTC: 10:00 in Seoul is
   * `2026-11-24 01:00:00` in the column, and comparing that against a schedule's
   * `10:00` would report every window as disagreeing.
   */
  it("carries each placed slot's own id and the four values a reschedule cannot move", () => {
    const admin = insertAdmin("admin_one");
    mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");
    const board = mod.readTimetableBoard(admin);

    const dicing = board.runs.find((run) => run.timetable.key === "chip_dicing");
    expect(dicing?.placed[0].values).toEqual({
      durationMinutes: null,
      beamCurrentNa: null,
      ebeamLoadingCount: null,
    });

    const ebeam = board.runs.find((run) => run.timetable.key === "ebeam_window");
    const stored = DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window;
    expect(ebeam?.placed[0].values).toEqual({
      durationMinutes: stored.durationMinutes,
      beamCurrentNa: stored.beamCurrentNa,
      ebeamLoadingCount: stored.ebeamLoadingCount,
    });

    const row = fixture.db
      .prepare(
        `SELECT id FROM slots WHERE placed_by_timetable = 'ebeam_window' AND placed_for_date = ?`,
      )
      .get(ebeam?.placed[0].placedForDate) as { id: number };
    expect(ebeam?.placed[0].slotId).toBe(row.id);
  });

  /**
   * THE DEFECT THE SECOND NUMBER CLOSES, end to end through the database. A
   * save that only moves the clock time writes the schedule row, the placer
   * then reports every date as already there, and the seven placed windows are
   * left holding the old figure. The form used to say nothing about it.
   */
  it("reports every placed slot as stale after a save that moved only the allowance", () => {
    const admin = insertAdmin("admin_one");
    mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");

    const stored = DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window;
    send(admin, {
      timetable: "ebeam_window",
      anchorDate: stored.anchorDate,
      everyWeeks: stored.everyWeeks,
      durationMinutes: 90,
      beamCurrentNa: stored.beamCurrentNa,
      ebeamLoadingCount: stored.ebeamLoadingCount,
    });
    const second = mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");
    expect(second.records.every((record) => record.outcome === "already")).toBe(true);

    const ebeam = mod
      .readTimetableBoard(admin)
      .runs.find((run) => run.timetable.key === "ebeam_window");
    const schedule = ebeam?.timetable as SlotTimetable;
    const placed = ebeam?.placed ?? [];
    const stale = staleOccurrences(placed, schedule);

    expect(strandedOccurrences(placed, schedule)).toEqual({ count: 0, withBookings: 0 });
    expect(stale.map((occurrence) => occurrence.placedForDate)).toEqual([
      "2026-11-24",
      "2026-12-08",
      "2026-12-22",
    ]);
    expect(stale[0].drift).toEqual([{ field: "durationMinutes", stored: 30, scheduled: 90 }]);
  });

  /**
   * A closed occurrence is one an operator has already decided about, so
   * counting it would report work nobody has to do. `슬롯 닫기` is the instrument
   * for exactly the state a reschedule leaves behind.
   */
  it("leaves out an occurrence somebody has already closed", () => {
    const admin = insertAdmin("admin_one");
    mod.placeTimetableSlots(fixture.db, TODAY, "2026-12-31");
    fixture.db
      .prepare(
        `UPDATE slots SET closed_at = datetime('now')
          WHERE placed_by_timetable = 'chip_dicing' AND placed_for_date = '2026-12-04'`,
      )
      .run();

    const dicing = mod
      .readTimetableBoard(admin)
      .runs.find((run) => run.timetable.key === "chip_dicing");
    expect(dicing?.placed.map((occurrence) => occurrence.placedForDate)).toEqual([
      "2026-11-20",
      "2026-12-18",
    ]);
  });

  /** A day that has happened cannot be stranded by anything. */
  it("leaves out an occurrence whose day has gone", () => {
    const admin = insertAdmin("admin_one");
    mod.placeTimetableSlots(fixture.db, "2026-10-01", "2026-12-31");

    const dicing = mod
      .readTimetableBoard(admin)
      .runs.find((run) => run.timetable.key === "chip_dicing");
    expect(
      dicing?.placed.every((occurrence) => occurrence.placedForDate >= TODAY),
      JSON.stringify(dicing?.placed),
    ).toBe(true);
  });

  /** A slot a person opened carries no timetable, so it belongs to no run and is in nobody's count. */
  it("leaves out a slot a person opened by hand", () => {
    const admin = insertAdmin("admin_one");
    fixture.db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, on_date) VALUES (?, 'dicing', '2026-12-04')`,
      )
      .run(admin.userId);

    const board = mod.readTimetableBoard(admin);
    expect(board.runs.every((run) => run.placed.length === 0)).toBe(true);
  });

  /**
   * What the card lists as open and ahead, which is a different cut from
   * `placed`: the day the slot is on now, because somebody has to go to it, and
   * not the day the run named it by. A placing run carries it too, because it is
   * what the question in front of a stop is drawn from.
   */
  it("lists a run's open slots by the day each one is on, and only the reserved ones after a stop", () => {
    const admin = insertAdmin("admin_one");
    const designer = insertPerson("designer_one", false);
    mod.placeTimetableSlots(fixture.db, "2026-11-20", "2026-12-18");
    bookInto(designer, "chip_dicing", "2026-12-04");
    bookInto(designer, "chip_dicing", "2026-12-04");
    const idOf = (date: string) =>
      (
        fixture.db
          .prepare("SELECT id FROM slots WHERE placed_by_timetable = 'chip_dicing' AND placed_for_date = ?")
          .get(date) as { id: number }
      ).id;
    // One was closed, and one was named for a day now past and moved ahead.
    fixture.db.prepare("UPDATE slots SET closed_at = '2026-11-20 03:00:00' WHERE id = ?").run(idOf("2026-12-18"));
    fixture.db
      .prepare("UPDATE slots SET placed_for_date = '2026-11-06', on_date = '2026-12-07' WHERE id = ?")
      .run(idOf("2026-11-20"));
    const run = () =>
      mod.readTimetableBoard(admin).runs.find((entry) => entry.timetable.key === "chip_dicing");
    const reserved = { slotId: idOf("2026-12-04"), onDate: "2026-12-04", bookings: 2 };

    expect(run()?.halted).toBe(false);
    expect(run()?.open).toEqual([reserved, { slotId: idOf("2026-11-06"), onDate: "2026-12-07", bookings: 0 }]);

    mod.setTimetablePlacement(admin, { timetable: "chip_dicing", placing: false });
    expect(run()?.halted).toBe(true);
    expect(run()?.open).toEqual([reserved]);
  });
});

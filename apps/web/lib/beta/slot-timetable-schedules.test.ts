import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  readHaltedTimetables,
  readTimetableSchedules,
  resolveTimetables,
  writeTimetablePlacement,
  writeTimetableSchedule,
} from "./slot-timetable-schedules";
import {
  DEFAULT_SLOT_TIMETABLE_SCHEDULES,
  SLOT_TIMETABLE_KEYS,
  SLOT_TIMETABLE_SHAPES,
  occurrencesBetween,
} from "./slot-timetables";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * Reading when the lab's standing runs go out, against a real migrated
 * database, because what is under test is a stored row becoming a schedule and
 * a stored row is what 0040's CHECKs decide the shape of.
 */

let fixture: MigratedDb;

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the schedules a migrated database holds", () => {
  it("reads back the schedule each run was seeded with", () => {
    expect(readTimetableSchedules(fixture.db)).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES });
  });

  it("joins each stored schedule to what its run is", () => {
    const timetables = resolveTimetables(fixture.db);
    for (const key of SLOT_TIMETABLE_KEYS) {
      expect(timetables[key], key).toEqual({
        ...SLOT_TIMETABLE_SHAPES[key],
        ...DEFAULT_SLOT_TIMETABLE_SCHEDULES[key],
      });
    }
  });

  it("reads an edited run as edited and leaves the other three alone", () => {
    fixture.db
      .prepare(
        `UPDATE slot_timetable_schedules
            SET anchor_date = '2026-11-19', every_weeks = 1
          WHERE timetable_key = 'chip_dicing'`,
      )
      .run();

    const schedules = readTimetableSchedules(fixture.db);
    expect(schedules.chip_dicing).toEqual({
      ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
      anchorDate: "2026-11-19",
      everyWeeks: 1,
    });
    expect(schedules.cvd_oxide_lp).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.cvd_oxide_lp });
    expect(schedules.cvd_oxide_pe).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.cvd_oxide_pe });
    expect(schedules.ebeam_window).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window });
  });

  /**
   * The weekday is the anchor's, so this is the assertion that the owner's
   * `요일` edit reaches the dates. The read is what makes it so, not the
   * arithmetic, which slot-timetables.test.ts already pins.
   */
  it("moves the dates a run goes out on when the lab moves its anchor", () => {
    expect(
      occurrencesBetween(resolveTimetables(fixture.db).chip_dicing, "2026-11-20", "2026-12-18"),
    ).toEqual(["2026-11-20", "2026-12-04", "2026-12-18"]);

    fixture.db
      .prepare("UPDATE slot_timetable_schedules SET anchor_date = '2026-11-19' WHERE timetable_key = 'chip_dicing'")
      .run();

    expect(
      occurrencesBetween(resolveTimetables(fixture.db).chip_dicing, "2026-11-19", "2026-12-18"),
    ).toEqual(["2026-11-19", "2026-12-03", "2026-12-17"]);
  });
});

describe("a database that cannot answer", () => {
  /**
   * The one state the fallback is for. A copy taken before 0040 has no such
   * table, and `npm run slots:place -- --db <path>` points at whichever file
   * somebody names.
   */
  it("falls back to the code's own schedules when the table is not there yet", async () => {
    const partial = await createDbAtVersion(39);
    try {
      expect(readTimetableSchedules(partial.db)).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES });
    } finally {
      partial.close();
    }
  });

  /**
   * AND THE STATES IT IS NOT FOR, WHICH IS THE HALF WORTH A TEST. The read used
   * to be a try/catch, so every way a SELECT can fail reached the same
   * fallback: a busy database, a locked file, an I/O error, a column a later
   * migration renames. The placer would then lay the lab's old dates, report
   * success, and say nothing. A renamed column is the one of those a test can
   * reach, and it has to be loud.
   */
  it("throws rather than falling back when the table is there and unreadable", () => {
    fixture.db.exec("ALTER TABLE slot_timetable_schedules RENAME COLUMN every_weeks TO cadence_weeks");
    expect(() => readTimetableSchedules(fixture.db)).toThrow(/every_weeks/);
  });

  it("falls back for the one run whose row somebody removed, and no other", () => {
    fixture.db.prepare("DELETE FROM slot_timetable_schedules WHERE timetable_key = 'ebeam_window'").run();
    fixture.db
      .prepare("UPDATE slot_timetable_schedules SET every_weeks = 1 WHERE timetable_key = 'chip_dicing'")
      .run();

    const schedules = readTimetableSchedules(fixture.db);
    expect(schedules.ebeam_window).toEqual({ ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window });
    expect(schedules.chip_dicing.everyWeeks).toBe(1);
  });

  /**
   * 0040's CHECKs refuse every value this parse refuses, so a row that fails it
   * has been written past them. `PRAGMA ignore_check_constraints` is how a test
   * reaches that state at all, and it is the state the parse exists for: a
   * cadence of two and a half weeks would put the run on dates that come out of
   * seventeen-and-a-half-day arithmetic.
   */
  it("falls back for a row written past the constraints rather than using it", () => {
    fixture.db.pragma("ignore_check_constraints = ON");
    fixture.db
      .prepare("UPDATE slot_timetable_schedules SET every_weeks = 2.5 WHERE timetable_key = 'chip_dicing'")
      .run();
    fixture.db.pragma("ignore_check_constraints = OFF");

    expect(readTimetableSchedules(fixture.db).chip_dicing).toEqual({
      ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
    });
  });
});

describe("which runs are stopped", () => {
  it("is none of them until somebody stops one, and then only that one", () => {
    expect([...readHaltedTimetables(fixture.db)]).toEqual([]);
    writeTimetablePlacement(fixture.db, "ebeam_window", false);
    expect([...readHaltedTimetables(fixture.db)]).toEqual(["ebeam_window"]);
    writeTimetablePlacement(fixture.db, "ebeam_window", true);
    expect([...readHaltedTimetables(fixture.db)]).toEqual([]);
  });

  /** Asked and not caught, for the reason the schedule read gives: a busy file is not a run that places. */
  it("is none of them on a database without the column, or without the table", async () => {
    for (const version of [39, 76]) {
      const partial = await createDbAtVersion(version);
      try {
        expect([...readHaltedTimetables(partial.db)], String(version)).toEqual([]);
        expect(Object.keys(readTimetableSchedules(partial.db)), String(version)).toHaveLength(
          SLOT_TIMETABLE_KEYS.length,
        );
      } finally {
        partial.close();
      }
    }
  });

  it("counts a run with no row as placing, and can still stop it", () => {
    fixture.db.prepare("DELETE FROM slot_timetable_schedules WHERE timetable_key = 'chip_dicing'").run();
    expect(readHaltedTimetables(fixture.db).has("chip_dicing")).toBe(false);

    writeTimetablePlacement(fixture.db, "chip_dicing", false);
    expect(readHaltedTimetables(fixture.db).has("chip_dicing")).toBe(true);
    expect(readTimetableSchedules(fixture.db).chip_dicing).toEqual({
      ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
    });
  });

  it("keeps the switch and the schedule out of each other's writes", () => {
    const moved = { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window, anchorDate: "2026-11-25", everyWeeks: 3 };
    writeTimetableSchedule(fixture.db, "ebeam_window", moved);
    writeTimetablePlacement(fixture.db, "ebeam_window", false);
    expect(readTimetableSchedules(fixture.db).ebeam_window).toEqual(moved);

    writeTimetableSchedule(fixture.db, "ebeam_window", { ...moved, everyWeeks: 1 });
    expect(readHaltedTimetables(fixture.db).has("ebeam_window")).toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BEAM_CURRENTS_NA, STEP_TYPE_RULES, slotSchedule } from "./slot-step-types";
import {
  DEFAULT_SLOT_TIMETABLE_SCHEDULES,
  SLOT_TIMETABLE_KEYS,
  SLOT_TIMETABLE_SHAPES,
  type SlotTimetableKey,
} from "./slot-timetables";
import { createDbAtVersion, createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * 0040's four rows against the record they were copied from, and its CHECKs
 * against the rules slot-timetables.ts states in TypeScript.
 *
 * THE SEEDED VALUES ARE THE REASON THIS FILE EXISTS. A migration is a .sql file
 * run by `db.exec`, so there is no way for it to read
 * DEFAULT_SLOT_TIMETABLE_SCHEDULES and the figures had to be written out a
 * second time. That is exactly 0025's situation with its key-to-step-type CHECK
 * and it gets 0025's answer: the two statements are checked against each other
 * by a test rather than trusted to stay the same. Without it, applying the
 * migration could silently move a run the owner never asked to move.
 *
 * Against a real migrated database rather than a hand-built table, because the
 * CHECK constraints are the behavior under test and a hand-written CREATE TABLE
 * would be testing a copy of them.
 */

let fixture: MigratedDb;

interface ScheduleRow {
  timetable_key: string;
  anchor_date: string;
  every_weeks: number;
  duration_minutes: number | null;
  beam_current_na: number | null;
  ebeam_loading_count: number | null;
}

function rows(): ScheduleRow[] {
  return fixture.db
    .prepare("SELECT * FROM slot_timetable_schedules ORDER BY timetable_key")
    .all() as ScheduleRow[];
}

function set(key: string, column: string, value: unknown) {
  fixture.db
    .prepare(`UPDATE slot_timetable_schedules SET ${column} = ? WHERE timetable_key = ?`)
    .run(value, key);
}

const WINDOW_KEYS = SLOT_TIMETABLE_KEYS.filter(
  (key) => slotSchedule(SLOT_TIMETABLE_SHAPES[key].stepType) === "rationed",
);
const DATE_KEYS = SLOT_TIMETABLE_KEYS.filter(
  (key) => slotSchedule(SLOT_TIMETABLE_SHAPES[key].stepType) === "unrationed",
);

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the schedules the migration seeds", () => {
  it("holds exactly one row per standing run", () => {
    expect(rows().map((row) => row.timetable_key)).toEqual([...SLOT_TIMETABLE_KEYS].sort());
  });

  /**
   * THE DRIFT CHECK. Every figure in 0040's INSERT read back and compared to the
   * record it was copied from, field by field, so a typo in the SQL is a red
   * test rather than a run that goes out on a day nobody chose.
   */
  it("seeds every run with the schedule the code defaults to", () => {
    for (const row of rows()) {
      const key = row.timetable_key as SlotTimetableKey;
      const expected = DEFAULT_SLOT_TIMETABLE_SCHEDULES[key];
      expect(
        {
          anchorDate: row.anchor_date,
          everyWeeks: row.every_weeks,
          durationMinutes: row.duration_minutes,
          beamCurrentNa: row.beam_current_na,
          ebeamLoadingCount: row.ebeam_loading_count,
        },
        key,
      ).toEqual({ ...expected });
    }
  });

  /**
   * The owner's lab was running on these rows before this table existed, so the
   * migration has to land on a database with slots already placed and leave
   * them alone. createMigratedDb above runs every file against an empty
   * database and would pass a file that mangled a row.
   */
  it("arrives on a database that already has placed slots without touching them", async () => {
    const partial = await createDbAtVersion(39);
    try {
      partial.db
        .prepare(
          `INSERT INTO slots (step_type, on_date, placed_by_timetable, placed_for_date)
           VALUES ('cvd', '2026-11-20', 'cvd_oxide_lp', '2026-11-20')`,
        )
        .run();
      await partial.applyRest();

      expect(
        partial.db.prepare("SELECT count(*) n FROM slot_timetable_schedules").get(),
      ).toEqual({ n: SLOT_TIMETABLE_KEYS.length });
      expect(
        partial.db
          .prepare("SELECT on_date, closed_at FROM slots WHERE placed_by_timetable = 'cvd_oxide_lp'")
          .get(),
      ).toEqual({ on_date: "2026-11-20", closed_at: null });
    } finally {
      partial.close();
    }
  });
});

describe("what the column accepts as a run", () => {
  it("accepts every key the registry names and no fifth", () => {
    for (const key of SLOT_TIMETABLE_KEYS) {
      expect(rows().some((row) => row.timetable_key === key), key).toBe(true);
    }
    expect(() =>
      fixture.db
        .prepare(
          `INSERT INTO slot_timetable_schedules (timetable_key, anchor_date, every_weeks)
           VALUES ('cvd_oxide_hp', '2026-11-20', 2)`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/);
  });
});

describe("what the columns accept as a cadence and a weekday", () => {
  it("takes any real lab date as the anchor, which is how the weekday moves", () => {
    // 2026-11-19 is the Thursday before the oxide anchor's Friday.
    expect(() => set("chip_dicing", "anchor_date", "2026-11-19")).not.toThrow();
    expect(rows().find((row) => row.timetable_key === "chip_dicing")?.anchor_date).toBe("2026-11-19");
  });

  it("refuses a date the calendar does not have, and one that is not a date", () => {
    expect(() => set("chip_dicing", "anchor_date", "2026-02-31")).toThrow(/CHECK constraint failed/);
    expect(() => set("chip_dicing", "anchor_date", "2026-2-3")).toThrow(/CHECK constraint failed/);
    expect(() => set("chip_dicing", "anchor_date", "금요일")).toThrow(/CHECK constraint failed/);
  });

  it("takes a weekly and a four-weekly cadence", () => {
    for (const weeks of [1, 2, 4, 52]) {
      expect(() => set("chip_dicing", "every_weeks", weeks), String(weeks)).not.toThrow();
    }
  });

  it("refuses a cadence that is not a positive number of weeks", () => {
    for (const weeks of [0, -1]) {
      expect(() => set("chip_dicing", "every_weeks", weeks), String(weeks)).toThrow(
        /CHECK constraint failed/,
      );
    }
  });

  /**
   * THE CLAUSE THAT LOOKS REDUNDANT AND IS NOT. Measured on this SQLite,
   * 3.49.2: an INTEGER column stores what its affinity cannot convert, and
   * SQLite orders text above every number, so `every_weeks > 0` alone accepts
   * both `'abc'` and `2.5`. 2.5 is the one that does damage: the cadence is
   * multiplied by seven and added to the anchor, so the run's dates would come
   * out of seventeen-and-a-half-day arithmetic. `%` coerces as well, which is
   * why duration_minutes needs the same clause.
   */
  it("refuses a cadence or an allowance that is not a whole number at all", () => {
    for (const weeks of ["abc", "2.5", 2.5]) {
      expect(() => set("chip_dicing", "every_weeks", weeks), String(weeks)).toThrow(
        /CHECK constraint failed/,
      );
    }
    for (const minutes of ["abc", 30.5]) {
      expect(() => set("ebeam_window", "duration_minutes", minutes), String(minutes)).toThrow(
        /CHECK constraint failed/,
      );
    }
    expect(() => set("ebeam_window", "ebeam_loading_count", "abc")).toThrow(/CHECK constraint failed/);
  });
});

/**
 * WHAT A RATIONED RUN MAY SAY ABOUT ITS DAY, which until unit 148 was two
 * questions and is now one.
 *
 * `time_of_day` was the other, and the cases about it were the longest in this
 * file: a start had to be on the half hour because 0025's own
 * `strftime('%M:%S', starts_at)` CHECK reached it, and bounded at 23:30 because
 * SQLite reads `24:00` as a time and round-trips it while lab-time.ts refuses
 * it. `뭐하러 시간을 넣었어. 그냥 날짜만 하자` removed the column, so the rule it
 * had to agree with is gone from the slots table as well, and there is nothing
 * left for those cases to be about. What survives is the allowance, on the same
 * grid and against the same column one step along.
 */
describe("what a rationed run may say about its 가용시간", () => {
  it("takes an allowance that is a positive multiple of thirty minutes and no other", () => {
    for (const minutes of [30, 60, 120]) {
      expect(() => set("ebeam_window", "duration_minutes", minutes), String(minutes)).not.toThrow();
    }
    for (const minutes of [0, -30, 45, 1]) {
      expect(() => set("ebeam_window", "duration_minutes", minutes), String(minutes)).toThrow(
        /CHECK constraint failed/,
      );
    }
  });
});

describe("what the step type decides about a run's columns", () => {
  it("makes every rationed run name an allowance and a current", () => {
    for (const key of WINDOW_KEYS) {
      expect(() => set(key, "duration_minutes", null), key).toThrow(/CHECK constraint failed/);
      expect(() => set(key, "beam_current_na", null), key).toThrow(/CHECK constraint failed/);
    }
  });

  it("keeps an unrationed run free of every field its slots cannot carry", () => {
    for (const key of DATE_KEYS) {
      expect(() => set(key, "duration_minutes", 30), key).toThrow(/CHECK constraint failed/);
      expect(() => set(key, "beam_current_na", 20), key).toThrow(/CHECK constraint failed/);
      expect(() => set(key, "ebeam_loading_count", 1), key).toThrow(/CHECK constraint failed/);
    }
  });

  it("takes every current the machine runs at and refuses a seventh", () => {
    for (const current of BEAM_CURRENTS_NA) {
      expect(() => set("ebeam_window", "beam_current_na", current), String(current)).not.toThrow();
    }
    for (const current of [0, 15, 25, -1]) {
      expect(() => set("ebeam_window", "beam_current_na", current), String(current)).toThrow(
        /CHECK constraint failed/,
      );
    }
  });

  /**
   * `settable` and not `required`, which STEP_TYPE_RULES says and 0025 says
   * about the slots column this feeds. A schedule that declines to name a
   * loading count places a window with nobody's answer, which is a real state.
   */
  it("lets a window run decline to name a loading count but not an impossible one", () => {
    expect(STEP_TYPE_RULES.ebeam_litho.loadingCount).toBe("settable");
    expect(() => set("ebeam_window", "ebeam_loading_count", null)).not.toThrow();
    expect(() => set("ebeam_window", "ebeam_loading_count", 3)).not.toThrow();
    expect(() => set("ebeam_window", "ebeam_loading_count", 0)).toThrow(/CHECK constraint failed/);
  });
});

/** 0077: whether the placer lays a run at all, beside the schedule it keeps while it does not. */
describe("the placement switch", () => {
  const switches = (db: MigratedDb["db"]) =>
    db
      .prepare("SELECT timetable_key AS key, placement_enabled AS placing FROM slot_timetable_schedules")
      .all() as { key: string; placing: number }[];

  it("starts every run as placing, and takes nothing but the two states", () => {
    expect(switches(fixture.db).map((row) => row.placing)).toEqual(SLOT_TIMETABLE_KEYS.map(() => 1));
    for (const value of [0, 1]) {
      expect(() => set("ebeam_window", "placement_enabled", value), String(value)).not.toThrow();
    }
    for (const value of [2, -1, 0.5, "중단"]) {
      expect(() => set("ebeam_window", "placement_enabled", value), String(value)).toThrow(
        /CHECK constraint failed/,
      );
    }
    expect(() => set("ebeam_window", "placement_enabled", null)).toThrow(/NOT NULL constraint failed/);
  });

  it("arrives on a table somebody has edited and leaves every schedule as it was", async () => {
    const partial = await createDbAtVersion(76);
    try {
      partial.db
        .prepare(
          `UPDATE slot_timetable_schedules
              SET anchor_date = '2026-11-25', every_weeks = 3, duration_minutes = 90, ebeam_loading_count = NULL
            WHERE timetable_key = 'ebeam_window'`,
        )
        .run();
      const read = () =>
        partial.db
          .prepare(
            `SELECT timetable_key, anchor_date, every_weeks, duration_minutes, beam_current_na, ebeam_loading_count
               FROM slot_timetable_schedules ORDER BY timetable_key`,
          )
          .all();
      const before = read();
      await partial.applyRest(77);

      expect(read()).toEqual(before);
      expect(switches(partial.db).map((row) => row.placing)).toEqual(SLOT_TIMETABLE_KEYS.map(() => 1));
    } finally {
      partial.close();
    }
  });
});

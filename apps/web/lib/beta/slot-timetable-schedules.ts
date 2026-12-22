import type Database from "better-sqlite3";
import { z } from "zod";
import {
  anchorDateField,
  beamCurrentField,
  durationMinutesField,
  everyWeeksField,
  loadingCountField,
} from "./slot-timetable-fields";
import {
  DEFAULT_SLOT_TIMETABLE_SCHEDULES,
  SLOT_TIMETABLE_KEYS,
  resolvedTimetable,
  type SlotTimetable,
  type SlotTimetableKey,
  type SlotTimetableSchedule,
} from "./slot-timetables";

/**
 * The only module that issues SQL against slot_timetable_schedules, which is
 * when each of the lab's standing runs goes out.
 *
 * `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.`
 *
 * IT TAKES A CONNECTION AND NEVER REACHES FOR ONE, and takes no caller, which
 * is equipment-owners.ts's shape and is here for the sharper of that file's two
 * reasons. slot-placement.ts reads these rows, and scripts/place-slots.ts is a
 * CLI with no request: a module on that path importing session.ts would pull
 * next/headers into `npm run typecheck:scripts` and, worse, evaluate it in a
 * plain Node process at run time. So the capability check and the audit row live
 * one layer up, in slot-timetable-commands.ts, exactly as naming a 담당자 is
 * split between equipment-owners.ts and admin-commands.ts.
 *
 * THE FIELD RULES ARE NOT HERE AND THE COMMAND SHAPE IS NOT EITHER. 0040's
 * CHECKs, the field schemas and slot-timetables.ts's own invariants are three
 * statements of one set of rules, so the schemas are stated once in
 * slot-timetable-fields.ts and every party composes them rather than restating
 * them. They left this file so that the form could reach them without a browser
 * bundle reaching the module that holds these statements; that file says so in
 * its own words.
 */

/**
 * One stored row as the schedule it means.
 *
 * PARSED AND NOT CAST, which is this surface's rule for every stored value and
 * matters more here than usual. These five fields decide which days the lab's
 * equipment is offered on, and 0043's CHECKs are strict enough that a row
 * failing this parse has been edited past them by hand. Reaching for a number
 * where a row holds text would put a run on a date arithmetic invented.
 */
const storedScheduleSchema = z
  .object({
    anchor_date: anchorDateField,
    every_weeks: everyWeeksField,
    duration_minutes: durationMinutesField.nullable(),
    beam_current_na: beamCurrentField.nullable(),
    ebeam_loading_count: loadingCountField.nullable(),
  })
  .transform(
    (row): SlotTimetableSchedule => ({
      anchorDate: row.anchor_date,
      everyWeeks: row.every_weeks,
      durationMinutes: row.duration_minutes,
      beamCurrentNa: row.beam_current_na,
      ebeamLoadingCount: row.ebeam_loading_count,
    }),
  );

const SELECT_SCHEDULES = `
  SELECT timetable_key, anchor_date, every_weeks, duration_minutes,
         beam_current_na, ebeam_loading_count
    FROM slot_timetable_schedules`;

/**
 * Whether this database has the table at all.
 *
 * ASKED, AND NOT DISCOVERED BY CATCHING A FAILED SELECT. The state worth
 * handling is a database below 0040, because `npm run slots:place -- --db
 * <path>` takes whichever file somebody names and a copy taken earlier has no
 * such table. That is a question SQLite will answer directly, so there is no
 * reason to learn it from an exception.
 *
 * A try/catch around the read was the first shape of this and is wrong for one
 * reason that matters: `SELECT` throws for several states that are not this one.
 * A busy WAL database, a locked file, an I/O error and a column a later
 * migration renames all raise, and every one of them would have been swallowed
 * into the compiled-in defaults. The placer would then lay the lab's old
 * Tuesdays, report success, and say nothing. That is exactly the failure this
 * unit exists to prevent, arriving through the code meant to make it safe.
 */
function hasScheduleTable(db: Database.Database): boolean {
  return (
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'slot_timetable_schedules'")
      .get() !== undefined
  );
}

/** Every stored row by key, or nothing when this database is below 0040. Any other failure throws. */
function storedRows(db: Database.Database): Map<string, unknown> {
  if (!hasScheduleTable(db)) return new Map();
  const rows = db.prepare(SELECT_SCHEDULES).all() as { timetable_key: string }[];
  return new Map(rows.map((row) => [row.timetable_key, row]));
}

/**
 * When each standing run goes out, as the lab has it stored.
 *
 * FALLS BACK PER RUN AND NEVER FOR THE WHOLE TABLE. A key with no row, or with
 * a row this parse refuses, takes DEFAULT_SLOT_TIMETABLE_SCHEDULES; the other
 * three keep what the lab stored. Resetting all four because one was missing
 * would move three runs nobody touched.
 *
 * A MISSING ROW IS THE RUN ON ITS ORIGINAL SCHEDULE, which is the one answer
 * that keeps the record complete. 0040 seeds every key and nothing on this
 * surface deletes one, so the fallback is unreachable through the app; it is
 * here so that a run always has a schedule, and therefore so that every reader
 * below can take a total record rather than handling an absence of its own.
 */
export function readTimetableSchedules(
  db: Database.Database,
): Readonly<Record<SlotTimetableKey, SlotTimetableSchedule>> {
  const rows = storedRows(db);
  return Object.fromEntries(
    SLOT_TIMETABLE_KEYS.map((key) => {
      const parsed = storedScheduleSchema.safeParse(rows.get(key));
      return [key, parsed.success ? parsed.data : DEFAULT_SLOT_TIMETABLE_SCHEDULES[key]];
    }),
  ) as Readonly<Record<SlotTimetableKey, SlotTimetableSchedule>>;
}

/**
 * The lab's four standing runs, each with what it is and when it goes out.
 *
 * THE ONE FUNCTION ANYTHING THAT PLACES OR PREVIEWS SLOTS SHOULD CALL. Reading
 * a cadence off DEFAULT_SLOT_TIMETABLES instead compiles and gives the figure
 * the build was made with, so this is the only honest answer to "when does the
 * oxide run go out".
 */
export function resolveTimetables(
  db: Database.Database,
): Readonly<Record<SlotTimetableKey, SlotTimetable>> {
  const schedules = readTimetableSchedules(db);
  return Object.fromEntries(
    SLOT_TIMETABLE_KEYS.map((key) => [key, resolvedTimetable(key, schedules[key])]),
  ) as Readonly<Record<SlotTimetableKey, SlotTimetable>>;
}

/**
 * Stores one run's whole schedule, and converges whether or not the row is
 * there.
 *
 * AN UPSERT AND NOT AN UPDATE, which is the one decision in this statement. An
 * UPDATE against a key whose row somebody removed changes nothing and reports
 * success, so the form would say saved and the next read would hand back the
 * default. The insert arm writes the row the read was already pretending to
 * see, so the two halves of this module agree about a missing row rather than
 * disagreeing silently.
 *
 * EVERY FIELD RESTATED, because the form states every field. A patch shape
 * would let a save change the cadence without restating the start, and the pair
 * would then have to be reasoned about against what is already in the row
 * rather than against what the operator is looking at. slots.ts's editSlot
 * makes the same call in the same words.
 *
 * It writes no occurrence. Changing a schedule changes what slot-placement.ts
 * offers from its next run onward and moves nothing already on the calendar;
 * slot-timetable-commands.ts argues that where the decision belongs.
 */
export function writeTimetableSchedule(
  db: Database.Database,
  key: SlotTimetableKey,
  schedule: SlotTimetableSchedule,
): void {
  db.prepare(
    `INSERT INTO slot_timetable_schedules
         (timetable_key, anchor_date, every_weeks, duration_minutes,
          beam_current_na, ebeam_loading_count)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (timetable_key) DO UPDATE
        SET anchor_date         = excluded.anchor_date,
            every_weeks         = excluded.every_weeks,
            duration_minutes    = excluded.duration_minutes,
            beam_current_na     = excluded.beam_current_na,
            ebeam_loading_count = excluded.ebeam_loading_count`,
  ).run(
    key,
    schedule.anchorDate,
    schedule.everyWeeks,
    schedule.durationMinutes,
    schedule.beamCurrentNa,
    schedule.ebeamLoadingCount,
  );
}

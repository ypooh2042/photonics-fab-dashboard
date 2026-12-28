import type Database from "better-sqlite3";
import { defaultInChargeFor, listEquipmentOwners } from "./equipment-owners";
import type { UserId } from "./ids";
import { addDaysToLabDate } from "./lab-time";
import { readHaltedTimetables, resolveTimetables } from "./slot-timetable-schedules";
import {
  PLACEMENT_HORIZON_WEEKS,
  SLOT_TIMETABLE_KEYS,
  occurrencesBetween,
  timetableScheduleOn,
  type SlotTimetableKey,
} from "./slot-timetables";

/**
 * LAYS DOWN THE 공정 슬롯 THE LAB'S STANDING RUNS CALL FOR, AND IS SAFE TO RUN
 * AGAIN.
 *
 * `LP Oxide run과 PE Oxide run은 별도 슬롯 열기 없이도 매주 금요일마다 번갈아
 * 배치해주면 됨.`
 *
 * THE ONE MODULE BESIDE slots.ts THAT ISSUES SQL AGAINST slots, and that file's
 * header names it. The exception is bought with a constraint rather than taken:
 * this issues exactly one statement, every value in it comes from the registry
 * in slot-timetables.ts and the rows in slot_timetable_schedules rather than
 * from a caller, and the statement writes no column an operator's form writes
 * except through those two. Nothing here takes a draft, so nothing here can
 * bypass a draft's rules.
 *
 * SINCE UNIT 150 IT READS WHEN THE RUNS GO OUT RATHER THAN BEING COMPILED WITH
 * IT. `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` The dates come out of
 * resolveTimetables, so a run the lab has moved to Thursday places Thursdays
 * from the next run of this command onward. What it deliberately does not do is
 * touch a slot it has already placed: slot-timetable-commands.ts argues that,
 * and the short version is that a placed slot can carry a reservation and a
 * form must not move a day somebody was promised.
 *
 * ITS OWN MODULE BECAUSE A COMMAND HAS NO REQUEST. slots.ts imports session.ts,
 * which imports next/headers, and scripts/place-slots.ts is a CLI with neither.
 * Reaching the generator through slots.ts dragged Next's request types into
 * `npm run typecheck:scripts`, which is a DOM-free Node config, and the honest
 * fix is that placing tomorrow's slots is not an act of any caller's.
 */

/**
 * One occurrence of one standing run, and what happened to it.
 *
 * `already` is the ordinary outcome and not a failure. A run offers every
 * occurrence in its horizon every time, so the second time through, all but the
 * newest are already there.
 */
export interface PlacementRecord {
  readonly timetable: SlotTimetableKey;
  /** The lab-local date the timetable is speaking about, which becomes the row's identity. */
  readonly onDate: string;
  readonly outcome: "placed" | "already";
  /** Who the roster named for this machine, or nobody. Null on an `already`, which changed nothing. */
  readonly inChargeUserId: UserId | null;
}

export interface PlacementRun {
  readonly from: string;
  readonly through: string;
  /** Every occurrence offered, by timetable and then by date. Count the outcomes rather than reading a second field. */
  readonly records: readonly PlacementRecord[];
  /**
   * The runs the lab has stopped, which were offered nothing and so are in no
   * record above. Named, because a run missing from the records without a word
   * reads as a run with no date in the horizon.
   */
  readonly halted: readonly SlotTimetableKey[];
}

/** The last date a run started on `from` reaches. One figure, shared by the command and its tests. */
export function placementHorizon(from: string): string {
  return addDaysToLabDate(from, PLACEMENT_HORIZON_WEEKS * 7);
}

/**
 * IT READS NO SLOT TO DECIDE WHAT TO WRITE, which is the whole of the
 * idempotence. Every occurrence in the horizon is offered to the database and
 * 0025's unique index on (placed_by_timetable, placed_for_date) keeps the ones
 * that are new.
 *
 * Deliberately not a `WHERE NOT EXISTS`. That would be a second statement of the
 * identity, able to disagree with the index; it would race another run between
 * the read and the write; and it would have to remember to count closed slots
 * too. The index cannot forget any of the three.
 *
 * WHICH IS ALSO WHY A CLOSED SLOT NEVER COMES BACK. A close stamps closed_at and
 * keeps the row, so a closed placed slot still holds its occurrence and the
 * insert for it is refused like any other duplicate. `부득이한 사유로 슬롯을 닫아야
 * 하는 경우도 있으므로` survives every future run without this function knowing
 * that closing exists at all.
 *
 * AND WHY A HAND-OPENED SLOT IS INVISIBLE TO IT. `타 공정 관리자가 특별히 슬롯을
 * 열어줄 수도 있으므로, CVD 슬롯은 다른 관리자들도 계속 열 수 있도록 함.` A slot a
 * person opened carries no timetable, which 0025's opener pairing makes a schema
 * fact, so it is in none of these occurrences and is counted by nothing here. A
 * Friday that already has three hand-opened CVD slots on it still gets its
 * placed one.
 *
 * ON CONFLICT AND NOT `INSERT OR IGNORE`. Measured on this SQLite, 3.49.2: OR
 * IGNORE swallows a CHECK failure as well as a uniqueness one, so a registry row
 * naming a beam current the column refuses would place nothing and report
 * nothing wrong. Targeting the index leaves every other refusal to throw.
 *
 * A STOPPED RUN IS SKIPPED WHOLE, HERE, because this is the one statement the
 * button and the shell command share. What it laid before the stop stays, open or
 * closed, and starting it again offers the same dates its schedule always named.
 *
 * ONE TRANSACTION, so a crash halfway places nothing and the next run places
 * everything. Partial placement would also be correct, since every row is
 * independently identified, and all-or-nothing is still better because the
 * command's own report is then a true statement about the database.
 */
export function placeTimetableSlots(
  db: Database.Database,
  from: string,
  through: string,
): PlacementRun {
  /**
   * The roster, read once for the whole run.
   *
   * `자동으로 담당자는 Oxide 증착 담당자를 지정하면 됨.` defaultInChargeFor is the
   * same function the operator's form calls, which is what its own comment in
   * equipment-owners.ts asks of this unit: a placed slot names exactly the
   * person the form would have filled in. A machine the lab has named nobody for
   * places a slot with nobody named, which the card says out loud, and a machine
   * two people are named for places nobody too, because nobody has chosen
   * between them. Nothing here falls back to whoever ran the command.
   *
   * ONE NAME IS ENOUGH EVEN ON A MACHINE SEVERAL PEOPLE MAY BE NAMED FOR, which
   * is unit 203's correction and is what the e-beam window turns on. Being
   * allowed several is a rule about what the admin may write; what decides this
   * column is how many names are written. With one e-beam 담당자 on the roster
   * every window this places names them, so the per-row read proof that lets a
   * designer's requested 공정 flow be read off the slot holds from the moment the
   * slot exists rather than waiting for somebody to fill the box in by hand.
   */
  const owners = listEquipmentOwners(db);

  /**
   * When each run goes out, read once for the whole command.
   *
   * Outside the transaction below, like the roster above it, because the runs
   * are the input to this command rather than something it writes. A schedule
   * edited while this is halfway through places the rest of the horizon on the
   * old one and the next run of the command converges, which is the same
   * property every other part of this file rests on.
   */
  const timetables = resolveTimetables(db);

  const insert = db.prepare(
    `INSERT INTO slots (step_type, duration_minutes, on_date, beam_current_na,
                        ebeam_loading_count, requirement_set, in_charge_user_id,
                        placed_by_timetable, placed_for_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (placed_by_timetable, placed_for_date) WHERE placed_by_timetable IS NOT NULL
     DO NOTHING`,
  );

  const lay = db.transaction((): PlacementRun => {
    // INSIDE THE LOCK, unlike the schedules above. A schedule read a moment early
    // converges on the next run; a stop pressed a moment after an early read
    // would have its slots laid anyway, and nothing takes a laid slot back.
    const halted = readHaltedTimetables(db);
    const records: PlacementRecord[] = [];
    for (const key of SLOT_TIMETABLE_KEYS) {
      if (halted.has(key)) continue;
      const timetable = timetables[key];
      const inChargeUserId = defaultInChargeFor(owners, timetable.stepType);
      for (const onDate of occurrencesBetween(timetable, from, through)) {
        const schedule = timetableScheduleOn(timetable, onDate);
        const changes = insert.run(
          timetable.stepType,
          schedule.kind === "rationed" ? schedule.durationMinutes : null,
          schedule.onDate,
          timetable.beamCurrentNa,
          timetable.ebeamLoadingCount,
          timetable.requirementSet,
          inChargeUserId,
          timetable.key,
          onDate,
        ).changes;

        records.push({
          timetable: timetable.key,
          onDate,
          outcome: changes === 0 ? "already" : "placed",
          inChargeUserId: changes === 0 ? null : inChargeUserId,
        });
      }
    }
    return { from, through, records, halted: [...halted] };
  });
  return lay.immediate();
}

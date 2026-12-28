import { z } from "zod";
import { getDb } from "@/lib/db";
import { recordTimetableAudit, recordTimetablePlacementAudit } from "./audit";
import { slotContentsFor } from "./bookings";
import { labToday } from "./lab-time";
import { asAdminCaller, type ActiveCaller } from "./session";
import { placeTimetableSlots, placementHorizon } from "./slot-placement";
import { closeUnreservedSlotsOfRun, listOpenSlots, listPlacedOccurrences } from "./slots";
import {
  anchorDateField,
  beamCurrentField,
  durationMinutesField,
  everyWeeksField,
  loadingCountField,
} from "./slot-timetable-fields";
import {
  readHaltedTimetables,
  readTimetableSchedules,
  resolveTimetables,
  writeTimetablePlacement,
  writeTimetableSchedule,
} from "./slot-timetable-schedules";
import { slotSchedule } from "./slot-step-types";
import {
  SLOT_TIMETABLE_KEYS,
  SLOT_TIMETABLE_SHAPES,
  type PlacedOccurrence,
  type SlotTimetable,
  type SlotTimetableKey,
  type SlotTimetableSchedule,
} from "./slot-timetables";

/**
 * WHAT THE SITE ADMIN MAY CHANGE ABOUT THE LAB'S STANDING RUNS: when each goes
 * out, whether it is placed at all, and placing them now.
 *
 * `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.`
 *
 * The layer that has a caller, which slot-timetable-schedules.ts deliberately
 * does not: that file is on scripts/place-slots.ts's import path and may not
 * reach session.ts. So the capability check, the audit row and the request
 * shape are here, exactly as naming a 담당자 is split between
 * equipment-owners.ts and admin-commands.ts.
 *
 * THE OFFICE AND NOT THE GRANT, on all three commands. The owner, 2026-12-28: 그
 * 정기 run 일정 고치기는 사이트 관리자 전용 권한으로 넣어주고. It was the grant until
 * then, on the argument that a timetable is openSlot one level up. The two stay
 * independent: an admin without the grant does all of this and still opens no
 * slot by hand, and a grant holder opens slots by hand and does none of this.
 *
 * NOTHING HERE MOVES A SLOT, AND THAT IS THE DECISION THIS UNIT TURNS ON.
 * Editing a schedule changes which dates slot-placement.ts offers from its next
 * run onward. Every row already on the calendar stays where it is. Stopping a run
 * is the one press here that touches a row, and it closes only what nobody has
 * reserved: `setTimetablePlacement` below.
 *
 * A placed slot can carry a reservation, so a schedule edit that dragged its
 * placed slots with it would move a day somebody was promised, on one form
 * press, with no sentence saying so. The lab already has two instruments for a
 * slot it no longer wants to run, `슬롯 닫기` and the deferral. Both are an
 * operator deciding about one occurrence, which is the right grain for this. So
 * a slot the new schedule no longer calls for becomes an orphan: a real row on
 * a day the lab has stopped running, which the placer will never offer again
 * because the schedule does not name that date.
 * The form says how many of those an edit creates and how many carry a
 * reservation, so nobody finds out later.
 */

/**
 * THE KEYS PARTITIONED BY WHETHER THEIR DAYS RATION MINUTES, derived rather than
 * written out, so the registry is the only statement of which run is which.
 *
 * The cast is z.enum's tuple requirement and not a claim about the contents;
 * admin-commands.ts does the same to ACCOUNT_STATUSES. slot-timetable-commands
 * .test.ts asserts the partition against the registry, so a fifth run lands in
 * exactly one arm or fails a test.
 */
type KeyTuple = [SlotTimetableKey, ...SlotTimetableKey[]];

const UNRATIONED_RUN_KEYS = SLOT_TIMETABLE_KEYS.filter(
  (key) => slotSchedule(SLOT_TIMETABLE_SHAPES[key].stepType) === "unrationed",
) as unknown as KeyTuple;

const RATIONED_RUN_KEYS = SLOT_TIMETABLE_KEYS.filter(
  (key) => slotSchedule(SLOT_TIMETABLE_SHAPES[key].stepType) === "rationed",
) as unknown as KeyTuple;

/**
 * One run rescheduled, in the shape its own process admits.
 *
 * A DISCRIMINATED UNION ON THE RUN, which is what makes the cross-field rules
 * unnecessary rather than enforced. slots.ts needs assertDraftConsistent
 * because one draft shape has to serve three step types; here the run names the
 * process, so a dicing run's arm has no 가용시간 to post and the e-beam's arm
 * cannot leave one out. 0043's paired CHECK refuses the same two states again
 * for the route that never parses.
 *
 * ONE FIELD FEWER SINCE UNIT 148. The e-beam arm carried a `timeOfDay`, and
 * `뭐하러 시간을 넣었어. 그냥 날짜만 하자` took it out of the schedule, the slot
 * and this request together.
 *
 * `주기·요일` AND WHAT A DAY GIVES IS ALL OF IT. No arm carries the step type,
 * the label or the requirement set: slot-timetables.ts says why each of those
 * stays in code, and the short version is that 0025's CHECK enumerates the four
 * runs and cannot be written if they are data.
 */
export const timetableCommandSchema = z.discriminatedUnion("timetable", [
  z.object({
    timetable: z.enum(UNRATIONED_RUN_KEYS),
    anchorDate: anchorDateField,
    everyWeeks: everyWeeksField,
  }),
  z.object({
    timetable: z.enum(RATIONED_RUN_KEYS),
    anchorDate: anchorDateField,
    everyWeeks: everyWeeksField,
    durationMinutes: durationMinutesField,
    beamCurrentNa: beamCurrentField,
    /**
     * Required but allowed to be null, where the three above are required
     * outright. STEP_TYPE_RULES calls the loading count `settable` and not
     * `required`, so an operator declining to name one is an answer; leaving the
     * field out of the post is not, because that would clear a figure they never
     * touched. slots.ts's loadingCountField spells it the same way for the same
     * reason.
     */
    ebeamLoadingCount: loadingCountField.nullable(),
  }),
]);

export type TimetableCommand = z.infer<typeof timetableCommandSchema>;

/**
 * The command's stated fields as the schedule they are, named one by one so no
 * command field rides along.
 *
 * It narrows on `durationMinutes` where it used to narrow on `timeOfDay`, which
 * is the field that left. Either works as the discriminant because 0043 pairs
 * all three of the rationed arm's fields to the key, and the allowance is the
 * one that now decides whether the arm has any of them.
 */
function scheduleOf(command: TimetableCommand): SlotTimetableSchedule {
  const common = { anchorDate: command.anchorDate, everyWeeks: command.everyWeeks };
  return "durationMinutes" in command
    ? {
        ...common,
        durationMinutes: command.durationMinutes,
        beamCurrentNa: command.beamCurrentNa,
        ebeamLoadingCount: command.ebeamLoadingCount,
      }
    : { ...common, durationMinutes: null, beamCurrentNa: null, ebeamLoadingCount: null };
}

/**
 * Stores one run's schedule and answers with the run as it now stands.
 *
 * The audit row and the write are one transaction, so the trail cannot record a
 * change that rolled back, and `before` is read inside it so a second press
 * cannot record the first press's state as its own.
 *
 * It answers with the whole resolved run rather than with `{ ok: true }`,
 * because the form's next render is of what the lab is running and reading it
 * back from the write is one fewer thing that can disagree.
 */
export function runTimetableCommand(caller: ActiveCaller, command: TimetableCommand): SlotTimetable {
  const admin = asAdminCaller(caller);
  const db = getDb();
  const schedule = scheduleOf(command);

  const apply = db.transaction(() => {
    const before = readTimetableSchedules(db)[command.timetable];
    writeTimetableSchedule(db, command.timetable, schedule);
    recordTimetableAudit(db, { kind: "user", userId: admin.userId }, {
      timetable: command.timetable,
      before,
      after: schedule,
    });
  });
  apply.immediate();

  return resolveTimetables(db)[command.timetable];
}

/**
 * One run stopped or started.
 *
 * THE STATE WANTED AND NOT A TOGGLE, so a second press, or a press on a page left
 * open since somebody else's, lands on what its button said rather than on the
 * opposite.
 *
 * ITS OWN COMMAND AND NOT A FIELD OF THE SCHEDULE'S. Folded together, stopping a
 * run would save whatever its boxes half hold, and saving a schedule from an old
 * page would start a run somebody had stopped.
 */
export const timetablePlacementSchema = z.object({
  timetable: z.enum(SLOT_TIMETABLE_KEYS),
  placing: z.boolean(),
});

export type TimetablePlacement = z.infer<typeof timetablePlacementSchema>;

/** The run as it now stands, and how many slots this press closed. */
export interface TimetablePlacementResult extends TimetablePlacement {
  readonly closed: number;
}

/**
 * Sets whether one run is placed, and on a stop closes the slots it still offers
 * that nobody has reserved. The owner, 2026-12-28, asked whether a stop should:
 * `그래 함께 닫는 방향으로 가자.`
 *
 * A RESERVED ONE STAYS OPEN, because somebody was promised that day. What becomes
 * of it is decided slot by slot, and one whose reservation is later withdrawn is
 * not closed behind anybody's back: only the press that stops a run closes.
 *
 * A RESTART OPENS NOTHING. A closed slot holds the named day it was laid for, so
 * the run comes back from the first one nothing was ever laid for, with the next
 * placement. A slot somebody had moved closes on the day it was moved to, and that
 * day is held by nothing.
 *
 * The trail records a change and not a press, so the state already standing
 * writes nothing and closes nothing. `before`, the reservations and the close are
 * all inside the write's own transaction: two presses at once are one row, and a
 * reservation either lands first and keeps its slot or finds it closed.
 */
export function setTimetablePlacement(
  caller: ActiveCaller,
  { timetable, placing }: TimetablePlacement,
): TimetablePlacementResult {
  const admin = asAdminCaller(caller);
  const db = getDb();

  const apply = db.transaction((): number => {
    const before = !readHaltedTimetables(db).has(timetable);
    if (before === placing) return 0;
    writeTimetablePlacement(db, timetable, placing);
    const closedSlotIds = placing ? [] : closeUnreservedSlotsOfRun(db, admin, timetable);
    recordTimetablePlacementAudit(db, { kind: "user", userId: admin.userId }, {
      timetable,
      before,
      after: placing,
      closedSlotIds,
    });
    return closedSlotIds.length;
  });

  return { timetable, placing, closed: apply.immediate() };
}

/**
 * The stopped runs, for a reader who has to open those slots by hand or who
 * stopped them. A grant holder cannot see the page that stops one, so the month
 * is where they find out. A designer is told nothing: what they can book is the
 * slots on the month, however those got there.
 */
export function haltedRunsFor(caller: ActiveCaller): readonly SlotTimetableKey[] {
  if (!caller.isSlotOperator && caller.office !== "admin") return [];
  return [...readHaltedTimetables(getDb())];
}

/** What one press of 지금 배치하기 did, as the numbers and names the CLI already prints. */
export interface PlacementSummary {
  readonly from: string;
  readonly through: string;
  readonly placed: number;
  /** Occurrences that were already on the calendar. The ordinary outcome, and not a failure; slot-placement.ts says why. */
  readonly already: number;
  /** The runs it skipped because the lab has stopped them. */
  readonly halted: readonly SlotTimetableKey[];
}

/**
 * LAYS DOWN THE SLOTS THE STANDING RUNS CALL FOR, FROM THE PAGE THAT EDITS THEM.
 *
 * MEASURED: NOTHING ELSE RUNS THE PLACER. It is in no crontab in
 * deploy/cron/fab-dashboard-crontab.txt, in no systemd timer, and in no route.
 * `npm run slots:place` is a command a person types into a shell. So an
 * admin who moved a run and then looked at the month saw nothing change, and
 * had no way from this surface to find out why.
 *
 * A BUTTON IS NOT THE THING scripts/place-slots.ts ARGUES AGAINST, and the
 * distinction is worth writing down because that file's header spends a
 * paragraph on it. What it rejects is a timer, which runs dry silently, and
 * generating on a page read, which would make every designer's GET of
 * /slots a write and would run the statement on every view to discover
 * there was nothing to do. This is neither: it is a POST somebody presses, on
 * the page where they have just changed a schedule, which fails in front of
 * them and reports what it did. The command's cost that file names, that
 * somebody has to run it, is exactly what is being kept.
 *
 * IT CALLS THE SAME STATEMENT THE CLI CALLS. placeTimetableSlots in
 * slot-placement.ts is the statement; the CLI is a shell around it and this is
 * the other caller. Two paths that laid slots by two statements would be two
 * sets of rules about what a placed slot is, and slot-placement.test.ts holds
 * the pair to one.
 *
 * NO AUDIT ROW, which is the one asymmetry with the save above it. A reschedule
 * is a decision about what the lab will run and 0040 keeps no history of it, so
 * the trail is the only record. A placement is the standing runs going out as
 * already decided, every value in it comes from the registry and the schedule
 * rows, and each placed slot carries `placed_by_timetable` and its date, which
 * is the record. The CLI writes no row either, and a trail that recorded one of
 * the two callers would say the calendar was filled by hand whenever a person
 * pressed this.
 *
 * SAFE TO PRESS TWICE, which is the placer's own property rather than a claim
 * made here: every occurrence in the horizon is offered to the database and
 * 0025's unique index keeps the new ones, so a second press reports every date
 * as already there and writes nothing.
 */
export function runPlacementNow(caller: ActiveCaller): PlacementSummary {
  // The office, checked the way runTimetableCommand checks it. Nothing below
  // needs to know who they are: the placer names each slot's 담당자 off the
  // roster and never whoever ran it, which equipment-owners.ts argues for and
  // the CLI depends on.
  asAdminCaller(caller);

  const from = labToday();
  const run = placeTimetableSlots(getDb(), from, placementHorizon(from));
  const placed = run.records.filter((record) => record.outcome === "placed").length;
  return {
    from: run.from,
    through: run.through,
    placed,
    already: run.records.length - placed,
    halted: run.halted,
  };
}

/** One slot a run has open and ahead, on the day it is on now. */
export interface StandingSlot {
  readonly slotId: number;
  readonly onDate: string;
  readonly bookings: number;
}

/**
 * Everything the form needs about one run, which is what it is, when it goes out
 * and what it has already put on the calendar.
 *
 * The placements travel with the run rather than being fetched when the operator
 * presses something. The two numbers they decide, how many occurrences an edit
 * would strand and how many of those are reserved, have to be readable while
 * the operator is still typing. strandedOccurrences is pure, so the form
 * recomputes them from these rows on every keystroke with no round trip.
 */
export interface TimetableBoardRun {
  readonly timetable: SlotTimetable;
  /** Open, still-ahead occurrences of this run. listPlacedOccurrences argues both cuts. */
  readonly placed: readonly PlacedOccurrence[];
  /** Whether the lab has stopped placing this run. */
  readonly halted: boolean;
  /**
   * What the run has open and ahead, soonest first, whichever state it is in. On a
   * placing run it is what a stop would close or leave, which the card shows before
   * the press; on a stopped one it is what is left.
   *
   * NOT `placed` READ AGAIN. That is cut and named by the day the timetable spoke
   * of, which is right for comparing it with a schedule. Whoever deals with these
   * goes to the slot on the day it is on, and an operator may have moved it past
   * a day `placed` has already dropped. It is also the cut the stop closes by.
   */
  readonly open: readonly StandingSlot[];
}

export interface TimetableBoard {
  /** The lab's today, from the server, so the preview's first date is the same on both sides of the wire. */
  readonly today: string;
  readonly runs: readonly TimetableBoardRun[];
}

/**
 * The four standing runs as the page that edits them reads them.
 *
 * It takes an ActiveCaller and not an OperatorCaller, which is the one place
 * this file is deliberately looser than the write above it. Nothing here is
 * private: a placed slot is on the month every signed-in designer reads, and the
 * schedule is the lab's procedure. What the office gates is the save, and the
 * page is what declines to draw a form for somebody who cannot press it.
 */
export function readTimetableBoard(caller: ActiveCaller): TimetableBoard {
  const db = getDb();
  const timetables = resolveTimetables(db);
  const placed = listPlacedOccurrences(caller);
  const halted = readHaltedTimetables(db);

  const onOffer = listOpenSlots(caller).filter((slot) => slot.placedBy !== null);
  const contents = slotContentsFor(caller, onOffer);
  const openOf = (key: SlotTimetableKey): readonly StandingSlot[] =>
    onOffer
      .filter((slot) => slot.placedBy === key)
      .map((slot) => ({
        slotId: slot.id,
        onDate: slot.schedule.onDate,
        bookings: contents.get(slot.id)?.holdings.length ?? 0,
      }));

  return {
    today: labToday(),
    runs: SLOT_TIMETABLE_KEYS.map((key) => ({
      timetable: timetables[key],
      placed: placed[key],
      halted: halted.has(key),
      open: openOf(key),
    })),
  };
}

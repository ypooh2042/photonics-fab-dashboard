import type { DictKey } from "@/lib/i18n";
import { addDaysToLabDate, daysBetweenLabDates } from "./lab-time";
import type { RequirementSetName } from "./slot-requirements";
import type { SlotSchedule } from "./slot-schedule";
import { slotSchedule, type BeamCurrentNa, type SlotStepType } from "./slot-step-types";

/**
 * THE RUNS THE LAB MAKES WHETHER OR NOT ANYBODY OPENS A SLOT FOR THEM.
 *
 * `LP Oxide 500nm 증착과 PE Oxide 증착은 주마다 번갈아 run이 나감. 나가는 날은
 * 금요일. 따라서 LP Oxide run과 PE Oxide run은 별도 슬롯 열기 없이도 매주
 * 금요일마다 번갈아 배치해주면 됨.` `칩 다이싱도 격주로 run이 나감. 나가는 날은
 * 마찬가지로 금요일.` `이빔의 경우 격주로 30분은 반드시 열어주기로 합의함. 일자는
 * 화요일.`
 *
 * A TABLE AND NOT A GENERATOR WITH BRANCHES IN IT. Each row is one standing run:
 * what it is, which process it is, which day it first went out on and how often
 * it comes round. Everything else about placing slots is one loop over this
 * table, so adding a fifth run is a row rather than a code path, and the only
 * thing that can be wrong about a run is a value in its row.
 *
 * SPLIT IN TWO SINCE UNIT 150, WHICH IS THE ONE STRUCTURAL DECISION IN THIS FILE
 * WORTH READING FIRST. `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` A
 * cadence, a clock time and a weekday are the lab's to change and were literals
 * here, so changing one was a deploy. They now live in
 * slot_timetable_schedules, one row per run, and what stays in this file is
 * everything that is not a schedule: which runs exist, which process each one
 * is, what it is called and what it rations.
 *
 * So SlotTimetableShape is the half that cannot be edited and
 * SlotTimetableSchedule is the half that can, and a `SlotTimetable` is one
 * resolved against the other. Two types rather than one record with a comment
 * on six of its fields, because the render path reads only the first half: the
 * card that names a placed slot holds a `SlotTimetableShape`, so no screen can
 * print a cadence this build was compiled with rather than the one the lab is
 * running.
 *
 * THE WEEKLY ALTERNATION IS TWO BIWEEKLY ROWS OFFSET BY A WEEK, which is the
 * other design decision here worth arguing. The owner described one
 * alternating weekly run; writing it that way needs a parity branch somewhere
 * that decides which of two processes a given Friday gets, and that branch is
 * then the only thing in the system that behaves differently from every other
 * timetable. Two rows a week apart produce exactly the same Fridays -- LP on the
 * 20th, PE on the 27th, LP on the 4th -- out of the same arithmetic the dicing
 * and e-beam runs use, and each row can then be moved, retimed or dropped on its
 * own. `번갈아` is the shape of the output, not of the rule that has to make it.
 *
 * LP AND PE ARE TIMETABLES AND NOT STEP TYPES, which is where the distinction
 * the owner draws actually lives. Both place a `cvd` slot, because the lab names
 * one 담당자 for oxide deposition and 0024's sole-owner index is keyed on the
 * step type: two step types would be two rosters for one person's machine.
 * 0025_slot_timetables.sql carries the same mapping as a paired CHECK, and
 * slot-timetables.test.ts checks the two statements against each other.
 *
 * Pure, with no database import, for the reason slot-step-types.ts gives: the
 * card that names a placed slot is rendered from this and nothing here may drag
 * better-sqlite3 towards a bundle. That is why the stored schedules are read in
 * slot-timetable-schedules.ts and handed to the arithmetic below rather than
 * fetched from inside it.
 */

export const SLOT_TIMETABLE_KEYS = [
  "cvd_oxide_lp",
  "cvd_oxide_pe",
  "chip_dicing",
  "ebeam_window",
] as const;

export type SlotTimetableKey = (typeof SLOT_TIMETABLE_KEYS)[number];

/**
 * What a standing run is, as against when it goes out.
 *
 * NONE OF IT IS EDITABLE AND THAT IS WHAT THE TYPE IS FOR. 0025's CHECK
 * enumerates the four keys against the step type each places for, and that
 * statement is only writable while the set of runs is a decision in code; the
 * requirement set is pinned to the e-beam by the same file; and the two label
 * keys are dictionary entries rather than free text. A form that offered any of
 * these would be offering to write a row the database refuses.
 */
export interface SlotTimetableShape {
  readonly key: SlotTimetableKey;
  /** Which process this run is, and therefore which of slot-schedule.ts's two shapes its slots take. */
  readonly stepType: SlotStepType;
  /**
   * The conditions a layout has to meet to go into this run, or nothing for a
   * run that states none.
   *
   * NULL ON THREE OF THE FOUR BECAUSE THE SLOTS TABLE TIES A SET TO THE E-BEAM.
   * 0025's CHECK makes `requirement_set` non-null only on an `ebeam_litho` row,
   * so an oxide or dicing run naming one would be a registry row the database
   * refuses, and those two ration nothing by design.
   *
   * A NULL HERE IS A RUN THAT MEASURES NOTHING, which is a real state and not a
   * blank to be filled: slot-fit.ts excludes the align markers and the field
   * blocks from an exposure's area only when a set names them, so a window
   * carrying no set prices every layer the file draws as pattern.
   */
  readonly requirementSet: RequirementSetName | null;
  /** What a designer reads on the card, which is the one place LP and PE are told apart. */
  readonly labelKey: DictKey;
  /**
   * The same fact in the width a calendar cell has.
   *
   * SEPARATE FROM labelKey BECAUSE THE MONTH IS WHERE THIS WAS CAUGHT. The card
   * had the run's full name from the start and the month did not: it printed the
   * step type, so a Friday carrying the placed LP run, the placed dicing run and
   * a hand-opened CVD slot showed `CVD`, `다이싱`, `CVD`, and the one distinction
   * this whole file exists to carry was invisible on the surface a designer
   * reads first. A cell holds about a dozen characters, which `LP Oxide 500nm
   * 증착` is not.
   *
   * Two of the four point at their step type's own label, because the lab runs
   * one dicing timetable and one e-beam timetable and a second name for them
   * would be two names for one thing.
   */
  readonly markLabelKey: DictKey;
}

/**
 * When a standing run goes out, which is the half the lab changes.
 *
 * `주기·시간·요일` is what the owner asked for, and these five fields are the
 * cadence and the weekday plus the three defaults a placed slot carries. 0043's
 * table is one row of this per run and its CHECKs are each of the rules below
 * stated again in SQL; schema-slot-timetable-schedules.test.ts checks the two
 * against each other.
 *
 * `시간` NO LONGER MEANS AN HOUR HERE, and the field that held one is gone:
 * `그냥 날짜만 하자`. What a run still says about time is how many minutes of the
 * day it gives, which is 가용시간.
 */
export interface SlotTimetableSchedule {
  /**
   * The first date this run goes out on, as a lab calendar date.
   *
   * IT CARRIES THE WEEKDAY, which is why there is no separate weekday field:
   * the cadence counts whole weeks from here, so every occurrence falls on the
   * anchor's own weekday by construction and a second field could only ever
   * disagree with it. Moving the run from Friday to Thursday is editing this to
   * a Thursday.
   */
  readonly anchorDate: string;
  /** 1 for weekly, 2 for 격주. Whole weeks, so the weekday never moves. */
  readonly everyWeeks: number;
  /**
   * The 가용시간 in minutes a placed slot of this run carries. Null for a run
   * whose days ration nothing, which the step type decides.
   *
   * IT USED TO HAVE A COMPANION NAMING THE HOUR, and the owner removed it:
   * `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을 안하는데 뭐하러
   * 시간을 넣었어.` A run says which weekday it goes out on and how much of the
   * day it gives, and nothing about when in the day it starts.
   */
  readonly durationMinutes: number | null;
  readonly beamCurrentNa: BeamCurrentNa | null;
  /** The default `이빔 로딩 횟수` a placed window carries, which a 공정 관리자 can then change. */
  readonly ebeamLoadingCount: number | null;
}

/** One standing run, schedule and all, which is what the placer and the preview each need. */
export type SlotTimetable = SlotTimetableShape & SlotTimetableSchedule;

/**
 * The two fields that decide which days a run goes out on, and the whole of what
 * the arithmetic below reads.
 *
 * NARROWER THAN A SCHEDULE ON PURPOSE. A `SlotTimetable` satisfies it, so no
 * caller changed when it arrived, and it is what lets the operator's form answer
 * `what does this produce` out of two half-typed boxes rather than waiting for a
 * whole valid schedule. It also says out loud that a run's dates do not depend
 * on its clock time, its length or its current.
 */
export type SlotCadence = Pick<SlotTimetableSchedule, "anchorDate" | "everyWeeks">;

/**
 * Everything else a schedule says, which is what one occurrence of the run
 * *is* rather than which day it falls on. SlotCadence's complement, and the two
 * together are the whole of a schedule.
 *
 * NAMED BECAUSE THE SPLIT GOING UNSTATED IS A SHIPPED DEFECT AND NOT A STYLE
 * POINT. 0025 makes an occurrence's identity `(placed_by_timetable,
 * placed_for_date)`, so the two halves behave nothing alike on a save: moving
 * the cadence moves dates, and the placer lays rows on the new ones and leaves
 * the old ones standing. Moving these three moves no date at all, so every
 * occurrence inside the horizon already holds its row, the placer's insert for
 * it is refused as a duplicate, and the edit reaches the calendar nowhere. The
 * form asked only about the cadence and therefore answered `이미 열린 슬롯은 전부
 * 이 일정에 그대로 있습니다.` while placed slots held figures the stored schedule
 * had stopped naming. staleOccurrences below is that question asked about both
 * halves.
 *
 * THREE AND NOT FOUR SINCE UNIT 148, AND THE ONE THAT LEFT CHANGES AN ANSWER THE
 * FORM GIVES. `timeOfDay` was the fourth, and it was the field most likely to
 * drift: a placed slot keeps the hour it was placed with, so every edit to a
 * run's clock time left its whole horizon stale at once. With the hour out of
 * both the schedule and the slot, those occurrences are not stale any more
 * because there is nothing left for them to disagree about, and the form's count
 * drops accordingly. That is the figure going honest rather than going quiet:
 * a stale row was a slot somebody had to go and retype an hour on, and there is
 * no hour to retype.
 *
 * ALL THREE ARE NULL ON AN UNRATIONED RUN, which is what keeps the second half
 * from needing a branch about the step type: an oxide or dicing schedule names
 * none of them and its slots hold none of them, so the two sides agree by
 * construction and such a run can only ever strand a date.
 */
export type SlotRunValues = Pick<
  SlotTimetableSchedule,
  "durationMinutes" | "beamCurrentNa" | "ebeamLoadingCount"
>;

/**
 * The three, in the order a card reads them, since a type is erased before
 * anything can loop over it.
 *
 * The annotation refuses a field that is not one of them, and
 * slot-timetables.test.ts checks the other direction against a real schedule's
 * own keys, so a fourth field cannot be added to the type alone.
 */
export const SLOT_RUN_VALUE_FIELDS: readonly (keyof SlotRunValues)[] = [
  "durationMinutes",
  "beamCurrentNa",
  "ebeamLoadingCount",
];

/**
 * What each of the three is called where one is printed.
 *
 * THE SAME THREE NAMES THE FORM'S OWN BOXES WEAR, because a line reading
 * `가용시간 (분) 30 → 90` is a line about the box the operator has just typed in.
 * A second vocabulary would be two names for one thing, which
 * slot-timetables.test.ts already refuses about the run labels, and it is here
 * rather than in the card so the test can hold the record total.
 */
export const SLOT_RUN_VALUE_LABEL_KEYS: Readonly<Record<keyof SlotRunValues, DictKey>> = {
  durationMinutes: "betaTimetableFieldDuration",
  beamCurrentNa: "betaSlotsFieldBeamCurrent",
  ebeamLoadingCount: "betaSlotsFieldLoadingCount",
};

/**
 * How far ahead a run places slots.
 *
 * Twelve weeks is six oxide Fridays, six dicing Fridays and six e-beam
 * Tuesdays, and the figure is chosen against how the generator is triggered
 * rather than against anything about the lab. It is a command somebody runs, so
 * the horizon is how long the calendar survives nobody running it, and a quarter
 * is long enough that forgetting is visible before it is a problem.
 *
 * Shared by the command and its tests so neither can drift from the other.
 */
export const PLACEMENT_HORIZON_WEEKS = 12;

/** What each of the lab's standing runs is. Not editable; SlotTimetableShape says why. */
export const SLOT_TIMETABLE_SHAPES: Readonly<Record<SlotTimetableKey, SlotTimetableShape>> = {
  cvd_oxide_lp: {
    key: "cvd_oxide_lp",
    stepType: "cvd",
    requirementSet: null,
    labelKey: "betaSlotsTimetableCvdOxideLp",
    markLabelKey: "betaSlotsTimetableMarkOxideLp",
  },
  cvd_oxide_pe: {
    key: "cvd_oxide_pe",
    stepType: "cvd",
    requirementSet: null,
    labelKey: "betaSlotsTimetableCvdOxidePe",
    markLabelKey: "betaSlotsTimetableMarkOxidePe",
  },
  chip_dicing: {
    key: "chip_dicing",
    stepType: "dicing",
    requirementSet: null,
    labelKey: "betaSlotsTimetableChipDicing",
    markLabelKey: "betaSlotsStepDicing",
  },
  ebeam_window: {
    key: "ebeam_window",
    stepType: "ebeam_litho",
    // The conditions every e-beam window on this surface already states. It is
    // the only set slot-requirements.ts defines and the only one the step type
    // admits, and an operator opening this machine by hand names it; a standing
    // run that left it off would be the one e-beam window in the lab that
    // measures nothing.
    requirementSet: "kanc_ebeam_v1",
    labelKey: "betaSlotsStepEbeamLitho",
    markLabelKey: "betaSlotsStepEbeamLitho",
  },
};

/**
 * The schedule each run started life on, and what a database with no row for it
 * falls back to.
 *
 * ANCHORED ON REAL DATES THE OWNER NAMED, not on a weekday the code works
 * forward from. `이번 주 금요일은 LP로 해서 배치 시작` and `이번 주 금요일부터 칩
 * 다이싱 런이 진행된다고 하고 배치` both name 2026-11-20, which was the Friday
 * the owner said it on.
 *
 * THESE ARE A DEFAULT AND NOT THE SCHEDULE, since unit 150. 0040 seeds its four
 * rows from exactly these values, so the stored schedule equals this record on
 * the day the migration runs and diverges from it the first time somebody edits
 * a run. Anything that needs to know when a run actually goes out reads the
 * rows, through resolveTimetables in slot-timetable-schedules.ts; this record is
 * the seed, the fallback for a database that has lost a row, and what the tests
 * check the migration's literals against.
 */
export const DEFAULT_SLOT_TIMETABLE_SCHEDULES: Readonly<
  Record<SlotTimetableKey, SlotTimetableSchedule>
> = {
  cvd_oxide_lp: {
    anchorDate: "2026-11-20",
    everyWeeks: 2,
    durationMinutes: null,
    beamCurrentNa: null,
    ebeamLoadingCount: null,
  },
  // A week after the LP anchor, which is the whole of `주마다 번갈아`.
  cvd_oxide_pe: {
    anchorDate: "2026-11-27",
    everyWeeks: 2,
    durationMinutes: null,
    beamCurrentNa: null,
    ebeamLoadingCount: null,
  },
  chip_dicing: {
    anchorDate: "2026-11-20",
    everyWeeks: 2,
    durationMinutes: null,
    beamCurrentNa: null,
    ebeamLoadingCount: null,
  },
  /**
   * `격주로 30분은 반드시 열어주기로 합의함. 일자는 화요일. 기본 조건은 20nA.`
   *
   * THE ANCHOR IS THE ONLY FIGURE HERE THE OWNER DID NOT NAME, and it is now the
   * only one that was ever in question. He gave the weekday, the cadence, the
   * length and the current, and said to start the oxide and dicing runs on
   * 2026-11-20. 2026-11-24 is the first Tuesday on or after that date, so it is
   * the one Tuesday consistent with everything he did say.
   *
   * A TIME OF DAY USED TO BE HERE AND IT WAS NEVER A FACT. This entry carried
   * 10:00 with a comment admitting as much, because the instruction says nothing
   * about when in the day the half hour sits and a window needed a start. Unit
   * 148 took the field out: `뭐하러 시간을 넣었어. 그냥 날짜만 하자.` The invented
   * figure had been doing real damage by then, since it was what the open-slot
   * listing cut the day short against.
   *
   * 30 minutes is the shortest allowance the column admits at all, since
   * duration_minutes must be a positive multiple of thirty, so `30분은 반드시
   * 열어주기로` and the schema's floor are the same number by coincidence rather
   * than by design.
   */
  ebeam_window: {
    anchorDate: "2026-11-24",
    everyWeeks: 2,
    durationMinutes: 30,
    beamCurrentNa: 20,
    // One loading per placed day, which is what a 30 minute allowance at one
    // current is. The unit that counts chips against this figure decides what to
    // do with it; this is the default a 공정 관리자 starts from.
    ebeamLoadingCount: 1,
  },
};

/** One run's two halves as the one value every consumer of a whole timetable takes. */
export function resolvedTimetable(
  key: SlotTimetableKey,
  schedule: SlotTimetableSchedule,
): SlotTimetable {
  return { ...SLOT_TIMETABLE_SHAPES[key], ...schedule };
}

/** Every run on the schedule it was born with. The fallback, and the tests' subject. */
export const DEFAULT_SLOT_TIMETABLES: Readonly<Record<SlotTimetableKey, SlotTimetable>> =
  Object.fromEntries(
    SLOT_TIMETABLE_KEYS.map((key) => [key, resolvedTimetable(key, DEFAULT_SLOT_TIMETABLE_SCHEDULES[key])]),
  ) as Readonly<Record<SlotTimetableKey, SlotTimetable>>;

export const DEFAULT_SLOT_TIMETABLE_LIST: readonly SlotTimetable[] = SLOT_TIMETABLE_KEYS.map(
  (key) => DEFAULT_SLOT_TIMETABLES[key],
);

/**
 * The first date on or after `from` that this schedule goes out on, as a whole
 * number of strides from the anchor.
 *
 * COUNTED FROM THE ANCHOR RATHER THAN FROM `from`, which is what makes a run's
 * sequence a property of the run instead of a property of when somebody asked.
 * Stepping forward from `from` to the next matching weekday would put a 격주 run
 * on whichever of the two weeks the caller happened to start in, so two runs a
 * week apart would answer differently about the same Friday.
 *
 * Never negative, so a range opening before the anchor starts at the anchor
 * rather than inventing occurrences behind it.
 */
function firstStrideFrom(cadence: SlotCadence, from: string): number {
  const offset = daysBetweenLabDates(cadence.anchorDate, from);
  return Math.max(0, Math.ceil(offset / (7 * cadence.everyWeeks)));
}

function dateAtStride(cadence: SlotCadence, stride: number): string {
  return addDaysToLabDate(cadence.anchorDate, stride * 7 * cadence.everyWeeks);
}

/**
 * Every date this run goes out on between two lab calendar dates, both ends
 * included, in order.
 *
 * Empty when the window closes before the anchor opens, which is the honest
 * answer and not an error: a run that has not started yet goes out on no date
 * inside a range that ends before it.
 */
export function occurrencesBetween(
  cadence: SlotCadence,
  from: string,
  through: string,
): readonly string[] {
  const dates: string[] = [];
  for (let stride = firstStrideFrom(cadence, from); ; stride += 1) {
    const date = dateAtStride(cadence, stride);
    if (daysBetweenLabDates(date, through) < 0) return dates;
    dates.push(date);
  }
}

/**
 * The next `count` dates this run goes out on from `from`, however far ahead
 * that reaches.
 *
 * BOUNDED BY A COUNT AND NOT BY A HORIZON, which is the whole reason it is not
 * occurrencesBetween with a `through`. It answers the form's question, `what
 * does this cadence actually produce`, and a run the operator has just set to
 * every twelfth week produces nothing at all inside the placer's twelve weeks:
 * a preview that went empty exactly when the cadence got surprising would hide
 * the edit the operator most needs to read back.
 */
export function nextOccurrences(
  cadence: SlotCadence,
  from: string,
  count: number,
): readonly string[] {
  const first = firstStrideFrom(cadence, from);
  return Array.from({ length: Math.max(0, count) }, (_unused, index) =>
    dateAtStride(cadence, first + index),
  );
}

/**
 * One occurrence the lab has already committed to, as the only two facts
 * deciding whether a reschedule strands it.
 *
 * `bookings` is a count rather than the reservations themselves, because the
 * question the form asks is how many occurrences somebody is waiting on and not
 * who. Whose they are is on the slot's own card, which is where an operator goes
 * next.
 */
export interface PlacedOccurrence {
  /**
   * The slot's own row.
   *
   * It is here because the form's answer has to be actionable. The lab's
   * decision is that a save moves nothing already placed, so every row the form
   * reports is a row an operator then has to go and deal with by hand, and a
   * count alone sent them hunting through the month for a day it would not
   * name.
   */
  readonly slotId: number;
  /** The date the timetable was speaking about, which 0025 makes the occurrence's identity. */
  readonly placedForDate: string;
  readonly bookings: number;
  /** What the slot holds now, as the four fields a reschedule leaves exactly where they are. */
  readonly values: SlotRunValues;
}

/**
 * What a cadence leaves behind, as the two numbers an operator has to read
 * before they save. Half of a RescheduleImpact; SlotRunValues says what the
 * other half is and why one number could not carry both.
 */
export interface StrandedOccurrences {
  /** Occurrences on the calendar that this cadence does not call for. */
  readonly count: number;
  /** How many of those somebody has reserved into. The sharp number. */
  readonly withBookings: number;
}

/**
 * THE OCCURRENCES A CADENCE WOULD STRAND, which is the question a 공정 관리자
 * cannot answer by looking at the form.
 *
 * Changing a run's schedule changes which dates the placer offers next and
 * moves nothing already on the calendar, which
 * slot-timetable-commands.ts argues. The consequence is that a slot on a day the
 * new cadence does not name becomes a real row the lab has stopped running, and
 * the placer will never offer that date again, so it sits there until somebody
 * closes or defers it. An operator who cannot see that number before they save
 * does not know what they are about to leave behind.
 *
 * MEMBERSHIP AND NOT A DATE COMPARISON. A stranded occurrence is not an earlier
 * one or a later one: taking a 격주 run weekly strands nothing, and moving its
 * anchor by a day strands all of them. The only honest test is whether the new
 * cadence names that exact date.
 *
 * THE RANGE IS THE PLACEMENTS' OWN SPAN, so the caller states no horizon. A
 * `YYYY-MM-DD` sorts chronologically, so the first and last placements bound
 * every date being asked about, and a cadence whose anchor is past the last of
 * them names none of them and strands them all.
 *
 * It is the caller's job to hand over only the occurrences that are still open
 * and still ahead. A closed one is an operator who has already dealt with it and
 * a past one is a day that has happened, and counting either would report work
 * nobody has to do.
 */
export function strandedOccurrences(
  placed: readonly PlacedOccurrence[],
  cadence: SlotCadence,
): StrandedOccurrences {
  const offered = offeredWithin(placed, cadence);
  const stranded = placed.filter((occurrence) => !offered.has(occurrence.placedForDate));

  return {
    count: stranded.length,
    withBookings: stranded.filter((occurrence) => occurrence.bookings > 0).length,
  };
}

/** The dates a cadence names inside the placements' own span, which is what both halves of an impact are decided by. */
function offeredWithin(
  placed: readonly PlacedOccurrence[],
  cadence: SlotCadence,
): ReadonlySet<string> {
  if (placed.length === 0) return new Set();
  const dates = placed.map((occurrence) => occurrence.placedForDate).sort();
  return new Set(occurrencesBetween(cadence, dates[0], dates[dates.length - 1]));
}

/**
 * One field of one placed occurrence that the schedule being typed would not
 * place, with both figures so the line can say which way it moved.
 *
 * A UNION OVER THE FIELDS AND NOT ONE RECORD WITH A LOOSE VALUE. A beam current
 * is formatted as `20 nA` and a length as `90 분`, so the card has to know which
 * field it is holding; distributing the shape over the fields is what lets it
 * narrow on `field` and reach the right formatter without a cast at the render
 * site.
 */
export type RunValueDrift = {
  readonly [F in keyof SlotRunValues]: {
    readonly field: F;
    readonly stored: SlotRunValues[F];
    readonly scheduled: SlotRunValues[F];
  };
}[keyof SlotRunValues];

/**
 * A placed occurrence the new schedule still calls for, holding at least one
 * value it would not place.
 *
 * A LIST WHERE THE ORPHAN HALF IS A COUNT, and the asymmetry is the lab's
 * decision rather than an oversight. An orphan is a whole occurrence nobody is
 * coming to run, and what to do about it is one of two instruments, `슬롯 닫기`
 * or the deferral. This is a row that is still going to run, on the right day,
 * holding a figure somebody has to retype, so the operator needs the day, the
 * figure and the way to that slot.
 *
 * THE DRIFT IS WHICH FIELDS AND NOT A BOOLEAN, because the operator's next act
 * depends on it. `30 → 90` is an allowance to retype on one slot; a current that
 * moved is a different act on the machine.
 */
export interface StaleOccurrence {
  readonly slotId: number;
  readonly placedForDate: string;
  readonly bookings: number;
  /** Every field that differs, in SLOT_RUN_VALUE_FIELDS's order. Never empty. */
  readonly drift: readonly RunValueDrift[];
}

/**
 * THE PLACED OCCURRENCES THIS SCHEDULE WOULD LEAVE HOLDING THE OLD FIGURES,
 * which is the second of the two things a save leaves behind.
 *
 * ITS OWN FUNCTION BESIDE strandedOccurrences AND NOT ONE ANSWER CARRYING BOTH.
 * The two questions are answerable from different boxes: a date is stranded by
 * the cadence alone, which is two boxes, and a value is stale by the whole
 * schedule, which is six. Folding them into one answer would blank the orphan
 * count every time an operator was halfway through typing a start time, and that
 * count is the one that was right all along.
 *
 * AN OCCURRENCE IS IN AT MOST ONE OF THEM. The date question is asked first, and
 * this one is asked only of the dates that survived it: a day the new cadence
 * does not name is not going to run at all, so what its slot holds is not the
 * operator's problem with it.
 *
 * THE ADVICE DIFFERS AND THAT IS WHY THE TWO CANNOT BE ADDED UP. Closing an
 * orphan is correct. Closing one of these is not: 0025's index keeps the row, so
 * a close spends that occurrence's date for good and no later placement run will
 * offer it again. The fix for one of these is to edit that slot, which is what
 * the slot id is carried for.
 *
 * Pure, so the form recomputes it on every keystroke with no round trip, and the
 * caller still hands over only the occurrences that are open and still ahead.
 */
export function staleOccurrences(
  placed: readonly PlacedOccurrence[],
  schedule: SlotTimetableSchedule,
): readonly StaleOccurrence[] {
  const offered = offeredWithin(placed, schedule);
  const stale: StaleOccurrence[] = [];

  for (const occurrence of placed) {
    if (!offered.has(occurrence.placedForDate)) continue;
    const drift = driftBetween(occurrence.values, schedule);
    if (drift.length === 0) continue;
    stale.push({
      slotId: occurrence.slotId,
      placedForDate: occurrence.placedForDate,
      bookings: occurrence.bookings,
      drift,
    });
  }

  return stale;
}

/**
 * Which of the four a placed slot and a schedule disagree about.
 *
 * The cast is the loop's cost and not a claim about the values: `field` is a
 * union inside the loop, so the object literal widens to every pairing of a
 * field with every field's value type, and there is no way to tell the compiler
 * that the two indexings use the same `field` it just read. The alternative is
 * four near-identical hand-written comparisons, which is the same cast spent
 * four times in prose.
 */
function driftBetween(stored: SlotRunValues, scheduled: SlotRunValues): readonly RunValueDrift[] {
  const drift: RunValueDrift[] = [];
  for (const field of SLOT_RUN_VALUE_FIELDS) {
    if (stored[field] === scheduled[field]) continue;
    drift.push({ field, stored: stored[field], scheduled: scheduled[field] } as RunValueDrift);
  }
  return drift;
}

/**
 * One occurrence of this run as the slot's own schedule.
 *
 * The step type decides which member, through the registry, exactly as the
 * operator's form does. The occurrence date passes straight through on both
 * members, which is the whole of this function now: it used to turn a run's
 * lab-local time of day into a stored UTC instant, and that conversion was the
 * only reason this path touched lab-time.ts at all.
 *
 * It throws rather than returning null for a timetable whose fields do not match
 * its step type, because that is a stored schedule disagreeing with its own key
 * rather than input being bad. 0043's CHECK is what stops one being written and
 * the schedule schema is what stops one being posted, so reaching this is the
 * row having been edited by hand.
 */
export function timetableScheduleOn(timetable: SlotTimetable, onDate: string): SlotSchedule {
  if (slotSchedule(timetable.stepType) === "unrationed") {
    return { kind: "unrationed", onDate };
  }
  if (timetable.durationMinutes === null) {
    throw new Error(`${timetable.key} rations minutes but names no available time`);
  }
  return { kind: "rationed", onDate, durationMinutes: timetable.durationMinutes };
}

/**
 * What the timetable a stored key names is, or nothing for a key this build has
 * never heard of.
 *
 * It answers about the half that is not editable, which is the half both callers
 * want: slots.ts and flows.ts each ask only whether a `placed_by_timetable` is a
 * run this build knows, and a stored slot's own columns already hold when that
 * slot is. Handing them a schedule would hand them the schedule of the run
 * *today*, which is not the one the slot was placed on.
 */
export function timetableShapeFor(key: string): SlotTimetableShape | null {
  return (SLOT_TIMETABLE_KEYS as readonly string[]).includes(key)
    ? SLOT_TIMETABLE_SHAPES[key as SlotTimetableKey]
    : null;
}

/**
 * Whether this machine's slots can be more than one thing, which is a property
 * of the lab rather than of whatever happens to be open.
 *
 * `CVD 슬롯 예약 시에 PE oxide/LP oxide 슬롯 여부를 확인할 수가 없음.` The lab
 * runs two oxide furnaces and one saw and one column, so a `cvd` slot needs its
 * run named and a `dicing` or an `ebeam_litho` slot does not: naming the one
 * machine there would put a word on every row that separates none of them,
 * which unique-names.ts states the cost of.
 *
 * THE QUESTION IS ASKED OF THE REGISTRY AND NOT OF A LIST, which is the whole
 * reason this exists. slot-pick-naming.ts asked it of the slots a picker had
 * been handed, so the answer flipped with whatever the operator had open:
 * verification closed the PE windows through the real route and the nine LP
 * rows left behind went back to `[날짜] · [담당자]`, byte-identical to the rows
 * the owner complained about. Closing a run is ordinary, which closeSlot's own
 * docblock says, and so is one run being booked out while the other is not.
 * Asked here, the answer is the same on every list a `cvd` picker can ever show.
 *
 * It also settles a distinction that does not exist. `chip_dicing.labelKey` is
 * 칩 다이싱 and a hand-opened dicing slot carries the step type's own
 * 다이싱, two different keys for one machine, so a list-level count made every
 * dicing row grow a word and told a designer the lab runs two saws. This reader
 * never asks a dicing picker the question at all.
 */
export function namesItsRun(stepType: SlotStepType): boolean {
  return SLOT_TIMETABLE_KEYS.filter((key) => SLOT_TIMETABLE_SHAPES[key].stepType === stepType)
    .length > 1;
}

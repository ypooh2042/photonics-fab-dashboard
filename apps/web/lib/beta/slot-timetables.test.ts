import { describe, expect, it } from "vitest";
import { addDaysToLabDate, daysBetweenLabDates, labWeekdayOf } from "./lab-time";
import { translate } from "@/lib/i18n";
import { slotSchedule, STEP_TYPE_RULES } from "./slot-step-types";
import {
  DEFAULT_SLOT_TIMETABLES,
  DEFAULT_SLOT_TIMETABLE_LIST,
  DEFAULT_SLOT_TIMETABLE_SCHEDULES,
  PLACEMENT_HORIZON_WEEKS,
  SLOT_RUN_VALUE_FIELDS,
  SLOT_RUN_VALUE_LABEL_KEYS,
  SLOT_TIMETABLE_KEYS,
  SLOT_TIMETABLE_SHAPES,
  nextOccurrences,
  occurrencesBetween,
  resolvedTimetable,
  staleOccurrences,
  strandedOccurrences,
  timetableScheduleOn,
  timetableShapeFor,
  type PlacedOccurrence,
  type SlotRunValues,
} from "./slot-timetables";

/**
 * The lab's standing runs, and the arithmetic that turns one into a list of
 * dates. Pure throughout, so every date below is checked against the calendar
 * rather than against a database.
 *
 * The dates the owner named are the fixture: `이번 주 금요일은 LP로 해서 배치 시작`
 * and `이번 주 금요일부터 칩 다이싱 런이 진행된다고 하고 배치`, said on
 * 2026-11-20.
 *
 * EVERY SCHEDULE HERE IS THE DEFAULT ONE AND NOT THE STORED ONE, since unit 150
 * moved 주기·시간·요일 into slot_timetable_schedules. What this file asserts is
 * that the defaults the migration seeds from satisfy every rule a stored row has
 * to satisfy, and that the arithmetic answers correctly for any schedule it is
 * handed. What the lab is actually running is a database question, and
 * slot-timetable-schedules.test.ts asks it.
 */

const FRIDAY = 5;
const TUESDAY = 2;
const ANCHOR = "2026-11-20";

describe("the weekday a lab calendar date falls on", () => {
  it("puts the owner's two anchor days on the days he called them", () => {
    expect(labWeekdayOf("2026-11-20")).toBe(FRIDAY);
    expect(labWeekdayOf("2026-11-24")).toBe(TUESDAY);
  });

  // The remainder is forced positive in lab-time.ts because JavaScript's `%`
  // keeps its left operand's sign, and a day number before 1970 is negative.
  // 1969-12-21 was a Sunday and a plain `% 7` answers 0 for it.
  it("stays inside Monday through Sunday for a date before the epoch", () => {
    expect(labWeekdayOf("1969-12-21")).toBe(7);
    expect(labWeekdayOf("1969-12-22")).toBe(1);
    for (let day = 0; day < 40; day += 1) {
      const weekday = labWeekdayOf(addDaysToLabDate("1969-11-30", day));
      expect(weekday).toBeGreaterThanOrEqual(1);
      expect(weekday).toBeLessThanOrEqual(7);
    }
  });

  it("steps whole days across a month and a year boundary", () => {
    expect(addDaysToLabDate("2026-11-20", 14)).toBe("2026-12-04");
    expect(addDaysToLabDate("2026-12-25", 7)).toBe("2027-01-01");
    expect(daysBetweenLabDates("2026-11-20", "2027-01-01")).toBe(42);
    expect(daysBetweenLabDates("2027-01-01", "2026-11-20")).toBe(-42);
  });
});

/**
 * The registry is a second statement of rules the migration's CHECKs and
 * slot-step-types.ts already carry. Two statements of one rule drift, and this
 * drift would be invisible in the worst way: a run would place a slot the column
 * refuses, or place one on a weekday nobody agreed to.
 *
 * It is also why the generator does no runtime consistency check of its own.
 * A request can carry an inconsistent draft, so slots.ts asserts about one; a
 * static table in the source cannot, so the assertion belongs here.
 */
describe("every standing run against the rules its slots have to satisfy", () => {
  it("is keyed by its own key, with no duplicates and no gaps", () => {
    expect(Object.keys(SLOT_TIMETABLE_SHAPES).sort()).toEqual([...SLOT_TIMETABLE_KEYS].sort());
    expect(Object.keys(DEFAULT_SLOT_TIMETABLE_SCHEDULES).sort()).toEqual([...SLOT_TIMETABLE_KEYS].sort());
    for (const key of SLOT_TIMETABLE_KEYS) expect(DEFAULT_SLOT_TIMETABLES[key].key).toBe(key);
    expect(DEFAULT_SLOT_TIMETABLE_LIST).toHaveLength(SLOT_TIMETABLE_KEYS.length);
  });

  /**
   * The two halves and the join between them, so a shape gaining a field the
   * schedule also names cannot read as whichever one `resolvedTimetable`
   * happens to spread second.
   */
  it("joins the two halves with no field claimed by both", () => {
    for (const key of SLOT_TIMETABLE_KEYS) {
      const shape = Object.keys(SLOT_TIMETABLE_SHAPES[key]);
      const schedule = Object.keys(DEFAULT_SLOT_TIMETABLE_SCHEDULES[key]);
      expect(shape.filter((field) => schedule.includes(field))).toEqual([]);
      expect(Object.keys(resolvedTimetable(key, DEFAULT_SLOT_TIMETABLE_SCHEDULES[key])).sort()).toEqual(
        [...shape, ...schedule].sort(),
      );
    }
  });

  /**
   * A placed slot's card reads its name off the shape alone, so the shape is
   * the half that may never carry a schedule value. Without this, putting
   * `timeOfDay` back on it would compile, render, and quietly print the cadence
   * this build was compiled with.
   */
  it("keeps every schedule value off the half the render path reads", () => {
    const scheduleFields = Object.keys(DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window);
    for (const key of SLOT_TIMETABLE_KEYS) {
      for (const field of Object.keys(SLOT_TIMETABLE_SHAPES[key])) {
        expect(scheduleFields, field).not.toContain(field);
      }
    }
  });

  it("names a 가용시간 exactly when its step type rations one", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      expect(timetable.durationMinutes !== null).toBe(
        slotSchedule(timetable.stepType) === "rationed",
      );
    }
  });

  it("names a beam current exactly when its step type fixes one", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      const fixesCurrent = STEP_TYPE_RULES[timetable.stepType].beamCurrent === "required";
      expect(timetable.beamCurrentNa !== null).toBe(fixesCurrent);
    }
  });

  it("names a loading count only where one may be carried", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      if (timetable.ebeamLoadingCount === null) continue;
      expect(STEP_TYPE_RULES[timetable.stepType].loadingCount).toBe("settable");
      expect(timetable.ebeamLoadingCount).toBeGreaterThan(0);
    }
  });

  /**
   * The paired statement 0025's CHECK makes a schema fact, held here as well so
   * a registry row naming a set its machine does not admit is caught by a test
   * rather than by a transaction rolling back mid-command.
   */
  it("names a requirement set only where its step type admits one", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      if (timetable.requirementSet === null) continue;
      expect(STEP_TYPE_RULES[timetable.stepType].requirementSets).toContain(timetable.requirementSet);
    }
  });

  it("gives every rationed run a 가용시간 the column will accept", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      if (timetable.durationMinutes === null) continue;
      // 0043's CHECK on both duration_minutes columns.
      expect(timetable.durationMinutes % 30).toBe(0);
      expect(timetable.durationMinutes).toBeGreaterThan(0);
    }
  });

  it("anchors every run on a real date, and on the weekday the owner named", () => {
    expect(labWeekdayOf(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp.anchorDate)).toBe(FRIDAY);
    expect(labWeekdayOf(DEFAULT_SLOT_TIMETABLES.cvd_oxide_pe.anchorDate)).toBe(FRIDAY);
    expect(labWeekdayOf(DEFAULT_SLOT_TIMETABLES.chip_dicing.anchorDate)).toBe(FRIDAY);
    expect(labWeekdayOf(DEFAULT_SLOT_TIMETABLES.ebeam_window.anchorDate)).toBe(TUESDAY);
  });

  it("starts the oxide and dicing runs on the Friday the owner said it on", () => {
    expect(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp.anchorDate).toBe(ANCHOR);
    expect(DEFAULT_SLOT_TIMETABLES.chip_dicing.anchorDate).toBe(ANCHOR);
  });

  /**
   * `이빔의 경우 격주로 30분은 반드시 열어주기로 합의함. 일자는 화요일.` The owner
   * named no Tuesday, so the first one on or after the anchor is the only one
   * consistent with everything he did say. This pins that reasoning rather than
   * the bare date, so moving the oxide anchor moves this with it.
   */
  it("starts the e-beam run on the first Tuesday on or after that Friday", () => {
    const anchor = DEFAULT_SLOT_TIMETABLES.ebeam_window.anchorDate;
    const gap = daysBetweenLabDates(ANCHOR, anchor);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(7);
    expect(labWeekdayOf(anchor)).toBe(TUESDAY);
  });

  it("agrees with the owner on the cadence and the length of the e-beam window", () => {
    expect(DEFAULT_SLOT_TIMETABLES.ebeam_window.everyWeeks).toBe(2);
    expect(DEFAULT_SLOT_TIMETABLES.ebeam_window.durationMinutes).toBe(30);
    expect(DEFAULT_SLOT_TIMETABLES.ebeam_window.beamCurrentNa).toBe(20);
  });

  it("places both oxide runs on the same machine, which is what keeps one 담당자", () => {
    expect(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp.stepType).toBe("cvd");
    expect(DEFAULT_SLOT_TIMETABLES.cvd_oxide_pe.stepType).toBe("cvd");
    expect(STEP_TYPE_RULES.cvd.owners).toBe("sole");
  });

  /**
   * The two oxide runs are the whole reason a run has a label at all, so they
   * are the pair that may never read the same. Caught on a screenshot: the month
   * printed the step type, and `CVD` is what that says about both of them.
   */
  it("gives every run a name and a mark, and never the same pair to two runs", () => {
    const labels = DEFAULT_SLOT_TIMETABLE_LIST.map((timetable) => translate(timetable.labelKey, "ko"));
    const marks = DEFAULT_SLOT_TIMETABLE_LIST.map((timetable) => translate(timetable.markLabelKey, "ko"));
    expect(new Set(labels).size).toBe(labels.length);
    expect(new Set(marks).size).toBe(marks.length);

    for (const lang of ["ko", "en"] as const) {
      expect(translate(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp.markLabelKey, lang)).not.toBe(
        translate(DEFAULT_SLOT_TIMETABLES.cvd_oxide_pe.markLabelKey, lang),
      );
      // And neither reads as the machine they share, which is the string the
      // month used to print for both.
      for (const key of ["cvd_oxide_lp", "cvd_oxide_pe"] as const) {
        expect(translate(DEFAULT_SLOT_TIMETABLES[key].markLabelKey, lang)).not.toBe(
          translate(STEP_TYPE_RULES.cvd.labelKey, lang),
        );
      }
    }
  });

  /** A day cell gives a mark about a dozen characters before it wraps. */
  it("keeps every mark short enough for a calendar cell", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      for (const lang of ["ko", "en"] as const) {
        expect(translate(timetable.markLabelKey, lang).length).toBeLessThanOrEqual(12);
      }
    }
  });

  /**
   * THE MARK AND THE HEADING MAY DIFFER IN LENGTH AND NEVER IN SUBSTANCE,
   * because they name one slot on two surfaces a reader crosses in one glance.
   * Caught on a screenshot: the e-beam run's card said `전자빔 정기 창` while the
   * cell the reader had just clicked said `e-beam 노광`, which is two names for
   * one thing and the same defect as the two oxide runs sharing one.
   */
  it("marks every run with a short form of the name on its card", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      for (const lang of ["ko", "en"] as const) {
        const label = translate(timetable.labelKey, lang).toLowerCase();
        const mark = translate(timetable.markLabelKey, lang).toLowerCase();
        expect(label).toContain(mark);
      }
    }
  });

  it("answers for a key it knows and refuses one it does not", () => {
    expect(timetableShapeFor("cvd_oxide_lp")?.key).toBe("cvd_oxide_lp");
    expect(timetableShapeFor("cvd_oxide_hp")).toBeNull();
  });
});

describe("the dates one standing run goes out on", () => {
  /**
   * `LP Oxide 500nm 증착과 PE Oxide 증착은 주마다 번갈아 run이 나감. 나가는 날은
   * 금요일. ... 이번 주 금요일은 LP로 해서 배치 시작.`
   *
   * THE ALTERNATION IS THE POINT OF THIS TEST, and it is a property of the two
   * runs together rather than of either one, so it is asserted on the merged
   * sequence. Two biweekly runs a week apart have to read as one weekly run
   * switching process every Friday, and if either anchor moved by a week the
   * merged list would hold two LPs in a row.
   */
  it("alternates LP and PE on consecutive Fridays, starting with LP today", () => {
    const through = "2027-02-12";
    const merged = [
      ...occurrencesBetween(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp, ANCHOR, through).map(
        (date) => [date, "LP"] as const,
      ),
      ...occurrencesBetween(DEFAULT_SLOT_TIMETABLES.cvd_oxide_pe, ANCHOR, through).map(
        (date) => [date, "PE"] as const,
      ),
    ].sort((left, right) => (left[0] < right[0] ? -1 : 1));

    expect(merged.slice(0, 6)).toEqual([
      ["2026-11-20", "LP"],
      ["2026-11-27", "PE"],
      ["2026-12-04", "LP"],
      ["2026-12-11", "PE"],
      ["2026-12-18", "LP"],
      ["2026-12-25", "PE"],
    ]);

    // Every Friday is covered exactly once and the process never repeats.
    for (let index = 1; index < merged.length; index += 1) {
      expect(daysBetweenLabDates(merged[index - 1][0], merged[index][0])).toBe(7);
      expect(merged[index][1]).not.toBe(merged[index - 1][1]);
    }
  });

  it("puts the dicing run on every second Friday from today", () => {
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.chip_dicing, ANCHOR, "2026-12-31")).toEqual([
      "2026-11-20",
      "2026-12-04",
      "2026-12-18",
    ]);
  });

  it("puts the e-beam run on every second Tuesday", () => {
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.ebeam_window, ANCHOR, "2026-12-31")).toEqual([
      "2026-11-24",
      "2026-12-08",
      "2026-12-22",
    ]);
  });

  /**
   * COUNTED FROM THE ANCHOR AND NOT FROM THE CALLER'S DAY. A 격주 run asked
   * about a range starting in its off week must answer with its own Fridays, not
   * with the first Friday in the range. Stepping forward from `from` would put
   * the two oxide runs on whichever week the command happened to be run in, so
   * the alternation would depend on when somebody ran it.
   */
  it("keeps the same Fridays whichever day the range starts on", () => {
    const through = "2027-01-15";
    const fromAnchor = occurrencesBetween(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp, ANCHOR, through);
    for (const offset of [1, 2, 3, 6, 7, 8, 13]) {
      const later = occurrencesBetween(
        DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp,
        addDaysToLabDate(ANCHOR, offset),
        through,
      );
      expect(later).toEqual(fromAnchor.filter((date) => date >= addDaysToLabDate(ANCHOR, offset)));
    }
  });

  /**
   * A run started in 2027 must not lay down every Friday since the anchor. Those
   * dates are in the past, no designer can book into them, and the only thing
   * they would do is fill the table with rows nobody asked for.
   */
  it("never reaches back before the day the run was asked about", () => {
    const from = "2026-12-10";
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      for (const date of occurrencesBetween(timetable, from, "2027-06-30")) {
        expect(daysBetweenLabDates(from, date)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("starts at the anchor when asked about a range that opens before it", () => {
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.cvd_oxide_pe, "2026-01-01", "2026-12-01")).toEqual([
      "2026-11-27",
    ]);
  });

  it("answers with nothing for a range that closes before the run starts", () => {
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp, "2026-01-01", "2026-06-30")).toEqual([]);
  });

  it("includes both ends of the range", () => {
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.chip_dicing, ANCHOR, ANCHOR)).toEqual([ANCHOR]);
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.chip_dicing, ANCHOR, "2026-12-03")).toEqual([ANCHOR]);
    expect(occurrencesBetween(DEFAULT_SLOT_TIMETABLES.chip_dicing, ANCHOR, "2026-12-04")).toEqual([
      ANCHOR,
      "2026-12-04",
    ]);
  });

  it("covers six of each run inside the horizon the command uses", () => {
    expect(PLACEMENT_HORIZON_WEEKS).toBe(12);
    const through = addDaysToLabDate(ANCHOR, PLACEMENT_HORIZON_WEEKS * 7);
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      expect(occurrencesBetween(timetable, ANCHOR, through).length).toBeGreaterThanOrEqual(6);
    }
  });

  /**
   * The arithmetic read back as a weekday, which is the edit the owner asked
   * for: `요일` is not a field, so moving a run to Thursday is moving its anchor
   * and every occurrence has to follow.
   */
  it("moves every occurrence with the anchor's own weekday", () => {
    const thursday = { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.cvd_oxide_lp, anchorDate: "2026-11-19" };
    for (const date of occurrencesBetween(thursday, "2026-11-19", "2027-03-31")) {
      expect(labWeekdayOf(date), date).toBe(4);
    }
  });

  it("puts a weekly run on every Friday and a four-weekly one on every fourth", () => {
    const weekly = { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, everyWeeks: 1 };
    expect(occurrencesBetween(weekly, ANCHOR, "2026-12-18")).toEqual([
      "2026-11-20",
      "2026-11-27",
      "2026-12-04",
      "2026-12-11",
      "2026-12-18",
    ]);
    const monthly = { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, everyWeeks: 4 };
    expect(occurrencesBetween(monthly, ANCHOR, "2026-12-18")).toEqual(["2026-11-20", "2026-12-18"]);
  });
});

/**
 * THE FORM'S OWN QUESTION, which is not the placer's. The operator types a
 * cadence and has to read back what it produces, and a run set to every twelfth
 * week produces nothing inside the placer's twelve-week horizon. A count-bounded
 * answer is the one that stays useful exactly where a horizon-bounded one goes
 * blank.
 */
describe("the next few dates a schedule produces", () => {
  it("counts forward from the first occurrence at or after the day asked about", () => {
    expect(nextOccurrences(DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, ANCHOR, 4)).toEqual([
      "2026-11-20",
      "2026-12-04",
      "2026-12-18",
      "2027-01-01",
    ]);
    expect(nextOccurrences(DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, "2026-11-21", 2)).toEqual([
      "2026-12-04",
      "2026-12-18",
    ]);
  });

  it("starts at the anchor for a run that has not begun yet", () => {
    expect(nextOccurrences(DEFAULT_SLOT_TIMETABLE_SCHEDULES.cvd_oxide_pe, "2026-01-01", 2)).toEqual([
      "2026-11-27",
      "2026-12-11",
    ]);
  });

  it("answers for a cadence no twelve-week horizon would show at all", () => {
    const yearly = { ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, everyWeeks: 52 };
    expect(nextOccurrences(yearly, ANCHOR, 2)).toEqual(["2026-11-20", "2027-11-19"]);
    expect(occurrencesBetween(yearly, ANCHOR, addDaysToLabDate(ANCHOR, 12 * 7))).toEqual([ANCHOR]);
  });

  it("agrees with the ranged answer wherever both can speak", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      const next = nextOccurrences(timetable, ANCHOR, 6);
      expect(occurrencesBetween(timetable, ANCHOR, next[next.length - 1])).toEqual(next);
    }
  });

  it("answers with nothing when nothing was asked for", () => {
    expect(nextOccurrences(DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing, ANCHOR, 0)).toEqual([]);
  });
});

/**
 * A placed occurrence of an oxide or dicing run, whose slot holds no 가용시간, no
 * current and nothing to load. Every one of the three is null in the row, so
 * such a run can only ever strand a date.
 */
function datePlacement(placedForDate: string, bookings: number): PlacedOccurrence {
  return {
    slotId: Number(placedForDate.replaceAll("-", "")),
    placedForDate,
    bookings,
    values: { durationMinutes: null, beamCurrentNa: null, ebeamLoadingCount: null },
  };
}

/** A placed e-beam day, holding whichever of its three values this case is about. */
function windowPlacement(
  placedForDate: string,
  bookings: number,
  values: Partial<SlotRunValues> = {},
): PlacedOccurrence {
  return {
    slotId: Number(placedForDate.replaceAll("-", "")),
    placedForDate,
    bookings,
    values: { durationMinutes: 30, beamCurrentNa: 20, ebeamLoadingCount: 1, ...values },
  };
}

/**
 * WHAT A RESCHEDULE LEAVES BEHIND, which is the number the form exists to show.
 *
 * A save moves no slot already on the calendar, so an occurrence the new cadence
 * stops naming becomes a row the lab has stopped running and the placer will
 * never offer that date again. The reserved count is the sharp half: somebody is
 * waiting on that day.
 */
describe("the occurrences a cadence would strand", () => {
  const PLACED = [
    datePlacement("2026-11-20", 0),
    datePlacement("2026-12-04", 2),
    datePlacement("2026-12-18", 0),
    datePlacement("2027-01-01", 1),
  ];
  const FRIDAYS = DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing;

  it("strands nothing when the cadence still names every date", () => {
    expect(strandedOccurrences(PLACED, FRIDAYS)).toEqual({ count: 0, withBookings: 0 });
  });

  /** Weekly names every fortnightly Friday and more, so taking a run weekly costs nothing. */
  it("strands nothing when a run is taken more often", () => {
    expect(strandedOccurrences(PLACED, { ...FRIDAYS, everyWeeks: 1 })).toEqual({
      count: 0,
      withBookings: 0,
    });
  });

  it("strands every date when the run moves to another weekday", () => {
    expect(strandedOccurrences(PLACED, { ...FRIDAYS, anchorDate: "2026-11-19" })).toEqual({
      count: 4,
      withBookings: 2,
    });
  });

  /**
   * Every fourth Friday from the same anchor keeps the 20th and the 18th and
   * drops the two between, one of which carries two reservations.
   */
  it("strands the dates a longer cadence skips, and counts the reserved ones", () => {
    expect(strandedOccurrences(PLACED, { ...FRIDAYS, everyWeeks: 4 })).toEqual({
      count: 2,
      withBookings: 2,
    });
  });

  it("strands everything behind an anchor the lab moved forward", () => {
    expect(strandedOccurrences(PLACED, { ...FRIDAYS, anchorDate: "2026-12-18" })).toEqual({
      count: 2,
      withBookings: 1,
    });
  });

  it("answers zero for a run with nothing on the calendar", () => {
    expect(strandedOccurrences([], { ...FRIDAYS, anchorDate: "2026-11-19" })).toEqual({
      count: 0,
      withBookings: 0,
    });
  });

  /** The range is the placements' own span, so the order they arrive in cannot change the answer. */
  it("gives the same answer whichever order the placements arrive in", () => {
    const cadence = { ...FRIDAYS, everyWeeks: 4 };
    expect(strandedOccurrences([...PLACED].reverse(), cadence)).toEqual(
      strandedOccurrences(PLACED, cadence),
    );
  });

  /** Nothing is stranded twice, and a reserved one is counted in both numbers. */
  it("never reports more stranded than it was given, or more reserved than stranded", () => {
    for (const anchorDate of ["2026-11-19", "2026-11-20", "2026-12-18", "2027-06-01"]) {
      for (const everyWeeks of [1, 2, 3, 4, 7]) {
        const answer = strandedOccurrences(PLACED, { anchorDate, everyWeeks });
        expect(answer.count, `${anchorDate}/${everyWeeks}`).toBeLessThanOrEqual(PLACED.length);
        expect(answer.withBookings).toBeLessThanOrEqual(answer.count);
      }
    }
  });
});

/**
 * THE OTHER HALF OF WHAT A SAVE LEAVES BEHIND, and the one the form shipped
 * without.
 *
 * A clock time, a length, a current and a loading count move no date, so 0025's
 * unique index keeps every row the run has already placed and the placer's
 * insert for each of them is refused as a duplicate. The edit therefore reaches
 * the calendar nowhere and the placed slots carry the old figures. Measured on
 * the owner's own database: a save of 13:30 against seven placed windows at
 * 10:00 answered `0 placed, 31 already there`, and the form said every open slot
 * was still on the schedule.
 */
describe("the placed occurrences a schedule's own values would leave stale", () => {
  const WINDOW = DEFAULT_SLOT_TIMETABLE_SCHEDULES.ebeam_window;
  /** Three fortnightly Tuesdays from the e-beam anchor, each holding exactly what that schedule places. */
  const TUESDAYS = [
    windowPlacement("2026-11-24", 0),
    windowPlacement("2026-12-08", 0),
    windowPlacement("2026-12-22", 1),
  ];

  it("lists every field of a schedule that is not part of its cadence", () => {
    const cadenceFields: readonly string[] = ["anchorDate", "everyWeeks"];
    expect(Object.keys(WINDOW).filter((field) => !cadenceFields.includes(field)).sort()).toEqual(
      [...SLOT_RUN_VALUE_FIELDS].sort(),
    );
  });

  /**
   * A field with no name could reach a stale line and print `undefined` beside
   * two figures, which is the one way this run can go wrong at render time.
   */
  it("names each of the three in both languages, and names nothing else", () => {
    expect(Object.keys(SLOT_RUN_VALUE_LABEL_KEYS).sort()).toEqual([...SLOT_RUN_VALUE_FIELDS].sort());
    for (const field of SLOT_RUN_VALUE_FIELDS) {
      for (const lang of ["ko", "en"] as const) {
        expect(translate(SLOT_RUN_VALUE_LABEL_KEYS[field], lang), `${field}/${lang}`).toBeTruthy();
      }
    }
  });

  /** The box the operator types a value into and the line that reports it wear one name. */
  it("calls each field what the form's own box calls it", () => {
    expect(SLOT_RUN_VALUE_LABEL_KEYS.durationMinutes).toBe("betaTimetableFieldDuration");
    expect(SLOT_RUN_VALUE_LABEL_KEYS.beamCurrentNa).toBe("betaSlotsFieldBeamCurrent");
    expect(SLOT_RUN_VALUE_LABEL_KEYS.ebeamLoadingCount).toBe("betaSlotsFieldLoadingCount");
  });

  it("leaves nothing stale when the slots hold exactly what the schedule places", () => {
    expect(staleOccurrences(TUESDAYS, WINDOW)).toEqual([]);
    expect(strandedOccurrences(TUESDAYS, WINDOW)).toEqual({ count: 0, withBookings: 0 });
  });

  /**
   * The owner's own case, on the field that is left: a new allowance, every date
   * unchanged, every placed slot now holding the old figure. The date question
   * answers zero and is right to, which is the whole reason the second one
   * exists.
   *
   * IT WAS A NEW START TIME WHEN THIS WAS WRITTEN, and that is the one field a
   * reschedule can no longer strand. Unit 148 took the hour out of both sides of
   * the comparison, so an operator who moves a run's clock time has nothing to
   * move and nothing goes stale by it. The three fields that remain still do, and
   * the 가용시간 is the sharpest of them: it is the denominator of every
   * reservation in those slots, so a schedule that raised it while the placed
   * rows kept the old figure is a run offering less than the lab thinks.
   */
  it("names every placed slot when only the allowance moved", () => {
    const retimed = { ...WINDOW, durationMinutes: 90 };

    expect(strandedOccurrences(TUESDAYS, retimed)).toEqual({ count: 0, withBookings: 0 });
    expect(staleOccurrences(TUESDAYS, retimed)).toEqual([
      {
        slotId: 20261124,
        placedForDate: "2026-11-24",
        bookings: 0,
        drift: [{ field: "durationMinutes", stored: 30, scheduled: 90 }],
      },
      {
        slotId: 20261208,
        placedForDate: "2026-12-08",
        bookings: 0,
        drift: [{ field: "durationMinutes", stored: 30, scheduled: 90 }],
      },
      {
        slotId: 20261222,
        placedForDate: "2026-12-22",
        bookings: 1,
        drift: [{ field: "durationMinutes", stored: 30, scheduled: 90 }],
      },
    ]);
  });

  it("names the current alone when the current alone moved", () => {
    expect(
      staleOccurrences(TUESDAYS, { ...WINDOW, beamCurrentNa: 10 }).map(
        (occurrence) => occurrence.drift,
      ),
    ).toEqual([
      [{ field: "beamCurrentNa", stored: 20, scheduled: 10 }],
      [{ field: "beamCurrentNa", stored: 20, scheduled: 10 }],
      [{ field: "beamCurrentNa", stored: 20, scheduled: 10 }],
    ]);
  });

  /** Two fields in one save, reported in SLOT_RUN_VALUE_FIELDS's order so a line reads the same way every time. */
  it("names both fields when two of them moved", () => {
    const stale = staleOccurrences([windowPlacement("2026-11-24", 0)], {
      ...WINDOW,
      durationMinutes: 90,
      beamCurrentNa: 10,
    });
    expect(stale[0].drift).toEqual([
      { field: "durationMinutes", stored: 30, scheduled: 90 },
      { field: "beamCurrentNa", stored: 20, scheduled: 10 },
    ]);
  });

  /** A loading count the operator cleared is an answer, and an answer the slot does not hold is a difference. */
  it("counts a figure dropped to nobody's answer as a difference", () => {
    const stale = staleOccurrences([windowPlacement("2026-11-24", 0)], {
      ...WINDOW,
      ebeamLoadingCount: null,
    });
    expect(stale[0].drift).toEqual([{ field: "ebeamLoadingCount", stored: 1, scheduled: null }]);
  });

  /**
   * THE CASE THE TWO QUESTIONS EXIST FOR. The cadence is kept and one
   * occurrence sits on a day it never named, so that one is stranded and is not
   * also reported as stale: nobody is coming to run it, so what it holds is not
   * the operator's problem with it.
   */
  it("puts an occurrence in exactly one of the two answers", () => {
    const placed = [...TUESDAYS, windowPlacement("2026-12-09", 2)];
    const retimed = { ...WINDOW, durationMinutes: 90 };

    expect(strandedOccurrences(placed, retimed)).toEqual({ count: 1, withBookings: 1 });
    expect(staleOccurrences(placed, retimed).map((occurrence) => occurrence.placedForDate)).toEqual([
      "2026-11-24",
      "2026-12-08",
      "2026-12-22",
    ]);
  });

  /**
   * A date run names none of the four and its slots hold none of them, so this
   * answer is empty by construction rather than by a branch.
   */
  it("leaves a date run's occurrences stale under no cadence at all", () => {
    const fridays = [datePlacement("2026-11-20", 0), datePlacement("2026-12-04", 1)];
    for (const everyWeeks of [1, 2, 4]) {
      const stale = staleOccurrences(fridays, {
        ...DEFAULT_SLOT_TIMETABLE_SCHEDULES.chip_dicing,
        everyWeeks,
      });
      expect(stale, String(everyWeeks)).toEqual([]);
    }
  });

  it("answers nothing for a run with nothing on the calendar", () => {
    expect(staleOccurrences([], { ...WINDOW, durationMinutes: 90 })).toEqual([]);
  });

  /**
   * Nothing is ever in both answers, over every cadence the two questions can
   * disagree about. The whole value of two numbers is that an operator can add
   * them up and get the work.
   */
  it("never reports a stranded occurrence as stale as well", () => {
    const placed = [...TUESDAYS, windowPlacement("2026-12-09", 2)];
    for (const anchorDate of ["2026-11-24", "2026-11-25", "2026-12-09", "2026-12-22"]) {
      for (const everyWeeks of [1, 2, 3]) {
        const schedule = { ...WINDOW, anchorDate, everyWeeks, timeOfDay: "13:30" };
        const stranded = strandedOccurrences(placed, schedule);
        const stale = staleOccurrences(placed, schedule);
        expect(stranded.count + stale.length, `${anchorDate}/${everyWeeks}`).toBeLessThanOrEqual(
          placed.length,
        );
      }
    }
  });
});

describe("when one occurrence of a run is", () => {
  it("gives a date run the bare lab date and nothing else", () => {
    expect(timetableScheduleOn(DEFAULT_SLOT_TIMETABLES.cvd_oxide_lp, "2026-11-20")).toEqual({
      kind: "unrationed",
      onDate: "2026-11-20",
    });
  });

  /**
   * The lab is +09:00, so a 10:00 Tuesday morning is stored as 01:00 UTC the
   * same day. The stored value is what the column holds and what the half-hour
   * CHECK reads, so the conversion is asserted on the stored text rather than on
   * what a formatter would print.
   */
  /**
   * THE OCCURRENCE DATE PASSES THROUGH AND IS NOT CONVERTED, which is what this
   * case is for now.
   *
   * It used to assert that an e-beam run's lab-local morning became the stored
   * UTC instant `2026-11-24 01:00:00`, and that conversion was the one place the
   * placer could put a run on the wrong day. Unit 148 removed the clock time
   * from a schedule, so the date the placer asked about is the date the slot
   * gets, verbatim.
   */
  it("gives a rationed run's occurrence the very date it was asked about", () => {
    expect(timetableScheduleOn(DEFAULT_SLOT_TIMETABLES.ebeam_window, "2026-11-24")).toEqual({
      kind: "rationed",
      onDate: "2026-11-24",
      durationMinutes: 30,
    });
  });

  it("gives every occurrence of every run the date it was asked about and a legal 가용시간", () => {
    for (const timetable of DEFAULT_SLOT_TIMETABLE_LIST) {
      for (const date of occurrencesBetween(timetable, ANCHOR, "2027-06-30")) {
        const schedule = timetableScheduleOn(timetable, date);
        expect(schedule.onDate, `${timetable.key} ${date}`).toBe(date);
        if (schedule.kind !== "rationed") continue;
        expect(schedule.durationMinutes % 30, `${timetable.key} ${date}`).toBe(0);
      }
    }
  });
});

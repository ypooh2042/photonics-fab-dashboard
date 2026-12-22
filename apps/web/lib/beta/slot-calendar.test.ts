import { describe, expect, it } from "vitest";
import {
  WEEK_LENGTH,
  askedSlotDay,
  dayHeading,
  monthGrid,
  monthHeading,
  monthKeyOf,
  monthToOpen,
  monthsWithSlots,
  sameMonth,
  slotDayHref,
  slotDetailHref,
  stepMonth,
  weekdayName,
  weekdayColumnNames,
} from "./slot-calendar";
import { addDaysToLabDate, labWeekdayOf } from "./lab-time";
import type { SlotSchedule } from "./slot-schedule";

/**
 * Every grid expectation below is a calendar fact rather than a snapshot of the
 * host's clock, which is what lets this file hold absolute dates.
 */

/**
 * ONE ROUTE TO A SLOT'S DAY, HELD AS A TYPE RATHER THAN AS A CASE.
 *
 * This file used to open with three cases about `labDateOfSchedule`, the
 * function that got a grid cell's date out of whichever of two places the slot's
 * day was in. For an e-beam slot that meant converting a stored UTC instant, and
 * the comment on those cases said it was the whole reason the module existed:
 * 00:30 on the 24th in the lab is 15:30 on the 23rd in UTC, so a reader who
 * sliced the stored text filed the lab's late evenings under the previous day.
 *
 * Unit 148 put the day in a column on every row, so the function was a field
 * read and is gone, and those three cases would now be testing `.onDate` three
 * times. What is worth keeping is the invariant that made them unnecessary,
 * which is that EVERY member of the union answers the question without being
 * narrowed. The annotation below is that invariant: add a member that carries no
 * `onDate`, or make one of these narrow before it can answer, and this file
 * stops compiling.
 *
 * The conversion itself still happens exactly once, in 0043, where the stored
 * instants became days. scripts/check-slot-day-migration.ts is what grades it,
 * per row and against both sides of the lab's midnight, and
 * schema-slots.test.ts holds the boundary cases against a migrated database.
 */
const EVERY_SCHEDULE_HAS_A_DAY: readonly SlotSchedule[] = [
  { kind: "rationed", onDate: "2026-11-24", durationMinutes: 30 },
  { kind: "unrationed", onDate: "2026-11-24" },
];

describe("which day of the lab's calendar a slot falls on", () => {
  it("is a field on both members, so no reader has to narrow to ask", () => {
    expect(EVERY_SCHEDULE_HAS_A_DAY.map((schedule) => schedule.onDate)).toEqual([
      "2026-11-24",
      "2026-11-24",
    ]);
  });
});

describe("the month a date is in", () => {
  it("reads the year and the month off a lab date", () => {
    expect(monthKeyOf("2026-11-24")).toEqual({ year: 2026, month: 11 });
    expect(monthKeyOf("2026-01-01")).toEqual({ year: 2026, month: 1 });
  });

  it("carries a step across the year in both directions", () => {
    expect(stepMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(stepMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(stepMonth({ year: 2026, month: 11 }, 14)).toEqual({ year: 2028, month: 1 });
    expect(stepMonth({ year: 2026, month: 11 }, -14)).toEqual({ year: 2025, month: 9 });
  });

  it("returns where it started after a step and its opposite", () => {
    expect(stepMonth(stepMonth({ year: 2026, month: 1 }, -1), 1)).toEqual({ year: 2026, month: 1 });
  });
});

describe("the grid the month is drawn on", () => {
  it("is a whole number of weeks and starts on a Sunday", () => {
    for (const month of [1, 2, 3, 8, 11, 12]) {
      const cells = monthGrid({ year: 2026, month });
      expect(cells.length % WEEK_LENGTH).toBe(0);
      expect(new Date(`${cells[0].date}T00:00:00Z`).getUTCDay()).toBe(0);
    }
  });

  /**
   * One row per week the month touches and no more, which is four rows, five or
   * six. February 2026 starts on a Sunday and has 28 days, the one case that
   * fits in four, and a grid pinned at 42 cells would give it two rows of
   * nothing. August 2026 starts on a Saturday with 31 days, which is the case
   * that needs all six.
   */
  it("is only as tall as the month needs", () => {
    expect(monthGrid({ year: 2026, month: 2 })).toHaveLength(28);
    expect(monthGrid({ year: 2026, month: 11 })).toHaveLength(35);
    expect(monthGrid({ year: 2026, month: 8 })).toHaveLength(42);
  });

  it("holds every day of the month exactly once, in order, with nothing skipped", () => {
    const inMonth = monthGrid({ year: 2026, month: 11 }).filter((cell) => cell.inMonth);
    expect(inMonth).toHaveLength(30);
    expect(inMonth.map((cell) => cell.dayOfMonth)).toEqual(Array.from({ length: 30 }, (_u, i) => i + 1));
    expect(inMonth[0].date).toBe("2026-11-01");
    expect(inMonth[29].date).toBe("2026-11-30");
  });

  it("borrows the days either side and marks them as another month's", () => {
    const cells = monthGrid({ year: 2026, month: 12 });
    expect(cells[0]).toEqual({ date: "2026-11-29", dayOfMonth: 29, inMonth: false });
    expect(cells.at(-1)).toEqual({ date: "2027-01-02", dayOfMonth: 2, inMonth: false });
  });

  it("takes the leap day in a year that has one and leaves it out of one that does not", () => {
    const leap = monthGrid({ year: 2028, month: 2 }).filter((cell) => cell.inMonth);
    expect(leap).toHaveLength(29);
    expect(leap.at(-1)?.date).toBe("2028-02-29");
    expect(monthGrid({ year: 2026, month: 2 }).filter((cell) => cell.inMonth)).toHaveLength(28);
  });

  /**
   * Every cell one UTC day after the last. A walk that stepped in the lab's
   * zone would repeat or skip a date at a summer-time boundary, which is why
   * the arithmetic in here is deliberately UTC while every value it produces is
   * the lab's calendar.
   */
  it("steps exactly one day per cell", () => {
    const cells = monthGrid({ year: 2026, month: 3 });
    for (let i = 1; i < cells.length; i += 1) {
      const gap = Date.parse(`${cells[i].date}T00:00:00Z`) - Date.parse(`${cells[i - 1].date}T00:00:00Z`);
      expect(gap).toBe(86_400_000);
    }
  });
});

describe("what the grid is labelled with", () => {
  it("names the month the way each reader's calendar does, in their own order", () => {
    expect(monthHeading({ year: 2026, month: 11 }, "ko")).toBe("2026년 11월");
    expect(monthHeading({ year: 2026, month: 11 }, "en")).toBe("November 2026");
  });

  /**
   * D57's fix, and the one assertion that says the key did not move with the
   * title: the grid's cells are still named by the ISO date, and only the
   * panel's heading is a sentence.
   */
  it("says a day the way each language says one, never as its key", () => {
    expect(dayHeading("2026-11-24", "ko")).toBe("11월 24일 (화)");
    expect(dayHeading("2026-11-24", "en")).toBe("Tue, November 24");
    expect(dayHeading("2026-11-24", "ko")).not.toContain("2026-11-24");
  });

  it("names seven weekdays starting at Sunday", () => {
    expect(weekdayColumnNames("en")).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    expect(weekdayColumnNames("ko")).toHaveLength(WEEK_LENGTH);
    expect(weekdayColumnNames("ko")[0]).toContain("일");
  });

  it("names the weekday one date falls on", () => {
    expect(weekdayName("2026-11-20", "en")).toBe("Fri");
    expect(weekdayName("2026-11-22", "en")).toBe("Sun");
    expect(weekdayName("2026-11-23", "en")).toBe("Mon");
    expect(weekdayName("2026-11-24", "ko")).toContain("화");
  });

  /**
   * THE TRAP weekdayName EXISTS TO CLOSE. The array above runs Sunday first and
   * labWeekdayOf answers ISO, Monday first, so indexing it with
   * `labWeekdayOf(date) - 1` reads as obviously right and is one day early for
   * every date there is. Unit 150's schedule form prints a weekday beside every
   * previewed date and the weekday is the fact the operator is editing, so this
   * pins the two orderings against each other rather than leaving the comment to
   * be believed.
   */
  it("agrees with the grid's own ordering, which is not the ISO one", () => {
    for (let day = 0; day < 14; day += 1) {
      const date = addDaysToLabDate("2026-11-20", day);
      for (const lang of ["ko", "en"] as const) {
        expect(weekdayName(date, lang), date).toBe(weekdayColumnNames(lang)[labWeekdayOf(date) % 7]);
        expect(weekdayName(date, lang), date).not.toBe(
          weekdayColumnNames(lang)[(labWeekdayOf(date) + 6) % 7],
        );
      }
    }
  });
});

/**
 * D59. A designer's question is when the next place is, and the page was
 * answering what is open in the month on screen. These are the figures the run
 * under the grid prints.
 */
describe("which months hold open slots", () => {
  it("counts slots rather than days, so two windows on one Friday are two places", () => {
    expect(monthsWithSlots(["2026-12-04", "2026-12-04", "2026-12-18"])).toEqual([
      { month: { year: 2026, month: 12 }, count: 3 },
    ]);
  });

  /** Keyed on monthOrdinal, so the January after a December is not sorted lexically before it. */
  it("runs forward in time across a year boundary", () => {
    expect(
      monthsWithSlots(["2027-01-08", "2026-11-30", "2026-12-04"]).map((tally) => tally.month),
    ).toEqual([
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
    ]);
  });

  it("answers nothing for an empty lab, which is the page's own notice rather than this run", () => {
    expect(monthsWithSlots([])).toEqual([]);
  });

  it("tells one month from another and from itself", () => {
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 12 })).toBe(true);
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2027, month: 12 })).toBe(false);
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 11 })).toBe(false);
  });
});

/**
 * WHICH MONTH THE GRID OPENS ON, WHICH IS D207.
 *
 * The page is a calendar and it opened on the month the lab is standing in
 * whether or not that month held a single slot. Every case below is the decision
 * rather than the clock, so the dates are absolute for the reason the file's own
 * opening paragraph gives.
 */
describe("which month the grid opens on", () => {
  const monthsOf = (...dates: readonly string[]) => monthsWithSlots(dates);

  it("takes the asked day's month over everything else, because a link is an instruction", () => {
    expect(monthToOpen("2027-03-09", "2026-11-25", monthsOf("2026-12-04"))).toEqual({
      year: 2027,
      month: 3,
    });
  });

  it("stays on today's month when that month holds anything", () => {
    expect(monthToOpen(null, "2026-11-25", monthsOf("2026-11-30", "2027-01-08"))).toEqual({
      year: 2026,
      month: 11,
    });
  });

  /** The defect itself: November empty, December holding four, and the page opening on November. */
  it("steps forward to the nearest month that holds anything", () => {
    expect(monthToOpen(null, "2026-11-25", monthsOf("2026-12-04", "2027-01-08"))).toEqual({
      year: 2026,
      month: 12,
    });
  });

  /**
   * A lab whose whole calendar is behind it. The grid would otherwise be blank
   * on a database that is full, which is the one answer worse than the past.
   */
  it("falls back to the latest past month when nothing is left ahead", () => {
    expect(monthToOpen(null, "2026-11-25", monthsOf("2026-08-14", "2026-09-18"))).toEqual({
      year: 2026,
      month: 9,
    });
  });

  it("stays on today's month for a lab with no slots at all, which the page's own notice covers", () => {
    expect(monthToOpen(null, "2026-11-25", [])).toEqual({ year: 2026, month: 11 });
  });
});

/**
 * THE TWO URLS THIS SURFACE WRITES, which are the slot's own page and the day it
 * is on. slot-calendar.ts says why the schedule form needs the first and why the
 * second is the way back.
 */
describe("a link to one slot of the month", () => {
  const dayParamOf = (href: string) =>
    new URL(href, "https://lab.invalid").searchParams.get("day") ?? undefined;

  it("round-trips a lab date through the parameter it writes", () => {
    expect(askedSlotDay(dayParamOf(slotDayHref("2026-12-08")))).toBe("2026-12-08");
  });

  /**
   * D231. The slot is a path segment now, so the thing a link carries is the
   * page rather than a signal a panel has to match against its cards.
   */
  it("names the slot's own page by its row id", () => {
    expect(slotDetailHref(41)).toBe("/slots/41");
  });

  it("asks for nothing when the parameter is absent or empty", () => {
    expect(askedSlotDay(undefined)).toBe(null);
    expect(askedSlotDay("")).toBe(null);
    expect(askedSlotDay([])).toBe(null);
  });

  /**
   * A day the calendar does not have would open a panel over a cell the grid
   * never draws, so labDateOf's round trip is the rule rather than a digit
   * pattern.
   */
  it("refuses a date the calendar does not have, and anything that is not one", () => {
    expect(askedSlotDay("2026-02-31")).toBe(null);
    expect(askedSlotDay("2026-13-01")).toBe(null);
    expect(askedSlotDay("오늘")).toBe(null);
    expect(askedSlotDay("2026-12-08T09:00")).toBe(null);
  });

  /** A repeated parameter arrives as a list, which is catalogTabOf's own reading of the first one. */
  it("takes the first of a repeated parameter", () => {
    expect(askedSlotDay(["2026-12-08", "2026-12-22"])).toBe("2026-12-08");
  });

  /** The month opens on the day's own month, so a link into December does not land on November's grid. */
  it("names a day whose month the grid can be opened on", () => {
    const asked = askedSlotDay(dayParamOf(slotDayHref("2027-01-05")));
    expect(asked).not.toBe(null);
    expect(monthKeyOf(asked as string)).toEqual({ year: 2027, month: 1 });
    expect(monthToOpen(asked, "2026-11-25", [])).toEqual({ year: 2027, month: 1 });
  });
});

/**
 * A MONTH OF THE LAB'S CALENDAR, AND WHERE EACH SLOT FALLS ON IT.
 *
 * `이번 달 캘린더를 메인 하이라이트로 보여주는 게 좋을것 같아.` The page was a
 * vertical stack of cards, and a stack answers "what is open" one card at a
 * time. A month answers it in one look, which is what a designer choosing a day
 * and an operator filling one both actually do.
 *
 * Its own module, pure, with no database and no request, for the reason
 * slot-schedule.ts gives: the component that draws the grid is a client
 * component and has to be able to import this. That it is pure is also what
 * lets slot-calendar.test.ts pin the one rule in here that is easy to get
 * silently wrong, which is the next paragraph.
 *
 * EVERY DATE HERE IS THE LAB'S, NEVER UTC, AND SINCE UNIT 148 THAT COSTS
 * NOTHING. This file used to hold the conversion that got a cell's date out of
 * an e-beam window's stored instant, and a paragraph warning that reading the
 * stored text instead would put a session opened for half past midnight on the
 * previous day, on one lab evening in three. `그냥 날짜만 하자` took the instant
 * out of the table, so both members of a `SlotSchedule` now carry `onDate` and a
 * cell's key is that field. There is no conversion left here to get wrong, and
 * no second route to a slot's day for anybody to take.
 *
 * The grid arithmetic is deliberately UTC, which is not a contradiction. A
 * calendar month is not an instant: lab-time.ts's own labDateOf says so and does
 * the same thing. Stepping a day in UTC is always 86400000ms, so the walk below
 * cannot land twice on one date or skip one, which is exactly the failure a
 * zone-aware walk has at a summer-time boundary.
 */

import { labDateOf } from "./lab-time";
import type { Lang } from "@/lib/i18n";

/** One month of the lab's calendar, which is what the grid draws. */
export interface MonthKey {
  readonly year: number;
  /** 1 through 12, as a person counts months and as a date string spells them. */
  readonly month: number;
}

/** One cell of the grid. */
export interface MonthCell {
  /** The lab calendar date, as `YYYY-MM-DD`, which is the key a slot is found under. */
  readonly date: string;
  readonly dayOfMonth: number;
  /**
   * False for the days the grid borrows from the months either side to reach a
   * whole week. They are drawn, because a week with holes in it stops reading as
   * a week, and they are marked, because a slot on one of them belongs to
   * another month.
   */
  readonly inMonth: boolean;
}

/** Sunday first, which is how a Korean calendar is printed. */
export const WEEK_LENGTH = 7;

const DAY_MS = 86_400_000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function monthKeyOf(labDate: string): MonthKey {
  return { year: Number(labDate.slice(0, 4)), month: Number(labDate.slice(5, 7)) };
}

/**
 * Months rather than a year and a month separately, so December plus one is
 * January of the next year by arithmetic instead of by a carry somebody has to
 * remember to write. Negative deltas work for the same reason: `Math.floor`
 * takes -1 to -1 where a truncating division would take it to 0.
 */
export function stepMonth(key: MonthKey, months: number): MonthKey {
  const fromZero = key.year * 12 + (key.month - 1) + months;
  return { year: Math.floor(fromZero / 12), month: (fromZero % 12) + 1 };
}

/**
 * The cells the grid draws, Sunday first, a whole number of weeks long.
 *
 * The length varies with the month, 28 to 42, rather than always being 42. A
 * trailing week made entirely of the next month's days is a row of cells that
 * say nothing, and the grid is tall enough already.
 */
export function monthGrid(key: MonthKey): readonly MonthCell[] {
  const firstOfMonth = Date.UTC(key.year, key.month - 1, 1);
  const firstOfNext = Date.UTC(key.year, key.month, 1);
  // 0 on Sunday, which is how far back the grid starts.
  const leading = new Date(firstOfMonth).getUTCDay();
  const daysInMonth = (firstOfNext - firstOfMonth) / DAY_MS;
  const cellCount = Math.ceil((leading + daysInMonth) / WEEK_LENGTH) * WEEK_LENGTH;

  return Array.from({ length: cellCount }, (_unused, index) => {
    const at = firstOfMonth + (index - leading) * DAY_MS;
    const day = new Date(at);
    return {
      date: `${day.getUTCFullYear()}-${pad2(day.getUTCMonth() + 1)}-${pad2(day.getUTCDate())}`,
      dayOfMonth: day.getUTCDate(),
      inMonth: at >= firstOfMonth && at < firstOfNext,
    };
  });
}

/**
 * The reader's own locale, for the two strings below and for nothing else.
 *
 * Intl rather than a dictionary key, which is the one place on this surface
 * where that is the simpler answer. `2026년 11월` and `November 2026` differ in
 * the *order* of their parts, so no amount of composing a number with a
 * suffix produces both, and the alternative is sixteen dictionary entries (a
 * month heading per language plus seven weekday names per language) in a file
 * other units are editing tonight. Intl knows the order and the names.
 *
 * Not a contradiction of lab-time.ts, which refuses a localised month name for
 * a slot's own timestamp. That refusal is so two renderings of one slot stay
 * comparable. A heading naming the month the reader is looking at is the month
 * itself rather than a value to compare, and `11월` is what a Korean calendar
 * says.
 */
function localeOf(lang: Lang): string {
  return lang === "ko" ? "ko-KR" : "en-US";
}

/** UTC, because a calendar month is not an instant and must not shift under a zone. */
export function monthHeading(key: MonthKey, lang: Lang): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
  }).format(new Date(Date.UTC(key.year, key.month - 1, 1)));
}

/**
 * One day, said the way a reader says it, for the panel that opens on it.
 *
 * D57: the panel's title was the lab date itself, so `2026년 11월` had
 * `2026-11-24` under it and the one heading on the page that is not a sentence
 * sat directly beneath the one that is. The month heading above already goes
 * through Intl, for the reason the comment above gives, and a day differs
 * between the two languages in exactly the same way: `11월 24일 (화)` against
 * `Tue, November 24`.
 *
 * NOT WHAT THE DAY'S CELL IS CALLED, and that distinction is load-bearing
 * rather than stylistic. The grid's cells carry the ISO key as their accessible
 * name and every driver and feature recipe presses one by it, so the key stays
 * exactly where it is and only what a reader sees changes. The panel is found
 * by the cell that opened it, never by this string.
 *
 * The year is left off because the calendar above it says the year and the
 * panel cannot be opened from anywhere else. UTC, for the reason every other
 * date arithmetic in this file is.
 */
export function dayHeading(labDate: string, lang: Lang): string {
  const [year, month, day] = labDate.split("-").map(Number);
  return new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * The grid's seven column headers, Sunday through Saturday. 1970-01-04 was a
 * Sunday, which is what makes the offsets below the weekdays themselves.
 *
 * NAMED FOR THE COLUMNS AND NOT FOR THE WEEKDAYS, because the order is the
 * grid's and not the lab's. Its one caller maps over it, and the only index
 * anybody would reach for comes from labWeekdayOf, which numbers Monday first.
 * It was `weekdayNames`, and under that name
 * `weekdayNames(lang)[labWeekdayOf(date) - 1]` reads as obviously right and is
 * a day out for every date there is. It has already been written once, in unit
 * 150's schedule form. Indexing a list of column headers by a weekday number
 * reads as the mistake it is, and weekdayName below is what that caller wants.
 */
export function weekdayColumnNames(lang: Lang): readonly string[] {
  const format = new Intl.DateTimeFormat(localeOf(lang), { timeZone: "UTC", weekday: "short" });
  return Array.from({ length: WEEK_LENGTH }, (_unused, day) =>
    format.format(new Date(Date.UTC(1970, 0, 4 + day))),
  );
}

/**
 * The weekday one lab date falls on, as a word.
 *
 * IT TAKES THE DATE AND NOT AN INDEX, AND THAT IS THE WHOLE POINT OF IT. The
 * array above runs Sunday first and labWeekdayOf answers ISO, so indexing one
 * with the other is a day out. slot-calendar.test.ts pins the two orderings
 * against each other.
 *
 * Separate from dayHeading above, which names a day in prose for the panel's
 * title. This is the word on its own, for a caller that has already printed the
 * date.
 */
export function weekdayName(labDate: string, lang: Lang): string {
  const [year, month, day] = labDate.split("-").map(Number);
  return new Intl.DateTimeFormat(localeOf(lang), { timeZone: "UTC", weekday: "short" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

/** One month that holds open slots, and how many of them. */
export interface MonthTally {
  readonly month: MonthKey;
  readonly count: number;
}

/**
 * WHICH MONTHS HOLD ANYTHING, WHICH IS THE QUESTION THE GRID CANNOT ANSWER.
 *
 * D59. `listOpenSlots` hands the page every slot that is still open and the
 * grid draws one month, so a designer whose November is empty could only learn
 * whether March had a window by pressing a chevron until they found one. Their
 * question is when the next place is and the page was answering what is open in
 * November. The answer was already in the list the page had been handed, so this
 * is arithmetic over data in hand rather than a second read.
 *
 * SORTED FORWARD IN TIME, which is the order the question is asked in. Keyed on
 * monthOrdinal rather than on a string, so December and the January after it sort
 * by arithmetic instead of lexically.
 *
 * IT COUNTS SLOTS AND NOT DAYS, deliberately. Two windows on one Friday are two
 * places a designer can take, and a figure that said `1` for that Friday would
 * be counting the calendar rather than the lab's offer.
 */
export function monthsWithSlots(labDates: readonly string[]): readonly MonthTally[] {
  const byMonth = new Map<number, MonthTally>();
  for (const date of labDates) {
    const month = monthKeyOf(date);
    byMonth.set(monthOrdinal(month), {
      month,
      count: (byMonth.get(monthOrdinal(month))?.count ?? 0) + 1,
    });
  }
  return [...byMonth.entries()].sort(([left], [right]) => left - right).map(([, tally]) => tally);
}

/**
 * One month as a single increasing number, for sorting months and comparing two
 * of them.
 *
 * Not stepMonth's expression, which counts from a zero-based month because its
 * own `% 12` has to land back on 1 through 12. Both are monotone, so either
 * sorts; this one is the comparable key and is deliberately the only form the
 * callers below share.
 */
function monthOrdinal(key: MonthKey): number {
  return key.year * 12 + key.month;
}

/** Whether two month keys name the same month. */
export function sameMonth(left: MonthKey, right: MonthKey): boolean {
  return left.year === right.year && left.month === right.month;
}

/**
 * WHICH MONTH THE GRID OPENS ON, WHICH IS D207.
 *
 * The page is a calendar and nothing else, and it opened on the month the lab is
 * standing in whether or not that month holds anything. Measured on the owner's
 * own screenshot: November 1st to 30th empty, the only content three greyed
 * December cells spilling into the last row, and the only way to the slots a
 * small capsule under the grid. D59 built that capsule, so a reader could learn
 * *where* the slots were and still had to press to get there. Every procedure
 * aiming at a later day therefore began with a month step, this page's own
 * harness recipes included.
 *
 * A LINK WINS OUTRIGHT. Somebody who named a day asked for that day, and a month
 * holding slots is a guess next to an instruction. slotDayHref is the one thing
 * that names one.
 *
 * THEN TODAY'S MONTH WHEN IT HOLDS ANYTHING, because a reader with no link
 * arrived to read the lab's calendar and the month they are in is the one they
 * are placing everything else against. `>=` finds it exactly when it is in the
 * run, so this is not a separate case.
 *
 * THEN FORWARD AND ONLY THEN BACK. The question a designer arrives with is when
 * the next place is, so the nearest month at or after today wins. A lab whose
 * every slot is behind it gets the latest of those rather than the empty month
 * it is standing in: the grid would otherwise be blank on a database that is
 * full, which is the defect this function exists for, and the past is the only
 * answer left.
 *
 * `months` is monthsWithSlots' own output and the forward sort is load-bearing
 * here, which is why this takes the tallies rather than the dates.
 */
export function monthToOpen(
  asked: string | null,
  today: string,
  months: readonly MonthTally[],
): MonthKey {
  if (asked !== null) return monthKeyOf(asked);
  const here = monthKeyOf(today);
  if (months.length === 0) return here;
  const at = monthOrdinal(here);
  return (
    months.find((tally) => monthOrdinal(tally.month) >= at)?.month ??
    months[months.length - 1].month
  );
}

const SLOT_DAY_PARAM = "day";

/**
 * ONE SLOT, ADDRESSABLE, WHICH IS WHAT LETS ANYTHING LINK TO WHAT IS DONE TO IT.
 *
 * The month is client state by design and the day panel is mounted only while a
 * day is chosen, so until a slot had an address there was no URL that named one
 * at all and nothing could send an operator to it. The schedule form needs
 * exactly that: it reports placed slots holding figures the schedule no longer
 * names, the lab's decision is that it changes none of them, and so every line
 * it draws is a row somebody has to go and edit. A count with no way there is an
 * operator reading the month for a day it will not name.
 *
 * A PATH AND NOT A PAIR OF PARAMETERS, WHICH IS WHAT D231 LEFT. The address used
 * to be `?day=<date>&slot=<id>`, two halves of one destination: the day mounted
 * the panel and the id picked which card on it arrived with its pen open. D230
 * argued for that shape because the pen was drawn on the card, and the pen is
 * not there any more. 상세 정보 페이지로 몰아버리자 moved the edit, the close, the
 * deferral, the commission list and the Job builder onto a page of the slot's
 * own, so the thing a link wants is that page, and a page is a path. The day
 * parameter stays for the way back, which is the day the slot is on.
 */
export function slotDetailHref(slotId: number): string {
  return `/slots/${slotId}`;
}

/** The month with one day's panel already up, which is where a slot's own page goes back to. */
export function slotDayHref(labDate: string): string {
  return `/slots?${SLOT_DAY_PARAM}=${labDate}`;
}

/**
 * Which day a link is asking the month to open on, or nothing.
 *
 * A VALUE THIS CANNOT PARSE IS NOTHING RATHER THAN A 404, which is
 * catalogTabOf's call and is right here for the same reason: a mistyped
 * parameter is somebody who still has a month to read. labDateOf is the rule, so
 * `2026-02-31` is refused by the one function that already knows the calendar
 * does not have it, rather than opening a panel over a day the grid never draws.
 */
export function askedSlotDay(raw: string | readonly string[] | undefined): string | null {
  const asked = Array.isArray(raw) ? raw[0] : raw;
  return typeof asked === "string" ? labDateOf(asked) : null;
}

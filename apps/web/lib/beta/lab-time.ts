import { z } from "zod";

/**
 * The one place a wall clock becomes a stored timestamp and back.
 *
 * Every timestamp in this database is UTC in the format SQLite's
 * `datetime('now')` writes, and lib/queue.ts already says the raw stored value
 * must never be shown as-is. A slot's own start was once the first thing in the
 * system a person *typed* a time into, which is why the conversion that had been
 * display-only grew a second direction.
 *
 * Storing the operator's wall clock verbatim was the alternative and it loses on
 * the first query, because created_at and closed_at are UTC and a comparison
 * against them would be wrong by the offset and wrong silently.
 *
 * THE ONE THING A PERSON USED TO TYPE A TIME INTO IS GONE, which is why the
 * clock half of this file now has fewer callers than it reads as having. A 공정
 * 슬롯 carried a start instant until unit 148 and the owner took it out:
 * `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을 안하는데`. What is
 * left on this surface is timestamps the system writes for itself, closed_at and
 * created_at, which are displayed and never parsed back from a box. The calendar
 * half below, from labToday onwards, is what the slots surface asks for now.
 *
 * Pure, with no database and no request, which is why it is its own module.
 */

/** The lab's clock. The old surface pins the same zone for the weekly cutover. */
const LAB_TIME_ZONE = "Asia/Seoul";

const STORED_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

/** A lab calendar date, which since unit 148 is what every 공정 슬롯 carries and the whole of when it is. */
const LAB_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** What an `<input type="datetime-local">` posts. Some browsers add the seconds, which are matched so they can be dropped. */
const LOCAL_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

const labParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: LAB_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function labFieldsOf(instant: Date): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const part of labParts.formatToParts(instant)) fields[part.type] = part.value;
  return fields;
}

/**
 * The lab's offset at one instant, read from the zone database rather than
 * written down as +9. Korea has not observed summer time since 1988, so the
 * constant would be right today and would be a trap in any zone this is reused
 * for.
 */
function labOffsetMs(instant: Date): number {
  const f = labFieldsOf(instant);
  const asIfUtc = Date.UTC(
    Number(f.year),
    Number(f.month) - 1,
    Number(f.day),
    Number(f.hour),
    Number(f.minute),
    Number(f.second),
  );
  return asIfUtc - instant.getTime();
}

function storedTextOf(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 19).replace("T", " ");
}

/**
 * The operator's wall clock, as the stored UTC text. Null rather than a throw
 * for anything that is not a real local time, so the zod schema at the boundary
 * is the one thing that turns a bad value into a 400.
 *
 * The round trip at the end is what catches a date that does not exist:
 * Date.UTC rolls 2026-02-31 forward to March without complaining, and a slot
 * silently moved to another day is worse than a refused form.
 */
export function labLocalToStoredUtc(local: string): string | null {
  const match = LOCAL_INPUT_PATTERN.exec(local.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;

  // The seconds a browser may send are matched and then dropped, rather than
  // carried through. A window is agreed to the minute, and a stored :30 would
  // make a window half a minute shorter than it reads.
  const wallClockMs = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
  );
  if (!Number.isFinite(wallClockMs)) return null;

  // Two passes. The first offset is read at the wall clock misread as UTC,
  // which is up to a day out; the second is read at the instant that produced,
  // which is on the right side of any transition the zone has.
  const firstPass = wallClockMs - labOffsetMs(new Date(wallClockMs));
  const utcMs = wallClockMs - labOffsetMs(new Date(firstPass));

  const stored = storedTextOf(utcMs);
  return storedUtcToLabLocalInput(stored) === `${year}-${month}-${day}T${hour}:${minute}` ? stored : null;
}

/**
 * The stored timestamp as the lab's wall clock, in the `YYYY-MM-DDTHH:MM` an
 * `<input type="datetime-local">` carries.
 *
 * NO FORM POSTS ONE NOW AND THIS PAIR IS KEPT ANYWAY, which is the call
 * minutesBetween and addMinutesToStored below already record for themselves.
 * Unit 148 removed the only box a person typed a time into, so neither half of
 * this round trip has a caller on the surface.
 *
 * What it does have is scripts/check-slot-day-migration.ts, which takes the lab
 * day of each row 0043 converts by slicing the first ten characters off this
 * function's answer. That is the one route to a lab date that reads the offset
 * out of the zone database rather than writing +9 down, so it is what the
 * migration's own arithmetic is graded against. labLocalToStoredUtc above is its
 * inverse, and lab-time.test.ts pins the two against each other, which is what
 * makes this a measured instrument rather than a second guess.
 */
export function storedUtcToLabLocalInput(stored: string): string {
  const f = labFieldsOf(instantOf(stored));
  return `${f.year}-${f.month}-${f.day}T${f.hour}:${f.minute}`;
}

/**
 * The stored timestamp as the lab reads it. Minute precision, because a second
 * is finer than anything this surface asks a person to care about. Not
 * language-dependent: an ISO-ordered date reads the same to both audiences here,
 * and a localised month name would make two renderings of one record harder to
 * compare, not easier.
 *
 * Its callers are the stamps the system writes for itself, `closed_at` and
 * `created_at`. It once rendered a slot's own start as well.
 */
export function formatLabTime(stored: string): string {
  const f = labFieldsOf(instantOf(stored));
  return `${f.year}-${f.month}-${f.day} ${f.hour}:${f.minute}`;
}

function instantOf(stored: string): Date {
  if (!STORED_PATTERN.test(stored)) {
    // A row that reaches here in another format means the column's round-trip
    // CHECK was bypassed, which no code path can do. 0006 tried a GLOB of digit
    // classes first and it let 2026-02-31 through, which is why the constraint
    // is a strftime round trip and why this can be an assertion rather than a
    // guess. Named rather than rendered as "Invalid Date" on somebody's listing.
    throw new Error(`${stored} is not a stored UTC timestamp`);
  }
  return new Date(`${stored.replace(" ", "T")}Z`);
}

/**
 * Whole minutes between two stored timestamps.
 *
 * NOTHING ON THIS SURFACE CALLS IT ANY MORE, and it is kept for one job: it is
 * the inverse of addMinutesToStored, and lab-time.test.ts pins that pair
 * against each other. A derived value needs something to be derived back, and
 * this is it.
 *
 * Floor, not round, because a part minute is not a minute anybody can use.
 */
export function minutesBetween(startStored: string, endStored: string): number {
  return Math.floor((instantOf(endStored).getTime() - instantOf(startStored).getTime()) / 60000);
}

/**
 * A stored instant moved by a number of minutes.
 *
 * IT WAS `A WINDOW'S END, WHICH IS STORED NOWHERE`, and there is no such thing
 * to compute. A slot carried a start instant and the length the operator typed,
 * and the end was derived from the pair here and again in `listOpenSlots`'s own
 * SQL. The second of those was the production defect: it cut a day short against
 * an hour nobody had decided. Unit 148 removed the start, so the only figure left
 * is 가용시간, which is an allowance and not a span.
 *
 * NOTHING ON THIS SURFACE CALLS IT, and it is kept for the job minutesBetween
 * above is kept for, which is to be the half of a pair lab-time.test.ts pins
 * against itself.
 */
export function addMinutesToStored(stored: string, minutes: number): string {
  return storedTextOf(instantOf(stored).getTime() + minutes * 60000);
}

/**
 * The assumption the lab's whole-hour arithmetic rests on, as a value a test can
 * read.
 *
 * Asia/Seoul is +09:00 and has observed no summer time since 1988. It was the
 * half-hour grid's own precondition until unit 148: a lab-local :00 had to be a
 * stored :00, and a quarter-hour zone (+05:45, +08:45, +12:45) would have made a
 * correct lab-local time land off the grid, so both the zod refusal and the
 * column's CHECK would have refused a value the operator typed correctly. No
 * stored instant carries a slot's hour any more, so what this now guards is
 * 0043's conversion, which writes +9 into SQL and is only exact while this is
 * true.
 *
 * lab-time.test.ts asserts it rather than leaving the comment to be believed, so
 * repointing LAB_TIME_ZONE at such a zone fails a test that names the rule.
 */
export function labOffsetIsHalfHourAligned(at: Date = new Date()): boolean {
  return labOffsetMs(at) % (30 * 60000) === 0;
}

/**
 * The lab's calendar date now.
 *
 * What a date-only slot's on_date is compared against, to decide whether its
 * day has passed. Computed here and bound as a query parameter rather than
 * written as date('now', '+9 hours') in SQL, for the reason labOffsetMs gives:
 * the offset is read from the zone database and not written down.
 */
export function labToday(at: Date = new Date()): string {
  const f = labFieldsOf(at);
  return `${f.year}-${f.month}-${f.day}`;
}

/**
 * A lab calendar date as the column stores it, or null for anything that is not
 * one. Null rather than a throw, so the zod schema at the boundary is the one
 * thing that turns a bad value into a 400, exactly as labLocalToStoredUtc does.
 *
 * The round trip is what catches a date the calendar does not have: Date.UTC
 * rolls 2026-02-31 forward to March without complaining, and a CVD slot
 * silently moved to another day is worse than a refused form. No zone is
 * involved, because a calendar date is not an instant.
 */
export function labDateOf(raw: string): string | null {
  const match = LAB_DATE_PATTERN.exec(raw.trim());
  if (!match) return null;
  const [, year, month, day] = match;

  const ms = Date.UTC(Number(year), Number(month) - 1, Number(day));
  if (!Number.isFinite(ms)) return null;
  const canonical = `${year}-${month}-${day}`;
  return new Date(ms).toISOString().slice(0, 10) === canonical ? canonical : null;
}

/**
 * The same rule at a request boundary, as the canonical date or a refusal.
 *
 * HERE RATHER THAN AT EACH BOUNDARY THAT NEEDS IT. It was private to slots.ts,
 * where an operator's own date arrives, and unit 150 added a second boundary
 * taking a date: a standing run's anchor, which is how the lab moves a run from
 * one weekday to another. Two copies of this would be two chances for one of
 * them to start trimming, defaulting or accepting a slash.
 *
 * It lives beside labDateOf rather than in a schema module because the rule is
 * labDateOf, and this is the two lines that turn the rule into a 400.
 */
export const labDateSchema = z
  .string()
  .transform((raw) => labDateOf(raw))
  .refine((parsed): parsed is string => parsed !== null, {
    error: "a date must be a real calendar date, as in 2026-11-24",
  });

/**
 * A lab calendar date as a count of days, so two of them can be compared and
 * stepped between.
 *
 * NO ZONE, AND NO INSTANT, which is the whole reason this is three lines rather
 * than labOffsetMs's two passes. A calendar date is not a moment, so midnight
 * UTC is a label for the day rather than a claim about when it started, and a
 * day is exactly 86400000 of these milliseconds because the arithmetic never
 * crosses a real zone transition. Every other function in this file is about
 * the lab's clock; this half is about its calendar, and keeping them in one
 * module is what stops a second place parsing `YYYY-MM-DD`.
 *
 * It throws for anything labDateOf would have refused, because a caller that
 * has not been through that boundary has no business here.
 */
const DAY_MS = 86_400_000;

function labDayNumber(date: string): number {
  const canonical = labDateOf(date);
  if (canonical === null) throw new Error(`${date} is not a lab calendar date`);
  return Date.parse(`${canonical}T00:00:00Z`) / DAY_MS;
}

/** Whole days from the first date to the second, negative when the second is earlier. */
export function daysBetweenLabDates(from: string, to: string): number {
  return labDayNumber(to) - labDayNumber(from);
}

/** A lab calendar date shifted by whole days, as the column stores it. Negative moves back. */
export function addDaysToLabDate(date: string, days: number): string {
  return new Date((labDayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Which day of the week a lab calendar date falls on, 1 for Monday through 7
 * for Sunday.
 *
 * ISO's numbering rather than `Date.getUTCDay`'s, which puts Sunday at 0 and so
 * makes "the working week" a wrap-around. Nothing on this surface asks about a
 * weekend, and the timetables that do ask are stated as a weekday the lab runs
 * on, so the numbering that keeps those contiguous is the one that reads.
 *
 * The remainder is forced positive because JavaScript's `%` keeps the sign of
 * its left operand, and day numbers before 1970 are negative. A plain `% 7`
 * answers 0 for 1969-12-21, which is not a weekday at all. No lab date is ever
 * going to be one, and a function that is wrong outside its range is still
 * wrong.
 */
export function labWeekdayOf(date: string): number {
  return (((labDayNumber(date) + 3) % 7) + 7) % 7 + 1;
}

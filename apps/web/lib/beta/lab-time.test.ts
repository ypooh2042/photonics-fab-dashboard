import { describe, expect, it } from "vitest";
import {
  addMinutesToStored,
  formatLabTime,
  labDateOf,
  labLocalToStoredUtc,
  labOffsetIsHalfHourAligned,
  labToday,
  minutesBetween,
  storedUtcToLabLocalInput,
} from "./lab-time";

/**
 * The conversion between the clock the operator types and the UTC text the
 * column stores. Korea runs nine hours ahead of UTC and has observed no summer
 * time since 1988, so every expectation below is a fixed arithmetic fact rather
 * than a snapshot of whatever the host's clock happens to be.
 */

describe("the operator's wall clock, stored", () => {
  it("writes the UTC instant in the format the column's GLOB demands", () => {
    expect(labLocalToStoredUtc("2026-11-24T14:00")).toBe("2026-11-24 05:00:00");
  });

  it("carries a window back across midnight when the lab's morning is the previous UTC day", () => {
    expect(labLocalToStoredUtc("2026-11-24T08:30")).toBe("2026-11-23 23:30:00");
  });

  it("takes the seconds some browsers add and drops them to the minute agreed", () => {
    expect(labLocalToStoredUtc("2026-11-24T14:00:00")).toBe("2026-11-24 05:00:00");
    expect(labLocalToStoredUtc("2026-11-24T14:00:30")).toBe("2026-11-24 05:00:00");
    expect(labLocalToStoredUtc("2026-11-24T14:00:59")).toBe("2026-11-24 05:00:00");
  });

  it("refuses anything that is not a local date and time", () => {
    expect(labLocalToStoredUtc("")).toBeNull();
    expect(labLocalToStoredUtc("tuesday")).toBeNull();
    expect(labLocalToStoredUtc("2026-11-24")).toBeNull();
    expect(labLocalToStoredUtc("2026-11-24 14:00")).toBeNull();
  });

  /**
   * Date.UTC rolls a date that does not exist forward without complaining, so a
   * slot typed as 31 February would silently open in March. The round trip
   * inside the conversion is what catches it.
   */
  it("refuses a date the calendar does not have, rather than moving the slot", () => {
    expect(labLocalToStoredUtc("2026-02-31T14:00")).toBeNull();
    expect(labLocalToStoredUtc("2026-13-01T14:00")).toBeNull();
    expect(labLocalToStoredUtc("2026-11-24T25:00")).toBeNull();
  });

  it("takes the leap day in a year that has one and refuses it in a year that does not", () => {
    expect(labLocalToStoredUtc("2028-02-29T09:00")).toBe("2028-02-29 00:00:00");
    expect(labLocalToStoredUtc("2026-02-29T09:00")).toBeNull();
  });
});

describe("the stored timestamp, read back", () => {
  it("round-trips the clock the operator typed", () => {
    for (const local of ["2026-11-24T14:00", "2026-01-01T00:00", "2026-07-15T23:59", "2026-11-24T08:30"]) {
      const stored = labLocalToStoredUtc(local);
      expect(stored).not.toBeNull();
      expect(storedUtcToLabLocalInput(stored as string)).toBe(local);
    }
  });

  it("shows the lab's clock and never the raw UTC text", () => {
    expect(formatLabTime("2026-11-24 05:00:00")).toBe("2026-11-24 14:00");
    expect(formatLabTime("2026-11-23 23:30:00")).toBe("2026-11-24 08:30");
  });

  it("names a value that is not a stored timestamp rather than rendering Invalid Date", () => {
    expect(() => formatLabTime("2026-11-24T05:00")).toThrow(/is not a stored UTC timestamp/);
    expect(() => formatLabTime("later")).toThrow(/is not a stored UTC timestamp/);
  });
});

describe("the length of a window", () => {
  it("counts the whole minutes between its ends", () => {
    expect(minutesBetween("2026-11-24 05:00:00", "2026-11-24 09:00:00")).toBe(240);
    expect(minutesBetween("2026-11-24 05:00:00", "2026-11-24 05:45:00")).toBe(45);
  });

  it("rounds a part minute down, because a part minute is nobody's minute", () => {
    expect(minutesBetween("2026-11-24 05:00:30", "2026-11-24 09:00:00")).toBe(239);
    expect(minutesBetween("2026-11-24 05:00:00", "2026-11-24 05:00:31")).toBe(0);
  });
});

/**
 * WHAT THE LAB'S WHOLE-HOUR ARITHMETIC RESTS ON.
 *
 * It was the half-hour grid's precondition. The slots table's CHECK and the zod
 * refusal beside it both read the UTC minute of a stored start, which is the
 * lab's minute only while the lab's offset is a whole number of half hours, and
 * the two cases that read `isOnHalfHourGrid` are gone with that column and that
 * function: unit 148 took the hour out of a slot, so no stored instant carries
 * one to be on or off a grid.
 *
 * WHAT IT NOW GUARDS IS 0043'S CONVERSION, which is a stronger reason than the
 * one it was written for. That migration writes `date(starts_at, '+9 hours')`
 * into SQL, because a .sql file cannot call this module, and the offset is only
 * exactly nine hours while this holds. Asia/Seoul is +09:00 and has observed no
 * summer time since 1988. Repointing LAB_TIME_ZONE at a zone where it does not
 * hold fails a test that names the rule, rather than leaving a migration to date
 * rows by an offset nobody checked.
 */
describe("the lab's offset and what rests on it", () => {
  it("sits on a lab offset that is a whole number of half hours", () => {
    for (const instant of ["2026-01-15T00:00:00Z", "2026-07-15T00:00:00Z", "2026-11-24T00:00:00Z"]) {
      expect(labOffsetIsHalfHourAligned(new Date(instant))).toBe(true);
    }
  });

  /**
   * The two routes to a lab date agreeing, which is what
   * scripts/check-slot-day-migration.ts grades every converted row by.
   *
   * The left side is this module's, which reads the offset out of the zone
   * database. The right side is 0043's, written out. They are asked of both
   * sides of the lab's own midnight, because an offset wrong in one direction
   * usually looks right in the other.
   */
  it("gives the same lab day as the migration's written-down nine hours", () => {
    const written = (stored: string) =>
      new Date(Date.parse(`${stored.replace(" ", "T")}Z`) + 9 * 3600_000).toISOString().slice(0, 10);
    for (const stored of [
      "2026-11-23 14:30:00",
      "2026-11-23 15:00:00",
      "2026-11-23 15:30:00",
      "2026-11-23 23:30:00",
      "2026-11-30 16:00:00",
      "2026-12-31 15:30:00",
      "2028-02-28 15:30:00",
    ]) {
      expect(storedUtcToLabLocalInput(stored).slice(0, 10), stored).toBe(written(stored));
    }
  });
});

describe("a window's end, which is stored nowhere", () => {
  it("is the start plus the length the operator typed", () => {
    expect(addMinutesToStored("2026-11-24 05:00:00", 240)).toBe("2026-11-24 09:00:00");
    expect(addMinutesToStored("2026-11-24 23:30:00", 60)).toBe("2026-11-25 00:30:00");
  });

  it("round-trips against the length between the two, so neither can drift from the other", () => {
    const start = "2026-11-24 05:00:00";
    for (const minutes of [30, 90, 240, 1440]) {
      expect(minutesBetween(start, addMinutesToStored(start, minutes))).toBe(minutes);
    }
  });
});

/**
 * The lab's calendar, which is the one value on the slot surface that is
 * deliberately not UTC. A date is not an instant, so nothing here converts.
 */
describe("a lab calendar date", () => {
  it("takes a real date and refuses one the calendar does not have", () => {
    expect(labDateOf("2026-11-24")).toBe("2026-11-24");
    expect(labDateOf("  2028-02-29  ")).toBe("2028-02-29");
    for (const raw of ["2026-02-31", "2026-13-01", "2026-02-29", "9999-99-99", "26-11-24", "tuesday", ""]) {
      expect(labDateOf(raw)).toBeNull();
    }
  });

  /**
   * The trap this exists to close. Date.UTC rolls 31 February forward to March
   * without complaining, so a slot silently moved to another day is what the
   * round trip refuses.
   */
  it("refuses a date that would roll forward rather than storing the day it rolled to", () => {
    expect(labDateOf("2026-02-31")).toBeNull();
    expect(labDateOf("2026-03-03")).toBe("2026-03-03");
  });

  it("answers the lab's day and not the host's, for an instant where the two differ", () => {
    // 2026-11-24 16:00 UTC is 2026-11-25 01:00 in the lab.
    expect(labToday(new Date("2026-11-24T16:00:00Z"))).toBe("2026-11-25");
    expect(labToday(new Date("2026-11-24T14:00:00Z"))).toBe("2026-11-24");
  });
});

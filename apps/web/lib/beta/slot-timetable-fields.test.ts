import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import { HALF_HOUR_MINUTES } from "./slot-schedule";
import { BEAM_CURRENTS_NA } from "./slot-step-types";
import {
  readTimetableCadence,
  readTimetableForm,
  type TimetableFormValues,
} from "./slot-timetable-fields";
import { DEFAULT_SLOT_TIMETABLE_SCHEDULES } from "./slot-timetables";

/**
 * THE FORM READING ITS OWN BOXES, which is the half of this surface the browser
 * was being left to do and does not.
 *
 * Every refusal below was a value that reached the server. `abc` typed into a
 * number box is discarded by the control, which leaves the box empty and says
 * nothing at all, so the page has to read what is in front of it.
 *
 * THE MEASUREMENT THIS FILE WAS BUILT ON WAS TAKEN ON A BOX UNIT 148 REMOVED.
 * `10:15` passed Chromium's own `checkValidity()` with `step="1800"` on the time
 * box, so the only thing between it and a 400 was the route. That box is gone
 * with the start time (`뭐하러 시간을 넣었어. 그냥 날짜만 하자.`) and its own
 * cases are gone with it, rather than being kept as tests of a field nothing
 * holds. What the measurement established still decides this file: `step` is a
 * picker interval, `durationMinutes` is still a number box on the same
 * thirty-minute grid, and the grid cases below are now asked of it.
 *
 * Pure throughout, with no database and no request, which is the whole reason
 * this is a lib test and not a thing somebody drives.
 */

/** The e-beam run as the form holds it when it opens: every box filled from the stored row. */
const RATIONED: TimetableFormValues = {
  anchorDate: "2026-11-24",
  everyWeeks: "2",
  durationMinutes: "30",
  beamCurrentNa: "20",
  ebeamLoadingCount: "1",
};

/** A dicing card: two boxes, and three the run has no column for. */
const UNRATIONED: TimetableFormValues = {
  anchorDate: "2026-11-20",
  everyWeeks: "2",
  durationMinutes: "",
  beamCurrentNa: "",
  ebeamLoadingCount: "",
};

function problemsOf(values: TimetableFormValues, shape: "rationed" | "unrationed") {
  const reading = readTimetableForm(values, shape);
  return reading.kind === "problems" ? reading.problems : {};
}

describe("the boxes a standing run's schedule is typed into", () => {
  it("reads a rationed card's five boxes as the schedule they are", () => {
    expect(readTimetableForm(RATIONED, "rationed")).toEqual({
      kind: "schedule",
      schedule: {
        anchorDate: "2026-11-24",
        everyWeeks: 2,
        durationMinutes: 30,
        beamCurrentNa: 20,
        ebeamLoadingCount: 1,
      },
    });
  });

  /** The stored defaults are what the card opens on, so each of them has to read back as itself. */
  it("reads every run's own stored schedule back unchanged", () => {
    for (const [key, schedule] of Object.entries(DEFAULT_SLOT_TIMETABLE_SCHEDULES)) {
      const values: TimetableFormValues = {
        anchorDate: schedule.anchorDate,
        everyWeeks: String(schedule.everyWeeks),
        durationMinutes: schedule.durationMinutes === null ? "" : String(schedule.durationMinutes),
        beamCurrentNa: schedule.beamCurrentNa === null ? "" : String(schedule.beamCurrentNa),
        ebeamLoadingCount:
          schedule.ebeamLoadingCount === null ? "" : String(schedule.ebeamLoadingCount),
      };
      const shape = schedule.durationMinutes === null ? "unrationed" : "rationed";
      expect(readTimetableForm(values, shape), key).toEqual({ kind: "schedule", schedule });
    }
  });

  it("reads an unrationed run's two boxes and names none of the three it has no column for", () => {
    expect(readTimetableForm(UNRATIONED, "unrationed")).toEqual({
      kind: "schedule",
      schedule: {
        anchorDate: "2026-11-20",
        everyWeeks: 2,
        durationMinutes: null,
        beamCurrentNa: null,
        ebeamLoadingCount: null,
      },
    });
  });

  /**
   * A dicing card draws no 가용시간, so a refusal about one would be a refusal
   * about a box nobody can see. The three empty strings here are exactly what
   * such a card holds.
   */
  it("says nothing about the three boxes an unrationed run does not draw", () => {
    expect(problemsOf(UNRATIONED, "unrationed")).toEqual({});
  });
});

/**
 * THE THIRTY-MINUTE GRID, which is the measurement this file exists for, asked
 * of the box that still has one.
 *
 * `사용시간은 30분단위로 조정.` 0043's CHECK on both `duration_minutes` columns
 * and the route's `durationMinutesField` each refuse an off-grid value. The
 * `step` attribute on the box does not, so this is the only thing between the
 * operator and a bare 400.
 */
describe("a run's 가용시간 on the half-hour grid", () => {
  it("refuses a quarter of an hour and names the box it is about", () => {
    expect(problemsOf({ ...RATIONED, durationMinutes: "45" }, "rationed")).toEqual({
      durationMinutes: "betaTimetableProblemDuration",
    });
  });

  /** Every minute of one hour, so the rule is the grid rather than two spellings. */
  it("takes exactly two of the sixty minutes in an hour", () => {
    const taken = Array.from({ length: 60 }, (_unused, minute) => String(minute + 1)).filter(
      (durationMinutes) =>
        readTimetableForm({ ...RATIONED, durationMinutes }, "rationed").kind === "schedule",
    );
    expect(taken).toEqual(["30", "60"]);
  });

  it("takes every multiple of the half hour the lab works in", () => {
    for (const minutes of [HALF_HOUR_MINUTES, HALF_HOUR_MINUTES * 2, HALF_HOUR_MINUTES * 16]) {
      expect(problemsOf({ ...RATIONED, durationMinutes: String(minutes) }, "rationed")).toEqual({});
    }
  });

  it("refuses an allowance that is not a whole number of half hours", () => {
    for (const durationMinutes of ["", "0", "45", "-30", "abc", "30.5"]) {
      expect(problemsOf({ ...RATIONED, durationMinutes }, "rationed"), durationMinutes).toEqual({
        durationMinutes: "betaTimetableProblemDuration",
      });
    }
  });
});

describe("the other boxes a card refuses", () => {
  /**
   * `abc` typed into `<input type="number">` is thrown away by Chromium and the
   * box reads empty, with no bubble and nothing on the page. That empty box is
   * what this sees, and this is the sentence that was missing.
   */
  it("refuses an empty cadence box, which is what a browser leaves after a typed word", () => {
    expect(problemsOf({ ...RATIONED, everyWeeks: "" }, "rationed")).toEqual({
      everyWeeks: "betaTimetableProblemEveryWeeks",
    });
  });

  it("refuses a cadence that is not a whole number of weeks", () => {
    for (const everyWeeks of ["0", "-1", "2.5", "abc", " "]) {
      expect(problemsOf({ ...RATIONED, everyWeeks }, "rationed"), everyWeeks).toEqual({
        everyWeeks: "betaTimetableProblemEveryWeeks",
      });
    }
  });

  it("refuses a current the column does not run at, and takes all six it does", () => {
    for (const na of BEAM_CURRENTS_NA) {
      expect(problemsOf({ ...RATIONED, beamCurrentNa: String(na) }, "rationed"), String(na)).toEqual({});
    }
    for (const beamCurrentNa of ["", "3", "0", "abc"]) {
      expect(problemsOf({ ...RATIONED, beamCurrentNa }, "rationed"), beamCurrentNa).toEqual({
        beamCurrentNa: "betaTimetableProblemBeamCurrent",
      });
    }
  });

  it("refuses a date the calendar does not have", () => {
    for (const anchorDate of ["", "2026-02-31", "2026-13-01", "오늘"]) {
      expect(problemsOf({ ...RATIONED, anchorDate }, "rationed"), anchorDate).toEqual({
        anchorDate: "betaTimetableProblemAnchor",
      });
    }
  });

  /** `settable` and not `required`, so an empty box is an answer rather than a refusal. */
  it("takes an empty loading count as nobody's answer", () => {
    const reading = readTimetableForm({ ...RATIONED, ebeamLoadingCount: "  " }, "rationed");
    expect(reading.kind === "schedule" && reading.schedule.ebeamLoadingCount).toBe(null);
  });

  it("refuses a loading count that is written and is not a count", () => {
    for (const ebeamLoadingCount of ["0", "-1", "1.5", "abc"]) {
      expect(problemsOf({ ...RATIONED, ebeamLoadingCount }, "rationed"), ebeamLoadingCount).toEqual({
        ebeamLoadingCount: "betaTimetableProblemLoadingCount",
      });
    }
  });

  /**
   * EVERY BOX AT ONCE AND NOT THE FIRST BAD ONE. An operator who has mistyped
   * two boxes gets both sentences, because being sent round the form one box at
   * a time is how a form with five of them wastes an afternoon.
   */
  it("names every box that is wrong in one reading", () => {
    expect(
      problemsOf({ ...RATIONED, everyWeeks: "abc", durationMinutes: "45" }, "rationed"),
    ).toEqual({
      everyWeeks: "betaTimetableProblemEveryWeeks",
      durationMinutes: "betaTimetableProblemDuration",
    });
  });

  /** A refused reading carries no schedule, so nothing can draw a count from boxes the card will not save. */
  it("hands back no schedule at all while any box is refused", () => {
    expect(readTimetableForm({ ...RATIONED, durationMinutes: "45" }, "rationed").kind).toBe("problems");
  });

  /** Every message a box can name has to be a sentence this site can print. */
  it("names only dictionary keys, in both languages", () => {
    const refused = problemsOf(
      { anchorDate: "", everyWeeks: "", durationMinutes: "", beamCurrentNa: "", ebeamLoadingCount: "x" },
      "rationed",
    );
    expect(Object.keys(refused).length).toBe(5);
    for (const key of Object.values(refused)) {
      expect(dictionary[key as keyof typeof dictionary]?.ko, String(key)).toBeTruthy();
      expect(dictionary[key as keyof typeof dictionary]?.en, String(key)).toBeTruthy();
    }
  });
});

/**
 * The dates preview reads two boxes and nothing else, which SlotCadence says in
 * the type: a run's dates do not depend on its 가용시간 or its current. A
 * mid-typed allowance must not blank the dates.
 */
describe("the two boxes the dates come out of", () => {
  it("answers out of the cadence alone, with every other box unreadable", () => {
    expect(
      readTimetableCadence({ ...RATIONED, durationMinutes: "45", beamCurrentNa: "" }),
    ).toEqual({ anchorDate: "2026-11-24", everyWeeks: 2 });
  });

  it("answers nothing while either of its own two boxes is not a value yet", () => {
    expect(readTimetableCadence({ ...RATIONED, anchorDate: "" })).toBe(null);
    expect(readTimetableCadence({ ...RATIONED, everyWeeks: "" })).toBe(null);
    expect(readTimetableCadence({ ...RATIONED, everyWeeks: "2.5" })).toBe(null);
    expect(readTimetableCadence({ ...RATIONED, anchorDate: "2026-02-31" })).toBe(null);
  });

  /** The two readings agree about the cadence, so the dates and the save can never disagree about it. */
  it("agrees with the whole reading wherever both can speak", () => {
    const reading = readTimetableForm(RATIONED, "rationed");
    expect(reading.kind === "schedule" && {
      anchorDate: reading.schedule.anchorDate,
      everyWeeks: reading.schedule.everyWeeks,
    }).toEqual(readTimetableCadence(RATIONED));
  });
});

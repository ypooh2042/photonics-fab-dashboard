import { z } from "zod";
import type { DictKey } from "@/lib/i18n";
import { labDateSchema } from "./lab-time";
import { isHalfHourMultiple, type SlotScheduleKind } from "./slot-schedule";
import { BEAM_CURRENTS_NA } from "./slot-step-types";
import type { SlotCadence, SlotTimetableSchedule } from "./slot-timetables";

/**
 * WHAT ONE VALUE OF A STANDING RUN'S SCHEDULE MAY BE, stated once for every
 * party that has to agree about it.
 *
 * `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.`
 *
 * Three parties read these rules. 0040's CHECKs refuse a row that breaks one,
 * the request schema in slot-timetable-commands.ts refuses a post that breaks
 * one, and the form a 공정 관리자 types into has to say which box broke one
 * before the post is made at all. The first two were here from the start. The
 * third is what this module exists for, and the reason it is a module is that
 * the third party is a browser.
 *
 * PURE, WITH NO DATABASE ANYWHERE IN REACH, which is why these schemas moved out
 * of slot-timetable-schedules.ts. That file is the only module issuing SQL
 * against slot_timetable_schedules, and a client component importing a rule out
 * of it would put the module that holds the statements one edit away from a
 * browser bundle. client-bundle-purity.test.ts would still pass, because the
 * connection arrives there as an erased type, and passing a gate is not the same
 * as being right.
 *
 * THE FORM READS THE SAME SCHEMAS THE ROUTE DOES AND NOT A COPY OF THEM. The
 * defect this closes is a second statement drifting from the first: the card
 * leaned on `step="1800"` to keep a start time on the half hour, which is a
 * picker interval and refuses nothing. `10:15` typed into the box therefore
 * passed `checkValidity()`, was posted, and came back as a bare 400 with no
 * sentence anywhere on the page about a thirty-minute grid. Reaching the route's
 * own field schema means there is one rule rather than two.
 *
 * THE BOX THAT DEFECT WAS ABOUT IS GONE, which is worth knowing before anybody
 * reads the paragraph above as describing today's form. Unit 148 removed the
 * start time from a standing run: `뭐하러 시간을 넣었어. 그냥 날짜만 하자.` The
 * argument survives the box, because `durationMinutes` is still a number box on
 * the same thirty-minute grid and `everyWeeks` is still a number box a browser
 * silently empties. The measurement that made the browser the wrong party was
 * taken on the time box, and it is kept here as the reason rather than as a
 * description of a control.
 */

/**
 * A cadence in whole weeks. 1 is weekly and 2 is 격주.
 *
 * NO CEILING, which is slots.ts's argument about the loading count: the lab is
 * the party that knows how often a run goes out, and a limit invented here
 * would refuse a correct value on the day somebody needs it. A run on a very
 * long cadence is a run the preview shows going out rarely, which is a true
 * statement about what the lab asked for.
 */
export const everyWeeksField = z.number().int().positive();

export const durationMinutesField = z.number().int().refine(isHalfHourMultiple, {
  error: "a day's available time has to be a whole number of half hours",
});

export const beamCurrentField = z.literal(BEAM_CURRENTS_NA);

export const loadingCountField = z.number().int().positive();

export const anchorDateField = labDateSchema;

/**
 * The boxes of the form that edits one run, as strings.
 *
 * Flat strings and not a SlotTimetableSchedule, which is SlotFormValues's rule
 * and matters for the same reason: a half-typed cadence is not a number yet, and
 * a box the run does not use holds the empty string rather than a null somebody
 * has to mean.
 */
export interface TimetableFormValues {
  readonly anchorDate: string;
  readonly everyWeeks: string;
  readonly durationMinutes: string;
  readonly beamCurrentNa: string;
  readonly ebeamLoadingCount: string;
}

/** What is wrong with each box, by the box, in the page's own language. */
export type TimetableFormProblems = Partial<Record<keyof TimetableFormValues, DictKey>>;

/**
 * The boxes as the schedule they are, or the boxes that are not one yet.
 *
 * A UNION BECAUSE THE TWO OUTCOMES ARE EXCLUSIVE, and that is what makes the
 * wrong render unwritable. A form that held a schedule and a list of problems at
 * once could draw a `what this would leave behind` count from boxes it has
 * already refused, which is a number about a schedule nobody can save.
 */
export type TimetableFormReading =
  | { readonly kind: "schedule"; readonly schedule: SlotTimetableSchedule }
  | { readonly kind: "problems"; readonly problems: TimetableFormProblems };

/**
 * The two boxes the dates come out of, or nothing while either is not a value
 * yet.
 *
 * ITS OWN PRECONDITION AND NOT THE WHOLE SCHEDULE'S, which SlotCadence says in
 * the type: a run's dates depend on its start and its cadence and on nothing
 * else. So the preview of `what does this produce` answers out of two
 * half-typed boxes rather than waiting for a whole valid schedule, and a
 * mid-typed start time does not blank the dates.
 */
export function readTimetableCadence(values: TimetableFormValues): SlotCadence | null {
  const anchorDate = anchorDateField.safeParse(values.anchorDate);
  const everyWeeks = everyWeeksField.safeParse(Number(values.everyWeeks));
  if (!anchorDate.success || !everyWeeks.success) return null;
  return { anchorDate: anchorDate.data, everyWeeks: everyWeeks.data };
}

/**
 * The whole of what the operator has typed, read against the rules the route
 * and the column each hold.
 *
 * `shape` IS THE RUN'S OWN ANSWER AND NOT THE OPERATOR'S. The registry says
 * whether this run's days ration minutes, so a dicing card draws no 가용시간 and
 * this reports no problem about one: three of these boxes are not on screen for
 * such a run, and a refusal about a box nobody can see is worse than no refusal.
 *
 * It takes `SlotScheduleKind` rather than its own pair of strings, so the
 * registry's answer reaches this without being retyped as a literal on the way.
 *
 * EVERY BOX IS READ AND NOT THE FIRST BAD ONE. An operator who has mistyped the
 * cadence and the 가용시간 should be told both at once, beside each box, rather
 * than told about one and then about the other.
 *
 * A NUMBER BOX ARRIVES AS A STRING AND `Number` IS WHAT TURNS IT INTO ONE,
 * which is where the browser's own silence is caught. `abc` typed into
 * `<input type="number">` is discarded by Chromium and the box reads empty, so
 * the value this sees is `""`, `Number("")` is 0, and `everyWeeksField` refuses
 * it as not positive. That refusal is the sentence the page prints. `Number`
 * answers NaN for a value a browser did keep, which z.number() refuses too.
 */
export function readTimetableForm(
  values: TimetableFormValues,
  shape: SlotScheduleKind,
): TimetableFormReading {
  const problems: TimetableFormProblems = {};

  /** One box, as its value or as a problem recorded against the box it came out of. */
  function read<T>(
    box: keyof TimetableFormValues,
    says: DictKey,
    parsed: { readonly success: true; readonly data: T } | { readonly success: false },
  ): T | undefined {
    if (parsed.success) return parsed.data;
    problems[box] = says;
    return undefined;
  }

  const anchorDate = read(
    "anchorDate",
    "betaTimetableProblemAnchor",
    anchorDateField.safeParse(values.anchorDate),
  );
  const everyWeeks = read(
    "everyWeeks",
    "betaTimetableProblemEveryWeeks",
    everyWeeksField.safeParse(Number(values.everyWeeks)),
  );

  if (shape === "unrationed") {
    return anchorDate === undefined || everyWeeks === undefined
      ? { kind: "problems", problems }
      : {
          kind: "schedule",
          schedule: {
            anchorDate,
            everyWeeks,
            durationMinutes: null,
            beamCurrentNa: null,
            ebeamLoadingCount: null,
          },
        };
  }

  const durationMinutes = read(
    "durationMinutes",
    "betaTimetableProblemDuration",
    durationMinutesField.safeParse(Number(values.durationMinutes)),
  );
  const beamCurrentNa = read(
    "beamCurrentNa",
    "betaTimetableProblemBeamCurrent",
    beamCurrentField.safeParse(Number(values.beamCurrentNa)),
  );

  // An empty box is nobody's answer, which the column holds, rather than a
  // figure to invent. STEP_TYPE_RULES calls the loading count `settable` and not
  // `required`, so declining to name one is an answer and only a box with
  // something unreadable in it is a problem. `Number("")` is 0, which the field
  // refuses as not positive, so the empty case cannot go through the parse.
  const namesLoading = values.ebeamLoadingCount.trim() !== "";
  const loadingCount = namesLoading
    ? read(
        "ebeamLoadingCount",
        "betaTimetableProblemLoadingCount",
        loadingCountField.safeParse(Number(values.ebeamLoadingCount)),
      )
    : null;

  if (
    anchorDate === undefined ||
    everyWeeks === undefined ||
    durationMinutes === undefined ||
    beamCurrentNa === undefined ||
    loadingCount === undefined
  ) {
    return { kind: "problems", problems };
  }

  return {
    kind: "schedule",
    schedule: { anchorDate, everyWeeks, durationMinutes, beamCurrentNa, ebeamLoadingCount: loadingCount },
  };
}

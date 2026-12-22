/**
 * WHICH DAY A 공정 슬롯 IS, AND WHETHER THAT DAY RATIONS MINUTES.
 *
 * `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을 안하는데 뭐하러
 * 시간을 넣었어. 그냥 날짜만 하자.`
 *
 * `CVD/dicing 슬롯은 시작시간/사용시간 받지 않고 날짜만. 예약 가능 시간도 따로
 * 없고, 슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식.`
 *
 * THE AXIS IS WHAT A DAY GIVES AND NOT WHAT SHAPE THE TIME IS. Until unit 148
 * this union split a clock instant from a calendar date, and the first paragraph
 * of this file said an electron-beam slot "is a window on the clock". The owner
 * has said it is not: the lab decides the day and nobody ever fixes the hour, so
 * the instant was a number a form demanded rather than a fact anybody decided.
 * What actually differs between the two members is the only thing that ever
 * differed in behaviour: the e-beam's day hands out a fixed number of minutes
 * and reservations eat into them, and an oxide or dicing day hands out places
 * and refuses nobody.
 *
 * THIS IS STILL THE LEVER FOR THE WHOLE UNIT. Every question that used to be
 * answered with `if (stepType === "cvd")` is answered by narrowing this union
 * once, and the narrowing is what makes the answer available: there is no
 * durationMinutes on an unrationed day to read as zero, and nothing to compare a
 * reservation against. 0043 holds the same split in its columns,
 * slot-step-types.ts says which step types take which member, and slots.ts is
 * where a row becomes one of these.
 *
 * BOTH MEMBERS CARRY onDate, WHICH IS THE WHOLE OF WHAT THIS UNIT BOUGHT. A
 * slot's day used to be reachable two ways, and only one of them was a field:
 * the other was a zone conversion off a stored UTC instant, so a reader who
 * sliced the text instead put an e-beam session opened for half past midnight on
 * the previous day. slot-calendar.ts carried a paragraph warning about it and
 * step-commission.ts carried another. The field is now the only route, so that
 * class of mistake is not guarded against, it is unwritable.
 *
 * Its own module with no database import, for the reason slot-coverage.ts gives:
 * the form that opens a slot is a client component and has to be able to import
 * this.
 */


/**
 * The granularity the operator works in. `사용시간은 30분단위로 조정.`
 *
 * One constant, so the zod schema that refuses an off-grid length, the `step`
 * attribute that stops a browser offering one and the hint that says so cannot
 * disagree about the number. 0043 writes it again in SQL, which is the one place
 * it has to be a literal, and slots.test.ts checks the two against each other.
 *
 * It used to have a companion in seconds, for the `step` of the
 * `<input type="datetime-local">` that took a window's start. There is no such
 * box now, so there is no such constant.
 */
export const HALF_HOUR_MINUTES = 30;

export type SlotSchedule =
  | {
      readonly kind: "rationed";
      /** The lab's calendar date, as `YYYY-MM-DD`. See `onDate` on the other member. */
      readonly onDate: string;
      /**
       * How many minutes this day gives, which is what the operator typed and
       * the whole of what designers may book between them. `가용시간 (분)`.
       * `사용 시간과 슬롯으로 열어줄 시간을 구분 지을 이유가 없음.`
       *
       * NOT A LENGTH OF ANYTHING ON THE CLOCK. It used to be a window's own
       * span, measured from a start, and it is now an allowance for a day with
       * no start at all. Nothing about the arithmetic changed, because nothing
       * ever read the start: `remainingMinutes` has always been this figure
       * minus what is reserved.
       */
      readonly durationMinutes: number;
    }
  | {
      readonly kind: "unrationed";
      /**
       * The lab's calendar date, as `YYYY-MM-DD`. Deliberately not an instant:
       * "the CVD runs on the 24th" is a statement about the lab's calendar, and
       * since unit 148 so is every statement this surface makes about when a
       * slot is.
       */
      readonly onDate: string;
    };

/**
 * NAMED FOR WHAT THE TWO MEMBERS DIFFER BY, which is why one is the other's
 * negation rather than two positive words.
 *
 * `window` and `date` were the old pair and each named a shape of time. Both
 * members now hold a day, so a pair like that would have to name something the
 * members do not differ in. `rationed` and `unrationed` say that the single
 * difference is whether the day has minutes to run out of, which is also the
 * only difference any caller branches on.
 *
 * Not `open`, which was the obvious word for the second member and is the one
 * word this file may not use: slots.ts already calls a slot open when its
 * closed_at is null, and `assertOpen` sits four functions from code that would
 * be narrowing on `kind === "open"`.
 */
export type SlotScheduleKind = SlotSchedule["kind"];

/**
 * The member that rations minutes.
 *
 * Named, because it is what every function that deals in minutes takes as its
 * argument. remainingMinutes asks for one of these rather than for a slot, so
 * asking an unrationed day how many minutes are left does not compile.
 *
 * It was `SlotWindow`, under which name `remainingMinutes(db, id, window)` read
 * as a question about a span on the clock. There is no span.
 */
export type RationedDay = Extract<SlotSchedule, { kind: "rationed" }>;

export function isHalfHourMultiple(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes > 0 && minutes % HALF_HOUR_MINUTES === 0;
}

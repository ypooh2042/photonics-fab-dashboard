import { seatFit, windowsHold, withSeat, type SeatAsk, type SeatCensus } from "./loading-seats";
import type { BookingId } from "./bookings";
import { namesItsRun } from "./slot-timetables";
import type { Slot, SlotId } from "./slots";

/**
 * WHERE EVERY COMMITMENT IN A BROKEN RUN GOES, DECIDED WITHOUT A DATABASE.
 *
 * `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는 경우가
 * 발생할 수 있음. LP oxide 또는 PE oxide의 경우는 다음번 런에 한꺼번에 진행하면
 * 되지만, 이빔의 경우는 시간제한이 있기 때문에 일괄로 미뤄질 수 있음. 의뢰받은
 * 시간순에 따라 한칸씩 미뤄지도록 하기.`
 *
 * Pure, so the spill order is a unit test rather than a scene: slot-deferral.test.ts
 * puts 10, 25 and 10 minutes into two half-hour runs and reads back which run
 * each one lands in, which is the one property of this unit nobody can see on a
 * screen. The command in lib/beta/bookings.ts reads the rows, builds these two
 * shapes, and applies whatever comes back inside its transaction.
 *
 * Every rule below is a decision rather than an implementation detail, and each
 * one is written down where it is made.
 */

/** What this file reads off a slot. */
export type DeferralSlot = Pick<Slot, "id" | "stepType" | "placedBy" | "placedForDate" | "schedule">;

const sameRun = (a: DeferralSlot, b: DeferralSlot): boolean =>
  a.placedBy !== null && a.placedBy === b.placedBy;

/** A placed slot is ordered by which occurrence it is, and a hand-opened one has only its day. */
const turnKey = (slot: DeferralSlot): string => slot.placedForDate ?? slot.schedule.onDate;

/**
 * Whether `to` is somewhere work in `from` may go, by the day and the machine.
 *
 * TWO OCCURRENCES OF ONE RUN COMPARE BY `placed_for_date`, the identity 0025
 * argues for, which does not move when an operator shifts a slot's own day. A
 * hand-opened slot has no such identity, so with one on either side the days
 * themselves compare. The same day is not later.
 *
 * TWO DIFFERENT RUNS OF ONE STEP TYPE ARE TWO MACHINES, LP and PE oxide, so a
 * placed oxide slot never offers the other furnace's. A hand-opened oxide slot
 * records no furnace, so it is offered and the operator decides.
 */
function isLater(from: DeferralSlot, to: DeferralSlot): boolean {
  if (sameRun(from, to)) return turnKey(to) > turnKey(from);
  const otherMachine =
    namesItsRun(from.stepType) && from.placedBy !== null && to.placedBy !== null;
  return !otherMachine && to.schedule.onDate > from.schedule.onDate;
}

/**
 * The slots this one's work may be moved into, soonest first and then the order
 * they were opened in. The caller hands it the open slots of one step type from
 * today on.
 */
export function laterSlots<T extends DeferralSlot>(from: DeferralSlot, open: readonly T[]): readonly T[] {
  return open
    .filter((to) => isLater(from, to))
    .sort((a, b) => (turnKey(a) === turnKey(b) ? a.id - b.id : turnKey(a) < turnKey(b) ? -1 : 1));
}

/**
 * The slots filled in turn when the operator picks none, or null where they have
 * to pick.
 *
 * ONLY WHERE THE MACHINE IS CERTAIN. The lab has one column and one saw, so every
 * later slot of those is that machine. An oxide slot is certain only within its
 * own run, so where that run has nothing ahead, or the work sits in a
 * hand-opened slot, choosing for the operator could put an LP request on a PE
 * day without anybody saying so.
 */
export function inTurnOf<T extends DeferralSlot>(
  from: DeferralSlot,
  later: readonly T[],
): { readonly over: "machine" | "run"; readonly slots: readonly T[] } | null {
  if (!namesItsRun(from.stepType)) return { over: "machine", slots: later };
  const slots = later.filter((to) => sameRun(from, to));
  return slots.length === 0 ? null : { over: "run", slots };
}

/** One booking as the plan needs it. */
export interface DeferrableBooking {
  readonly bookingId: BookingId;
  /** What it took from the run it is leaving. Null for a date slot's booking, which took nothing. */
  readonly reservedMinutes: number | null;
  /**
   * What it would take in the slots that run at another current or under other
   * layout rules, null where that slot cannot price it. A slot not in here takes
   * `reservedMinutes`.
   */
  readonly repriced?: ReadonlyMap<SlotId, number | null>;
  /** Null for a standalone step, which asks for no kind of exposure and so wants no particular seat. */
  readonly seat: SeatAsk | null;
}

/** One later slot, with what it still has to give. */
export interface DeferralTarget {
  readonly slotId: SlotId;
  /** Minutes left, or null for a run that rations none. */
  readonly minutesLeft: number | null;
  /** The seats, or null for a window that states no loading count and so rations none. */
  readonly seats: SeatCensus | null;
}

export interface DeferralMove {
  readonly bookingId: BookingId;
  readonly toSlotId: SlotId;
  /** What it holds there, which is what it was measured against. */
  readonly reservedMinutes: number | null;
}

export interface DeferralPlan {
  readonly moves: readonly DeferralMove[];
  /** The bookings no target has room for. A plan holding any of these is not applied. */
  readonly stranded: readonly BookingId[];
}

/** One target as the plan fills it, which is the target's own figures minus what has been seated in it so far. */
interface Room {
  readonly slotId: SlotId;
  readonly minutesLeft: number | null;
  readonly seats: SeatCensus | null;
}

/** Minutes one booking takes in one slot, or `unpriceable`, which is not the null of a slot that rations nothing. */
export type MinutesInSlot = number | null | "unpriceable";

/** The plan's figure and the one the operator is shown before the press, so the two are one answer. */
export function minutesIn(slotId: SlotId, booking: DeferrableBooking): MinutesInSlot {
  const repriced = booking.repriced?.get(slotId);
  return repriced === undefined ? booking.reservedMinutes : (repriced ?? "unpriceable");
}

/**
 * Whether this booking goes into what is left of this occurrence.
 *
 * ROOM IS BOTH CEILINGS. A window rations minutes and it rations seats, and the
 * owner's reason for the e-beam not going in one go names the first (`시간제한이
 * 있기 때문에`) while the seat rule is the second. A target with no `seats`
 * rations no seats and a target with no `minutesLeft` rations no minutes, which
 * is the same reading those nulls have everywhere else in this unit.
 *
 * A booking with no `seat` takes none, and a booking with no
 * `reservedMinutes` took no minutes from the run it is leaving, so neither is
 * measured against a ceiling it was never under. One nobody can price for this
 * slot does not go in, because there is no figure to set aside for it.
 *
 * A CHIP WHOSE THICKNESS NOBODY HAS SAID GOES IN ONLY WHERE A WINDOW IS FREE FOR
 * IT ALONE. The booking gate refuses one outright and asks for the figure; this
 * work was already accepted, so refusing it here would strand it over a blank. But
 * `seatFit` leaves that chip to its caller and passes it, and three of them went
 * into the two windows of one loading. `windowsHold` already counts it as a group
 * of its own.
 */
function fits(room: Room, booking: DeferrableBooking): boolean {
  const minutes = minutesIn(room.slotId, booking);
  if (minutes === "unpriceable") return false;
  const withinMinutes = room.minutesLeft === null || minutes === null || minutes <= room.minutesLeft;
  const hasSeat =
    room.seats === null ||
    booking.seat === null ||
    (seatFit(room.seats, booking.seat) === null && windowsHold(withSeat(room.seats, booking.seat)));
  return withinMinutes && hasSeat;
}

/**
 * The occurrence with this booking in it.
 *
 * SEATS ARE CONSUMED THROUGH withSeat, so this module holds no arithmetic of its
 * own about what a loading is and the refusal and the plan cannot come to
 * disagree about it.
 */
function seated(room: Room, booking: DeferrableBooking, minutes: number | null): Room {
  return {
    slotId: room.slotId,
    minutesLeft:
      room.minutesLeft === null || minutes === null ? room.minutesLeft : room.minutesLeft - minutes,
    seats:
      room.seats === null || booking.seat === null
        ? room.seats
        : withSeat(room.seats, booking.seat),
  };
}

/**
 * Where each of these bookings goes, and which of them nowhere does.
 *
 * THE BOOKINGS GO IN THE ORDER THEY WERE ASKED. `의뢰받은 시간순에 따라.` The
 * caller orders them by created_at; this function takes the order it is given and
 * sorts nothing, which is what keeps "first asked, first moved" a fact about the
 * read rather than a second rule here that could disagree with it.
 *
 * FIRST FIT OVER THE TARGETS IN DATE ORDER. `한칸씩 미뤄지도록` is one place at a
 * time: a booking takes the earliest occurrence that has room for it, and when
 * one fills, the rest spill into the one after.
 *
 * First fit and not next fit, which is the one choice here a reader might not
 * make the same way. Next fit never looks back, so a long exposure that cannot
 * fit the first occurrence would push every shorter one behind it into the second
 * -- measured in the test below, 10 + 25 + 10 minutes into two half-hour runs
 * puts the first and the third in the first run and only the second in the next,
 * where next fit would move two of the three a fortnight further out for no
 * reason.
 *
 * FIRST FIT IS NOT MAXIMAL, AND THAT COSTS SOMETHING REAL. Taking the asked
 * order as given means an order exists that places a set this one strands, and a
 * stranded set aborts the whole command. Measured by a second reader, both ways
 * it can happen. On seats: three plain and two aligned into an empty one-loading
 * run plus a run whose aligned seats are already gone strands one commitment
 * asked plain-first and none asked aligned-first, because the plain chips eat the
 * aligned-capable seats on the way past. On minutes: 10 then 30 into runs with 30
 * and 10 minutes left strands the second, where 30 then 10 strands nothing.
 *
 * It is left this way because the order is the owner's rule rather than this
 * module's choice -- `의뢰받은 시간순에 따라` -- and a pass that repacked to fit
 * more would be deciding that fairness is a tie-break. What this module owes
 * instead is not to overclaim, so `deferral_next_run_full` says the slots cannot
 * hold it *in the order asked* rather than that there is no room.
 *
 * AN OXIDE OR DICING RUN TAKES EVERYTHING IN ONE GO as a consequence rather than
 * as a second rule. A date slot rations no minutes and states no loading count,
 * so every booking fits the first target and nothing spills. `LP oxide 또는 PE
 * oxide의 경우는 다음번 런에 한꺼번에 진행하면 되지만.`
 */
export function planDeferral(
  bookings: readonly DeferrableBooking[],
  targets: readonly DeferralTarget[],
): DeferralPlan {
  // The targets' own figures, which this fills in as it goes. The caller's
  // values are never touched: each occurrence is replaced by a new Room as a
  // booking lands in it.
  const room: Room[] = targets.map((target) => ({
    slotId: target.slotId,
    minutesLeft: target.minutesLeft,
    seats: target.seats,
  }));

  const moves: DeferralMove[] = [];
  const stranded: BookingId[] = [];

  for (const booking of bookings) {
    const index = room.findIndex((occurrence) => fits(occurrence, booking));
    const minutes = index === -1 ? "unpriceable" : minutesIn(room[index].slotId, booking);
    if (minutes === "unpriceable") {
      stranded.push(booking.bookingId);
      continue;
    }
    moves.push({ bookingId: booking.bookingId, toSlotId: room[index].slotId, reservedMinutes: minutes });
    room[index] = seated(room[index], booking, minutes);
  }

  return { moves, stranded };
}

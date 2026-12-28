import type Database from "better-sqlite3";
import { EXPOSURE_KINDS, exposureKindOfStored } from "./exposure-alignment";
import { AccountError } from "./errors";
import type { FlowStepId } from "./flows";
import { seatCensus, seatsFor, seatsInAll, takenInAll, windowsHold, type SeatAsk } from "./loading-seats";
import type { SlotSchedule } from "./slot-schedule";
import type { SlotStepType } from "./slot-step-types";
import type { Slot } from "./slots";
import { readSubstrateThicknessUm } from "./substrate-thickness-read";

/**
 * What the bookings table answers to the modules that own the rows it points
 * at.
 *
 * A booking references a flow step and a slot, so the two modules that own
 * those tables have to be able to ask whether changing a row would break a
 * promise. They cannot import lib/beta/bookings.ts to ask: that module imports
 * both of them for the step, the slot and their id schemas, and a cycle through
 * a module-level `z.discriminatedUnion` is not a style question but a crash,
 * because the schema is built during evaluation and would read an id schema
 * whose own declaration had not run yet. Which module crashes depends on which
 * one the app happens to import first.
 *
 * So this file is the referential half of bookings and nothing else. It is
 * read-only, and lib/beta/bookings.ts uses it too rather than restating the sum.
 * Two files name the bookings table and that is stated here rather than claimed
 * away: the alternative was a crash or a duplicated id schema.
 *
 * WHICH SIBLINGS IT IMPORTS AT RUN TIME, which this paragraph used to say was
 * none. That was already untrue of errors.ts, and the seat guard below adds
 * exposure-alignment.ts for the exposure kinds, loading-seats.ts for the seat
 * arithmetic and substrate-thickness-read.ts for a chip's thickness. None of them
 * reaches flows.ts, slots.ts or bookings.ts, which are the three
 * modules that import this one, so the cycle this file exists to avoid cannot
 * form through them. booking-guards.test.ts walks the graph out of here and
 * looks for this file's own importers in it, rather than leaving the claim to be
 * believed.
 */

export interface BookedTotals {
  readonly bookings: number;
  /**
   * The minutes given out, which is zero for a slot that rations none. 0013
   * made reserved_minutes nullable for exactly that case and SUM skips a NULL,
   * so a date slot's bookings count here and contribute nothing, which is the
   * truth about them.
   */
  readonly reservedMinutes: number;
}

/** What a slot has already given out. One statement, so remaining minutes and the edit guard cannot disagree about it. */
export function bookedTotals(db: Database.Database, slotId: number): BookedTotals {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS bookings, COALESCE(SUM(reserved_minutes), 0) AS minutes
         FROM bookings WHERE slot_id = ?`,
    )
    .get(slotId) as { bookings: number; minutes: number };
  return { bookings: row.bookings, reservedMinutes: row.minutes };
}

/**
 * One commitment a slot is holding, with what it took from the window and what
 * kind of exposure it asked for.
 *
 * Unbranded ids, which is the idiom bookedTotals takes its slot id in one
 * function up and for the same reason: branding would mean importing
 * lib/beta/bookings.ts's BookingId, and the caller that wants the brand is the
 * caller that already has it.
 */
export interface SlotCommitment {
  readonly bookingId: number;
  /** What the booking is about, the one of the two it names. */
  readonly stepId: number | null;
  readonly commissionId: number | null;
  /** Null for a booking into a date slot, which reserves nothing because the slot rations nothing. */
  readonly reservedMinutes: number | null;
  /** Null for a booking of a step that is no electron-beam exposure, which takes no seat. */
  readonly seat: SeatAsk | null;
}

/**
 * One column of the e-beam step one booking `b` is for: the step it names, or
 * its body's exposure member. NULL for a booking with neither.
 *
 * ONE FRAGMENT FOR BOTH STATEMENTS THAT COUNT SEATS, this file's and
 * `slotContentsFor`'s in lib/beta/bookings.ts, so the gate and the operator's
 * card read the kind off the same row. A subquery rather than a join, so a body
 * can never come back as two rows.
 */
const bookedExposure = (column: "planned_params" | "chip_id" | "position") => `(
  SELECT e.${column} FROM flow_steps e
   WHERE e.step_type = 'ebeam_litho'
     AND (e.id = b.flow_step_id OR e.commission_id = b.commission_id)
   ORDER BY e.position LIMIT 1)`;

export const BOOKED_EXPOSURE_PARAMS = bookedExposure("planned_params");

/**
 * Everything one slot is holding, in the order the lab was asked.
 *
 * ONE STATEMENT FOR EVERY READER THAT NEEDS IT, and there are three of them: the
 * seat census and the deferral in lib/beta/bookings.ts, and the edit guard
 * below. They ask the same question, and a second statement of it would be a
 * second place to forget the ORDER BY, which for the deferral is `의뢰받은 시간순에
 * 따라` and is the whole of the spill order.
 *
 * HERE RATHER THAN IN lib/beta/bookings.ts, WHERE IT WAS. The edit guard needs
 * it and may not import that module, for the reason at the top of this file, so
 * the read belongs on this side of that line. It is this file's charter either
 * way: a booking's subject is a reference, and what a slot holds is a question
 * about those references.
 *
 * It names `flow_steps`, which is a second table for this file to name and is
 * stated rather than claimed away, exactly as naming `bookings` twice is. The
 * kind of exposure is the booked e-beam step's own answer, which
 * exposure-alignment.ts reads; the alternative was a third module issuing SQL
 * against the steps so that neither of these two would have to.
 */
export function commitmentsIn(db: Database.Database, slotId: number): readonly SlotCommitment[] {
  const rows = db
    .prepare(
      `SELECT b.id, b.flow_step_id, b.commission_id, b.reserved_minutes, ${BOOKED_EXPOSURE_PARAMS} AS exposure_params,
              ${bookedExposure("chip_id")} AS chip_id, ${bookedExposure("position")} AS position
         FROM bookings b
        WHERE b.slot_id = ?
        ORDER BY b.created_at, b.id`,
    )
    .all(slotId) as {
    id: number;
    flow_step_id: number | null;
    commission_id: number | null;
    reserved_minutes: number | null;
    exposure_params: string | null;
    chip_id: number | null;
    position: number | null;
  }[];
  return rows.map((row) => {
    const kind = exposureKindOfStored(row.exposure_params);
    return {
      bookingId: row.id,
      stepId: row.flow_step_id,
      commissionId: row.commission_id,
      reservedMinutes: row.reserved_minutes,
      seat:
        kind === null || row.chip_id === null
          ? null
          : { kind, thicknessUm: readSubstrateThicknessUm(db, row.chip_id, row.position) },
    };
  });
}

/**
 * Refuses a prep step's move to another substrate thickness, or its deletion,
 * while the chip holds a seat in a loading. It is the rule that keeps a booked
 * exposure's kind: the windows were counted for this thickness.
 */
export function assertChipUnseated(db: Database.Database, chipId: number): void {
  const row = db
    .prepare(
      `SELECT b.slot_id FROM bookings b
         JOIN slots s ON s.id = b.slot_id AND s.ebeam_loading_count IS NOT NULL
         LEFT JOIN flow_steps f ON f.id = b.flow_step_id AND f.step_type = 'ebeam_litho'
         LEFT JOIN commissions m ON m.id = b.commission_id
        WHERE COALESCE(f.chip_id, m.chip_id) = ?`,
    )
    .get(chipId) as { slot_id: number } | undefined;
  if (row !== undefined) throw new AccountError("commission_booked", { slotId: row.slot_id });
}

/**
 * Refuses the removal of a step a booking names, directly or through the
 * commission it is a member of.
 *
 * The rule 0009 explains, narrowed to the half a warning cannot cover. Deleting
 * a booked step hands an operator's minutes back with nobody told, and there is
 * no figure anybody could be shown afterwards, because the work the reservation
 * described is gone. Cancelling the booking is how a designer takes the step
 * back, and it is a thing they do on purpose.
 *
 * IT NO LONGER GUARDS `setStep`, which is where this was also called until the
 * owner asked for the boxes back. Rewriting a booked step's parameters leaves
 * the reservation describing a recipe that no longer exists, which is true and
 * is now reported to both parties rather than refused: `holdWarnings` in
 * lib/beta/bookings.ts re-prices the row and setStep's own comment says why that
 * is the better of the two answers. So one caller is left, and the argument it
 * passes is the one its own row already holds.
 *
 * THE COMMISSION ARM IS WHY 0010 MOVED THE UNIQUENESS. One booking covers a
 * resist coating, an exposure and an etch, and only the exposure's dose set the
 * reserved minutes. A guard that looked at the booked row alone would let the
 * coating and the etch be deleted out from under the body, so the facility
 * would be promised three steps and handed one. The commission id is
 * the caller's to pass because it is already on the row the caller read, which
 * keeps this module free of any join back to flow_steps.
 */
export function assertStepUnbooked(
  db: Database.Database,
  stepId: FlowStepId,
  commissionId: number | null,
): void {
  const row = db
    .prepare(
      `SELECT slot_id FROM bookings
        WHERE flow_step_id = ? OR (commission_id IS NOT NULL AND commission_id = ?)`,
    )
    .get(stepId, commissionId) as { slot_id: number } | undefined;
  if (row !== undefined) throw new AccountError("step_booked", { slotId: row.slot_id });
}

/**
 * Refuses a change to the layout a chip names while a booking priced itself
 * off that layout.
 *
 * The rule above, asked about the other input to the same frozen figure.
 * preflightBooking reads the chip's layout, checks it against the slot's
 * requirement set and prices the exposure from the pattern area the analyzer
 * measured on it, and the accepted booking then freezes the minutes on its own
 * row. Swapping the layout underneath that leaves a reservation describing an
 * area that is no longer on the chip, which overruns somebody else's window as
 * quietly as rewriting a booked dose would. Cancelling the booking is how a
 * designer takes the geometry back, exactly as it is for a booked step.
 *
 * NOT EVERY BOOKING COUNTS, which is where this differs from the step guard. A
 * booking into a date slot reserves nothing, because 0013 made the oxide and
 * dicing runs dates and nothing about a place in a day's run was read off the
 * layout. So a dicing date does not freeze a chip's GDS.
 *
 * RESERVED MINUTES ARE THE WHOLE TEST, and the requirement set needs no clause
 * of its own even though checkLayoutFit read the layout too. The slots table
 * ties every requirement set to the e-beam, an e-beam slot is a window, and
 * `bookings_hold_matches_slot_insert` refuses a booking into a window that
 * reserves no minutes. Measured: an attempt to write that row for a test came
 * back `a booking reserves minutes only in a slot that rations them`. A second
 * clause for the set would therefore be a condition no row can be in, which
 * reads to the next person as a case this guard draws.
 *
 * IT JOINS flow_steps, WHICH NOTHING ELSE IN THIS FILE DOES. A booking's
 * subject is a step or a body and the question here is which chip that subject
 * sits on, so the join is the question rather than a convenience.
 * assertStepUnbooked takes the commission id as an argument precisely to avoid
 * this join, and it can because its caller has already read the step's row;
 * this one's caller holds a chip and no subject at all.
 */
export function assertChipLayoutUnpriced(db: Database.Database, chipId: number): void {
  const row = db
    .prepare(
      `SELECT b.slot_id FROM bookings b
         LEFT JOIN flow_steps f ON f.id = b.flow_step_id
         LEFT JOIN commissions m ON m.id = b.commission_id
        WHERE COALESCE(f.chip_id, m.chip_id) = ?
          AND b.reserved_minutes IS NOT NULL`,
    )
    .get(chipId) as { slot_id: number } | undefined;
  if (row !== undefined) throw new AccountError("chip_layout_booked", { slotId: row.slot_id });
}

/** The same rule, asked about the body rather than about one of its members, which is what deleting a commission needs. */
export function assertCommissionUnbooked(db: Database.Database, commissionId: number): void {
  const row = db.prepare("SELECT slot_id FROM bookings WHERE commission_id = ?").get(commissionId) as
    | { slot_id: number }
    | undefined;
  if (row !== undefined) throw new AccountError("commission_booked", { slotId: row.slot_id });
}

/**
 * What an edit to a slot may not do to the bookings already in it.
 *
 * THE ANSWER IS THE OPPOSITE OF THE ONE CLOSING GETS, and the asymmetry is the
 * point. Closing withdraws the offer of a slot and leaves the promises made
 * inside it standing, which is why the opener may close one without holding the
 * grant: the grant gates committing equipment, not giving it back. Editing
 * restates what the lab will run, and a restatement that contradicts a promise
 * already made is the one thing an operator must not be able to do quietly.
 *
 * Three facts are guarded and which day the slot is on deliberately is not. A
 * booking was accepted against a day's 가용시간, matched against a step type and
 * seated in a loading, so none of the three may move out from under it. Moving
 * the day is the operator saying the run shifted, which is a true thing that
 * happens and is what a slot's own date is for.
 *
 * The step type is checked first, because it is the one that decides whether
 * there are minutes at all: the registry maps a step type to a schedule member,
 * so a step type that has not moved means the comparison below is comparing a
 * rationed day's 가용시간 against another's. An unrationed day's bookings hold no
 * minutes, so there is no figure an edit could cut below and nothing for that
 * comparison to do.
 *
 * THE LOADING COUNT IS THE THIRD FACT AND IT BECAME ONE ONLY WHEN A DAY STARTED
 * RATIONING SEATS. `정렬 노광 칩은 1로딩당 2개, 일반 노광 칩은 1로딩당 4개.`
 * Lowered under what the slot already holds, it promises chips a holder with
 * that many seats cannot take, and nobody is told: the only sign of it is the
 * operator's own holdings block reading `정렬 노광 3 / 2`.
 *
 * CLEARING IT IS ALLOWED, DELIBERATELY. A slot that states no loading count
 * rations no seats, which is the reading that column has everywhere else in this
 * unit, so an operator emptying the box leaves no ceiling for the bookings to be
 * over and this refuses nothing.
 *
 * THE TEST IS "CANNOT SEAT WHAT IT HOLDS" AND NOT "HAS NO ROOM LEFT", which is
 * why seatFit is not the function used here. A slot whose every seat is taken is
 * keeping every promise it made, so an edit that restates its count has to go
 * through; the comparison is strict for that reason and not by accident. The
 * slot's own total is asked before either kind, which is seatFit's order and
 * its reason: a kind's figures read as though the other kind still had room, and
 * once every seat is gone that is not true.
 */
export function assertSlotEditKeepsBookings(
  db: Database.Database,
  slot: Slot,
  next: {
    readonly schedule: SlotSchedule;
    readonly stepType: SlotStepType;
    readonly ebeamLoadingCount: number | null;
  },
): void {
  const booked = bookedTotals(db, slot.id);
  if (booked.bookings === 0) return;

  if (next.stepType !== slot.stepType) {
    throw new AccountError("slot_edit_breaks_bookings", {
      stepType: next.stepType,
      bookings: booked.bookings,
    });
  }
  if (next.schedule.kind === "rationed" && next.schedule.durationMinutes < booked.reservedMinutes) {
    throw new AccountError("slot_edit_breaks_bookings", {
      durationMinutes: next.schedule.durationMinutes,
      bookedMinutes: booked.reservedMinutes,
    });
  }

  if (next.ebeamLoadingCount === null) return;

  const census = seatCensus(
    next.ebeamLoadingCount,
    commitmentsIn(db, slot.id)
      .map((held) => held.seat)
      .filter((seat) => seat !== null),
  );
  const every = seatsInAll(census);
  const takenEverywhere = takenInAll(census);
  if (takenEverywhere > every) {
    throw new AccountError("slot_edit_breaks_bookings", {
      ebeamLoadingCount: next.ebeamLoadingCount,
      seats: every,
      taken: takenEverywhere,
    });
  }
  for (const kind of EXPOSURE_KINDS) {
    const seats = seatsFor(census, kind);
    if (census.taken[kind] > seats) {
      throw new AccountError("slot_edit_breaks_bookings", {
        ebeamLoadingCount: next.ebeamLoadingCount,
        exposureKind: kind,
        seats,
        taken: census.taken[kind],
      });
    }
  }
  // Only of a count this edit lowers or first states. A chip whose thickness has
  // since gone unknown can leave the count as it stands short of windows, and an
  // edit to something else is not what broke that.
  const lowered = slot.ebeamLoadingCount === null || next.ebeamLoadingCount < slot.ebeamLoadingCount;
  if (lowered && !windowsHold(census)) {
    throw new AccountError("slot_edit_breaks_bookings", { ebeamLoadingCount: next.ebeamLoadingCount });
  }
}

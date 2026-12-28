import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { BOOKED_EXPOSURE_PARAMS, bookedTotals, commitmentsIn, type SlotCommitment } from "./booking-guards";
import {
  isClear,
  layoutWarnings,
  type BookingBlock,
  type BookingPreflight,
  type BookingWarning,
  type SlotRations,
} from "./booking-verdict";
import { AccountError } from "./errors";
import { COMMISSION_EXPOSURE } from "./commissions";
import {
  EXPOSURE_KIND_DEFAULT,
  exposureKindOf,
  exposureKindOfStored,
  type ExposureKind,
} from "./exposure-alignment";
import { readSubstrateThicknessUm } from "./substrate-thickness-read";
import { seatCensus, seatFit, type SeatCensus } from "./loading-seats";
import {
  SELECT_PLACEABLE,
  commissionIdSchema,
  exposurePlansOf,
  flowStepIdSchema,
  placeableStepFrom,
  readChipFlowAsRunner,
  readOwnCommission,
  readOwnStep,
  type Chip,
  type ChipFlow,
  type ChipId,
  type CommissionId,
  type FlowStep,
  type FlowStepId,
  type PlaceableStep,
} from "./flows";
import type { UserId } from "./ids";
import type { LayoutLayer } from "./layout-analysis";
import { layoutLayersAsRunner, readLayoutLayers } from "./layouts";
import {
  checkLayoutFit,
  exposedGroupLayers,
  exposuresOf,
  reserveExposure,
  type ExposureReservation,
  type FitCheck,
  type GdsLayerId,
} from "./slot-fit";
import { requirementSet, type SlotRequirementSet } from "./slot-requirements";
import { slotHeadingKey } from "./slot-naming";
import type { DeferralPickRow, PickRow } from "./slot-pick-naming";
import { SLOT_STEP_FLOW_TYPE } from "./slot-coverage";
import { pickKey } from "./defer-pick";
import type { RationedDay } from "./slot-schedule";
import { slotIntake } from "./slot-step-types";
import {
  inTurnOf,
  minutesIn,
  planDeferral,
  type DeferrableBooking,
  type DeferralTarget,
  type MinutesInSlot,
} from "./slot-deferral";
import {
  asSlotRunner,
  laterSlotsOf,
  listOpenSlots,
  readBookableSlot,
  readSlotToDefer,
  slotIdSchema,
  type Slot,
  type SlotId,
  type SlotRunner,
} from "./slots";
import type { PersonNames } from "./person-name";
import { asOperatorCaller, type ActiveCaller, type OperatorCaller } from "./session";
import type { StepType } from "./step-registry";

/** Re-exported from slot-coverage.ts, which owns it, so the write path and its tests keep one import site. */
export { SLOT_STEP_FLOW_TYPE };

/**
 * The only module that issues SQL against bookings, and the only place a
 * designer's step meets an operator's slot.
 *
 * Everything the operator guarantees is decided here. A slot's requirements are
 * checked at this boundary and nowhere else: upload stays permissive, a layout
 * that satisfies no slot is still a perfectly good layout, and a flow nobody
 * books is bound by none of it. That is not a convenience, it is the program's
 * premise. Most work in this lab never goes through a slot.
 */

declare const bookingIdBrand: unique symbol;
export type BookingId = number & { readonly [bookingIdBrand]: true };

export const bookingIdSchema: z.ZodType<BookingId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as BookingId);

export {
  BOOKING_BLOCK_KEYS,
  BOOKING_WARNING_KEYS,
  isClear,
  type BookingBlock,
  type BookingBlockKind,
  type BookingHoldView,
  type BookingPreflight,
  type BookingWarning,
  type BookingWarningKind,
  type SlotRations,
} from "./booking-verdict";

/**
 * What a booking is about: one standalone step, or one commission.
 *
 * A sum type and not two nullable ids on one shape, so a caller cannot hold a
 * booking that is about both or about neither. 0010's CHECK says the same thing
 * in the column, which is where it holds when a future route forgets.
 *
 * This is also the thing a designer picks a slot for, so it travels on the wire
 * and through the preflight unchanged.
 */
export type BookingSubject =
  | { readonly kind: "step"; readonly stepId: FlowStepId }
  | { readonly kind: "commission"; readonly commissionId: CommissionId };

export const bookingSubjectSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("step"), stepId: flowStepIdSchema }),
  z.object({ kind: z.literal("commission"), commissionId: commissionIdSchema }),
]);

export interface Booking {
  readonly id: BookingId;
  readonly subject: BookingSubject;
  readonly slotId: SlotId;
  readonly bookedBy: UserId;
  /**
   * Frozen at the moment the commitment was made. 0009 says why this one number
   * is stored rather than re-derived.
   *
   * Null for a booking into a date slot, which rations nothing and therefore has
   * no figure to freeze. The trigger on bookings is what ties the two together,
   * so this is null exactly when the slot named rations no minutes.
   */
  readonly reservedMinutes: number | null;
  /**
   * The run this booking was moved out of and when the lab moved it, or null for
   * one that has never moved.
   *
   * ONE VALUE RATHER THAN TWO NULLABLE FIELDS, which is this file's own idiom for
   * BookingHoldView and for the same reason: the two columns are one fact, 0027's
   * paired CHECK says so in the database, and a shape with two nullable fields
   * would hold the fourth combination that means nothing.
   */
  readonly deferredFrom: { readonly slotId: SlotId; readonly at: string } | null;
  readonly createdAt: string;
}

interface BookingRow {
  id: number;
  flow_step_id: number | null;
  commission_id: number | null;
  slot_id: number;
  booked_by: number;
  reserved_minutes: number | null;
  deferred_from_slot_id: number | null;
  deferred_at: string | null;
  created_at: string;
}

const SELECT_BOOKINGS = `
  SELECT id, flow_step_id, commission_id, slot_id, booked_by, reserved_minutes,
         deferred_from_slot_id, deferred_at, created_at
    FROM bookings`;

/**
 * The two columns read back as the one fact they are.
 *
 * 0010's CHECK makes exactly one of them non-null, so the else arm is reachable
 * only by a row that constraint could not have accepted. It throws rather than
 * returning a half-booking, because a booking about nothing has already
 * consumed an operator's minutes and the page that drew it would be lying about
 * whose work is in that window.
 */
function subjectFrom(row: Pick<BookingRow, "id" | "flow_step_id" | "commission_id">): BookingSubject {
  if (row.flow_step_id !== null)
    return { kind: "step", stepId: row.flow_step_id as FlowStepId };
  if (row.commission_id !== null) {
    return {
      kind: "commission",
      commissionId: row.commission_id as CommissionId,
    };
  }
  throw new AccountError("internal", { bookingId: row.id });
}

function bookingFrom(row: BookingRow): Booking {
  return {
    id: row.id as BookingId,
    subject: subjectFrom(row),
    slotId: row.slot_id as SlotId,
    bookedBy: row.booked_by as UserId,
    reservedMinutes: row.reserved_minutes,
    // 0027's CHECK makes the two columns null together or set together, so
    // reading the pair off either one is reading one fact. The condition is on
    // the timestamp because that is the half the type needs non-null.
    deferredFrom:
      row.deferred_at === null || row.deferred_from_slot_id === null
        ? null
        : { slotId: row.deferred_from_slot_id as SlotId, at: row.deferred_at },
    createdAt: row.created_at,
  };
}

/**
 * The day's bookable minutes that nobody has taken, computed on every read
 * rather than stored, which is the one definition this number has.
 *
 * IT TAKES A RATIONED DAY AND NOT A SLOT, which is the point of
 * slot-schedule.ts's union. Asking an unrationed day how many minutes are left
 * is not a question with a wrong answer, it is not a question, and a caller
 * holding a bare Slot has to narrow before it can ask. Returning zero for one
 * was the shape this replaces, and zero reads as "full" on every screen that
 * shows it.
 */
export function remainingMinutes(db: Database.Database, slotId: SlotId, day: RationedDay): number {
  return day.durationMinutes - bookedTotals(db, slotId).reservedMinutes;
}

/**
 * The seats one day's loadings have and what is already in them, or null for a
 * slot that states no loading count.
 *
 * A SLOT WITH NO LOADING COUNT RATIONS NO SEATS, which is what `rationsOf`
 * already answers for an unrationed day and for the same reason: nobody has
 * answered, so nothing is refused. Backfilling a 1 onto a day somebody has
 * already run would invent a fact about it, and refusing a designer's booking on
 * an invented figure is the one failure this boundary exists to prevent.
 *
 * And the other half out loud, because it is why the null case exists at all:
 * the figure is settable rather than required. The column arrived in 0025, so
 * every e-beam row opened before it has nobody's answer, and 0025 chose that
 * deliberately over a default. An unrationed day answers null too, from the same
 * check, because only the machine that gets loaded carries the column.
 */
export function seatCensusOf(db: Database.Database, slot: Slot): SeatCensus | null {
  if (slot.ebeamLoadingCount === null) return null;
  const seated = commitmentsIn(db, slot.id)
    .map((held) => held.seat)
    .filter((seat) => seat !== null);
  return seatCensus(slot.ebeamLoadingCount, seated);
}

/** What one open slot still has to give, which is the union a picker shows and an unrationed day's answer to it. */
export function rationsOf(db: Database.Database, slot: Slot): SlotRations {
  return slot.schedule.kind === "rationed"
    ? {
        kind: "minutes",
        remainingMinutes: remainingMinutes(db, slot.id, slot.schedule),
        durationMinutes: slot.schedule.durationMinutes,
      }
    : { kind: "unlimited" };
}

/**
 * The booking that names this subject, or none.
 *
 * One statement over both columns rather than one per kind, because "is this
 * already booked" is one question and the eligibility stage asks it once.
 */
function bookingOfSubject(
  db: Database.Database,
  subject: BookingSubject,
): Booking | null {
  const row = db
    .prepare(
      subject.kind === "step"
        ? `${SELECT_BOOKINGS} WHERE flow_step_id = ?`
        : `${SELECT_BOOKINGS} WHERE commission_id = ?`,
    )
    .get(subject.kind === "step" ? subject.stepId : subject.commissionId) as
    BookingRow | undefined;
  return row === undefined ? null : bookingFrom(row);
}

/** Every booking against one chip, whether it names a standalone step or a commission. */
export function bookingsOfChip(chipId: ChipId): readonly Booking[] {
  const rows = getDb()
    .prepare(
      `${SELECT_BOOKINGS}
        WHERE flow_step_id IN (SELECT id FROM flow_steps WHERE chip_id = ?)
           OR commission_id IN (SELECT id FROM commissions WHERE chip_id = ?)`,
    )
    .all(chipId, chipId) as BookingRow[];
  return rows.map(bookingFrom);
}

/** A slot a designer could book into, with the facts the editor's picker has to show. */
export interface OfferedSlot {
  readonly slot: Slot;
  /** What it still has to give. Minutes for a rationed day, no limit for an unrationed one, and never a number standing in for the second. */
  readonly rations: SlotRations;
  /** The flow step type this slot runs, bridged here so no page reads SLOT_STEP_FLOW_TYPE itself. */
  readonly takesStepType: StepType;
  /**
   * Whether this window takes a commission or a standalone step, bridged for
   * the same reason.
   *
   * It is what lets the panel offer a designer exactly the windows their
   * subject can go into, rather than offering an e-beam window to a loose
   * exposure and letting the server refuse it. The server refuses it anyway.
   */
  readonly takesCommission: boolean;
  /**
   * The seats this slot's loadings hold and what is already in them, or null
   * for one stating no loading count and for every unrationed day. It travels to
   * the picker so the dialog can ask `seatFit` the same question this file's gate
   * asks, with the same figures, rather than posting a preflight per row.
   */
  readonly census: SeatCensus | null;
}

/**
 * Every open slot, with what each has left.
 *
 * Every one of them, not only the ones matching some step. The editor holds a
 * whole flow and the designer moves between steps of different types without a
 * round trip, so filtering by one step's type here would mean re-reading on
 * every selection. The panel filters the list it was given.
 */
export function offeredSlots(caller: ActiveCaller): readonly OfferedSlot[] {
  const db = getDb();
  return listOpenSlots(caller).map((slot) => ({
    slot,
    rations: rationsOf(db, slot),
    takesStepType: SLOT_STEP_FLOW_TYPE[slot.stepType],
    takesCommission: slotIntake(slot.stepType) === "commission",
    census: seatCensusOf(db, slot),
  }));
}

/**
 * WHAT EVERY MEMBER OF THE LAB MAY KNOW ABOUT ONE COMMITMENT IN A SLOT.
 *
 * `일반 사용자들은 공정 슬롯에서 의뢰된 공정의 제목과 의뢰자명만 확인할 수 있도록
 * 함.` Two fields, and the `만` is the whole of the type: a reader handed one of
 * these cannot reach a third, because there is no third on the value.
 */
export interface ListedHolding {
  /**
   * 의뢰된 공정의 제목, which on this surface is the chip's own name.
   *
   * A 공정 is a chip here, in the owner's own vocabulary: `내 공정 중에 해당
   * 레이아웃을 사용하고 있는 공정 리스트를 ... 이름을 보여주고` is the layouts
   * card listing chips by `chips.name`, and 0007 describes that column as the
   * designer's own words for one piece of work. Nothing in this schema carries
   * a title beside it, so this is the title rather than a second name for one.
   */
  readonly title: string;
  /** 의뢰자, whoever asked the lab for this run. */
  readonly requester: PersonNames;
}

/**
 * The same commitment for the person who has to run the slot it sits in.
 */
export interface ReadableHolding {
  readonly title: string;
  readonly requester: PersonNames;
  /** The way into the flow, and what the read-only view is keyed on. */
  readonly bookingId: BookingId;
  /** Which kind of exposure, or null for a standalone step, which asks for none. */
  readonly exposureKind: ExposureKind | null;
  /** Null for a booking into a date slot, which reserves nothing because the slot rations nothing. */
  readonly reservedMinutes: number | null;
}

/**
 * WHAT ONE SLOT HOLDS, AT THE TIER ITS READER IS ALLOWED.
 *
 * THE TIER IS ON THE CONTENTS AND NOT ON EACH HOLDING, because it is a fact
 * about the pair (slot, reader) and every holding in one slot shares it. Put on
 * the holding it would be the same answer repeated per row, with the rows able
 * to disagree. Here it says it once and the array is homogeneous, so a
 * component handed the listed arm has `ListedHolding[]` and the private fields
 * are not reachable through it at all.
 *
 * THE SEAT CENSUS IS ON THE READABLE ARM ONLY, and that is the second thing
 * this union buys. The census is already `SeatCensus | null`, where null means
 * nobody stated a loading count and the card reads 무제한. Handing a designer a
 * null for "you may not see this" would make a full window say it had unlimited
 * room, which is a wrong figure rather than a withheld one. Unrepresentable
 * now: the arm without the authority has no field to put it in.
 */
export type SlotContents =
  | { readonly tier: "listed"; readonly holdings: readonly ListedHolding[] }
  | {
      readonly tier: "readable";
      /** In the order the lab was asked, which is the order a deferral moves them in. */
      readonly holdings: readonly ReadableHolding[];
      readonly seats: SeatCensus | null;
    };

interface HoldingRow {
  id: number;
  slot_id: number;
  flow_step_id: number | null;
  commission_id: number | null;
  exposure_params: string | null;
  chip_name: string;
  display_name: string;
  display_name_en: string | null;
  reserved_minutes: number | null;
}

function requesterOf(row: HoldingRow): PersonNames {
  return { displayName: row.display_name, displayNameEn: row.display_name_en };
}

/**
 * The public half of a row, built field by field from the two columns that are
 * public rather than by dropping fields off the full holding.
 *
 * Written this way round on purpose. A projection that spreads the readable
 * shape and deletes what a designer may not see is one forgotten key away from
 * publishing it, and the key it forgets is the one a later unit adds. This
 * names what may be published, so a new column on the row reaches a designer
 * only when somebody writes it here.
 */
function listedFrom(row: HoldingRow): ListedHolding {
  return { title: row.chip_name, requester: requesterOf(row) };
}

function readableFrom(row: HoldingRow): ReadableHolding {
  return {
    title: row.chip_name,
    requester: requesterOf(row),
    bookingId: row.id as BookingId,
    exposureKind: exposureKindOfStored(row.exposure_params),
    reservedMinutes: row.reserved_minutes,
  };
}

function holdingRowsIn(db: Database.Database, slotIds: readonly SlotId[]): HoldingRow[] {
  return db
    .prepare(
      `SELECT b.id, b.slot_id, b.flow_step_id, b.commission_id, b.reserved_minutes,
              ${BOOKED_EXPOSURE_PARAMS} AS exposure_params, c.name AS chip_name,
              u.display_name, u.display_name_en
         FROM bookings b
         LEFT JOIN commissions m ON m.id = b.commission_id
         LEFT JOIN flow_steps s ON s.id = b.flow_step_id
         JOIN chips c ON c.id = COALESCE(s.chip_id, m.chip_id)
         JOIN users u ON u.id = b.booked_by
        WHERE b.slot_id IN (${slotIds.map(() => "?").join(", ")})
        ORDER BY b.created_at, b.id`,
    )
    .all(...slotIds) as HoldingRow[];
}

/**
 * What each of these slots is holding. One query for the rows, so a month of
 * slots is not a query each.
 *
 * THE CHIP'S NAME AND THE REQUESTER'S NAME ARE JOINED HERE RATHER THAN READ
 * THROUGH flows.ts. That module's reads are ownership-gated on purpose:
 * readOwnChipRow exists to refuse somebody else's chip, and the operator is
 * exactly the reader who must see every designer's. So the join is here, it is
 * read-only, and bookingsOfChip above is the precedent for a statement in this
 * file naming those tables. The users join carries no status filter, which 0002
 * requires of every attribution join: a designer the lab has since retired keeps
 * their name on the work they commissioned.
 *
 * THE TIER IS DECIDED PER SLOT, HERE, AND THE PROJECTION IS WHAT ENFORCES IT.
 * `ActiveCaller` is the parameter because every member of the lab now reads a
 * list; what separates them is which arm of SlotContents they are handed, and
 * asSlotRunner is the one statement of that. The alternative shape, handing
 * every reader the whole holding and letting the component decide what to draw,
 * puts another designer's work in a designer's own page payload on every render
 * and leaves one careless edit between the two. Here the authority decides the
 * value's type, so the leak has no shape to take.
 *
 * THE SEAT CENSUS IS ONE EXTRA STATEMENT PER E-BEAM WINDOW and that is said out
 * loud rather than batched. Deriving it from the rows above would be a second
 * count of one fact, computed in a second place, which is exactly what this unit
 * exists not to do: the gate's refusal and the card's figures have to come out
 * of the same arithmetic or they will one day disagree on a screen the operator
 * is making a decision from. It is read only for a slot whose reader may have
 * it, so a designer's page runs none of them.
 */
export function slotContentsFor(
  caller: ActiveCaller,
  slots: readonly Slot[],
): ReadonlyMap<SlotId, SlotContents> {
  const db = getDb();
  const holdings = new Map<SlotId, HoldingRow[]>(slots.map((slot) => [slot.id, []]));
  if (slots.length === 0) return new Map();

  for (const row of holdingRowsIn(db, slots.map((slot) => slot.id))) {
    holdings.get(row.slot_id as SlotId)?.push(row);
  }

  return new Map<SlotId, SlotContents>(
    slots.map((slot) => {
      const rowsHere = holdings.get(slot.id) ?? [];
      if (asSlotRunner(slot, caller) === null) {
        return [slot.id, { tier: "listed", holdings: rowsHere.map(listedFrom) }];
      }
      return [
        slot.id,
        { tier: "readable", holdings: rowsHere.map(readableFrom), seats: seatCensusOf(db, slot) },
      ];
    }),
  );
}

/** The layout a commissioned chip was drawn from, as the read-only view offers it. */
export interface HeldLayout {
  /** layout_files.id, which is what /api/beta/files/[id] is keyed on. */
  readonly fileId: number;
  readonly name: string;
  readonly byteSize: number;
}

/** One holding opened out: the run it is in, who asked, the whole flow, and the pattern. */
export interface HeldFlow {
  readonly slot: Slot;
  readonly requester: PersonNames;
  readonly flow: ChipFlow;
  /**
   * What the lab was actually asked for, which is less than the flow.
   */
  readonly subject: BookingSubject;
  /** Null for a chip its designer drew no GDS for, which a dicing or CVD request may well be. */
  readonly layout: HeldLayout | null;
  readonly reservedMinutes: number | null;
  /**
   * WHAT IS WRONG WITH THIS HOLDING AND DID NOT STOP IT, FOR THE PERSON WHO HAS
   * TO RUN IT.
   *
   * Two facts, and they arrive here for one reason. The booking gate used to
   * refuse an unmet layout rule outright and used to refuse any edit to a booked
   * step, so this view needed neither: nothing holding a slot could be in either
   * state. Both refusals became the designer's warning, and a warning only the
   * designer reads is a warning that reaches the machine as a surprise. So the
   * same answers travel here.
   *
   * RECOMPUTED, NEVER STORED, and that is the more truthful of the two rather
   * than the cheaper one. booking-guards.ts freezes a chip's layout under an
   * accepted booking, so the geometry a verdict was taken over cannot move; an
   * operator *can* clear their slot's requirement set under one, and a designer
   * *can* now raise the dose under one. In both cases what this reports is what
   * now stands. A stored verdict would still be naming the withdrawn rule and
   * the replaced dose. No column and no migration.
   *
   * Empty for a holding whose pattern satisfies every rule its slot states and
   * whose work still fits the minutes the window gave it.
   */
  readonly warnings: readonly BookingWarning[];
}

interface HeldRow {
  slot_id: number;
  reserved_minutes: number | null;
  flow_step_id: number | null;
  commission_id: number | null;
  chip_id: number;
  display_name: string;
  display_name_en: string | null;
  layout_file_id: number | null;
  layout_name: string | null;
  layout_byte_size: number | null;
}

/**
 * ONE HOLDING, FOR THE PERSON WHO HAS TO RUN THE SLOT IT IS IN.
 *
 * `클릭하면 의뢰된 공정 플로우 전체를 보고 레이아웃도 다운로드 받을 수 있음 ... 단,
 * 의뢰받은 공정만 해당함.` The second sentence is this function's whole shape:
 * not found and not yours answer identically, which findOwnedLayoutFile's
 * comment gives the reason for, so the URL cannot be used to learn that
 * somebody else's commission exists.
 *
 * THE BOOKING IS THE KEY RATHER THAN THE COMMISSION, because a holding is a
 * booking: one commitment into one slot, and 0010's CHECK makes it name exactly
 * one subject. Keyed on the commission this would answer nothing for the
 * standalone step a CVD or dicing window holds, and the manager of those two
 * machines needs the stack and the dicing plan for the same reason the e-beam
 * manager needs the resist.
 */
export function heldFlowFor(caller: ActiveCaller, bookingId: BookingId): HeldFlow {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT b.slot_id, b.reserved_minutes, b.flow_step_id, b.commission_id,
              c.id AS chip_id,
              u.display_name, u.display_name_en,
              l.gds_file_id AS layout_file_id,
              l.original_filename AS layout_name,
              f.byte_size AS layout_byte_size
         FROM bookings b
         LEFT JOIN flow_steps s ON s.id = b.flow_step_id
         LEFT JOIN commissions m ON m.id = b.commission_id
         JOIN chips c ON c.id = COALESCE(s.chip_id, m.chip_id)
         JOIN users u ON u.id = b.booked_by
         LEFT JOIN layouts l ON l.id = c.layout_id AND l.deleted_at IS NULL
         LEFT JOIN layout_files f ON f.id = l.gds_file_id AND f.deleted_at IS NULL
        WHERE b.id = ?`,
    )
    .get(bookingId) as HeldRow | undefined;
  if (!row) throw new AccountError("not_found");

  const slot = readBookableSlot(db, caller, row.slot_id as SlotId);
  const runner = asSlotRunner(slot, caller);
  if (runner === null) throw new AccountError("not_found");

  const flow = readChipFlowAsRunner(runner, row.chip_id as ChipId);
  const subject = subjectFrom({
    id: bookingId,
    flow_step_id: row.flow_step_id,
    commission_id: row.commission_id,
  });

  return {
    slot,
    requester: { displayName: row.display_name, displayNameEn: row.display_name_en },
    flow,
    subject,
    layout:
      row.layout_file_id === null || row.layout_name === null || row.layout_byte_size === null
        ? null
        : { fileId: row.layout_file_id, name: row.layout_name, byteSize: row.layout_byte_size },
    reservedMinutes: row.reserved_minutes,
    warnings: heldWarnings(db, runner, slot, flow, subject, row.reserved_minutes),
  };
}

/**
 * Everything wrong with this holding that did not stop it, taken again now
 * rather than read back from anywhere.
 *
 * EVERY INPUT COMES FROM THE SAME PLACES THE GATE READ THEM, which is what
 * makes this the gate's answer and not a second opinion: the rules off the
 * slot's own requirement set, the geometry off the stored measurement, the
 * layer choice and the dose off the priced member's parameters, and
 * `checkLayoutFit` and `priceExposure` to judge them. The two shared decisions,
 * what counts as a broken rule and what counts as an outgrown reservation, are
 * `layoutWarnings` in booking-verdict.ts and `holdWarnings` above.
 *
 * THE LAYOUT IS READ EVEN WHERE THE SLOT STATES NO RULES, which is what the
 * second half needed. A window with no requirement set still priced its minutes
 * off the pattern's measured area, so a slot that measures nothing against the
 * layout still has a reservation the layout can outgrow.
 *
 * It asks the layout through the runner's proof rather than through the
 * designer's ownership gate, because the caller here is the operator and
 * readLayoutLayers would answer not_found. layoutLayersAsRunner says why
 * holding the proof is the permission.
 */
function heldWarnings(
  db: Database.Database,
  runner: SlotRunner,
  slot: Slot,
  flow: ChipFlow,
  subject: BookingSubject,
  reservedMinutes: number | null,
): readonly BookingWarning[] {
  const layers =
    flow.chip.layoutId === null ? null : layoutLayersAsRunner(db, runner, flow.chip.layoutId);
  const priced = pricedMemberOf(flow.steps, subject);
  const rules =
    slot.requirementSet === null || layers === null || priced === null
      ? []
      : layoutWarnings(layoutFitOf(layers, requirementSet(slot.requirementSet), priced));
  // The rules first, because the page already puts that box under the facts and
  // an operator reads what the pattern is before what it costs.
  return [...rules, ...holdWarnings({ reservedMinutes, subject, slot, steps: flow.steps, layers })];
}

/**
 * The slot this caller has to run that is holding work drawn from the layout
 * this file belongs to, which is the second way /api/beta/files/[id] may be
 * allowed.
 *
 * ANY OF THE LAYOUT'S THREE FILES, AND ONLY THAT LAYOUT'S. The GDS, the pattern
 * document and the preview are the set the owner sees for a layout in JobMaker,
 * and the operator has to see the same pattern to place it. The other two are
 * drawn from the GDS the runner may already read, so they expose nothing new.
 *
 * It answers with the proof rather than with a boolean, so the reader of those
 * bytes has something to hand findLayoutFileAsRunner and an ungated reader need
 * not exist.
 *
 * `find` over the candidate slots rather than a WHERE naming the two columns,
 * deliberately. Restating the rule in SQL would be a second copy of it that
 * nothing keeps in step, and the one that drifted would be the one enforcing
 * the download. The candidates are the slots holding this exact pattern, which
 * is a handful even for a layout a designer has commissioned all year.
 */
export function runsSlotHoldingLayoutFile(
  db: Database.Database,
  caller: ActiveCaller,
  fileId: number,
): SlotRunner | null {
  const rows = db
    .prepare(
      `SELECT DISTINCT b.slot_id
         FROM bookings b
         LEFT JOIN flow_steps s ON s.id = b.flow_step_id
         LEFT JOIN commissions m ON m.id = b.commission_id
         JOIN chips c ON c.id = COALESCE(s.chip_id, m.chip_id)
         JOIN layouts l ON l.id = c.layout_id AND l.deleted_at IS NULL
        WHERE ? IN (l.gds_file_id, l.svg_file_id, l.pattern_svg_file_id)`,
    )
    .all(fileId) as { slot_id: number }[];

  for (const candidate of rows) {
    const runner = asSlotRunner(readBookableSlot(db, caller, candidate.slot_id as SlotId), caller);
    if (runner !== null) return runner;
  }
  return null;
}

/**
 * The slot this caller has to run that is holding this one step, which is how
 * the e-beam Job builder decides whether a commissioned pattern may be placed.
 *
 * The same shape as runsSlotHoldingLayoutFile above and for its reasons: it
 * answers with the proof rather than a boolean, and asSlotRunner stays the one
 * place the question `may this caller open this slot's work` is answered.
 *
 * TWO ARMS, BECAUSE A BOOKING NAMES EITHER A STEP OR A BODY. 0010's CHECK makes
 * a booking carry exactly one subject, so a standalone exposure is held by
 * flow_step_id and a commissioned one by the commission its step is a member of.
 * A step with no commission reaches the second arm as `b.commission_id = NULL`,
 * which is NULL and so never true, so the null case needs no branch.
 */
export function runsSlotHoldingStep(
  db: Database.Database,
  caller: ActiveCaller,
  stepId: number,
): SlotRunner | null {
  const rows = db
    .prepare(
      `SELECT DISTINCT b.slot_id
         FROM bookings b
        WHERE b.flow_step_id = ?
           OR b.commission_id = (SELECT commission_id FROM flow_steps WHERE id = ?)`,
    )
    .all(stepId, stepId) as { slot_id: number }[];

  for (const candidate of rows) {
    const runner = asSlotRunner(readBookableSlot(db, caller, candidate.slot_id as SlotId), caller);
    if (runner !== null) return runner;
  }
  return null;
}

/**
 * Every step of one type that a slot this caller runs is holding, with the two
 * facts a person picks a pattern by.
 *
 * THE COMMISSION ARM OF THE JOB BUILDER'S PATTERN LIST, and the other half of
 * flows.ts's listOwnPlaceableSteps. `의뢰로 들어온 flow이거나 본인의 flow이고,
 * 예약은 전자가 담당자에게 도달한 경로일 뿐이다`: the booking is how the work
 * reached this operator, so it is what this arm reads and is not what the
 * placement then points at.
 *
 * THE GATE IS asSlotRunner, PER SLOT, exactly as runsSlotHoldingStep above. The
 * query gathers candidates and the loop decides, so the rule that says who may
 * open a slot's work is not restated in SQL where it could drift from the one
 * that enforces a single placement.
 *
 * Both subjects again, because a booking names a step or a body: a standalone
 * exposure arrives through flow_step_id and a commissioned one through the
 * commission its member belongs to.
 *
 * `inSlot` NARROWS IT TO ONE RUN, AND IT IS A CASSETTE QUESTION. A Batch is one
 * day's loading of one cassette, so what it may be told to shoot is what that
 * day's slot is holding; the whole set is every chip the operator will shoot
 * this season, and offering it let a Batch on next week's run load a chip booked
 * into next month's. The gate is unchanged either way -- `asSlotRunner` still
 * decides each slot -- so this narrows what is OFFERED and never what is
 * PERMITTED, which is `runsSlotHoldingStep`'s question and stays whole.
 */
export function listStepsHeldByMyRuns(
  caller: ActiveCaller,
  stepType: StepType,
  inSlot: SlotId | null = null,
): readonly PlaceableStep[] {
  const db = getDb();
  // The slots first and the steps second, rather than every booked step and
  // then a runner question each. A lab-year of exposures is thousands of steps
  // and a handful of slots, and asSlotRunner is asked once per slot either way.
  const mine = (
    db
      .prepare(
        `SELECT DISTINCT b.slot_id
           FROM bookings b
           JOIN flow_steps s ON s.id = b.flow_step_id OR s.commission_id = b.commission_id
          WHERE s.step_type = ?`,
      )
      .all(stepType) as { slot_id: number }[]
  )
    .map((row) => row.slot_id as SlotId)
    .filter((id) => inSlot === null || id === inSlot)
    .filter((id) => asSlotRunner(readBookableSlot(db, caller, id), caller) !== null);
  if (mine.length === 0) return [];

  const marks = mine.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `${SELECT_PLACEABLE}
         JOIN bookings b ON b.flow_step_id = s.id OR b.commission_id = s.commission_id
        WHERE s.step_type = ? AND b.slot_id IN (${marks})
        GROUP BY s.id
        ORDER BY s.chip_id, s.position`,
    )
    .all(stepType, ...mine) as unknown[];
  return rows.map(placeableStepFrom);
}

/** A booking and the slot it names, which is what the editor shows on a booked step or body. */
export interface StepBooking {
  readonly booking: Booking;
  readonly slot: Slot;
  /**
   * The run it was moved out of, or null for one that has never moved.
   *
   * The whole slot and not its id, because what the panel says is when that run
   * was, and lab-time.ts has no business in a client bundle: the page formats it
   * exactly as it formats the slot above.
   */
  readonly deferredFromSlot: Slot | null;
}

/** Every booking on one chip, split by what it is about, which is how the editor attaches them. */
export interface ChipBookings {
  readonly steps: ReadonlyMap<FlowStepId, StepBooking>;
  readonly commissions: ReadonlyMap<CommissionId, StepBooking>;
}

/**
 * Every booking against one chip's steps, with each one's slot resolved.
 *
 * The slot is read through slots.ts rather than joined here, because that
 * module is the only one that issues SQL against slots and a join would be a
 * second statement of its own no-status-filter rule. One read per distinct
 * slot, which is at most one per booked step and in practice fewer, because a
 * flow's exposures usually go into the same window.
 *
 * readBookableSlot rather than a listing, so a step booked into a slot that has
 * since closed still reads its slot. That is the decision this unit made about
 * closing, seen from the editor: the band stays and says the slot is closed.
 */
export function bookingsForEditor(
  caller: ActiveCaller,
  chipId: ChipId,
): ChipBookings {
  const db = getDb();
  const slots = new Map<SlotId, Slot>();
  const steps = new Map<FlowStepId, StepBooking>();
  const commissions = new Map<CommissionId, StepBooking>();

  // The same per-id cache for both, which is what keeps a deferred booking from
  // costing a second read: a run and the run it spilled out of are usually the
  // only two slots a chip's bookings name at all.
  const slotOf = (id: SlotId) => {
    const found = slots.get(id) ?? readBookableSlot(db, caller, id);
    slots.set(id, found);
    return found;
  };

  for (const booking of bookingsOfChip(chipId)) {
    const slot = slotOf(booking.slotId);
    const held = {
      booking,
      slot,
      deferredFromSlot: booking.deferredFrom === null ? null : slotOf(booking.deferredFrom.slotId),
    };
    if (booking.subject.kind === "step")
      steps.set(booking.subject.stepId, held);
    else commissions.set(booking.subject.commissionId, held);
  }
  return { steps, commissions };
}

/**
 * The window a standing booking is in, beside the windows of its machine it has
 * to be read apart from.
 *
 * IT IS A PAIR AND NOT A LABEL, because the label needs the reader's language
 * and nothing on this side of the wire has one: every slot fact this surface
 * bridges travels as a dictionary key for exactly that reason.
 * `chosenSlotLabel` in slot-pick-naming.ts is the rule, and `t` is what cannot
 * be given to it here.
 *
 * THE NEIGHBOURS ARE WHY THERE IS A LIST AT ALL. A row's name holds whatever
 * rungs `uniqueNames` had to climb, and which rungs those are is a property of
 * the rows it collided with, so a line built from the held window alone cannot
 * state the current. F19 is that line: two e-beam windows of one day both read
 * `e-beam 노광 · 2026-12-20` once the booking stood, which is the sentence F14
 * fixed one press earlier and that stopped at the dialog's edge.
 *
 * ONE MACHINE'S WINDOWS, WHICH IS A PRECONDITION RATHER THAN TIDINESS.
 * `nameSlotsOfPick` asks `namesItsRun` of the first row and applies that one
 * answer to the whole list, so a list mixing machines would name some of its
 * rows by a rule the others are not named by. It is also the picker's own list:
 * the panel offers one flow step type's windows, so the line a designer reads
 * back is climbed out of the same rows the row they pressed was.
 *
 * THE HELD WINDOW TRAVELS ON ITS OWN AND IS REMOVED FROM THE NEIGHBOURS,
 * because `uniqueNames` handed one row twice can separate the two by nothing
 * and settles both with their own id.
 *
 * IT USED TO TRAVEL SEPARATELY FOR A SECOND REASON THAT IS NOW THE CALLER'S.
 * A slot that has closed or whose day has passed is gone from `listOpenSlots`
 * while the booking in it stands and the panel still says
 * `betaBookClosedButHeld` about it, so the held window could not have been
 * found in the list it was named against. That was D317: with both of a day's
 * windows closed, the list the caller handed held neither of them and each
 * line collapsed to the facts a single row needs. The chip page reads
 * `windowsOnDays` instead, which asks the day rather than the offer, so the
 * neighbours now hold a closed window too and only this row's own identity
 * keeps it out of them.
 *
 * WHAT IT DOES NOT ASK IS THE DATABASE. Both arguments are rows the chip page
 * has already read, so this adds no statement against slots and leaves that
 * module the only one that issues any.
 */
export interface BookedWindow {
  readonly slot: PickRow;
  /**
   * Every other window of the same machine on the same day. Read apart from,
   * never one of them.
   *
   * THE DAY AND NOT THE OFFER, WHICH IS D317. This said "still an offer" and the
   * caller handed `listOpenSlots`, so closing a window took it out of the set
   * while the booking inside it stood. Close both e-beam windows of one day and
   * each line was built from a list of one: the facts stopped colliding, the
   * ladder never climbed, and the current F19 put on the line was gone from
   * both. `windowsOnDays` in slots.ts is the read the chip page makes now, and
   * it argues why narrowing to one day changes no name that was right.
   */
  readonly alongside: readonly PickRow[];
}

export function bookedWindowOf(held: Slot, offered: readonly Slot[]): BookedWindow {
  return {
    slot: pickRowOf(held),
    alongside: offered
      .filter((slot) => slot.stepType === held.stepType && slot.id !== held.id)
      .map(pickRowOf),
  };
}

/**
 * One slot as the naming rule reads it, which is these facts and nothing else.
 *
 * D118 IS WHY THE PROCESS COMES THROUGH `slotHeadingKey`. The step type cannot
 * say which furnace a window is, because both oxide runs place a `cvd` slot, so
 * a designer reading their standing booking was told `CVD` while the slots page
 * called the same row `LP Oxide`.
 *
 * THE DAY AND NOTHING FINER, which is the whole of what a slot knows since unit
 * 148: `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지 말자`.
 *
 * THE NAMES AND NOT THE ADDRESS. `SlotInCharge` carries the account's email and
 * this value crosses to a client component, so the 담당자 is narrowed to the
 * pair person-name.ts resolves between. Nothing on that screen reaches anybody.
 *
 * THE LOADING COUNT AND NOT THE CENSUS, which `PickRow` asks for and argues:
 * what the window already holds moves as other designers commission into it, so
 * a name built on it would be a different name an hour later. It is read off the
 * slot's own column, which is also how this function needs no database.
 */
function pickRowOf(slot: Slot): PickRow {
  return {
    id: slot.id,
    slotStepType: slot.stepType,
    stepTypeKey: slotHeadingKey(slot),
    when: slot.schedule.onDate,
    owner:
      slot.owner === null
        ? null
        : { displayName: slot.owner.displayName, displayNameEn: slot.owner.displayNameEn },
    beamCurrentNa: slot.beamCurrentNa,
    census: slot.ebeamLoadingCount === null ? null : { loadings: slot.ebeamLoadingCount },
  };
}

/**
 * Which layers the layout rules are judged against, which is every layer this
 * exposure writes whichever of its doses writes it.
 *
 * NULL IS EVERY ALLOWED LAYER AND IT IS REACHED TWO WAYS. A step nobody has
 * costed yet names no group at all, which is what every row written before this
 * field means and is the state `checkLayoutFit` has always measured the whole
 * pattern in. A step one of whose groups states no layers also writes every
 * pattern layer, because that group does, so the narrowing those rules apply is
 * none either way.
 */
function ruledLayersOf(
  plannedParams: Readonly<Record<string, unknown>>,
): readonly GdsLayerId[] | null {
  const groups = exposuresOf(plannedParams);
  if (groups.length === 0 || groups.some((group) => group.layers === null)) return null;
  const claimed = groups.flatMap((group) => group.layers ?? []);
  return claimed.length === 0 ? null : claimed;
}

/**
 * The layout rules one priced member is judged by, which the gate and the
 * operator's warnings both read so the two cannot disagree.
 *
 * The marker layer is asked of an aligned exposure only, read off the member
 * itself. A member that is no exposure finds no pattern already written either,
 * so it is judged as the plain one.
 */
function layoutFitOf(
  layers: readonly LayoutLayer[],
  set: SlotRequirementSet,
  priced: FlowStep,
): readonly FitCheck[] {
  const kind = exposureKindOf(priced.stepType, priced.plannedParams) ?? EXPOSURE_KIND_DEFAULT;
  return checkLayoutFit(layers, set, kind, ruledLayersOf(priced.plannedParams));
}

/** One subject, resolved to what the gate asks about it. */
interface ResolvedSubject {
  readonly chip: Chip;
  /**
   * The member whose measurement prices the whole booking, which is the step
   * itself for a standalone step and the exposure for a commission.
   *
   * A commission's coating and etch have no measurable cost at all: a spin is
   * seconds on a bench and a wet etch is a recipe, and neither is a property of
   * the layout. So one member's dose and the layout's measured area price all
   * three, which is also why the dose refusal still names a position: it is
   * that member's position, and it is where the designer has to go and type.
   */
  readonly priced: FlowStep;
  /** How many steps this one booking covers. Three for a commission, one otherwise. */
  readonly coveredSteps: number;
}

/**
 * Which member of a flow carries the parameters that price a booking: the
 * exposure for a commission, the step itself for a loose step.
 *
 * ONE STATEMENT OF THE RULE, because two callers now ask it from opposite sides
 * of the surface. readSubject below asks it of a commission's own three members,
 * through the designer's ownership gate; heldFlowFor asks it of the whole flow
 * it read for the slot's operator. ResolvedSubject's own comment says what the
 * rule is for: a spin is seconds on a bench and a wet etch is a recipe, so one
 * member's dose and layer choice price all three. Written twice, the copy that
 * drifted would be the one the operator reads.
 *
 * Null rather than a throw, so each caller answers a missing member the way its
 * own surface should: the gate throws `internal`, and a holding carries no
 * warning rather than failing to render.
 */
function pricedMemberOf(steps: readonly FlowStep[], subject: BookingSubject): FlowStep | null {
  if (subject.kind === "step") {
    return steps.find((step) => step.id === subject.stepId) ?? null;
  }
  return (
    steps.find(
      (step) => step.commissionId === subject.commissionId && step.stepType === COMMISSION_EXPOSURE,
    ) ?? null
  );
}

/**
 * A subject read through the ownership gate its own module owns.
 *
 * Both arms go through flows.ts, so a step on somebody else's chip, a
 * commission on somebody else's chip and either one that never existed all
 * answer not_found identically, which is the answer this whole surface gives
 * for anything a caller may not read.
 *
 * A commission with no exposure member is unreachable: addCommission writes all
 * three in one transaction, deleteStep refuses to remove one, and 0010's unique
 * index stops a second of any type. It throws rather than pricing the body off
 * whatever member came first, because a reservation computed from the wrong
 * step is the one failure this boundary exists to prevent.
 */
function readSubject(
  caller: ActiveCaller,
  subject: BookingSubject,
): ResolvedSubject {
  if (subject.kind === "step") {
    const { chip, step } = readOwnStep(caller, subject.stepId);
    return { chip, priced: step, coveredSteps: 1 };
  }

  const { chip, members } = readOwnCommission(caller, subject.commissionId);
  const exposure = pricedMemberOf(members, subject);
  if (exposure === null) {
    throw new AccountError("internal", {
      commissionId: subject.commissionId,
      members: members.length,
    });
  }
  return {
    chip,
    priced: exposure,
    coveredSteps: members.length,
  };
}

/**
 * The whole gate, in three stages.
 *
 * Stage one asks whether this pairing is a thing at all: an open slot, a window
 * that takes what this subject is, a subject not already booked, an editable
 * chip. A failure
 * here makes everything below meaningless, so nothing below runs and the
 * designer reads exactly the one problem they have.
 *
 * Stages two and three are independent and both run, so a designer whose
 * markers are wrong AND who has typed no dose reads both rather than fixing one
 * and discovering the other. Stage two is the slot's requirements against the
 * layout's measurement; stage three is the reservation against what the window
 * has left.
 */
export function preflightBooking(
  caller: ActiveCaller,
  subject: BookingSubject,
  slotId: SlotId,
): BookingPreflight {
  const db = getDb();
  const { chip, priced, coveredSteps } = readSubject(caller, subject);
  const slot = readBookableSlot(db, caller, slotId);
  const bare = { slotId, subject, coveredSteps, hold: null, checks: [], warnings: [] } as const;

  const slotTakes = SLOT_STEP_FLOW_TYPE[slot.stepType];
  const existing = bookingOfSubject(db, subject);
  const eligibility: BookingBlock[] = [];
  if (slot.closedAt !== null) eligibility.push({ kind: "slot_closed" });

  // THE RULE THIS UNIT IS FOR. An electron-beam window takes a commission, so a
  // loose exposure cannot go into one however well its step type matches, and a
  // chip whose designer said they run their own e-beam has no commission to
  // offer it. This is the only place that refusal lives, which is what makes a
  // self-run chip's freedom a consequence rather than a second rule: upload
  // stays permissive, the flow stays storable, and only the window is closed.
  //
  // Checked before the step type, because "this window only takes commissions"
  // is the sentence a designer can act on and "it runs ebeam_litho and your
  // step is ebeam_litho" would read as a contradiction beside it.
  const wantsCommission = slotIntake(slot.stepType) === "commission";
  if (wantsCommission && subject.kind === "step") {
    eligibility.push({
      kind: "commission_required",
      ebeamMode: chip.ebeamMode,
    });
  } else if (slotTakes !== priced.stepType) {
    eligibility.push({
      kind: "step_type_mismatch",
      slotTakes,
      stepIs: priced.stepType,
    });
  }

  if (existing !== null)
    eligibility.push({ kind: "already_booked", slotId: existing.slotId });
  if (eligibility.length > 0) return { ...bare, blocks: eligibility };

  const set =
    slot.requirementSet === null ? null : requirementSet(slot.requirementSet);
  const rationed = slot.schedule.kind === "rationed" ? slot.schedule : null;
  const layers =
    chip.layoutId === null ? null : readLayoutLayers(caller, chip.layoutId);
  const blocks: BookingBlock[] = [];

  // Two different things want a layout and they want it for the same remedy,
  // so the block is pushed once here rather than by each of them. A requirement
  // set needs one to measure against, and a window needs one because the area
  // the estimate comes from is a property of the layout. Pushed twice, a chip
  // with no GDS read the same sentence twice on the page, which is how this was
  // found: the stage that priced the step did not know the stage above it had
  // already said so.
  //
  // AN UNRATIONED DAY WANTS NEITHER, which is the owner's rule arriving as a
  // consequence rather than as a second rule. It rations nothing, so there is
  // nothing to measure, and it carries no requirement set, because the slots
  // table's CHECK ties every set to the e-beam. So a chip with no GDS at all commissions into a
  // CVD date and nothing here had to say so.
  const needsLayout = set !== null || rationed !== null;
  if (needsLayout && layers === null) blocks.push({ kind: "layout_missing" });

  // A slot that states no requirements accepts a chip with no GDS at all: the
  // requirement set is what makes a layout necessary, not the booking.
  //
  // THE LAYERS THE RULES ARE JUDGED AGAINST ARE EVERY LAYER THIS STEP WRITES,
  // across all of its doses, which `ruledLayersOf` reads off the priced member.
  // The price below reads the same member's own groups rather than being handed
  // a flattened choice, because an extent is a question about where the pattern
  // lands and minutes are a question about charge, and only the second one cares
  // which dose wrote which layer.
  const checks = set !== null && layers !== null ? layoutFitOf(layers, set, priced) : [];

  // A BROKEN RULE NO LONGER REFUSES, which is this unit's whole change and the
  // reason the verdict grew a third field rather than a flag on its second.
  // `이게 자유도를 너무 떨어뜨리는 것 같아서. 일단 받아는 주는데 레이아웃 규약 위반
  // 관련 경고문구를 띄워주면 좋을것같아.` BookingWarning says why these four rules
  // and not the other refusals.
  //
  // The refusal it replaces was the only thing telling anybody an unworkable
  // pattern was heading for the machine, so heldFlowFor computes this same
  // answer for the person who has to run the slot. Nothing is stored: the
  // layout under an accepted booking is frozen by booking-guards.ts, and the
  // slot's requirement set is not, so recomputing it is the more truthful of
  // the two.
  const warnings = layoutWarnings(checks);

  // THE ONE BRANCH THE TWO MEMBERS COST on this path, and it is here rather than
  // spread over the form, the card and the minutes arithmetic because
  // slot-schedule.ts made rationing a value to narrow once. An unrationed day's
  // hold is a place in that day's run: no figure, no ceiling, and no second
  // designer refused for arriving second. `슬롯이 열리기만 하면 자유롭게 다들
  // 의뢰하는 형식.`
  if (rationed === null) {
    return { slotId, subject, coveredSteps, hold: { kind: "place" }, checks, warnings, blocks };
  }

  const left = remainingMinutes(db, slot.id, rationed);
  // The two refusals the price answers carry the priced member's own position,
  // because the boxes to fix are that step's; `unmeasurable` carries nothing,
  // for the reason ExposurePrice gives. One statement for both rather than a
  // branch each, so the pair cannot come apart: tsc proves both block kinds take
  // a position, and the order they are reported in is the union's own.
  const price = priceExposure({ slot, layers, set, step: priced });
  if (price.kind === "dose_missing" || price.kind === "no_exposed_layer") {
    blocks.push({ kind: price.kind, position: priced.position });
  }
  const reservation = price.kind === "priced" ? price.reservation : null;
  if (reservation !== null && reservation.reservedMinutes > left) {
    blocks.push({
      kind: "over_capacity",
      reservedMinutes: reservation.reservedMinutes,
      remainingMinutes: left,
    });
  }

  // THE SECOND THING A WINDOW RATIONS. `이빔의 경우, 공정 시간 뿐만 아니라 의뢰
  // 가능한 칩 개수도 제한이 있으므로.` A window hands out minutes and it hands out
  // seats in the loadings its operator said they would do, and the two are
  // separate ceilings: an exposure can be short enough and still have nowhere to
  // sit.
  //
  // Beside the minutes check and independent of it, so a designer whose exposure
  // is too long AND whose seat is gone reads both rather than fixing one and
  // discovering the other. That is stage two and three's own rule applied to the
  // two halves of stage three.
  //
  // A census of null is a window that states no loading count, which rations no
  // seats; seatCensusOf says why nothing is backfilled for it.
  const census = seatCensusOf(db, slot);
  const exposureKind = exposureKindOf(priced.stepType, priced.plannedParams);
  if (census !== null && exposureKind !== null) {
    const thicknessUm = readSubstrateThicknessUm(db, chip.id, priced.position);
    if (thicknessUm === null) blocks.push({ kind: "thickness_missing" });
    const bound = seatFit(census, { kind: exposureKind, thicknessUm });
    if (bound?.bound === "thickness") {
      blocks.push({ kind: "thickness_apart", thicknessUm: bound.thicknessUm, seatedUm: bound.seatedUm });
    } else if (bound !== null) {
      blocks.push({ kind: "loading_full", ...bound });
    }
  }

  return {
    slotId,
    subject,
    coveredSteps,
    hold: reservation === null ? null : { kind: "minutes", reservation, remainingMinutes: left },
    checks,
    warnings,
    blocks,
  };
}

/**
 * What an exposure of this step costs a window, or why nothing can be priced off
 * the row as it stands.
 *
 * A UNION AND NO LONGER A `blocks` OUT-PARAMETER, because two readers now ask
 * this and only one of them is a gate. The gate turns `dose_missing` and
 * `no_exposed_layer` into refusals; `holdWarnings` turns the same two into the
 * warning a booking already accepted gets. Written as a push, the second reader
 * would have had to hand in an array and throw it away, which is a sink rather
 * than an answer, and the rule about which fact comes first would have been
 * stated in whichever caller remembered it.
 *
 * `unmeasurable` is the pair the caller already knows about and the designer
 * cannot act on. A window's current is non-null by the slots table's own
 * biconditional CHECK, and a missing layout is the caller's to report because a
 * requirement set wants one as well and the designer would otherwise read it
 * twice.
 */
type ExposurePrice =
  | { readonly kind: "priced"; readonly reservation: ExposureReservation }
  | { readonly kind: "dose_missing" }
  | { readonly kind: "no_exposed_layer" }
  | { readonly kind: "unmeasurable" };

function priceExposure({
  slot,
  layers,
  set,
  step,
}: {
  slot: Slot;
  layers: readonly LayoutLayer[] | null;
  set: SlotRequirementSet | null;
  step: {
    readonly stepType: StepType;
    readonly plannedParams: Readonly<Record<string, unknown>>;
  };
}): ExposurePrice {
  // The beam current is the slot's, never the step's. 0006's own argument for a
  // slot existing is that the opener fixes the current and everybody in the
  // window amortises the reload, so a designer's typed current is not what will
  // run and pricing against it would price a machine state nobody will set.
  //
  // Silent on a missing layout, because the caller has already said so. The
  // current cannot be null for a window as the registry stands, since 0006's
  // paired CHECK makes an e-beam slot without one unrepresentable and the
  // e-beam is the only window shape, so there is nothing for a designer to act
  // on and nothing to tell them. A window step type that fixed no current would
  // land here and get no reservation, which is the honest answer to a window
  // nobody has said how to price; bookings.test.ts pins that no such step type
  // is in the registry today.
  if (slot.beamCurrentNa === null || layers === null) return { kind: "unmeasurable" };

  const exposures = exposuresOf(step.plannedParams);
  if (exposures.length === 0) return { kind: "dose_missing" };

  // Asked before the price and not after it, because a reservation over no
  // layers is a number: the write time is zero and the fixed calibration
  // overhead is not, so such a booking would read as clear and quietly hold two
  // minutes of somebody's window. The dose comes first because a designer with
  // neither has to type the dose on the same step either way and reading one
  // sentence about one step is the order they can act in.
  //
  // ASKED OF THE EXPOSURE AND NOT OF ONE GROUP, which is what keeps this
  // refusal meaning what it meant. A group that resolves to nothing costs
  // nothing and is priced at zero, exactly as a chosen layer the file draws
  // nothing on always has been; what cannot be priced is a step writing no
  // layer at all.
  if (exposedGroupLayers(layers, set, exposures).length === 0) return { kind: "no_exposed_layer" };

  return {
    kind: "priced",
    reservation: reserveExposure({ layers, set, exposures, beamCurrentNa: slot.beamCurrentNa }),
  };
}

/**
 * WHETHER WHAT A STANDING BOOKING SET ASIDE STILL COVERS THE WORK IT NAMES.
 *
 * ONE ANSWER READ BY TWO SURFACES, which is `layoutWarnings`'s shape and for its
 * reason. The designer's own chip page asks it of each booking it draws, and the
 * holding page asks it of the one booking an operator opened. Written twice, the
 * copy that drifted would be the one the operator reads, and the whole point of
 * the figures is that the two people see the same pair.
 *
 * RECOMPUTED, NEVER STORED, AND NEVER WRITTEN BACK. `reserved_minutes` is what
 * the window actually gave up and the facility is the only party that may move
 * a reservation, so this reports and changes nothing. A re-price that quietly
 * raised the row would take minutes from whoever else is in that window without
 * anybody being asked.
 *
 * Silent for a date slot, which reserves nothing and so has nothing to outgrow;
 * for a subject whose priced member is missing, which readSubject throws on and
 * a holding merely declines to warn about; and for `unmeasurable`, which is a
 * deleted layout and is a different fact with a different remedy.
 */
export function holdWarnings({
  reservedMinutes,
  subject,
  slot,
  steps,
  layers,
}: {
  /** What the booking row set aside, or null for a booking into a date slot. */
  readonly reservedMinutes: number | null;
  readonly subject: BookingSubject;
  readonly slot: Slot;
  readonly steps: readonly FlowStep[];
  /** The chip's measured geometry, or null for a chip whose layout is gone. */
  readonly layers: readonly LayoutLayer[] | null;
}): readonly BookingWarning[] {
  if (reservedMinutes === null) return [];
  const priced = pricedMemberOf(steps, subject);
  if (priced === null) return [];

  const price = priceExposure({
    slot,
    layers,
    set: slot.requirementSet === null ? null : requirementSet(slot.requirementSet),
    step: priced,
  });
  if (price.kind === "unmeasurable") return [];
  if (price.kind !== "priced") return [{ kind: "hold_unpriceable", reservedMinutes }];

  const estimatedMinutes = price.reservation.reservedMinutes;
  return estimatedMinutes <= reservedMinutes
    ? []
    : [
        {
          kind: "hold_outgrown",
          reservedMinutes,
          estimatedMinutes,
          dosesUcCm2: price.reservation.dosesUcCm2,
        },
      ];
}

/**
 * Commits the booking, with the gate re-run inside the write transaction.
 *
 * Re-run rather than trusted, because the preflight a designer read is a
 * statement about a moment and two designers can both read a clear verdict on
 * the last twelve minutes of a window. `immediate()` takes the write lock
 * before the re-read, so the minutes this booking is checked against are the
 * minutes it is inserted against and no third party can land between them.
 *
 * A refusal here is `booking_refused` and carries no numbers, deliberately. The
 * wire discards an error's detail, so the page answers it by re-running the
 * preflight and showing the verdict that now holds, which is both more honest
 * and more useful than a stale pair of figures: if somebody else took the
 * minutes, the fresh verdict says so.
 *
 * `shownMinutes` is what the designer read before pressing, null for a date slot.
 * Other minutes are refused as `booking_changed`, and the slot is picked again. The page keeps its verdict in step
 * with the boxes, but a save that lands late, another tab or a step opened while
 * the press waits each found a way to be shown 15 minutes and hold 27, and this
 * is the one place that knows both numbers. A page from before the field says
 * nothing and is taken at its word.
 */
export function bookSubject(
  caller: ActiveCaller,
  subject: BookingSubject,
  slotId: SlotId,
  shownMinutes?: number | null,
): Booking {
  const db = getDb();
  const apply = db.transaction(() => {
    const preflight = preflightBooking(caller, subject, slotId);
    if (!isClear(preflight) || preflight.hold === null) {
      throw new AccountError("booking_refused", {
        blocks: preflight.blocks.length,
      });
    }
    // One row whichever the subject is, with the column the subject does not
    // name left NULL. 0010's CHECK is what makes the pair exclusive, so this
    // statement cannot write a booking about both or about neither however the
    // ternaries below are edited.
    //
    // The minutes come off the hold, which is NULL for a place in a date slot's
    // run. The trigger on bookings refuses the two ways this could disagree with
    // the slot, so a figure cannot be written into a slot that rations nothing
    // and a window cannot take a booking that reserves nothing.
    const hold = preflight.hold;
    const reservedMinutes = hold.kind === "minutes" ? hold.reservation.reservedMinutes : null;
    if (shownMinutes !== undefined && shownMinutes !== reservedMinutes) {
      throw new AccountError("booking_changed", { reservedMinutes: reservedMinutes ?? "none" });
    }
    return Number(
      db
        .prepare(
          `INSERT INTO bookings (flow_step_id, commission_id, slot_id, booked_by, reserved_minutes)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          subject.kind === "step" ? subject.stepId : null,
          subject.kind === "commission" ? subject.commissionId : null,
          slotId,
          caller.userId,
          reservedMinutes,
        ).lastInsertRowid,
    );
  });

  const row = db
    .prepare(`${SELECT_BOOKINGS} WHERE id = ?`)
    .get(apply.immediate()) as BookingRow;
  return bookingFrom(row);
}

/**
 * Gives the minutes back and takes the band off the step.
 *
 * A DELETE rather than a tombstone, which is the opposite of what a slot does,
 * and the difference is what the row means. A closed slot is a record of
 * something that happened. A cancelled booking is a commitment that was
 * withdrawn before anything ran, and keeping it would mean every sum of
 * reserved minutes had to remember to exclude it.
 *
 * Reachable by the designer whose step it is, through the chip's ownership read,
 * so not-found and not-yours answer identically here as everywhere else on this
 * surface.
 */
export function cancelBooking(
  caller: ActiveCaller,
  bookingId: BookingId,
): BookingSubject {
  const db = getDb();
  const row = db.prepare(`${SELECT_BOOKINGS} WHERE id = ?`).get(bookingId) as
    BookingRow | undefined;
  if (!row) throw new AccountError("not_found");

  const subject = subjectFrom(row);
  // The ownership gate, and the only one: a step and a commission both belong
  // to whoever owns the chip, and readSubject throws not_found for anybody
  // else's. Cancelling a commission therefore gives all three members their
  // freedom back in one act, which is the same shape as the booking itself.
  readSubject(caller, subject);
  db.prepare("DELETE FROM bookings WHERE id = ?").run(bookingId);
  return subject;
}

/**
 * One booking an operator chose to move, named by its number and by what it is
 * about.
 *
 * THE NUMBER ALONE IS NOT A NAME. `bookings.id` is a plain INTEGER PRIMARY KEY, so
 * cancelling the newest booking hands its number to the next one, and a popup left
 * open over that moved somebody else's work. The same work booked again into the
 * same slot does match, and is what the operator meant.
 */
export interface DeferPick {
  readonly bookingId: BookingId;
  readonly subject: BookingSubject;
}

/** A chosen booking as the press sends it. */
export interface DeferRequest extends DeferPick {
  /** What the page showed it would hold in the slot picked. Absent where the slots are filled in turn, which shows none. */
  readonly shownMinutes?: MinutesInSlot;
}

/** One commitment the deferral popup offers, which is what the operator picks from. */
export interface DeferChoice extends DeferPick {
  readonly title: string;
  readonly requester: PersonNames;
  /** Null on a date slot, which rations nothing. */
  readonly reservedMinutes: number | null;
}

/**
 * WHAT A 공정 운영 권한 HOLDER MAY CHOOSE TO MOVE OUT OF A SLOT, in the order the
 * lab was asked.
 *
 * NOT `slotContentsFor`'s READABLE TIER, BECAUSE THE TWO ARE DIFFERENT PEOPLE.
 * That tier is `asSlotRunner`, the 담당자 or the opener, and `canDefer` admits any
 * grant holder to a placed slot. A placed e-beam window names no 담당자 at all, so the
 * operator who is offered the button would be handed the listed tier, which
 * has no ids to choose with. Widening that tier would hand every grant holder
 * the flows; this hands them the handle and the two fields #81 already
 * publishes to every member.
 *
 * `readSlotToDefer` is the gate, so the popup offers exactly what the command
 * would accept.
 */
export function deferChoicesOf(operator: OperatorCaller, slotId: SlotId): readonly DeferChoice[] {
  const db = getDb();
  const slot = readSlotToDefer(db, operator, slotId);
  return holdingRowsIn(db, [slot.id]).map((row) => ({
    bookingId: row.id as BookingId,
    subject: subjectFrom(row),
    title: row.chip_name,
    requester: requesterOf(row),
    reservedMinutes: row.reserved_minutes,
  }));
}

/** A slot the work may go to, and what each booking would hold in it. */
export interface DeferralOffer extends DeferralPickRow {
  /** Every booking the source slot holds, in the order the lab was asked. */
  readonly takes: readonly { readonly bookingId: BookingId; readonly minutes: MinutesInSlot }[];
}

/** Where a slot's work may be moved, which is what the deferral's one select offers. */
export interface DeferDestinations {
  /**
   * What filling them in turn runs over: every later slot of the machine, or this
   * run's own later slots. Null where the operator has to pick one, and where
   * `slots` is empty there is nothing to pick either.
   */
  readonly inTurn: "machine" | "run" | null;
  readonly slots: readonly DeferralOffer[];
}

/**
 * `readSlotToDefer` is the gate and `laterSlotsOf` the list, which are the
 * command's own two.
 *
 * AND SO ARE THE FIGURES. `그 슬롯의 전류를 기준으로 시간을 계산해서 생각해야함.`
 * The operator weighs the slots before the press, so what each booking would hold
 * and what each slot has left come through `bookingsToDefer`, `minutesIn` and
 * `roomIn`, which are what the press is decided and written by.
 */
export function deferDestinationsOf(operator: OperatorCaller, slotId: SlotId): DeferDestinations {
  const db = getDb();
  const slot = readSlotToDefer(db, operator, slotId);
  const later = laterSlotsOf(db, operator, slot);
  const held = bookingsToDefer(db, slot, commitmentsIn(db, slot.id), later);
  return {
    inTurn: inTurnOf(slot, later)?.over ?? null,
    slots: later.map((to) => ({
      ...pickRowOf(to),
      openedByHand: to.placedBy === null,
      minutesLeft: roomIn(db, to).minutesLeft,
      takes: held.map((booking) => ({
        bookingId: booking.bookingId,
        minutes: minutesIn(to.id, booking),
      })),
    })),
  };
}

/**
 * What this booking would hold in each of these slots, null where one cannot
 * price it.
 *
 * `의뢰별로 미룰 때 어느 슬롯으로 미룰지, 그 슬롯의 전류를 기준으로 시간을 계산해서
 * 생각해야함.` `priceExposure` is the figure a designer is quoted when they book
 * that slot themselves.
 *
 * OFF THE BOOKING AND NOT THROUGH `readSubject`, whose gate is the chip's owner.
 * The person deferring is an operator, and `readSlotToDefer` has admitted them.
 */
function repricedIn(
  db: Database.Database,
  bookingId: BookingId,
  slots: readonly Slot[],
): ReadonlyMap<SlotId, number | null> {
  const row = db
    .prepare(
      `${SELECT_PLACEABLE}
         JOIN bookings b ON b.flow_step_id = s.id OR b.commission_id = s.commission_id
        WHERE b.id = ? AND s.step_type = ?`,
    )
    .get(bookingId, COMMISSION_EXPOSURE);
  const plan = row === undefined ? null : exposurePlansOf([placeableStepFrom(row)])[0];
  return new Map(
    slots.map((slot) => {
      if (plan === null) return [slot.id, null] as const;
      const price = priceExposure({
        slot,
        layers: plan.step.layoutId === null ? null : plan.step.layoutLayers,
        set: slot.requirementSet === null ? null : requirementSet(slot.requirementSet),
        step: { stepType: COMMISSION_EXPOSURE, plannedParams: plan.plannedParams },
      });
      return [slot.id, price.kind === "priced" ? price.reservation.reservedMinutes : null] as const;
    }),
  );
}

/**
 * These commitments of `from` as the plan takes them, priced for these slots.
 *
 * THE FIGURE FOLLOWS THE SLOT ONLY WHERE THE SLOT IS DIFFERENT. At the same
 * current under the same layout rules the stored minutes were measured against
 * exactly this, and they stand even if the designer has edited the step since:
 * `holdWarnings` tells both people about that and the facility alone moves a
 * reservation. Another current makes the old figure a claim about a machine state
 * nobody will set, and the window would quietly over-commit.
 */
function bookingsToDefer(
  db: Database.Database,
  from: Slot,
  held: readonly SlotCommitment[],
  targets: readonly Slot[],
): readonly DeferrableBooking[] {
  const differing = targets.filter(
    (to) => to.beamCurrentNa !== from.beamCurrentNa || to.requirementSet !== from.requirementSet,
  );
  // booking-guards.ts answers with plain ids, because it may not import this
  // module's BookingId. Branding them is this file's half of that split.
  return held.map((commitment) => {
    const bookingId = commitment.bookingId as BookingId;
    return differing.length === 0
      ? { ...commitment, bookingId }
      : { ...commitment, bookingId, repriced: repricedIn(db, bookingId, differing) };
  });
}

/** What this slot still has to give work moved into it. */
function roomIn(db: Database.Database, to: Slot): DeferralTarget {
  return {
    slotId: to.id,
    minutesLeft: to.schedule.kind === "rationed" ? remainingMinutes(db, to.id, to.schedule) : null,
    seats: seatCensusOf(db, to),
  };
}

export interface DeferralResult {
  readonly movedCount: number;
  /** How many slots the work landed in. One for an oxide run, more when an e-beam window spilled. */
  readonly targetCount: number;
}

/**
 * MOVES THE CHOSEN COMMITMENTS OF THIS SLOT INTO THE SLOTS AHEAD OF IT.
 *
 * `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야 하는 경우가
 * 발생할 수 있음.` and then `다음 런으로 미루기를 할 때 미룰 공정 플로우를
 * 선택하게 해주라.` The operator names the bookings; the ones they did not name
 * are not read into the plan and not written.
 *
 * `toSlotId` IS THE ONE SLOT THE OPERATOR PICKED, and without it the slots ahead
 * are filled in turn. A page drawn before the field existed sends none.
 *
 * THE ORDER IS THE SLOT'S AND NOT THE PRESS'S. `commitmentsIn`'s ORDER BY is
 * `의뢰받은 시간순에 따라` and stays the one statement of it, so the chosen set
 * is that read filtered, whatever order the ids arrived in.
 *
 * ON THE BOOKINGS UNION AND NOT THE SLOTS UNION, although the gesture is on a
 * slot's card. slots.ts may not import this module, because this module imports
 * it for the slot, the id schema and the bookable read, and booking-guards.ts
 * exists because a cycle through a module-level `z.discriminatedUnion` is a
 * crash rather than a style question. The table being written is `bookings`, and
 * this file is the one that writes it.
 */
export function deferSlotBookings(
  operator: OperatorCaller,
  slotId: SlotId,
  chosen: readonly DeferRequest[],
  toSlotId?: SlotId,
): DeferralResult {
  const db = getDb();
  const wanted = new Map(chosen.map((one) => [pickKey(one), one.shownMinutes]));
  const keyOf = ({ bookingId, stepId, commissionId }: Pick<SlotCommitment, "bookingId" | "stepId" | "commissionId">) =>
    pickKey({ bookingId, subject: subjectFrom({ id: bookingId, flow_step_id: stepId, commission_id: commissionId }) });
  const apply = db.transaction((): DeferralResult => {
    const slot = readSlotToDefer(db, operator, slotId);
    const held = commitmentsIn(db, slot.id).filter((one) => wanted.has(keyOf(one)));

    // THE IDEMPOTENCE GUARANTEE, AND THIS IS THE WHOLE OF IT. The operation's end
    // state is "none of the chosen bookings is in this slot", so one that has
    // already moved, been cancelled or was never here is dropped by the filter
    // above rather than refused, and a second press with the same choice finds
    // nothing left to do and must answer that rather than failing for want of a
    // next run. Run twice, converge, which is
    // principle-make-operations-idempotent's own test: the first press moves the
    // work and the second answers zero, and a choice that matched nothing takes
    // the same answer as one that has been moved.
    //
    // Returning here rather than after looking for a target is what makes that
    // true. An empty slot at the far edge of the placer's horizon has no later
    // slot, and refusing it deferral_no_next_run would make pressing twice
    // fail on a slot where there was never anything to move.
    if (held.length === 0) return { movedCount: 0, targetCount: 0 };

    const targets = deferralTargets(slot, laterSlotsOf(db, operator, slot), toSlotId);
    const asked = bookingsToDefer(db, slot, held, targets);

    // THE MINUTES ARE THE ONES THE OPERATOR READ, which is bookSubject's rule about
    // `shownMinutes`: the slot's current can change between the page and the press,
    // and 15 minutes shown was 33 stored. Asked before the room is, because a slot
    // too full at minutes nobody has seen is not yet a reason anybody can act on.
    if (toSlotId !== undefined) {
      const changed = held.filter((one, at) => minutesIn(toSlotId, asked[at]) !== wanted.get(keyOf(one)));
      if (changed.length > 0) {
        throw new AccountError("deferral_minutes_changed", { toSlotId, changed: changed.length });
      }
    }

    const plan = planDeferral(
      asked,
      targets.map((to) => roomIn(db, to)),
    );

    // ALL OR NOTHING OVER THE CHOSEN SET. The transaction gives it for free, and
    // the alternative is worse than it sounds: a partial move leaves the
    // operator reading a slot that still holds some of what they chose with no
    // way to tell which designers were told their day had changed and which
    // were not.
    if (plan.stranded.length > 0) {
      throw new AccountError(
        toSlotId === undefined ? "deferral_next_run_full" : "deferral_target_full",
        { slotId, stranded: plan.stranded.length },
      );
    }

    // THE LAYOUT RULES ARE NOT RE-RUN AS A GATE. The lab moved its own work and
    // the request did not change, and a broken rule has never refused a booking.
    // `heldWarnings` judges a booking by the slot it is in on every read, so the
    // person who has to run the new slot sees what its rules say.
    //
    // The trigger bookings_hold_matches_slot_update fires on this UPDATE. One
    // step type means one schedule kind, so the pairing it checks cannot break
    // on the way through, and it stays the backstop rather than the rule.
    const move = db.prepare(
      `UPDATE bookings
          SET slot_id = ?, reserved_minutes = ?,
              deferred_from_slot_id = ?, deferred_at = datetime('now')
        WHERE id = ?`,
    );
    for (const made of plan.moves) move.run(made.toSlotId, made.reservedMinutes, slotId, made.bookingId);

    return {
      movedCount: plan.moves.length,
      targetCount: new Set(plan.moves.map((made) => made.toSlotId)).size,
    };
  });

  return apply.immediate();
}

/**
 * The slots one press fills, or the reason there are none.
 *
 * NOWHERE TO GO AND HAVING TO CHOOSE ARE TWO REFUSALS, because the operator does
 * a different thing about each: opens a later slot, or picks one that is there. A
 * picked slot that has since closed, or whose day has passed, is a third.
 */
function deferralTargets(slot: Slot, later: readonly Slot[], picked: SlotId | undefined): readonly Slot[] {
  if (picked !== undefined) {
    const target = later.find((to) => to.id === picked);
    if (target === undefined) throw new AccountError("deferral_target_gone", { toSlotId: picked });
    return [target];
  }
  if (later.length === 0) throw new AccountError("deferral_no_next_run", { slotId: slot.id });
  const inTurn = inTurnOf(slot, later);
  if (inTurn === null) throw new AccountError("deferral_choose_slot", { slotId: slot.id });
  return inTurn.slots;
}

/** Far above what any run holds, so it bounds a request and never a real choice. */
const DEFER_CHOICE_MAX = 500;

/**
 * Every write and every read this unit offers, as one discriminated union
 * rather than three verbs on three routes, which is the shape slots.ts and
 * flows.ts already use.
 *
 * `preflight` is in here although it writes nothing, because it is the gate and
 * not a listing: it answers about one pairing a designer has just named, it has
 * to be the server's answer rather than the browser's guess, and putting it
 * beside the write keeps one function deciding what a booking is allowed to be.
 */
export const bookingCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("preflight"),
    subject: bookingSubjectSchema,
    slotId: slotIdSchema,
  }),
  z.object({
    type: z.literal("book"),
    subject: bookingSubjectSchema,
    slotId: slotIdSchema,
    shownMinutes: z.number().nonnegative().nullable().optional(),
  }),
  z.object({ type: z.literal("cancel"), bookingId: bookingIdSchema }),
  // The fourth verb, and the only one an operator rather than a designer sends.
  // It names the slot and the bookings chosen out of it, `미룰 공정 플로우를
  // 선택하게`. Both, because the slot is what the grant is checked against and
  // a booking that has left it is dropped rather than followed to wherever it
  // went. DeferPick says why each is named twice, so a body of bare numbers, which
  // a page drawn before 2026-12-28 sends, is refused as malformed.
  z.object({
    type: z.literal("defer"),
    slotId: slotIdSchema,
    bookings: z
      .array(
        z.object({
          bookingId: bookingIdSchema,
          subject: bookingSubjectSchema,
          shownMinutes: z.union([z.number().nonnegative(), z.null(), z.literal("unpriceable")]).optional(),
        }),
      )
      .min(1)
      .max(DEFER_CHOICE_MAX),
    toSlotId: slotIdSchema.optional(),
    // A picked slot shows its minutes, so a press that names one can say them.
  }).refine((sent) => sent.toSlotId === undefined || sent.bookings.every((one) => one.shownMinutes !== undefined)),
]);

export type BookingCommand = z.infer<typeof bookingCommandSchema>;

export interface BookingCommandResult {
  readonly booking: Booking | null;
  /** The verdict that now holds, which a page re-reads after every command rather than reasoning about what changed. */
  readonly preflight: BookingPreflight | null;
  /** What the deferral moved and where, or null from the three commands that move nothing. */
  readonly deferral: DeferralResult | null;
}

/** The one place a validated command becomes a booking operation, so the route holds no dispatch of its own. */
export function runBookingCommand(
  caller: ActiveCaller,
  command: BookingCommand,
): BookingCommandResult {
  switch (command.type) {
    case "preflight":
      return {
        booking: null,
        preflight: preflightBooking(caller, command.subject, command.slotId),
        deferral: null,
      };
    case "book": {
      const booking = bookSubject(caller, command.subject, command.slotId, command.shownMinutes);
      return {
        booking,
        preflight: preflightBooking(caller, command.subject, command.slotId),
        deferral: null,
      };
    }
    case "cancel": {
      cancelBooking(caller, command.bookingId);
      return { booking: null, preflight: null, deferral: null };
    }
    // The grant is narrowed here, exactly as runSlotCommand narrows open and
    // edit, so holding it is a type the compiler carries into the operation
    // rather than a line somebody remembers to write. Booking, cancelling and
    // the preflight stay a designer's act on their own flow.
    case "defer":
      return {
        booking: null,
        preflight: null,
        deferral: deferSlotBookings(
          asOperatorCaller(caller),
          command.slotId,
          command.bookings,
          command.toSlotId,
        ),
      };
  }
}

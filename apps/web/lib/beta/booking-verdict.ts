import type { DictKey } from "@/lib/i18n";
import { factRun, NBSP, withUnit } from "./fact-run";
import { seatFit, type SeatAsk, type SeatBound, type SeatCensus } from "./loading-seats";
import type { FitCheck } from "./slot-fit";
import type { StepType } from "./step-registry";

/**
 * What the booking gate answered, and the words it is answered in.
 *
 * Its own module with no database import, for the reason slot-step-types.ts
 * gives: the panel that shows a verdict is a client component and has to be
 * able to import this. lib/beta/bookings.ts computes these and imports the
 * shapes from here, so the browser gets the vocabulary without the table.
 *
 * Every id here is a plain number rather than a branded one. This is the shape
 * that crosses the wire and the server-to-client boundary, where a brand is
 * nothing anyway, and page.tsx on this surface already flattens branded ids to
 * numbers for the same reason.
 */

/**
 * Why this pairing cannot be booked, with the numbers a designer needs to act.
 *
 * A union rather than a message, because the wire carries codes and never
 * prose: lib/beta/client.ts is the one place a code becomes a dictionary key,
 * and that record is what keeps the two languages from going half done.
 *
 * These travel inside a successful preflight answer rather than as an error.
 * An AccountError's detail is discarded by the client, so a refusal thrown from
 * the write path arrives as a bare sentence with no figures in it, and "this
 * needs 40 minutes and 12 are left" is the only refusal a designer can act on.
 */
export type BookingBlock =
  | { readonly kind: "slot_closed" }
  | { readonly kind: "step_type_mismatch"; readonly slotTakes: StepType; readonly stepIs: StepType }
  /** This step already has a booking. The slot is named so a designer can tell their own earlier booking from a surprise. */
  | { readonly kind: "already_booked"; readonly slotId: number }
  /**
   * An electron-beam window takes a commission, and this subject is a loose
   * step. The chip's own answer travels with it, because the two remedies are
   * different: a commissioned chip needs a commission added, and a self-run
   * chip needs its answer changed first, which is a decision rather than a
   * click.
   */
  | { readonly kind: "commission_required"; readonly ebeamMode: string }
  | { readonly kind: "layout_missing" }
  /**
   * The dose is a flow-step parameter and nothing requires a designer to have
   * typed it. The position is where to go and type it.
   *
   * REACHABLE FOR A COMMISSION FROM 0029, and it was the earlier note on this
   * block that said so: it was unreachable only while preset_missing stood
   * above it in the eligibility stage and a published condition carried a dose
   * by construction. 0029 withdrew the library, so this is what refuses a body
   * whose exposure names no dose, and the boxes to type one in are the
   * member's own.
   *
   * A standalone exposure still cannot reach it: the only priced slot type is
   * ebeam_litho and its intake is a commission, so a loose step is refused
   * with commission_required before anything is priced.
   */
  | { readonly kind: "dose_missing"; readonly position: number }
  /**
   * This exposure writes no layer at all, so there is nothing to price and
   * nothing for the facility to run.
   *
   * TWO WAYS IN AND ONE REMEDY. A designer who chose which layers to expose can
   * name only layers the slot's requirement set excludes, which are the align
   * markers and the field blocks, or only a layer number the layout no longer
   * draws after a re-upload. slot-fit.ts narrows the choice to what the set
   * allows and what the file measures, and both of those narrow to nothing. The
   * other way in needs no choice at all: a layout whose only layer with area is
   * the marker layer. Both land the designer on the same step with the same
   * thing to do, which is why this is one block and not two.
   *
   * The position is that step's, exactly as dose_missing's is, because the boxes
   * to fix are the step's own.
   *
   * IT WAS A PRICE BEFORE THIS AND THAT WAS WRONG. Zero exposed layers cost the
   * fixed calibration overhead alone, so such a booking reserved two minutes of
   * an operator's window and the verdict read as clear. Nothing refused it
   * because nothing could reach the state deliberately until a designer could
   * choose their own layers.
   */
  | { readonly kind: "no_exposed_layer"; readonly position: number }
  | {
      readonly kind: "over_capacity";
      readonly reservedMinutes: number;
      readonly remainingMinutes: number;
    }
  /**
   * No seat in this window's loadings will take this request.
   *
   * Both numbers travel, for the reason FitCheck's own comment gives: a verdict
   * carrying only a boolean is one a designer cannot act on. `seats` is the
   * ceiling the bound states across every loading the window has, which is two
   * per loading for an aligned exposure and four for the window as a whole;
   * `taken` is what is already against that same ceiling. So the pair is read
   * the same way `over_capacity`'s is, as what this window has and what is left
   * of it.
   *
   * The bound says which ceiling, because the two have different remedies.
   * `kind` means the other kind of exposure still fits this window, which is a
   * fact about this request rather than about the window; `every` means the
   * window is full and nothing more goes into it at all.
   */
  | ({ readonly kind: "loading_full" } & FullBound)
  /** Seats are left, and every window they are in holds chips of another substrate thickness. */
  | ({ readonly kind: "thickness_apart" } & ThicknessBound)
  /** Nobody has said how thick this chip's substrate is, so no window can be counted for it. */
  | { readonly kind: "thickness_missing" };

type ThicknessBound = Omit<Extract<SeatBound, { bound: "thickness" }>, "bound">;
type FullBound = Exclude<SeatBound, { bound: "thickness" }>;

export type BookingBlockKind = BookingBlock["kind"];

/** The sentence each block gets. Keyed on the union, so both languages go in together or tsc refuses. */
export const BOOKING_BLOCK_KEYS: Readonly<Record<BookingBlockKind, DictKey>> = {
  slot_closed: "betaBookBlockSlotClosed",
  step_type_mismatch: "betaBookBlockStepTypeMismatch",
  already_booked: "betaBookBlockAlreadyBooked",
  commission_required: "betaBookBlockCommissionRequired",
  layout_missing: "betaBookBlockLayoutMissing",
  dose_missing: "betaBookBlockDoseMissing",
  no_exposed_layer: "betaBookBlockNoExposedLayer",
  over_capacity: "betaBookBlockOverCapacity",
  loading_full: "betaBookBlockLoadingFull",
  thickness_apart: "betaBookBlockThicknessApart",
  thickness_missing: "betaBookBlockThicknessMissing",
};

/**
 * Something wrong with a booking that does not stop it. Each member says what
 * it is for; this says why the category exists.
 *
 * THE THIRD ANSWER, AND WHY IT IS NOT A BLOCK WITH A FLAG BESIDE IT.
 * `BookingBlock` is the list of reasons a pairing cannot be booked, `isClear` is
 * that list being empty, and bookSubject answers 409 off the same emptiness. A
 * refusal carrying an "accept it anyway" boolean would make two readers agree
 * about which booleans mean refusal, and one of those readers is the 409.
 *
 * So the four rules a requirement set states left the block union altogether.
 * `BOOKING_BLOCK_KEYS` is keyed on that union, which is what stopped the move
 * being made half way: a kind left behind in the record fails tsc.
 *
 * WHY THESE FOUR AND NOTHING ELSE. Nothing a requirement set measures is
 * impossible for an operator to work around. A mark set can be found by hand, a
 * pattern wider than the write field can be stitched, an off-centre pattern can
 * be positioned differently. `over_capacity` is a window's minutes, which the
 * other people booked into it are also spending, so accepting past it takes
 * time from somebody else. `no_exposed_layer`, `dose_missing` and
 * `commission_required` each name a step nobody has finished specifying, and
 * letting one through sends a job to the machine with no instruction on it.
 * Those four stay refusals.
 *
 * THEY STAY REFUSALS AT THE GATE AND NOWHERE ELSE, which `hold_unpriceable` and
 * `hold_outgrown` are. A gate decides whether to make a promise and can simply
 * decline; an accepted booking is a promise already made, and the write that
 * spoiled it has already landed. So the same two facts that refuse a booking
 * warn about a standing one, and the difference is which way the door swings
 * rather than how serious the fact is.
 *
 * `레이아웃 조건이 안맞으면 애초에 슬롯을 안받도록 되어있잖아? 이게 자유도를 너무
 * 떨어뜨리는 것 같아서.`
 */
export type BookingWarning =
  | {
      readonly kind: "requirements_unmet";
      /** The rules that failed. Every rule's verdict, passed or failed, is on the preflight's `checks`. */
      readonly failed: readonly FitCheck[];
    }
  /**
   * THE RESERVATION NO LONGER COVERS THE WORK, WHICH IS WHAT ACCEPTING AN EDIT
   * TO A BOOKED STEP COSTS.
   *
   * `의뢰 슬롯을 예약하면 왜 파라미터 수정을 못하게 하는지 모르겠음. 파라미터
   * 수정은 가능하게 해야함.` The minutes were priced off the values the row held
   * when the booking was accepted, and flows.ts no longer refuses a write to
   * those values, so a raised dose can leave the window holding less time than
   * the exposure now needs.
   *
   * A warning and not a refusal, for `requirements_unmet`'s reason read from the
   * other end: the write has already happened, and the only two things a refusal
   * could do to the reservation are move it, which is the facility's to do, or
   * take it away, which is the designer's. So both of them are told instead, and
   * both figures travel, because `예상 노광 시간 103분, 지금 조건으로는 128분` is a
   * sentence somebody can act on and `값이 바뀌었습니다` is not.
   *
   * ONLY WHEN IT NO LONGER FITS. An edit that leaves the estimate inside the
   * reservation has cost nobody anything, and a box that appears on every
   * keystroke is a box a designer stops reading.
   */
  | {
      readonly kind: "hold_outgrown";
      /** What the booking row set aside, frozen at the moment the booking was accepted. */
      readonly reservedMinutes: number;
      /** What the same work would be priced at now. Never written back: only the facility moves a reservation. */
      readonly estimatedMinutes: number;
      /**
       * The doses the second figure was priced at, which is D130's follow-up
       * row. `예상 노광 시간 103분, 지금 조건으로는 128분` names the figures and
       * not the cause, and a raised dose is the cause this box exists for: the
       * docblock above says so and the box did not. Today's doses and not the
       * booking's, because the row froze minutes and never the dose, so what
       * can be shown is what the second number came from.
       */
      readonly dosesUcCm2: readonly number[];
    }
  /**
   * The same accepted edit, taken far enough that there is no estimate to
   * compare at all.
   *
   * The two ways in are the two the gate refuses before a booking: an exposure
   * naming no dose, and a layer choice that comes to nothing the slot allows.
   * Both were unreachable after a booking while the row was frozen, and both are
   * reachable now, because PLANNED_STEP_PARAMS relaxes presence so an emptied
   * dose box stores.
   *
   * ONE KIND FOR BOTH, because the remedy is one thing: go back to the exposure
   * and say what it writes. Two kinds would be the same sentence twice and the
   * reader would still have to open the step to find out which.
   *
   * It carries the reservation and no second figure, which is the honest shape.
   * There is no estimate, and a zero beside 예상 노광 시간 would read as a window
   * that had been emptied rather than as a recipe nobody can price.
   */
  | { readonly kind: "hold_unpriceable"; readonly reservedMinutes: number };

export type BookingWarningKind = BookingWarning["kind"];

/** The sentence each warning gets. Keyed on the union, so both languages go in together or tsc refuses. */
export const BOOKING_WARNING_KEYS: Readonly<Record<BookingWarningKind, DictKey>> = {
  requirements_unmet: "betaBookWarnRequirementsUnmet",
  hold_outgrown: "betaBookWarnHoldOutgrown",
  hold_unpriceable: "betaBookWarnHoldUnpriceable",
};

/**
 * The warnings a run of rule verdicts carries, which is the one place the
 * policy "an unmet layout rule warns and does not refuse" is written down.
 *
 * A function rather than a filter at each call site, because two surfaces ask
 * it: the designer's panel before they commit, and the holding the slot's
 * operator opens afterwards. Both hand it the `FitCheck[]` the same
 * `checkLayoutFit` produced, so this is one answer read twice rather than the
 * policy implemented in two files. `slotIntakeOf` below is here for the same
 * reason.
 */
export function layoutWarnings(checks: readonly FitCheck[]): readonly BookingWarning[] {
  const failed = checks.filter((check) => !check.satisfied);
  return failed.length === 0 ? [] : [{ kind: "requirements_unmet", failed }];
}

/** What an exposure of this layout costs a slot, with the figures shown beside the minutes. */
export interface ExposureReservationView {
  readonly reservedMinutes: number;
  readonly calculatedSeconds: number;
  readonly maxSeconds: number;
  /** Measured, summed over the exposure layers. Never derived from a typed fill figure. */
  readonly patternAreaUm2: number;
  readonly patternLayerCount: number;
  /** The doses these minutes were priced at. D130, and slot-fit.ts's own field says why it is a run. */
  readonly dosesUcCm2: readonly number[];
}

/**
 * The doses behind a reservation's minutes, as one phrase a verdict prints.
 *
 * ONE PAIR PER DOSE AND THE UNIT ON EACH, rather than one unit after a joined
 * run. `withUnit` makes a figure and its unit unbreakable, and `factRun` lets
 * the line break only after a separator, so each dose keeps its unit on
 * whichever line it lands on. A single run with the unit at the end would read
 * as the last dose's unit, and at 400px it is the one that wraps away from it.
 *
 * Here and not in either caller, because the designer's verdict and the
 * operator's warning print the same figure and a second copy is a second place
 * for the two people to be told different things.
 */
export function doseRun(dosesUcCm2: readonly number[]): string {
  return factRun(dosesUcCm2.map((dose) => withUnit(String(dose), "µC/cm²")));
}

/**
 * WHAT THIS BOOKING WOULD TAKE FROM THE SLOT IT NAMES.
 *
 * A window hands out minutes, so a booking into one is an amount, measured
 * against what the window has left. A date slot hands out a place in that day's
 * run and rations nothing, so a booking into one is not an amount at all.
 * `슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식.`
 *
 * A union and not a nullable figure, because the two are different answers and
 * a zero would read as the third one, "there is nothing left". The panel shows
 * the minutes under one arm and says the intake is open under the other, and
 * neither can show the figures the other does not have.
 */
export type BookingHoldView =
  | {
      readonly kind: "minutes";
      readonly reservation: ExposureReservationView;
      /** What the window had left when this verdict was taken. */
      readonly remainingMinutes: number;
    }
  | { readonly kind: "place" };

/**
 * What an open slot still has to give, which is the same distinction seen from
 * the picker rather than from the verdict.
 *
 * It travels to the client as part of each offered slot, so a designer reads
 * "40 분 / 180 분" on a window and "제한 없음" on a date, and the panel has no
 * number to invent for the second case.
 */
export type SlotRations =
  | { readonly kind: "minutes"; readonly remainingMinutes: number; readonly durationMinutes: number }
  | { readonly kind: "unlimited" };

/**
 * What a designer reads the moment they pick a slot, before they commit to
 * anything.
 *
 * Every rule's verdict is here whether it passed or failed, because a designer
 * who has fixed three of four wants to see the three that now pass rather than
 * a list that silently shortens.
 */
export interface BookingPreflight {
  readonly slotId: number;
  /**
   * What the verdict is about. The same shape the designer asked with, echoed
   * back, so a page holding two panels cannot show one subject's verdict under
   * another's.
   *
   * Plain numbers inside, like every other id here: this crosses the wire and
   * the server-to-client boundary, where a brand is nothing.
   */
  readonly subject:
    | { readonly kind: "step"; readonly stepId: number }
    | { readonly kind: "commission"; readonly commissionId: number };
  /**
   * How many steps this one booking covers. Three for a commission, one for a
   * standalone step.
   *
   * On screen because one booking covering three steps is the fact a designer
   * most needs to believe before they commit: the minutes are reserved once,
   * for the body, and the coating and the etch ride on the exposure's
   * measurement rather than being free.
   */
  readonly coveredSteps: number;
  /**
   * What committing would take, or null because something above stopped the
   * question being asked. A cleared verdict always carries one, which is what
   * lets the commit control be offered on the strength of the verdict alone.
   */
  readonly hold: BookingHoldView | null;
  readonly checks: readonly FitCheck[];
  /**
   * What is wrong with this pairing and does not stop it. Empty for a layout
   * that satisfies every rule its slot states, and for a slot that states none.
   *
   * Beside `blocks` and never inside it, which BookingWarning says why. Nothing
   * reads this to decide whether the booking may go through: `isClear` reads
   * `blocks` alone, so a warning leaves the commit control live.
   */
  readonly warnings: readonly BookingWarning[];
  readonly blocks: readonly BookingBlock[];
}

/** `이 칩 725 µm · 이미 의뢰된 칩 525 µm`, for the picker's row and the gate's block alike. */
export function thicknessFacts(bound: ThicknessBound, t: (key: DictKey) => string): string {
  const um = (thickness: number) => withUnit(String(thickness), "µm");
  return factRun([
    `${t("betaBookThicknessThis")}${NBSP}${um(bound.thicknessUm)}`,
    ...(bound.seatedUm.length === 0
      ? []
      : [`${t("betaBookThicknessSeated")}${NBSP}${bound.seatedUm.map(um).join(", ")}`]),
  ]);
}

export function isClear(preflight: BookingPreflight): boolean {
  return preflight.blocks.length === 0;
}

/**
 * Whether an open slot still has anything to give this request, and what refused
 * it when it does not: `이미 의뢰가 완료된 목록은 선택할 수 없게 하고.` Asked of a
 * whole list, so a picker can say so on a row before the server is asked.
 *
 * IT IS DELIBERATELY WEAKER THAN THE GATE AND CANNOT DISAGREE WITH IT. The seat
 * arm calls the same `seatFit` on the same census `preflightBooking` calls, so it
 * is one answer read twice. The time arm asks only whether any minutes are left,
 * which needs no estimate; `over_capacity`, which prices a reservation against
 * them, stays the gate's to report with its figures. So the two sets of refusals
 * nest rather than overlap, and no state has the dialog saying yes and the gate
 * saying no about one fact.
 */
export type SlotIntake =
  | { readonly kind: "open" }
  /** No minutes left at all, so nothing fits whatever it would cost. */
  | { readonly kind: "no_time" }
  | {
      readonly kind: "no_seat";
      readonly bound: FullBound["bound"];
      readonly seats: number;
      readonly taken: number;
    }
  | ({ readonly kind: "no_window" } & ThicknessBound);

export type SlotIntakeRefusal = Exclude<SlotIntake["kind"], "open">;

/** The sentence each refusal gets. Keyed on the union, so both languages go in together or tsc refuses. */
export const SLOT_INTAKE_KEYS: Readonly<Record<SlotIntakeRefusal, DictKey>> = {
  no_time: "betaBookIntakeNoTime",
  no_seat: "betaBookIntakeNoSeat",
  no_window: "betaBookIntakeNoWindow",
};

/**
 * An ask of null is not a refusal anywhere here. A window that states no loading
 * count rations no seats, which `seatCensusOf` says why; a standalone step asks
 * for no exposure kind, so there is no ceiling to measure it against.
 */
export function slotIntakeOf(
  rations: SlotRations,
  census: SeatCensus | null,
  ask: SeatAsk | null,
): SlotIntake {
  if (rations.kind === "minutes" && rations.remainingMinutes <= 0) return { kind: "no_time" };
  if (census === null || ask === null) return { kind: "open" };
  const bound = seatFit(census, ask);
  if (bound === null) return { kind: "open" };
  return bound.bound === "thickness"
    ? { kind: "no_window", thicknessUm: bound.thicknessUm, seatedUm: bound.seatedUm }
    : { kind: "no_seat", bound: bound.bound, seats: bound.seats, taken: bound.taken };
}

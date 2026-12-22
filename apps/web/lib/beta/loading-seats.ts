import { CHIPS_PER_WINDOW } from "./cassette";
import { EXPOSURE_KINDS, EXPOSURE_KIND_RULES, type ExposureKind } from "./exposure-alignment";
import { thicknessGroups } from "./substrate-thickness";

/**
 * HOW MANY CHIPS ONE E-BEAM WINDOW CAN TAKE, AND THE ONE PLACE THAT ARITHMETIC
 * LIVES.
 *
 * `이빔의 경우, 공정 시간 뿐만 아니라 의뢰 가능한 칩 개수도 제한이 있으므로 구현이
 * 필요함. ... 로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.`
 *
 * Pure, with no database import and no next/headers, for the reason
 * slot-step-types.ts and booking-verdict.ts both give: the refusal a designer
 * reads and the holdings block an operator reads are both drawn from these
 * figures, and the booking panel is a client component.
 *
 * A LOADING IS A SEAT BUDGET AND NOT TWO COUNTERS. The budget is one value that
 * both callers read, so the gate that refuses a booking and the card that draws
 * what a window is holding cannot disagree about what a loading is. Two counters
 * kept beside each other is the shape where they can: one caller adds a seat and
 * the other reads the total it did not update.
 *
 * WHY ONE BOUND PER KIND PLUS ONE BOUND ON THE TOTAL IS THE WHOLE OF
 * FEASIBILITY FOR CHIPS OF ONE THICKNESS, which is the one thing in this file
 * worth arguing rather than reading. Seating chips in a loading looks like an assignment problem, and an
 * assignment problem wants a matching. It does not need one here, because the
 * kinds are nested: every seat that takes an aligned exposure takes a plain one
 * too, so the plain seats are a superset of the aligned seats rather than a
 * second overlapping set. For a nested structure over N loadings, `a ≤ 2N`
 * together with `a + p ≤ 4N` is exactly the condition for an assignment to
 * exist. Seat the aligned chips in the aligned-capable seats first, which the
 * first inequality says there is room for, and every remaining chip is plain and
 * fits any seat that is left, which the second says there are enough of. So the
 * two numbers are not an approximation of feasibility, they are feasibility, and
 * **there is no matching in this file on purpose.**
 *
 * TWO THICKNESSES ARE COUNTED IN WINDOWS INSTEAD, by the same argument. A window
 * holds two chips of one thickness, so a group of n chips takes ⌈n/2⌉ windows
 * and its aligned chips take ⌈a/2⌉ of the one window per loading that aligns.
 * Those are windows of the group's own n, so summed over the groups the two
 * counts against N and 2N are again the condition and need no matching. With one
 * thickness they say exactly what the seat counts say.
 *
 * A THIRD KIND WHOSE SEATS ARE NOT NESTED INSIDE ANOTHER'S WOULD BREAK THAT
 * ARGUMENT, and it is the thing to come back here for. Two kinds that each reach
 * seats the other cannot would make the counts above satisfiable by a loading
 * that cannot physically be filled, and then this module owes somebody a real
 * matching. A third kind nested inside the plain seats, like a mask that fits
 * only one of the four, costs nothing and is already handled.
 */

/**
 * How many chips one loading of the column holds, whatever kinds they are.
 *
 * ITS OWN CONSTANT AND NOT `max(seatsPerLoading)`, which would read the same
 * today and is the wrong statement. A third kind that could sit in five seats
 * would silently grow every loading in the lab, where what it actually means is
 * that the holder has changed. The test pins that no kind reaches more seats
 * than this.
 */
export const SEATS_PER_LOADING = 4;

/** What one chip asks of a loading: its exposure's kind and how thick its substrate is, null where nobody has said. */
export interface SeatAsk {
  readonly kind: ExposureKind;
  readonly thicknessUm: number | null;
}

/** What one window's loadings already hold, as the one count the whole unit reads. */
export interface SeatCensus {
  /**
   * How many times the operator said the column gets loaded. Always at least 1;
   * a window with nobody's answer has no census at all, because a slot that
   * states no loading count rations no seats.
   */
  readonly loadings: number;
  /** How many commissions of each kind are already committed. Exhaustive over ExposureKind. */
  readonly taken: Readonly<Record<ExposureKind, number>>;
  /** The same commissions one by one, which is what the thickness rule needs. */
  readonly seated: readonly SeatAsk[];
}

/** Which ceiling refused a request. */
export type SeatBoundName =
  /** No seat left that takes this kind of exposure, although the window still has room for the other kind. */
  | "kind"
  /** Every seat in every loading is taken. */
  | "every"
  /** Seats are left, and none of them is in a window holding chips of this thickness. */
  | "thickness";

/** One ceiling and what is already against it, which is what a refusal has to show. */
export type SeatBound =
  | {
      readonly bound: Exclude<SeatBoundName, "thickness">;
      readonly exposureKind: ExposureKind;
      readonly seats: number;
      readonly taken: number;
    }
  | {
      readonly bound: "thickness";
      readonly thicknessUm: number;
      /** The other thicknesses already in, thinnest first, each said once. */
      readonly seatedUm: readonly number[];
    };

/**
 * The census of a window that states this many loadings and is already holding
 * these chips.
 *
 * It takes the chips in the order the lab was asked and counts them, rather than
 * taking a tally somebody else built, so every caller of this module gets its
 * totals from the same arithmetic.
 */
export function seatCensus(loadings: number, seated: readonly SeatAsk[]): SeatCensus {
  return {
    loadings,
    taken: Object.fromEntries(
      EXPOSURE_KINDS.map((kind) => [kind, seated.filter((asked) => asked.kind === kind).length]),
    ) as Readonly<Record<ExposureKind, number>>,
    seated,
  };
}

/** The seats a census's loadings allow for one kind. */
export function seatsFor(census: SeatCensus, kind: ExposureKind): number {
  return census.loadings * EXPOSURE_KIND_RULES[kind].seatsPerLoading;
}

/** Every seat the loadings hold. */
export function seatsInAll(census: SeatCensus): number {
  return census.loadings * SEATS_PER_LOADING;
}

/** Everything already committed, summed off the census so there is no second count to disagree. */
export function takenInAll(census: SeatCensus): number {
  return EXPOSURE_KINDS.reduce((total, kind) => total + census.taken[kind], 0);
}

/** Whether the loadings have the windows these chips need, two of one thickness to a window. */
export function windowsHold(census: SeatCensus): boolean {
  const groups = thicknessGroups(census.seated, (chip) => chip.thicknessUm);
  const needed = (takes: (chip: SeatAsk) => boolean) =>
    groups.reduce((sum, group) => sum + Math.ceil(group.filter(takes).length / CHIPS_PER_WINDOW), 0);
  return (
    needed(() => true) <= seatsInAll(census) / CHIPS_PER_WINDOW &&
    EXPOSURE_KINDS.filter(hasOwnCeiling).every(
      (kind) => needed((chip) => chip.kind === kind) <= seatsFor(census, kind) / CHIPS_PER_WINDOW,
    )
  );
}

/**
 * Whether one more chip fits, and the ceiling that refused it otherwise.
 *
 * `every` IS CHECKED FIRST AND THE ORDER IS THE DECISION. A one-loading window
 * holding two aligned and two plain is against both ceilings for an aligned
 * request, and reporting the kind ceiling there would tell a designer that the
 * other kind still has room when it does not: `자리 2 · 이미 찬 자리 2` reads as
 * a window with two plain seats free. Checked in this order, the `kind` answer
 * is only ever reached when the other kind genuinely still fits, so it means
 * what the sentence beside it says.
 *
 * THE THICKNESS IS ASKED LAST, for the same reason: it is only the answer where
 * a seat is free and the chip still cannot sit in it. A chip whose thickness
 * nobody has said is not refused here. The gate asks for the figure instead.
 */
export function seatFit(census: SeatCensus, ask: SeatAsk): SeatBound | null {
  const { kind, thicknessUm } = ask;
  const every = seatsInAll(census);
  const takenEverywhere = takenInAll(census);
  if (takenEverywhere >= every) {
    return { bound: "every", exposureKind: kind, seats: every, taken: takenEverywhere };
  }

  // AND THE KIND CEILING IS ONLY ASKED OF A KIND THAT HAS ONE. For a kind
  // reaching every seat the two ceilings are the same number, so the check above
  // has already caught every case this one could: `taken[kind] >= 4N` forces
  // `takenEverywhere >= 4N`. A second reader swept the whole feasible space for
  // up to four loadings and measured the arm reached twenty times, every one of
  // them aligned and never once plain. Written out rather than left dead, so the
  // reader does not have to derive that it cannot fire.
  if (hasOwnCeiling(kind)) {
    const seats = seatsFor(census, kind);
    const taken = census.taken[kind];
    if (taken >= seats) return { bound: "kind", exposureKind: kind, seats, taken };
  }

  if (thicknessUm === null || windowsHold(withSeat(census, ask))) return null;
  const others = census.seated.flatMap((chip) =>
    chip.thicknessUm === null || chip.thicknessUm === thicknessUm ? [] : [chip.thicknessUm],
  );
  return {
    bound: "thickness",
    thicknessUm,
    seatedUm: [...new Set(others)].sort((a, b) => a - b),
  };
}

/**
 * Whether this kind reaches fewer seats than a loading holds, and so states a
 * ceiling of its own that the window's total does not already say.
 *
 * FOR THE OPERATOR'S CARD, AND IT IS THERE BECAUSE A DENOMINATOR LIED. A plain
 * exposure reaches every seat, so its ceiling is the window's total, and a row
 * reading `일반 노광 1 / 8` beside a total of `3 / 8` invited the reader to
 * subtract per row and conclude seven plain seats were free when five were. A
 * kind with no ceiling of its own has nothing to put in a denominator, so the
 * card shows what is in and lets the total row carry the ceiling once.
 *
 * Asked of the kind rather than of the census, because it is a property of the
 * holder and does not move with the loading count: at two loadings the figures
 * are 4 and 8 and the plain row is exactly as redundant.
 */
export function hasOwnCeiling(kind: ExposureKind): boolean {
  return EXPOSURE_KIND_RULES[kind].seatsPerLoading < SEATS_PER_LOADING;
}

/** The census as it stands once one more chip is seated. */
export function withSeat(census: SeatCensus, ask: SeatAsk): SeatCensus {
  return seatCensus(census.loadings, [...census.seated, ask]);
}

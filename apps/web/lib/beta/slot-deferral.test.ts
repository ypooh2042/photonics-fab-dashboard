import { describe, expect, it } from "vitest";
import type { ExposureKind } from "./exposure-alignment";
import { addDaysToLabDate, labToday } from "./lab-time";
import { seatCensus } from "./loading-seats";
import {
  inTurnOf,
  laterSlots,
  planDeferral,
  type DeferrableBooking,
  type DeferralSlot,
  type DeferralTarget,
} from "./slot-deferral";

/**
 * The spill, read off the plan rather than off a screen.
 *
 * This is the lever for the whole deferral: the order the bookings move in and
 * which occurrence each one lands in are the two things a person watching the
 * page cannot check, and they are both decided here with no database in the way.
 */

let nextId = 0;

/** One booking as the plan needs it, with an id that is only ever compared to itself. */
function booking(
  overrides: { minutes?: number | null; kind?: ExposureKind | null; thicknessUm?: number } = {},
): DeferrableBooking {
  nextId += 1;
  return {
    bookingId: nextId as never,
    reservedMinutes: overrides.minutes === undefined ? 10 : overrides.minutes,
    seat:
      overrides.kind === null
        ? null
        : { kind: overrides.kind ?? "plain", thicknessUm: overrides.thicknessUm ?? 525 },
  };
}

/** One later occurrence. `minutes: null` is a run that rations none and `loadings: null` a window that states no count. */
function target(
  slotId: number,
  overrides: { minutes?: number | null; loadings?: number | null } = {},
): DeferralTarget {
  const loadings = overrides.loadings === undefined ? null : overrides.loadings;
  return {
    slotId: slotId as never,
    minutesLeft: overrides.minutes === undefined ? null : overrides.minutes,
    seats: loadings === null ? null : seatCensus(loadings, []),
  };
}

function landings(bookings: readonly DeferrableBooking[], targets: readonly DeferralTarget[]) {
  const plan = planDeferral(bookings, targets);
  return {
    moves: plan.moves.map((move) => [move.bookingId as number, move.toSlotId as number]),
    stranded: plan.stranded.map((id) => id as number),
  };
}

describe("bookings of different substrate thickness", () => {
  it("moves on the one no window of the first occurrence can hold", () => {
    nextId = 0;
    const bookings = [booking(), booking(), booking(), booking({ thicknessUm: 725 })];
    expect(landings(bookings, [target(7, { loadings: 1 }), target(8, { loadings: 1 })])).toEqual({
      moves: [
        [1, 7],
        [2, 7],
        [3, 7],
        [4, 8],
      ],
      stranded: [],
    });
  });
});

describe("a run with room for everything in it", () => {
  it("moves all of them into the first occurrence", () => {
    nextId = 0;
    const three = [booking(), booking(), booking()];
    expect(landings(three, [target(7, { minutes: 240, loadings: 2 }), target(8, { minutes: 240 })])).toEqual({
      moves: [
        [1, 7],
        [2, 7],
        [3, 7],
      ],
      stranded: [],
    });
  });
});

describe("an occurrence that fills up", () => {
  it("spills the rest into the one after, in the order the lab was asked", () => {
    nextId = 0;
    const three = [booking({ minutes: 20 }), booking({ minutes: 20 }), booking({ minutes: 20 })];
    expect(landings(three, [target(7, { minutes: 40 }), target(8, { minutes: 40 })])).toEqual({
      moves: [
        [1, 7],
        [2, 7],
        [3, 8],
      ],
      stranded: [],
    });
  });

  /**
   * FIRST FIT, PINNED. 10, 25 and 10 minutes into two half-hour runs: the first
   * and the third take the first run and only the second moves on. Next fit
   * would never look back at the first run once the 25 had passed it, and would
   * move two of the three a fortnight further out for no reason.
   */
  it("does not push a short exposure behind a long one that could not fit", () => {
    nextId = 0;
    const mixed = [booking({ minutes: 10 }), booking({ minutes: 25 }), booking({ minutes: 10 })];
    expect(landings(mixed, [target(7, { minutes: 30 }), target(8, { minutes: 30 })])).toEqual({
      moves: [
        [1, 7],
        [2, 8],
        [3, 7],
      ],
      stranded: [],
    });
  });
});

describe("the seats in the occurrences ahead", () => {
  it("puts two aligned commissions in a one-loading run and the third in the next", () => {
    nextId = 0;
    const aligned = [
      booking({ kind: "aligned", minutes: null }),
      booking({ kind: "aligned", minutes: null }),
      booking({ kind: "aligned", minutes: null }),
    ];
    expect(landings(aligned, [target(7, { loadings: 1 }), target(8, { loadings: 1 })])).toEqual({
      moves: [
        [1, 7],
        [2, 7],
        [3, 8],
      ],
      stranded: [],
    });
  });

  it("fills one loading with two of each kind and strands the fifth", () => {
    nextId = 0;
    for (const fifth of ["aligned", "plain"] as const) {
      nextId = 0;
      const four = (["aligned", "plain", "aligned", "plain"] as const).map((kind) =>
        booking({ kind, minutes: null }),
      );
      expect(landings([...four, booking({ kind: fifth, minutes: null })], [target(7, { loadings: 1 })])).toEqual({
        moves: [
          [1, 7],
          [2, 7],
          [3, 7],
          [4, 7],
        ],
        stranded: [5],
      });
    }
  });
});

describe("nowhere to move the work to", () => {
  it("strands everything when the run has no later occurrence", () => {
    nextId = 0;
    const two = [booking(), booking()];
    expect(landings(two, [])).toEqual({ moves: [], stranded: [1, 2] });
  });

  it("strands everything when every occurrence ahead is already full", () => {
    nextId = 0;
    const two = [booking({ minutes: 20 }), booking({ minutes: 20 })];
    expect(landings(two, [target(7, { minutes: 5 }), target(8, { minutes: 0 })])).toEqual({
      moves: [],
      stranded: [1, 2],
    });
  });

  /** A plan with anything stranded is not applied, so a partly fitting set is still all stranded. */
  it("strands the one that does not fit and moves the ones that do", () => {
    nextId = 0;
    const two = [booking({ minutes: 25 }), booking({ minutes: 10 })];
    expect(landings(two, [target(7, { minutes: 10 })])).toEqual({
      moves: [[2, 7]],
      stranded: [1],
    });
  });
});

/**
 * `LP oxide 또는 PE oxide의 경우는 다음번 런에 한꺼번에 진행하면 되지만.` A date
 * slot rations nothing, so this is a consequence of the two ceilings being null
 * rather than a second rule about oxide.
 */
describe("a run that rations nothing", () => {
  it("takes every booking in one go", () => {
    nextId = 0;
    const five = Array.from({ length: 5 }, () => booking({ minutes: null, kind: null }));
    expect(landings(five, [target(7), target(8)])).toEqual({
      moves: [
        [1, 7],
        [2, 7],
        [3, 7],
        [4, 7],
        [5, 7],
      ],
      stranded: [],
    });
  });
});

describe("a slot holding nothing", () => {
  it("answers an empty plan rather than stranding anything", () => {
    expect(landings([], [target(7, { minutes: 30, loadings: 1 })])).toEqual({ moves: [], stranded: [] });
    expect(landings([], [])).toEqual({ moves: [], stranded: [] });
  });
});

describe("what the plan does to what it was given", () => {
  it("leaves the targets and the bookings alone", () => {
    nextId = 0;
    const bookings = [booking({ kind: "aligned", minutes: 10 }), booking({ kind: "aligned", minutes: 10 })];
    const targets = [target(7, { minutes: 30, loadings: 1 })];
    const before = JSON.stringify({ bookings, targets });

    planDeferral(bookings, targets);

    expect(JSON.stringify({ bookings, targets })).toBe(before);
  });
});

describe("a booking whose minutes differ by the slot", () => {
  it("is measured against each slot by that slot's own figure, and the move carries it", () => {
    nextId = 0;
    const slow = { ...booking({ minutes: 10 }), repriced: new Map([[7 as never, 40], [8 as never, 25]]) };
    const plan = planDeferral([slow, booking({ minutes: 10 })], [target(7, { minutes: 30 }), target(8, { minutes: 30 })]);
    expect(plan.moves).toEqual([
      { bookingId: 1, toSlotId: 8, reservedMinutes: 25 },
      { bookingId: 2, toSlotId: 7, reservedMinutes: 10 },
    ]);
  });

  it("does not go into a slot nobody can price it for, even one that rations no minutes", () => {
    nextId = 0;
    const unpriced = { ...booking(), repriced: new Map([[7 as never, null]]) };
    expect(landings([unpriced], [target(7), target(8)])).toEqual({ moves: [[1, 8]], stranded: [] });
  });
});

/** Which slots lie behind one, and in what order. The dates are compared to each other and never to a clock. */
const day = (ahead: number) => addDaysToLabDate(labToday(), ahead);
describe("the slots behind this one", () => {
  type Run = "ebeam_window" | "cvd_oxide_lp" | "cvd_oxide_pe" | null;
  const slot = (id: number, onDate: string, placedBy: Run, placedForDate = onDate): DeferralSlot =>
    ({
      id,
      stepType: placedBy === "ebeam_window" ? "ebeam_litho" : "cvd",
      placedBy,
      placedForDate: placedBy === null ? null : placedForDate,
      schedule: { onDate },
    }) as unknown as DeferralSlot;
  const ids = (from: DeferralSlot, open: readonly DeferralSlot[]) => laterSlots(from, open).map((one) => one.id);

  it("keeps two occurrences of one run in their own order when a day was moved", () => {
    const from = slot(1, day(7), "ebeam_window");
    const movedEarlier = slot(2, day(6), "ebeam_window", day(21));
    expect(ids(from, [movedEarlier])).toEqual([2]);
    expect(ids(movedEarlier, [from])).toEqual([]);
  });

  it("orders by the occurrence for a placed slot, the day for a hand-opened one, then the id", () => {
    const from = slot(1, day(0), "cvd_oxide_lp");
    const placed = slot(5, day(19), "cvd_oxide_lp", day(9));
    const byHand = [slot(9, day(14), null), slot(4, day(9), null), slot(3, day(9), null)];
    expect(ids(from, [...byHand, placed])).toEqual([3, 4, 5, 9]);
  });

  it("names the turn only where the machine is certain", () => {
    const lp = slot(1, day(0), "cvd_oxide_lp");
    const byHand = slot(2, day(4), null);
    const nextLp = slot(3, day(14), "cvd_oxide_lp");
    expect(inTurnOf(lp, [byHand, nextLp])).toEqual({ over: "run", slots: [nextLp] });
    expect(inTurnOf(lp, [byHand])).toBeNull();
    expect(inTurnOf(byHand, [nextLp])).toBeNull();
    const ebeam = slot(6, day(0), "ebeam_window");
    expect(inTurnOf(ebeam, [slot(7, day(8), "ebeam_window")])?.over).toBe("machine");
  });
});

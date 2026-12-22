import { describe, expect, it } from "vitest";
import { EXPOSURE_KINDS, EXPOSURE_KIND_RULES, type ExposureKind } from "./exposure-alignment";
import {
  SEATS_PER_LOADING,
  hasOwnCeiling,
  seatCensus,
  seatFit,
  seatsFor,
  seatsInAll,
  takenInAll,
  withSeat,
  type SeatAsk,
  type SeatCensus,
} from "./loading-seats";

/**
 * The seat rule asked the way both of its callers ask it: does one more of this
 * kind fit, and if not which ceiling says so.
 *
 * Every scene here is a census built from a loading count and a list of kinds,
 * which is what the gate and the operator's card each hand this module. Nothing
 * reaches inside the census, so the shape of the arithmetic can change without
 * these moving.
 */

/** One window, as the operator opened it and as the bookings left it. */
function census(loadings: number, ...kinds: ExposureKind[]): SeatCensus {
  return seatCensus(loadings, kinds.map((kind) => chip(kind)));
}

/** One chip asking for a seat, all of one substrate thickness unless a case says otherwise. */
function chip(kind: ExposureKind, thicknessUm: number | null = 525): SeatAsk {
  return { kind, thicknessUm };
}

function repeated(kind: ExposureKind, times: number): ExposureKind[] {
  return Array.from({ length: times }, () => kind);
}

describe("an empty loading", () => {
  it("takes either kind", () => {
    const empty = census(1);
    expect(seatFit(empty, chip("aligned"))).toBeNull();
    expect(seatFit(empty, chip("plain"))).toBeNull();
  });

  it("holds four seats in all and two of them for an aligned exposure", () => {
    const empty = census(1);
    expect(seatsInAll(empty)).toBe(4);
    expect(seatsFor(empty, "aligned")).toBe(2);
    expect(seatsFor(empty, "plain")).toBe(4);
    expect(takenInAll(empty)).toBe(0);
  });
});

/**
 * THE OWNER'S PARENTHESIS, AND THE TEST THAT PROVES IT. `정렬 노광 칩 2칸은 일반
 * 노광 칩도 들어갈 수 있음.` Two aligned chips fill both of the seats an aligned
 * exposure can reach, and the window is not full: the two plain-only seats are
 * still there and a plain request still gets one.
 */
describe("a loading already holding two aligned exposures", () => {
  const held = census(1, "aligned", "aligned");

  it("refuses a third aligned exposure on the kind's own ceiling, with both numbers", () => {
    expect(seatFit(held, chip("aligned"))).toEqual({
      bound: "kind",
      exposureKind: "aligned",
      seats: 2,
      taken: 2,
    });
  });

  it("still takes a plain exposure, so the two aligned seats going does not close the window", () => {
    expect(seatFit(held, chip("plain"))).toBeNull();
    expect(takenInAll(held)).toBe(2);
  });
});

describe("a loading holding two aligned and two plain", () => {
  const full = census(1, "aligned", "plain", "aligned", "plain");

  it("refuses both kinds on the total rather than on either kind", () => {
    for (const kind of EXPOSURE_KINDS) {
      expect(seatFit(full, chip(kind))).toEqual({
        bound: "every",
        exposureKind: kind,
        seats: 4,
        taken: 4,
      });
    }
  });
});

describe("a loading holding four plain exposures", () => {
  const full = census(1, ...repeated("plain", 4));

  it("refuses a fifth plain exposure on the total", () => {
    expect(seatFit(full, chip("plain"))).toEqual({
      bound: "every",
      exposureKind: "plain",
      seats: 4,
      taken: 4,
    });
  });

  /**
   * The order inside seatFit, read from outside. The aligned ceiling is also
   * against this window, since no aligned chip is in it and two seats would take
   * one, so a module that checked the kind first would answer `자리 2 · 이미 찬
   * 자리 0` and say there is room where there is none.
   */
  it("refuses an aligned exposure on the total and not on the kind", () => {
    expect(seatFit(full, chip("aligned"))?.bound).toBe("every");
  });
});

describe("three loadings", () => {
  it("takes six aligned exposures and refuses the seventh on the kind's ceiling", () => {
    const six = census(3, ...repeated("aligned", 6));
    expect(seatFit(census(3, ...repeated("aligned", 5)), chip("aligned"))).toBeNull();
    expect(seatFit(six, chip("aligned"))).toEqual({
      bound: "kind",
      exposureKind: "aligned",
      seats: 6,
      taken: 6,
    });
  });

  it("takes twelve in all and refuses the thirteenth on the total", () => {
    const twelve = census(3, ...repeated("aligned", 6), ...repeated("plain", 6));
    expect(takenInAll(twelve)).toBe(12);
    expect(seatFit(census(3, ...repeated("aligned", 6), ...repeated("plain", 5)), chip("plain"))).toBeNull();
    expect(seatFit(twelve, chip("plain"))).toEqual({
      bound: "every",
      exposureKind: "plain",
      seats: 12,
      taken: 12,
    });
  });
});

describe("seating one more", () => {
  it("leaves the census it was given alone and answers a new one", () => {
    const before = census(1, "aligned");
    const after = withSeat(before, chip("aligned"));

    expect(before.taken).toEqual({ aligned: 1, plain: 0 });
    expect(after.taken).toEqual({ aligned: 2, plain: 0 });
    expect(seatFit(after, chip("aligned"))?.bound).toBe("kind");
  });

  it("fills a loading in four moves whatever order the kinds arrive in", () => {
    const filled = ["plain", "aligned", "plain", "aligned"].reduce(
      (seated, kind) => withSeat(seated, chip(kind as ExposureKind)),
      census(1),
    );
    expect(takenInAll(filled)).toBe(4);
    expect(seatFit(filled, chip("plain"))?.bound).toBe("every");
  });
});

/**
 * 두께가 다른 칩은 같은 윈도우에 로딩이 안된다. A loading is two windows of two
 * chips and one of them aligns, which is what each case below fills.
 */
describe("substrate thickness", () => {
  const seated = (loadings: number, ...chips: SeatAsk[]) => seatCensus(loadings, chips);
  const thin = chip("plain", 525);
  const thick = chip("plain", 725);

  it("seats two thicknesses in the two windows of one loading", () => {
    expect(seatFit(seated(1, thin, thin), thick)).toBeNull();
    expect(seatFit(seated(1, thin, thin, thick), thick)).toBeNull();
    expect(seatFit(seated(1, thin, thick), thin)).toBeNull();
  });

  it("refuses a chip whose only free seat is beside another thickness", () => {
    expect(seatFit(seated(1, thin, thin, thin), thick)).toEqual({
      bound: "thickness",
      thicknessUm: 725,
      seatedUm: [525],
    });
    expect(seatFit(seated(1, thin, thick), chip("plain", 1000))).toEqual({
      bound: "thickness",
      thicknessUm: 1000,
      seatedUm: [525, 725],
    });
  });

  it("refuses a second thickness that also needs the one window that aligns", () => {
    const held = seated(1, chip("aligned", 525));
    expect(seatFit(held, chip("aligned", 725))?.bound).toBe("thickness");
    expect(seatFit(held, chip("aligned", 540))).toBeNull();
    expect(seatFit(seated(2, chip("aligned", 525)), chip("aligned", 725))).toBeNull();
  });

  it("keeps an aligned chip's window open to a plain chip of its own thickness only", () => {
    const held = seated(1, chip("aligned", 525), thick, thick);
    expect(seatFit(held, thin)).toBeNull();
    expect(seatFit(held, thick)?.bound).toBe("thickness");
  });

  it("says the total or the kind first when those are full", () => {
    expect(seatFit(seated(1, thin, thin, thin, thin), thick)?.bound).toBe("every");
    expect(
      seatFit(seated(1, chip("aligned", 525), chip("aligned", 525)), chip("aligned", 725))?.bound,
    ).toBe("kind");
  });

  it("gives a seated chip nobody measured a window of its own", () => {
    const unknown = chip("plain", null);
    expect(seatFit(seated(1, unknown, thin), thin)).toBeNull();
    expect(seatFit(seated(1, unknown, thin, thin), thin)?.bound).toBe("thickness");
  });

  it("asks nothing about the thickness of a chip that has not said it, which the gate refuses itself", () => {
    expect(seatFit(seated(1, thin, thin, thin), chip("plain", null))).toBeNull();
  });
});

/**
 * The two statements that keep the registry and this module honest about each
 * other, which is the reason SEATS_PER_LOADING is its own constant.
 */
describe("the registry the arithmetic reads", () => {
  it("gives no kind more seats than one loading holds", () => {
    for (const kind of EXPOSURE_KINDS) {
      expect(EXPOSURE_KIND_RULES[kind].seatsPerLoading).toBeLessThanOrEqual(SEATS_PER_LOADING);
      expect(EXPOSURE_KIND_RULES[kind].seatsPerLoading).toBeGreaterThan(0);
    }
  });

  it("prices every kind the union holds and no key the union does not", () => {
    expect(Object.keys(EXPOSURE_KIND_RULES).sort()).toEqual([...EXPOSURE_KINDS].sort());
  });

  it("counts a census over every kind, so a third one starts at zero rather than at undefined", () => {
    expect(Object.keys(census(1).taken).sort()).toEqual([...EXPOSURE_KINDS].sort());
  });

  /**
   * The operator's card prints a denominator only for a kind that has a ceiling
   * of its own, because a kind reaching every seat shares the window's total and
   * printing it twice made a reader subtract twice. These two cases are what the
   * card's rule is read off, so a third kind lands on whichever side it belongs.
   */
  it("says which kinds state a ceiling the window's total does not already say", () => {
    expect(hasOwnCeiling("aligned")).toBe(true);
    expect(hasOwnCeiling("plain")).toBe(false);
  });

  it("gives a kind with no ceiling of its own exactly the window's own total", () => {
    for (const loadings of [1, 2, 5]) {
      const empty = census(loadings);
      for (const kind of EXPOSURE_KINDS) {
        if (hasOwnCeiling(kind)) expect(seatsFor(empty, kind)).toBeLessThan(seatsInAll(empty));
        else expect(seatsFor(empty, kind)).toBe(seatsInAll(empty));
      }
    }
  });
});

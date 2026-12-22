import { describe, expect, it } from "vitest";
import { SLOT_INTAKE_KEYS, slotIntakeOf, type SlotRations } from "./booking-verdict";
import { EXPOSURE_KINDS, type ExposureKind } from "./exposure-alignment";
import { seatCensus, seatFit, type SeatAsk, type SeatCensus } from "./loading-seats";
import { dictionary } from "@/lib/i18n";

/**
 * THE PROPERTY IS NESTING, NOT AGREEMENT. The gate refuses strictly more, since
 * it prices the exposure and this does not, so what has to hold is that no
 * pairing this calls open is refused by the gate on a figure this was given.
 */

function minutes(remaining: number, duration: number): SlotRations {
  return { kind: "minutes", remainingMinutes: remaining, durationMinutes: duration };
}

const unlimited: SlotRations = { kind: "unlimited" };

function census(loadings: number, ...kinds: ExposureKind[]): SeatCensus {
  return seatCensus(loadings, kinds.map((kind) => chip(kind)));
}

function chip(kind: ExposureKind, thicknessUm = 525): SeatAsk {
  return { kind, thicknessUm };
}

describe("a window with time and seats", () => {
  it("is open", () => {
    expect(slotIntakeOf(minutes(120, 180), census(2), chip("aligned"))).toEqual({ kind: "open" });
  });
});

describe("the time arm", () => {
  it("refuses a window with nothing left", () => {
    expect(slotIntakeOf(minutes(0, 180), census(4), chip("aligned"))).toEqual({ kind: "no_time" });
  });

  /** A minute is not enough for anything this lab exposes, but saying so here
      would be the browser pricing a reservation it cannot measure. */
  it("leaves a window with one minute left open, for the verdict to refuse with figures", () => {
    expect(slotIntakeOf(minutes(1, 180), census(4), chip("aligned"))).toEqual({ kind: "open" });
  });

  it("refuses a window the bookings overran, which a negative remainder would be", () => {
    expect(slotIntakeOf(minutes(-5, 180), census(4), chip("aligned"))).toEqual({ kind: "no_time" });
  });

  /** `슬롯이 열리기만 하면 자유롭게 다들 의뢰하는 형식.` */
  it("never fires on a date slot, which rations no time at all", () => {
    expect(slotIntakeOf(unlimited, null, chip("aligned"))).toEqual({ kind: "open" });
    expect(slotIntakeOf(unlimited, census(1, "aligned", "aligned"), chip("aligned"))).toEqual({
      kind: "no_seat",
      bound: "kind",
      seats: 2,
      taken: 2,
    });
  });

  it("is asked before the seats, so a window out of both says the time", () => {
    expect(slotIntakeOf(minutes(0, 30), census(1, "aligned", "aligned"), chip("aligned"))).toEqual({
      kind: "no_time",
    });
  });
});

describe("the seat arm", () => {
  it("carries the ceiling and what is against it, so a row can say why", () => {
    expect(slotIntakeOf(minutes(120, 180), census(1, "aligned", "aligned"), chip("aligned"))).toEqual({
      kind: "no_seat",
      bound: "kind",
      seats: 2,
      taken: 2,
    });
  });

  it("reports the window's own ceiling when every seat is gone", () => {
    const full = census(1, "aligned", "aligned", "plain", "plain");
    expect(slotIntakeOf(minutes(120, 180), full, chip("plain"))).toEqual({
      kind: "no_seat",
      bound: "every",
      seats: 4,
      taken: 4,
    });
  });

  it("never fires on a window that states no loading count", () => {
    expect(slotIntakeOf(minutes(120, 180), null, chip("aligned"))).toEqual({ kind: "open" });
  });

  it("never fires for a subject that asks for no kind", () => {
    const full = census(1, "aligned", "aligned", "plain", "plain");
    expect(slotIntakeOf(minutes(120, 180), full, null)).toEqual({ kind: "open" });
  });
});

describe("the thickness arm", () => {
  it("says no window is left where the seats that are left are beside another thickness", () => {
    const held = census(1, "plain", "plain", "plain");
    expect(slotIntakeOf(minutes(120, 180), held, chip("plain", 725))).toEqual({
      kind: "no_window",
      thicknessUm: 725,
      seatedUm: [525],
    });
    expect(slotIntakeOf(minutes(120, 180), held, chip("plain"))).toEqual({ kind: "open" });
  });
});

describe("the picker and the gate cannot disagree about a seat", () => {
  /** Swept rather than sampled: the claim is that this is the same answer and
      not a second one. */
  it("answers exactly what seatFit answers, over the whole feasible space", () => {
    let checked = 0;
    let refusals = 0;
    for (let loadings = 1; loadings <= 4; loadings += 1) {
      for (let aligned = 0; aligned <= loadings * 4; aligned += 1) {
        for (let plain = 0; plain + aligned <= loadings * 4; plain += 1) {
          const held = census(
            loadings,
            ...Array.from({ length: aligned }, (): ExposureKind => "aligned"),
            ...Array.from({ length: plain }, (): ExposureKind => "plain"),
          );
          for (const kind of EXPOSURE_KINDS) {
            const bound = seatFit(held, chip(kind));
            const intake = slotIntakeOf(minutes(120, 180), held, chip(kind));
            checked += 1;
            if (bound === null) {
              expect(intake).toEqual({ kind: "open" });
            } else {
              refusals += 1;
              const { bound: name, ...figures } = bound;
              expect(intake).toMatchObject(
                name === "thickness" ? { kind: "no_window" } : { kind: "no_seat", bound: name },
              );
              if ("seats" in figures) {
                expect(intake).toMatchObject({ seats: figures.seats, taken: figures.taken });
              }
            }
          }
        }
      }
    }
    // The sweep has to have reached both answers, or it proved nothing.
    expect(checked).toBeGreaterThan(100);
    expect(refusals).toBeGreaterThan(0);
  });
});

describe("the words", () => {
  it("has a sentence in both languages for every refusal it can state", () => {
    for (const key of Object.values(SLOT_INTAKE_KEYS)) {
      expect(dictionary[key].ko.length).toBeGreaterThan(0);
      expect(dictionary[key].en.length).toBeGreaterThan(0);
    }
  });
});

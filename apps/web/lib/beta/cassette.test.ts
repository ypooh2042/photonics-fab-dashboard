import { describe, expect, it } from "vitest";
import {
  CASSETTE_TYPES,
  SEAT_LETTERS,
  defaultWindowOf,
  findWindow,
  requireWindow,
  waferSeatsOf,
  windowsOf,
} from "./cassette";

/**
 * THE CASSETTE, ASKED THE QUESTION THE BUILDER ASKS IT: what window does this
 * (cassette, letter) pair name.
 *
 * `A는 카세트마다 다른 창입니다. piece1에서 8mm, piece2에서 28mm입니다.` So the
 * cases below never check a letter against a dimension without naming the
 * cassette, and the first of them is the one that fails loudly if a later reader
 * decides a letter is enough.
 *
 * THE FIGURES ARE WRITTEN OUT RATHER THAN READ BACK OFF THE TABLE. A case that
 * asked the module for a height and compared it with the module's own height
 * would pass against any table at all, including one where piece1 and piece2 had
 * been swapped.
 */
describe("the window a (cassette, letter) pair names", () => {
  it("gives A a different height on each cassette, which is the whole trap", () => {
    expect(requireWindow("piece1", "A").heightUm).toBe(8_000);
    expect(requireWindow("piece2", "A").heightUm).toBe(28_000);
  });

  it("carries the cassette on the window, so a window cannot be read without it", () => {
    const window = requireWindow("piece2", "D");
    expect(window.cassette).toBe("piece2");
    expect(window.letter).toBe("D");
    expect(window.heightUm).toBe(18_000);
  });

  it("makes every chip window 50 mm across", () => {
    for (const cassette of CASSETTE_TYPES) {
      for (const window of windowsOf(cassette)) {
        expect(window.widthUm, `${cassette} ${window.letter}`).toBe(50_000);
      }
    }
  });

  it("gives B the same 18 mm window on both, which is the one pair that does agree", () => {
    expect(requireWindow("piece1", "B").heightUm).toBe(18_000);
    expect(requireWindow("piece2", "B").heightUm).toBe(18_000);
  });
});

/**
 * `코드에 C가 없습니다. 장비에는 있고 2″ 웨이퍼 자리입니다.`
 *
 * The absence of C is the fact most likely to be read as a gap in the numbering
 * and then closed by somebody deriving a letter from an array index. These cases
 * state it as a position that is occupied by something else.
 */
describe("the letters that are not windows", () => {
  it("refuses C on both cassettes, because that seat takes a wafer", () => {
    expect(findWindow("piece1", "C")).toBeNull();
    expect(findWindow("piece2", "C")).toBeNull();
    expect(() => requireWindow("piece1", "C")).toThrow("window_not_on_cassette");
  });

  it("refuses piece1's D and allows piece2's, which is the same letter twice", () => {
    expect(findWindow("piece1", "D")).toBeNull();
    expect(findWindow("piece2", "D")).not.toBeNull();
  });

  it("accounts for all four seats of both cassettes, so no letter is merely missing", () => {
    for (const cassette of CASSETTE_TYPES) {
      const accounted = [
        ...windowsOf(cassette).map((window) => window.letter),
        ...waferSeatsOf(cassette),
      ].sort();
      expect(accounted, cassette).toEqual([...SEAT_LETTERS]);
    }
  });

  it("names the wafer seats the drawing names", () => {
    expect(waferSeatsOf("piece1")).toEqual(["C", "D"]);
    expect(waferSeatsOf("piece2")).toEqual(["C"]);
  });
});

describe("the windows a cassette offers", () => {
  it("lists them in seat order and skips the wafer seats", () => {
    expect(windowsOf("piece1").map((window) => window.letter)).toEqual(["A", "B"]);
    expect(windowsOf("piece2").map((window) => window.letter)).toEqual(["A", "B", "D"]);
  });

  it("opens piece2 on B and piece1 on its first window", () => {
    expect(defaultWindowOf("piece2").letter).toBe("B");
    expect(defaultWindowOf("piece1").letter).toBe("A");
  });

  it("opens every cassette on one of its own windows", () => {
    for (const cassette of CASSETTE_TYPES) {
      const opening = defaultWindowOf(cassette);
      expect(opening.cassette, cassette).toBe(cassette);
      expect(windowsOf(cassette)).toContainEqual(opening);
    }
  });
});

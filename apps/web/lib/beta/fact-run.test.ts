import { describe, expect, it } from "vitest";
import { doseRun } from "./booking-verdict";
import { FACT_SEPARATOR, factRun } from "./fact-run";

/** Composed and not typed, for the reason fact-run.ts' own `NBSP` is. */
const NBSP = String.fromCharCode(0xa0);

/**
 * THE ONE ASSERTION A READER OF THIS FILE CANNOT MAKE BY EYE, which is why the
 * separator is checked as code points and not as a string. Two of its three
 * characters are spaces of different classes and they are one glyph in source,
 * so a formatter or an editor that normalised the plain one into a U+00A0 would
 * leave this surface no break between facts at all and leave the diff saying
 * nothing. fact-run.ts argues why the order is this one.
 */
describe("the separator every run of facts is joined with", () => {
  it("is a no-break space, the mark, and a plain space, in that order", () => {
    expect([...FACT_SEPARATOR].map((character) => character.codePointAt(0))).toEqual([
      0xa0, 0xb7, 0x20,
    ]);
  });
});

describe("a record's run of facts", () => {
  it("leaves no break opportunity inside a fact, so a number keeps its unit", () => {
    expect(factRun(["전체 크기 40.000 × 40.000 mm"])).toBe(`전체${NBSP}크기${NBSP}40.000${NBSP}×${NBSP}40.000${NBSP}mm`);
  });

  it("puts the only break after the separator, so a line ends on a whole fact and its mark", () => {
    expect(factRun(["a b", "c d"])).toBe(`a${NBSP}b${NBSP}· c${NBSP}d`);
  });

  it("drops a fact nothing wrote, so no run ends in a dangling separator", () => {
    expect(factRun(["a", "", "b"])).toBe(`a${NBSP}· b`);
    expect(factRun([])).toBe("");
  });

  it("reads as the plain sentence once the spaces are read back", () => {
    expect(factRun(["파일 크기 12.85 KiB", "사용 중인 공정 없음"]).replaceAll(NBSP, " ")).toBe(
      "파일 크기 12.85 KiB · 사용 중인 공정 없음",
    );
  });
});

/**
 * D130's figure, tested here rather than beside the reservation that supplies
 * it, because what it has to get right is this file's rule: a dose must not be
 * separated from its unit, and at 400px a run of them wraps.
 */
describe("the doses a booking verdict prints", () => {
  it("keeps every dose with its own unit, so the one that wraps still has it", () => {
    expect(doseRun([300, 6_000])).toBe(`300${NBSP}µC/cm²${NBSP}· 6000${NBSP}µC/cm²`);
  });

  it("reads as the plain phrase for the one dose almost every step has", () => {
    expect(doseRun([300]).replaceAll(NBSP, " ")).toBe("300 µC/cm²");
  });

  it("says nothing for an exposure that priced no dose, rather than a bare unit", () => {
    expect(doseRun([])).toBe("");
  });
});

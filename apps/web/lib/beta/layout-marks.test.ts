import { describe, expect, it } from "vitest";
import { NBSP } from "./fact-run";
import { foundMarksFact, labelledMarks, storedMarks } from "./layout-marks";

/**
 * 파일 정보's 정렬 마크: the centres the analyzer read off layer 99, lettered
 * the way the exposure step's mark fields are when the marks sit one to a
 * quadrant, and listed bare when they do not.
 */

const at = (xUm: number, yUm: number) => ({ xUm, yUm });
const plain = (text: string) => text.replaceAll(NBSP, " ");

describe("the letters", () => {
  it("names one mark a quadrant P, Q, R and S, top row first", () => {
    const found = labelledMarks([at(9000, -6000), at(-9000, -6000), at(9000, 6000), at(-9000, 6000)]);

    expect(found).toEqual([
      { letter: "P", centre: at(-9000, 6000) },
      { letter: "Q", centre: at(9000, 6000) },
      { letter: "R", centre: at(-9000, -6000) },
      { letter: "S", centre: at(9000, -6000) },
    ]);
  });

  it("letters two or three marks by the quadrants they stand in", () => {
    expect(labelledMarks([at(9000, -6000), at(-9000, 6000)]).map((m) => m.letter)).toEqual(["P", "S"]);
    expect(labelledMarks([at(-1, -1), at(1, 1), at(1, -1)]).map((m) => m.letter)).toEqual(["Q", "R", "S"]);
  });

  it("drops every letter when a mark sits on an axis", () => {
    expect(labelledMarks([at(0, 6000), at(9000, -6000)]).map((m) => m.letter)).toEqual([null, null]);
    expect(labelledMarks([at(-9000, 0), at(9000, 6000)]).map((m) => m.letter)).toEqual([null, null]);
  });

  it("drops every letter when two marks share a quadrant", () => {
    expect(labelledMarks([at(-100, 100), at(-9000, 6000), at(9000, -6000)])).toEqual([
      { letter: null, centre: at(-9000, 6000) },
      { letter: null, centre: at(-100, 100) },
      { letter: null, centre: at(9000, -6000) },
    ]);
  });

  it("lists bare marks top row first, then left to right", () => {
    const five = [at(1, -1), at(-1, -1), at(0, 0), at(1, 1), at(-1, 1)];
    expect(labelledMarks(five).map((m) => m.centre)).toEqual([at(-1, 1), at(1, 1), at(0, 0), at(-1, -1), at(1, -1)]);
  });
});

describe("the fact", () => {
  it("reads lettered marks the way the step's fields take them", () => {
    const fact = foundMarksFact([at(9000, 6000), at(-9000, 6000), at(9000, -6000), at(-9000, -6000)]);

    expect(plain(fact!)).toBe("P (-9000, 6000) · Q (9000, 6000) · R (-9000, -6000) · S (9000, -6000)");
  });

  it("reads bare marks as coordinates alone", () => {
    expect(plain(foundMarksFact([at(0, 6000), at(9000, -6000)])!)).toBe("(0, 6000) · (9000, -6000)");
  });

  it("prints at most three decimals with the trailing zeros trimmed", () => {
    expect(plain(foundMarksFact([at(-1234.5, 987.25), at(1.0004, -2.1209)])!)).toBe(
      "P (-1234.5, 987.25) · S (1, -2.121)",
    );
  });

  it("is null when the layout has no marks, which the dialog says as 없음", () => {
    expect(foundMarksFact([])).toBeNull();
  });

  it("breaks only between marks", () => {
    const fact = foundMarksFact([at(-9000, 6000), at(9000, 6000)])!;
    expect(fact.split(" ")).toHaveLength(2);
  });
});

describe("the stored column", () => {
  it("reads the analyzer's centres", () => {
    expect(storedMarks('[{"x_um":-9000,"y_um":6000},{"x_um":9000.5,"y_um":-6000}]')).toEqual([
      at(-9000, 6000),
      at(9000.5, -6000),
    ]);
  });

  it("reads an empty list as a layout with no marks", () => {
    expect(storedMarks("[]")).toEqual([]);
  });

  it("reads NULL as marks not read yet", () => {
    expect(storedMarks(null)).toBeNull();
  });

  it("refuses a value that is not a list of centres", () => {
    expect(() => storedMarks('{"x_um":1,"y_um":2}')).toThrow();
    expect(() => storedMarks('[{"x_um":"1","y_um":2}]')).toThrow();
    expect(() => storedMarks('[{"x":1,"y":2}]')).toThrow();
  });
});

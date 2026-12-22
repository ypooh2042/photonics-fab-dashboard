import { describe, expect, it } from "vitest";
import { nameTail, uniqueNames, type NamedRow } from "./unique-names";

/**
 * The property and not the implementation: no two rows come back with one name,
 * whatever the facts were. Only the readable cases check an exact string.
 */

/**
 * What stands between two facts, which is fact-run.ts' `FACT_SEPARATOR`.
 *
 * SPELLED HERE AND NOT IMPORTED, which is the point and not a shortcut. An
 * expectation that reads the module's own constant agrees with whatever that
 * constant becomes, so the one thing it could not check is the decision. Three
 * characters written out means a change to any of them fails this file first.
 *
 * AND COMPOSED RATHER THAN TYPED, because it opens on a U+00A0 and closes on a
 * U+0020 and the two are one glyph in source. fact-run.ts' own `NBSP` says why
 * a call is the only spelling whose text states which character it is.
 */
const SEP = `${String.fromCharCode(0xa0)}· `;

function rows(...facts: readonly string[][]): NamedRow[] {
  return facts.map((f, index) => ({ key: index + 1, facts: f }));
}

function namesOf(given: readonly NamedRow[]): readonly string[] {
  return uniqueNames(given).map((row) => row.name);
}

function allDistinct(names: readonly string[]): boolean {
  return new Set(names).size === names.length;
}

describe("facts that already differ", () => {
  it("names each row by its facts and adds nothing", () => {
    expect(namesOf(rows(["12월 4일", "운영자"], ["12월 5일", "설계자"]))).toEqual([
      `12월 4일${SEP}운영자`,
      `12월 5일${SEP}설계자`,
    ]);
  });

  it("separates facts the way this surface reads a slot's facts", () => {
    expect(namesOf(rows(["a", "b", "c"]))).toEqual([`a${SEP}b${SEP}c`]);
  });
});

describe("a blank fact", () => {
  it("is dropped rather than leaving a dangling separator", () => {
    expect(namesOf(rows(["12월 4일", ""]))).toEqual(["12월 4일"]);
  });

  it("does not make two rows collide when the rest still differs", () => {
    const names = namesOf(rows(["12월 4일", ""], ["12월 5일", ""]));
    expect(allDistinct(names)).toBe(true);
    expect(names).toEqual(["12월 4일", "12월 5일"]);
  });
});

describe("facts that collide", () => {
  it("gives every colliding row a name of its own", () => {
    const names = namesOf(
      Array.from({ length: 8 }, (_, index) => ({ key: 10 + index, facts: ["이 슬롯으로"] })),
    );
    expect(allDistinct(names)).toBe(true);
    expect(names).toHaveLength(8);
  });

  it("tails the colliding rows with their own key and leaves the others bare", () => {
    expect(
      namesOf([
        { key: 7, facts: ["같은 날", "같은 사람"] },
        { key: 8, facts: ["같은 날", "같은 사람"] },
        { key: 9, facts: ["다른 날", "같은 사람"] },
      ]),
    ).toEqual([`같은 날${SEP}같은 사람${SEP}#7`, `같은 날${SEP}같은 사람${SEP}#8`, `다른 날${SEP}같은 사람`]);
  });

  it("stays distinct when every row is identical, which is the worst input", () => {
    expect(allDistinct(namesOf(rows(["x"], ["x"], ["x"], ["x"], ["x"])))).toBe(true);
  });

  it("stays distinct when the facts are empty on every row", () => {
    expect(allDistinct(namesOf(rows([], [], [])))).toBe(true);
  });
});

/**
 * D33 and D49. The ledger said the two ways out were an id in every name, which
 * spoils the name a person hears, or making the stored names unique, which is
 * the owner's call. The ladder is the third: a fact the record already shows,
 * drawn only where the facts alone collide.
 */
describe("the ladder a colliding row climbs", () => {
  it("leaves a row that already stands alone at its facts", () => {
    expect(
      namesOf([
        { key: 1, facts: ["run A3"], tiebreakers: ["2026-11-23 03:12"] },
        { key: 2, facts: ["run B1"], tiebreakers: ["2026-11-23 04:40"] },
      ]),
    ).toEqual(["run A3", "run B1"]);
  });

  it("gives a colliding pair the fact that tells them apart, and not the key", () => {
    expect(
      namesOf([
        { key: 4, facts: ["run A3"], tiebreakers: ["2026-11-23 03:12"] },
        { key: 5, facts: ["run A3"], tiebreakers: ["2026-11-23 04:40"] },
      ]),
    ).toEqual([`run A3${SEP}2026-11-23 03:12`, `run A3${SEP}2026-11-23 04:40`]);
  });

  /** The whole point of the ladder: one colliding pair must not rename the rest of the list. */
  it("lengthens only the colliding group", () => {
    expect(
      namesOf([
        { key: 4, facts: ["run A3"], tiebreakers: ["03:12"] },
        { key: 5, facts: ["run A3"], tiebreakers: ["04:40"] },
        { key: 6, facts: ["run B1"], tiebreakers: ["05:01"] },
      ]),
    ).toEqual([`run A3${SEP}03:12`, `run A3${SEP}04:40`, "run B1"]);
  });

  it("takes only as many rungs as it takes to stand alone", () => {
    expect(
      namesOf([
        { key: 1, facts: ["x"], tiebreakers: ["same", "a"] },
        { key: 2, facts: ["x"], tiebreakers: ["other", "b"] },
      ]),
    ).toEqual([`x${SEP}same`, `x${SEP}other`]);
    expect(
      namesOf([
        { key: 1, facts: ["x"], tiebreakers: ["same", "a"] },
        { key: 2, facts: ["x"], tiebreakers: ["same", "b"] },
      ]),
    ).toEqual([`x${SEP}same${SEP}a`, `x${SEP}same${SEP}b`]);
  });

  /**
   * D49's own case. Two uploads of one file are byte identical, the same size
   * and the same extent, so there is no fact to climb to and the key is the
   * only thing that tells them apart.
   */
  it("reaches the key when the whole ladder still collides, and drops the ladder with it", () => {
    const names = namesOf([
      { key: 1, facts: ["fits"], tiebreakers: ["205 KiB"] },
      { key: 4, facts: ["fits"], tiebreakers: ["205 KiB"] },
    ]);
    expect(names).toEqual([`fits${SEP}#1`, `fits${SEP}#4`]);
    expect(allDistinct(names)).toBe(true);
  });

  /**
   * The rung is kept exactly where it does some of the work, which is two
   * different files a designer has given one name. Measured on the running page
   * first in the form this replaces: three uploads of one file read
   * `fits · 12.85 KiB · #1`, where the size separated none of them.
   */
  it("keeps a rung that separates two records and drops one that separates none", () => {
    expect(
      namesOf([
        { key: 1, facts: ["fits"], tiebreakers: ["12.85 KiB"] },
        { key: 2, facts: ["fits"], tiebreakers: ["48.00 KiB"] },
      ]),
    ).toEqual([`fits${SEP}12.85 KiB`, `fits${SEP}48.00 KiB`]);
  });

  it("reaches the key for a list with no tiebreakers at all, which is the old behaviour", () => {
    expect(
      namesOf([
        { key: 1, facts: ["fits"] },
        { key: 4, facts: ["fits"] },
      ]),
    ).toEqual([`fits${SEP}#1`, `fits${SEP}#4`]);
  });

  /**
   * A GROUP CLIMBS TOGETHER. If one row of a pair were allowed to stand alone at
   * a depth its twin is read at, the two would be named by different facts and
   * the list would have no grammar. Three rows where one is distinguished by the
   * first rung and two are not is the input that catches it.
   */
  it("reads every row of one group at the same depth", () => {
    const names = namesOf([
      { key: 1, facts: ["x"], tiebreakers: ["a", "p"] },
      { key: 2, facts: ["x"], tiebreakers: ["b", "q"] },
      { key: 3, facts: ["x"], tiebreakers: ["b", "r"] },
    ]);
    expect(allDistinct(names)).toBe(true);
    expect(names).toEqual([`x${SEP}a${SEP}p`, `x${SEP}b${SEP}q`, `x${SEP}b${SEP}r`]);
  });

  it("drops a blank rung rather than leaving a dangling separator", () => {
    expect(
      namesOf([
        { key: 1, facts: ["x"], tiebreakers: ["", "a"] },
        { key: 2, facts: ["x"], tiebreakers: ["", "b"] },
      ]),
    ).toEqual([`x${SEP}a`, `x${SEP}b`]);
  });

  /**
   * A SECOND READER'S COUNTEREXAMPLE, which the per-group pass could not see.
   * Two rows named `x` settle on `x · a` and `x · b`, and a third row whose own
   * name reproduces the first is in a group of its own and never compared
   * against them. The sweep across the groups is what answers it.
   *
   * THAT THIRD ROW IS BUILT WITH `SEP` NOW AND USED TO BE TYPED, which is the
   * whole of what D325 changed about this hole. A row called `x · a` from a
   * keyboard no longer reaches it, because a typed space is a U+0020; the input
   * here is one a paste could still produce, which is why the sweep stays.
   */
  it("separates a climbed name from a row that was already called that", () => {
    const names = namesOf([
      { key: 1, facts: ["x"], tiebreakers: ["a"] },
      { key: 2, facts: ["x"], tiebreakers: ["b"] },
      { key: 3, facts: [`x${SEP}a`] },
    ]);
    expect(allDistinct(names)).toBe(true);
    expect(names).toEqual([`x${SEP}a${SEP}#1`, `x${SEP}b`, `x${SEP}a${SEP}#3`]);
  });

  /** The same shape without a ladder, which is the hole the key form had before the ladder existed. */
  it("separates a keyed name from a row that was already called that", () => {
    const names = namesOf([
      { key: 1, facts: ["x"] },
      { key: 2, facts: ["x"] },
      { key: 3, facts: [`x${SEP}#1`] },
    ]);
    expect(allDistinct(names)).toBe(true);
  });

  /** The property, over the ladder as well as over the facts: no input comes back with one name twice. */
  it("stays distinct however the rungs collide", () => {
    for (const rung of [[], [""], ["same"], ["same", "same"]]) {
      const names = namesOf(
        Array.from({ length: 5 }, (_, index) => ({ key: index, facts: ["x"], tiebreakers: rung })),
      );
      expect(allDistinct(names), JSON.stringify(rung)).toBe(true);
    }
  });
});

describe("the edges a list reaches on its own", () => {
  it("answers an empty list with an empty list", () => {
    expect(uniqueNames([])).toEqual([]);
  });

  it("answers one row with one name", () => {
    expect(namesOf(rows(["only"]))).toEqual(["only"]);
  });
});

describe("what comes back", () => {
  /** The pairing is on the row, so no caller has to keep two lists in step. */
  it("carries each row's own fields through beside its name", () => {
    const named = uniqueNames([
      { key: 4, facts: ["월요일"], slotId: 4, memo: "a" },
      { key: 9, facts: ["화요일"], slotId: 9, memo: "b" },
    ]);
    expect(named).toEqual([
      { key: 4, facts: ["월요일"], slotId: 4, memo: "a", name: "월요일" },
      { key: 9, facts: ["화요일"], slotId: 9, memo: "b", name: "화요일" },
    ]);
  });

  it("keeps the rows in the order they were given", () => {
    expect(uniqueNames(rows(["c"], ["a"], ["b"])).map((row) => row.key)).toEqual([1, 2, 3]);
  });
});

describe("what the ladder added", () => {
  it("is nothing for a row that stood alone", () => {
    const [only] = uniqueNames(rows(["fits"]));
    expect(nameTail("fits", only.name)).toBeNull();
  });

  it("is the rung for a row that climbed one", () => {
    const named = uniqueNames([
      { key: 1, facts: ["fits"], tiebreakers: ["12.85 KiB"] },
      { key: 2, facts: ["fits"], tiebreakers: ["9.10 KiB"] },
    ]);
    expect(named.map((row) => nameTail("fits", row.name))).toEqual(["12.85 KiB", "9.10 KiB"]);
  });

  it("is the key for a row the ladder could not separate", () => {
    const named = uniqueNames([
      { key: 9, facts: ["fits"], tiebreakers: ["12.85 KiB"] },
      { key: 10, facts: ["fits"], tiebreakers: ["12.85 KiB"] },
    ]);
    expect(named.map((row) => nameTail("fits", row.name))).toEqual(["#9", "#10"]);
  });

  it("reads nothing out of a name that merely starts with the base", () => {
    expect(nameTail("fits", "fits-2")).toBeNull();
    expect(nameTail("fits", "fits")).toBeNull();
  });
});

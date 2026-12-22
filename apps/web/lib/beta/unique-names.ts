/**
 * One accessible name per row, built from the facts each row has, with a tail
 * added only where those facts collide.
 *
 * A STRUCTURE BECAUSE THE INSTRUCTION HAS FAILED FOUR TIMES HERE: eight slot
 * cards all answered to `이 슬롯으로`, two slot controls to one name before
 * them, and then D33 and D49, where two chips a designer named `run A3` gave
 * their pen and their can one name each and so did two uploads of one file. A
 * role query by name takes `.first()`, so a reader and a test driving such a
 * list can only ever reach the first row.
 *
 * TWO LISTS OF FACTS AND NOT ONE, which is what D33 and D49 added. `facts` is
 * what the row IS and is always in the name. `tiebreakers` are further facts
 * the record already shows, drawn in order only by the rows that still collide
 * without them. The ladder is what makes a readable disambiguator reachable:
 * two chips called `run A3` were made at different times and the row prints
 * that time, so the name a person hears is `run A3 · 2026-11-23 03:12`, which
 * is a sentence about the chip rather than a database id.
 *
 * THE KEY IS THE LAST RUNG AND NOT THE FIRST. The ladder above it means it is
 * reached only where the record genuinely shows nothing that tells the rows
 * apart. Two uploads of one file are that case: they are byte identical, the
 * same size and the same extent, and nothing but the id distinguishes them, so
 * the id is the honest answer rather than a compromise.
 *
 * WHAT IT GUARANTEES IS NARROWER THAN "NEVER A DUPLICATE", and this file used
 * to claim the wider thing. A second reader built the counterexample: two rows
 * named `x` with rungs `a` and `b` settle on `x · a` and `x · b`, and a third
 * row whose own name is literally `x · a` then reads the same as the first.
 * Groups are keyed on the base name, so nothing in that pass compares across
 * them. The sweep at the end of `uniqueNames` closes it for every name a
 * person would type; what survives is a name that reproduces the separator and
 * the key tail exactly, and no naming rule short of refusing the input can
 * answer that one.
 *
 * WHAT IS LEFT OF IT IS NARROWER SINCE THE SEPARATOR GAINED A U+00A0. It used
 * to be reachable from a keyboard, and the example this paragraph carried was a
 * layout somebody calls `fits · #4`. A typed space is a U+0020, so that
 * filename no longer reproduces anything; reaching the hole now takes a name
 * holding a character a reader cannot see, which is a paste and not a mistake.
 * Narrower is not closed, so the sweep stays.
 *
 * WHAT IT DELIBERATELY DOES NOT DO is make the underlying names unique.
 * `chips.name` and `layouts.original_filename` carry no UNIQUE, re-uploading a
 * file is correct behaviour rather than a mistake, and whether either should
 * change is the owner's call. This changes what a control is called and nothing
 * about what the lab may store.
 */

import { FACT_SEPARATOR } from "./fact-run";

export interface NamedRow {
  /** Unique within the list. The tail a row takes when the ladder runs out. */
  readonly key: string | number;
  /** What this row is, most distinguishing first. Blanks are dropped, so no name ends in a dangling separator. */
  readonly facts: readonly string[];
  /**
   * Further facts the record already shows, in the order worth hearing.
   *
   * Only a colliding row takes one, and only as many as it takes to stand
   * alone, because a fact in every name is noise in every name. Absent for a
   * list whose records show nothing beyond their facts; the key then carries
   * the whole of the disambiguation.
   */
  readonly tiebreakers?: readonly string[];
}

/**
 * The facts a row contributes to its own name at one depth of the ladder.
 *
 * `FACT_SEPARATOR` AND NOT A LITERAL OF THIS MODULE'S OWN, which is D326. A
 * separator declared here was shared far enough that `nameTail` below could not
 * read one `nameAt` does not write, and no further: a name is read beside the
 * row it names, and the row drew the mark with a plain space on each side while
 * this joined with the same, so neither reader could break where fact-run.ts
 * says a run of facts may break. The character is that file's because the break
 * rule is.
 */
function nameAt(row: NamedRow, rungs: number): string {
  return [...row.facts, ...(row.tiebreakers ?? []).slice(0, rungs)]
    .filter((fact) => fact !== "")
    .join(FACT_SEPARATOR);
}

/** The tail a row takes where the ladder ran out, spelled like one more fact so the row can draw it. */
function withKey(base: string, key: string | number): string {
  return `${base}${FACT_SEPARATOR}#${key}`;
}

/**
 * What this row's name says past what the record already shows, or null for a
 * row the ladder left alone.
 *
 * D182 IS WHY A CALLER CAN ASK. The ladder's whole job is to find the fact
 * that tells two rows apart, and it hands the answer to a screen reader and to
 * `drive`; the eye got nothing, so three uploads of one file read as one
 * record three times while their cans answered to `#9`, `#10` and `#11`. Two
 * independent readers landed on the same sentence about it: the disambiguator
 * is already computed and is being withheld from the reader who can see.
 *
 * It is a read of what `uniqueNames` built and not a second rule. The
 * separator the ladder joins with is fact-run.ts', so stripping it is this
 * file's only because the joining is, which is the whole reason the function
 * lives here rather than at the call site that wants the string.
 *
 * Null rather than an empty string, because "the ladder added nothing" and
 * "the ladder added nothing visible" are different answers and a caller
 * rendering a fact has to branch on the first.
 */
export function nameTail(base: string, name: string): string | null {
  return name.length > base.length + FACT_SEPARATOR.length &&
    name.startsWith(base + FACT_SEPARATOR)
    ? name.slice(base.length + FACT_SEPARATOR.length)
    : null;
}

/**
 * THE NAME COMES BACK ON THE ROW rather than in a list the caller indexes. A
 * parallel array made the pairing positional, which is a contract only a comment
 * could state, and the one call site carried a `?? row.something` fallback for an
 * index that could never miss. Attached, there is no index and no fallback.
 *
 * THE LADDER IS CLIMBED PER COLLIDING GROUP AND NOT PER PAGE. One pair of chips
 * sharing a name must not lengthen the name of every other chip on the list, and
 * a group that climbs climbs together: a row cannot stand alone at a depth its
 * twin is not also read at, or the two would be named by different facts and the
 * list would have no grammar at all.
 */
export function uniqueNames<T extends NamedRow>(
  rows: readonly T[],
): readonly (T & { readonly name: string })[] {
  // Grouped by position and not by the row object, because a caller may hold
  // one object in a list twice and a map keyed on identity would then name one
  // row and lose the other.
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const base = nameAt(row, 0);
    groups.set(base, [...(groups.get(base) ?? []), index]);
  });

  const chosen: string[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      chosen[group[0]] = nameAt(rows[group[0]], 0);
      continue;
    }
    const deepest = Math.max(...group.map((index) => (rows[index].tiebreakers ?? []).length));
    // The shortest depth at which no two rows of this group read the same, or
    // none, in which case every one of them takes its own key below.
    const settled = Array.from({ length: deepest }, (_, step) => step + 1).find((rungs) => {
      const names = group.map((index) => nameAt(rows[index], rungs));
      return new Set(names).size === names.length;
    });
    for (const index of group) {
      // A LADDER THAT SETTLES NOTHING IS DROPPED WHOLE, which is measured
      // rather than tidy. Three uploads of one file read
      // `fits · 12.85 KiB · #1`, where the size separates none of the three and
      // so is noise in all three, exactly as the key would be in a name that
      // did not need it. The key already distinguishes every row, so the rungs
      // earn their place only where they do some of that work.
      const base = nameAt(rows[index], settled ?? 0);
      chosen[index] = settled === undefined ? withKey(base, rows[index].key) : base;
    }
  }

  /* A SWEEP ACROSS THE GROUPS, because the pass above only ever compared
     inside one. A row whose own base name happens to equal the name another
     group climbed to reads the same as it, and the header says why that is not
     hypothetical. Every name that still answers twice takes its key, which is
     unique, so this terminates in one pass for any input that does not itself
     spell the tail. */
  const seen = new Map<string, number>();
  for (const name of chosen) seen.set(name, (seen.get(name) ?? 0) + 1);
  return rows.map((row, index) => ({
    ...row,
    name: (seen.get(chosen[index]) ?? 0) > 1 ? withKey(chosen[index], row.key) : chosen[index],
  }));
}

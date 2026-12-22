import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The beta surface is one stylesheet that every unit appends to, so two units
 * running in parallel conflict in it on almost every round, and resolving that
 * conflict is where it breaks.
 *
 * MEASURED, AND THE REASON THIS IS A TEST RATHER THAN A HABIT. A conflict
 * resolved with a regex that kept both sides ate one closing brace, because
 * HEAD's last rule's `}` lives in the common tail after `>>>>>>>` and a pattern
 * that keeps both sides takes the tail once. tsc was clean and 1158 tests
 * passed; the only thing that caught it was `next build`, two minutes later,
 * with `CssSyntaxError: design-system.css:3434: Unclosed block`. This fails in
 * milliseconds instead.
 *
 * It is a brace count and a conflict-marker sweep, not a parser. A real parse is
 * what the build does, and duplicating it here would be a second implementation
 * of PostCSS that can disagree with the one that ships.
 */
const SHEET = path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css");

/**
 * Comments come out before strings, and getting that order wrong is the first
 * thing this test did wrong. This stylesheet's comments are long English and
 * Korean prose, so they hold apostrophes: `an element's own overflow`. Strip
 * strings first and that apostrophe opens one, which then runs to the next
 * apostrophe several rules later and takes every brace between them with it.
 * Measured on the clean file, that reported the sheet as unbalanced.
 */
const COMMENT = /\/\*[\s\S]*?\*\//g;
/** Braces inside a real string value would miscount. This surface has none; the test below pins that. */
const QUOTED = /"[^"\n]*"|'[^'\n]*'/g;

function sheet(): string {
  return readFileSync(SHEET, "utf8");
}

/** The sheet as the parser sees its structure: no comments, no string values. */
function code(): string {
  return sheet().replace(COMMENT, "").replace(QUOTED, "");
}

describe("the beta stylesheet", () => {
  it("balances its braces", () => {
    const structure = code();
    const open = (structure.match(/\{/g) ?? []).length;
    const close = (structure.match(/\}/g) ?? []).length;
    expect({ open, close }).toEqual({ open: close, close });
  });

  it("closes every block it opens, in order", () => {
    const structure = code();
    let depth = 0;
    let line = 1;
    for (const char of structure) {
      if (char === "\n") line += 1;
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (depth < 0) break;
    }
    expect({ closedTooEarlyAtLine: depth < 0 ? line : null, endedAtDepth: depth }).toEqual({
      closedTooEarlyAtLine: null,
      endedAtDepth: 0,
    });
  });

  it("carries no merge conflict markers", () => {
    const markers = sheet()
      .split("\n")
      .flatMap((text, index) => (/^(<{7}|={7}|>{7})( |$)/.test(text) ? [`line ${index + 1}: ${text.slice(0, 20)}`] : []));
    expect(markers).toEqual([]);
  });

  /** The brace count above is only honest while no declaration hides one in a string. */
  it("hides no brace inside a quoted value", () => {
    const quoted = sheet().replace(COMMENT, "").match(QUOTED) ?? [];
    expect(quoted.filter((value) => value.includes("{") || value.includes("}"))).toEqual([]);
  });
});

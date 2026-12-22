import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { declaration, rulesOf, type Rule } from "./testing/css-rules";

/**
 * Two classes on one element, both colouring it, where the markup names a
 * colour the page does not have.
 *
 * D300 IS WHAT THIS GATE IS FOR AND IT COST A ROUND. A unit wrote
 * `className="step-sum fact-warn"` to say a sentence was a warning. Both rules
 * are one class deep, so the cascade decides on source order and `.step-sum`'s
 * `color` is declared 1687 lines later: `drive surfaces` read that line as
 * `#333333` in light and `#cccccc` in dark, the muted ink, while the markup,
 * the review and the diff all said warn. Nothing failed. `tsc` has no opinion
 * about class names, `eslint` has none either, and a screenshot of a muted
 * sentence looks exactly like a sentence that was never meant to be coloured.
 *
 * The idiom this surface already had is `ChipSpine.tsx`'s: the colour goes on
 * an inner `<span>` carrying `fact-warn` alone, so the two rules never meet on
 * one element and no order can decide between them. This gate is that idiom
 * written down somewhere a person cannot walk past.
 *
 * IT IS THE WHOLE CLASS OF THE BUG AND NOT THE ONE PAIR. Every single-class
 * rule on this surface that sets `color` is a candidate, so a pair invented
 * next year fails here the first time it is rendered in a `className` literal,
 * without anybody having thought of it.
 *
 * SOURCE ORDER IS NOT THE VERDICT AND THIS DOES NOT PICK A WINNER. Which rule
 * wins is well defined; the defect is that the author of the markup cannot see
 * it there. So the failure names the pair and says which one the page drops,
 * and the fix is always to split the element rather than to reorder the file.
 */

const BETA = path.resolve(import.meta.dirname, "../../app/(beta)");

/**
 * Only the plain one-class rules, because they are the ones that tie.
 *
 * A rule carrying a state, an attribute or a descendant step is answering a
 * narrower question than "what colour is this class", and two of those on one
 * element is a decision somebody made rather than an accident. `:root` and the
 * theme blocks declare tokens rather than paint anything.
 */
function colouringClass(rule: Rule): string | null {
  if (declaration(rule, "color") === null) return null;
  const match = /^\.beta-root \.([a-z][a-z0-9-]*)$/.exec(rule.selector.trim());
  return match === null ? null : match[1];
}

const COLOURING = new Set(
  rulesOf(readFileSync(path.join(BETA, "design-system.css"), "utf8"))
    .map(colouringClass)
    .filter((name): name is string => name !== null),
);

function tsxUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxUnder(full);
    return entry.isFile() && entry.name.endsWith(".tsx") ? [full] : [];
  });
}

/**
 * Every class list this surface writes as a literal, with where it is.
 *
 * Template literals are read for their fixed words only. A class chosen at
 * runtime cannot be checked here and is not the shape this gate is about: the
 * pair that bit was two words typed next to each other.
 */
function classListsOf(source: string): string[] {
  return [...source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map(
    (match) => (match[1] ?? match[2]).replace(/\$\{[^}]*\}/g, " "),
  );
}

describe("two classes colouring one element", () => {
  it("never puts two of this stylesheet's colour classes on one element", () => {
    const collisions = tsxUnder(BETA).flatMap((file) =>
      classListsOf(readFileSync(file, "utf8")).flatMap((list) => {
        const paired = list.split(/\s+/).filter((name) => COLOURING.has(name));
        return paired.length < 2
          ? []
          : [`${path.relative(BETA, file)}: ${paired.join(" + ")}`];
      }),
    );
    expect(collisions).toEqual([]);
  });

  /**
   * The gate is only worth its line if it can fail, and the pair that cost the
   * round is the one to prove it on. `fact-warn` and `step-sum` are both in the
   * set, so the markup D300 recorded would be caught today.
   */
  it("holds the pair D300 recorded", () => {
    expect(COLOURING.has("fact-warn")).toBe(true);
    expect(COLOURING.has("step-sum")).toBe(true);
    expect(classListsOf('<p className="step-sum fact-warn">x</p>')).toEqual([
      "step-sum fact-warn",
    ]);
  });
});

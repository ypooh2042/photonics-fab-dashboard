import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { declaration, rulesOf, type Rule } from "./testing/css-rules";

/**
 * The workbench chain's current vertebra, which has to stay bigger than its
 * neighbours however long the flow is.
 *
 * 현재 step의 원 크기를 좀 키우고 현재 step 주변의 선분 길이를 늘려서, 확실하게
 * 현재 step을 강조하는게 좋을듯 is one requirement, and the first version of it
 * met the requirement at every length but the long ones. Driven on a 200-step
 * flow at 400px, every cell including the current one sat on `.spine-step`'s
 * 7px floor, the bead ratio read 1.00 against its neighbours, and the strip's
 * scrollWidth was 1404 against a 352px client, so the one vertebra the chain
 * exists to point at was both unemphasised and outside the visible strip. The
 * page's own `scrollWidth` was correct throughout, which is why no `shot` could
 * have caught it.
 *
 * Two declarations fixed it and both are easy to tidy away, because each looks
 * like a redundant repeat of the rule it overrides. `min-width: 0` looks like
 * the default; it is the control floor coming off a drawing nothing aims at.
 * `flex: 0 0 54px` looks like a longhand basis; the `0` shrink is what stops a
 * cell with a larger basis shrinking faster than its neighbours and landing on
 * the same floor they do. Neither has a visible consequence until a flow is
 * long enough, so this pins them.
 */
const SHEET = path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css");
const RULES = rulesOf(readFileSync(SHEET, "utf8"));

const FIGURE = '.beta-root .step-spine[data-figure="true"]';

function ruleFor(selector: string): Rule {
  const found = RULES.find((rule) => rule.atRules.length === 0 && rule.selector === selector);
  expect(found, selector).toBeDefined();
  return found as Rule;
}

describe("the workbench chain, which is a drawing and not a strip of controls", () => {
  it("takes the control floor off a cell nothing aims at", () => {
    expect(declaration(ruleFor(`${FIGURE} .spine-step`), "min-width")).toBe("0");
  });

  it("refuses to shrink the current cell, so its 54px does not depend on the flow's length", () => {
    const flex = declaration(ruleFor(`${FIGURE} .spine-step[data-current="true"]`), "flex");
    expect(flex).toBe("0 0 54px");
  });

  /**
   * And that the bead is still the larger of the two sizes this file draws. The
   * ordinary bead is 10px in `.spine-dot`; a current bead edited down to that
   * would pass both assertions above with the emphasis gone.
   */
  it("draws the current bead wider than the one every other vertebra gets", () => {
    const beadPx = (selector: string) => {
      const value = declaration(ruleFor(selector), "width") ?? "";
      return Number(/min\((\d+)px/.exec(value)?.[1]);
    };
    expect(beadPx(`${FIGURE} .spine-step[data-current="true"] .spine-dot`)).toBeGreaterThan(
      beadPx(".beta-root .spine-dot"),
    );
  });

  /**
   * THE EMPHASIS IS SCOPED AND THAT IS THE HALF WITH A BLAST RADIUS.
   * `data-current` is on the frontier vertebra of every chain on this surface,
   * so the same two rules written without the figure attribute would give each
   * row of the chips listing a cell three times the pitch, in a `.record-list`
   * subgrid column every sibling row shares.
   */
  it("gives no unscoped rule the current vertebra's geometry", () => {
    const unscoped = RULES.filter(
      (rule) =>
        rule.selector.includes('[data-current="true"]') &&
        !rule.selector.includes("[data-figure=") &&
        (declaration(rule, "flex") !== null || declaration(rule, "flex-basis") !== null),
    );
    expect(unscoped.map((rule) => rule.selector)).toEqual([]);
  });
});

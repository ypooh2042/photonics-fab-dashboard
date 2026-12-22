import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  NESTED_RECORD,
  RECORD,
  RECORD_CONTROLS,
  RECORD_FACTS,
  RECORD_LIST,
  RECORD_NAME,
} from "./record-shape";

const STYLESHEET = readFileSync(
  path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
  "utf8",
);

const defines = (name: string) => new RegExp(`\\.${name}[\\s,:.{)]`).test(STYLESHEET);

it("enlarges phone targets only for a chain of several steps in a list", () => {
  const phone = STYLESHEET.split("@media (max-width: 734px) {")
    .slice(1).map((block) => block.split("\n}")[0]).join("\n");
  expect(phone).toMatch(/\.record-list \.spine-step:not\(:only-child\) \{\s*flex-basis: 28px;\s*height: 32px;/);
});

describe("what a record is made of", () => {
  it("names only classes the stylesheet actually defines", () => {
    const named = [RECORD, RECORD_LIST, RECORD_NAME, RECORD_FACTS, RECORD_CONTROLS];
    for (const name of [...named, ...NESTED_RECORD.split(" ")]) {
      expect(defines(name), name).toBe(true);
    }
  });

  it("nests a record without making it a different kind of thing", () => {
    expect(NESTED_RECORD.split(" ")[0]).toBe(RECORD);
  });

  /**
   * The two densities and the three shapes before them. `record-row` and
   * `record-card` differed only in flow direction and painted the same face,
   * which is D73, and offering both as equals is what let a card land one per
   * grid cell inside a list, which is A4. Neither name may come back by hand:
   * a stylesheet rule is all it would take, and this file is the only gate that
   * would see it.
   */
  it("keeps the shapes a record took before this out of the stylesheet, so no call site can reach them", () => {
    for (const gone of ["record-row", "record-card", "option-row", "option-row-retired"]) {
      expect(defines(gone), gone).toBe(false);
    }
  });

  /**
   * THE BREAKPOINT GUARD, WHICH IS THE ONE DEFECT THIS SURFACE HAS ALREADY
   * SHIPPED IN THIS SHAPE. A track rule sitting outside its guard was one of
   * four findings a second reader took off a screenshot that tsc, eslint, the
   * suite and a browser run were all green across, and it is invisible until
   * somebody opens the page at a phone's width.
   *
   * Below the breakpoint a record has one column and the head stacks by
   * declaring nothing, so every rule that puts a part of the head in a track
   * belongs inside a breakpoint that has tracks to place it in. One left
   * outside every guard hands a phone three desktop tracks, which is the
   * defect this exists for and the one that shipped.
   *
   * EITHER GUARD COUNTS, AND IT USED TO BE ONLY THE WIDE ONE. D41 gave the
   * chip row two tracks below 734px, so that the pen and the can sit on the
   * spine's own last line rather than under it, and that is a track rule in a
   * narrow guard rather than a desktop rule that escaped. Collecting these
   * blocks keeps the assertion pointed at what it was written for, which is a
   * rule under no `@media` at all; the wider flow layout also places tags and the spine in tracks.
   */
  it("places the head only inside a breakpoint that has tracks to place it in", () => {
    const guarded: string[] = [];
    for (const open of [...STYLESHEET.matchAll(/@media \((?:min-width: (?:735|1200)px|max-width: 734px)\) \{/g)]) {
      const from = (open.index ?? 0) + open[0].length - 1;
      let depth = 0;
      let i = from;
      do {
        if (STYLESHEET[i] === "{") depth += 1;
        if (STYLESHEET[i] === "}") depth -= 1;
        i += 1;
      } while (depth > 0 && i < STYLESHEET.length);
      guarded.push(STYLESHEET.slice(from, i));
    }
    expect(guarded.length).toBeGreaterThan(0);

    const rules = [...STYLESHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const placements = rules
      .filter(
        ([, selector, body]) =>
          /grid-column|grid-row|grid-area/.test(body) &&
          [RECORD_NAME, RECORD_FACTS, RECORD_CONTROLS].some((part) => selector.includes(`.${part}`)),
      )
      .map(([rule]) => rule.trim());
    expect(placements.length).toBeGreaterThan(2);

    /**
     * THE TRACK RULE, WHICH THE CHECK ABOVE DOES NOT SEE AND WHICH IS THE HALF
     * A PHONE MEETS. A second reader appended an unguarded four-track
     * `grid-template-columns` on `.record-list` plus three placements spelled
     * by position rather than by class, and every assertion here passed while
     * the chips list at 400px rendered tracks of 90, 178 and 48px. Placing the
     * head outside the guard is in fact harmless, because a subgrid clamps a
     * line past its end; giving the list tracks outside the guard is not.
     */
    const tracks = rules
      .filter(
        ([, selector, body]) =>
          /grid-template-columns/.test(body) &&
          // `subgrid` is a record taking whatever the list has, which is right
          // at every width. What needs the guard is the list declaring tracks.
          !/grid-template-columns:\s*subgrid/.test(body) &&
          selector.includes(`.${RECORD_LIST}`),
      )
      .map(([rule]) => rule.trim());
    expect(tracks.length).toBeGreaterThan(0);

    const loose = [...placements, ...tracks].filter(
      (rule) => !guarded.some((block) => block.includes(rule)),
    );
    expect(loose).toEqual([]);
  });
});

it("reserves space for fifteen full targets or forty-four at minimum pitch beside a wide flow", () => {
  const wide = STYLESHEET.split("@media (min-width: 1200px) {").find((block) =>
    block.split("\n}")[0].includes(".record-list:has(.step-spine)"),
  );
  expect(wide).toBeDefined();
  expect(wide?.split("\n}")[0]).toContain("minmax(max(calc(312px + var(--space-lg)), 33%), 1fr)");
});

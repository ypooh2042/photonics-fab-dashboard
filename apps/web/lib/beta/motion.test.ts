import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CELLS, actionClass, PROMINENCES } from "./action-weight";
import { declaration, rulesOf, type Rule } from "./testing/css-rules";

/**
 * What the beta surface is allowed to move, and how differently.
 *
 * Two things here no other gate can see. The first is that motion spreads: one
 * more transition at a time, each one defensible, until a page of six moving
 * parts reads as busy rather than considered. A count cannot catch that, because
 * the right number is not a number. A named list can, because adding a seventh
 * thing means writing down what it is.
 *
 * The second is that the three presses collapse. R1 decided that an action
 * repeating once per row and the one thing a screen is for are different
 * controls; a later edit that gives them one press undoes that in the only
 * moment a reader is touching either. Before this surface eased at all, all
 * three already pressed to exactly 0.97, which is how that ends up happening.
 */

const BETA = path.resolve(import.meta.dirname, "../../app/(beta)");
const STYLESHEET = readFileSync(path.join(BETA, "design-system.css"), "utf8");

const RULES = rulesOf(STYLESHEET);
const REDUCED = "@media (prefers-reduced-motion: reduce)";

function classesIn(selector: string): string[] {
  return [...selector.matchAll(/\.([a-z][a-z0-9-]*)/g)]
    .map((match) => match[1])
    .filter((name) => name !== "beta-root");
}

const MOVING = RULES.filter((rule) => declaration(rule, "transition") !== null || declaration(rule, "animation") !== null);

/**
 * The whole of what moves on this surface, with what each one is. A class only
 * belongs here once somebody can say in one clause why a reader is better off
 * seeing it arrive than seeing it already there.
 */
const MAY_MOVE: Readonly<Record<string, string>> = {
  "button-primary": "the press, at the loudest prominence",
  "button-secondary-pill": "the press",
  "button-pearl-capsule": "the press, at the prominence that repeats per row",
  "button-dark-utility": "the press, on the two chips in the bar, the language and the theme",
  "text-link": "the press",
  "text-link-nav": "the press",
  "step-row": "the rail's selected fill crossing from one row to the next",
  "step-pick": "the same crossing, for the name inside the row",
  "step-name": "the same crossing, for the name inside the row",
  "icon-btn": "the press, at the quiet rung drawn at 20px, and the hover the pen beside a name already had",
  "shelf-arrow":
    "the press, on the two controls that move a strip of cards, which were the one thing on that page a finger could not feel",
  "button-disclosure": "the press, and the caret turning to say which of the two things the next one will do",
  "slot-day": "the press, and the hover a calendar cell already had, which was the one group on that page still cutting",
  "step-grip": "the hover on the handle a step is dragged by, which is the same hover those carry",
  "flow-split": "the divider between the panes tinting under the pointer that is about to drag it",
  "type-list": "the hover a step type in the add list already had",
  "global-nav-tray": "the narrow-width tray arriving, which the reader asked for by pressing its control",
  "global-nav-tray-toggle": "the press, on the chrome that opens that tray",
  "type-card": "the step type card answering a pointer or the keyboard, which is the one gesture on the index",
  "equipment-card": "a machine's card answering a pointer or the keyboard, by its border alone",
  "type-card-says": "the sentence on that card coming up to full ink, which is the same gesture reaching the words",
  "spine-dot":
    "the vertebra under the pointer or the keyboard swelling, which is how one label names one step out of forty-four",
  "slot-month-shell":
    "the month's grid narrowing as the day's panel opens beside it, which the reader asked for by pressing that day",
  "analysis-spinner":
    "the ring on a layout card whose analysis is still running, which says the wait is live; it stops under reduced motion and the words beside it say the same",
};

describe("what the beta surface is allowed to move", () => {
  it("finds the rules at all, so an empty sweep cannot pass", () => {
    expect(MOVING.length).toBeGreaterThan(4);
  });

  it("moves nothing that is not on the list, and lists nothing that does not move", () => {
    const moving = new Set(MOVING.flatMap((rule) => classesIn(rule.selector)));
    expect([...moving].sort()).toEqual(Object.keys(MAY_MOVE).sort());
  });

  /**
   * `all` is how a surface starts animating things nobody chose: it picks up
   * every property a later rule happens to add, including ones the browser
   * animates expensively.
   */
  it("names the properties it transitions", () => {
    const vague = MOVING.filter((rule) => /(^|,)\s*all\b/.test(declaration(rule, "transition") ?? ""));
    expect(vague.map((rule) => rule.selector)).toEqual([]);
  });
});

/**
 * THE LADDER IS IN PIXELS OF TRAVEL AND THE SCALE FACTOR IS WHAT REALISES IT.
 *
 * R5 wrote three scale factors and this file read them as three distances,
 * which holds only while every control on a rung is about the same size. Two
 * things broke that, and only `drive motion` could see either.
 *
 * The first is a shape of another size. D31 measured `movedPx 0` on every icon
 * cell on a page, and the obvious factor, the capsule's 0.98, would have
 * measured 0 as well: 0.98 on 20px is 0.4px. The factor was right and the
 * distance was not there.
 *
 * The second had already shipped. Driven on the flow editor before any of this
 * changed, `button-primary` at 0.95 travelled **4.94px** at its 99px, and
 * `button-secondary-pill` at 0.97 travelled **9.45px**, because that pill was a
 * stretched one at 315px. The factors read 0.95 / 0.97 / 0.98 and the pixels
 * put the secondary nearly twice as far as the primary, which is the inversion
 * of the thing the ladder exists to say. The capsule measured 1.03px at 51px.
 *
 * So the rungs are distances, and these three are the figures above.
 */
const RUNG: Readonly<Record<string, number>> = {
  /** The one thing a screen is for. */
  loud: 5.0,
  /** A real action that is not what the screen is for. */
  real: 3.3,
  /** Anything that appears once per row, per cell or per page. */
  repeat: 1.0,
};

/**
 * Every shape that carries a `--press-scale` of its own, with the width that
 * factor was sized against and the rung it claims.
 *
 * THE WIDTHS ARE DRIVEN, NOT DECLARED, and the first version of this header
 * claimed the stylesheet fixed them. It fixes two, and both are named in the
 * rows below: `.icon-btn` is 20 by 20 and `.shelf-arrow` is 44 by 44, each in
 * a rule of its own. Every other figure here is content- or
 * container-determined and comes from `drive motion`, which reports a pressed
 * element's own width beside its travel. A second reader caught this header
 * still saying one after the arrow was added.
 *
 * `.text-link`, `.text-link-nav`, `.button-dark-utility` and the tray toggle
 * are not in here. They are as wide as whatever they say and they reach the
 * `repeat` rung by sharing its declaration, which is the one place this ladder
 * still runs on a factor alone.
 *
 * `.button-disclosure` was in that group and is now its own row, because a
 * shared factor is not a rung: driven at 0.98 it travelled 2.18px at 109px and
 * 3.14px at 157px, against the capsule's 1.03px at 51px, so the lowest-weight
 * form in the table was moving three times as far as the control it shared a
 * number with. That is the defect this whole block is about, one rung down.
 */
const SIZED: readonly { readonly className: string; readonly widthPx: number; readonly rung: string }[] = [
  { className: "button-primary", widthPx: 99, rung: "loud" },
  { className: "button-secondary-pill", widthPx: 100, rung: "real" },
  /** The stretched ones, which were already off their rung at 9.45px and 352 × 0.03. */
  { className: "rail-foot", widthPx: 315, rung: "real" },
  { className: "slot-day-panel", widthPx: 352, rung: "real" },
  { className: "button-pearl-capsule", widthPx: 51, rung: "repeat" },
  { className: "button-disclosure", widthPx: 130, rung: "repeat" },
  { className: "icon-btn", widthPx: 20, rung: "repeat" },
  /** 44 by 44 in a rule of its own, which is the second width on this list the stylesheet fixes. */
  { className: "shelf-arrow", widthPx: 44, rung: "repeat" },
  { className: "slot-day", widthPx: 199, rung: "repeat" },
];

describe("the press, as a consequence of R1's weight", () => {
  /**
   * TWO THINGS THIS HAS TO GET RIGHT, AND IT GOT BOTH WRONG IN TURN, each time
   * by returning a real figure for the wrong control inside a passing test.
   *
   * A word boundary, because `.slot-day` is a prefix of `.slot-day-panel` and
   * the stretched pill's rule is declared first, so a substring match answered
   * a question about a calendar cell with a pill's 0.99.
   *
   * And a bare class is not the same question as a scoped one. Once the
   * stretched pills took their factor from the rules that stretch them, the
   * first rule in the file naming `.button-secondary-pill` and declaring a
   * factor was `.rail-foot > .button-secondary-pill`, so the pill's own rung
   * read 0.99 and the ladder's own ordering assertion failed with the
   * stylesheet correct. Asking about a shape skips the rules where a container
   * owns it; asking about a container finds only those.
   */
  const pressScale = (className: string) => {
    const named = new RegExp(`\\.${className}(?![a-z0-9-])`);
    const scoped = new RegExp(`>\\s*\\.${className}(?![a-z0-9-])`);
    return (
      RULES.filter(
        (rule) => rule.atRules.length === 0 && named.test(rule.selector) && !scoped.test(rule.selector),
      )
        .map((rule) => declaration(rule, "--press-scale"))
        .find((value) => value !== null) ?? null
    );
  };

  const shapes = PROMINENCES.map((prominence) => ({
    prominence,
    className: actionClass({ form: "labelled", prominence, tone: "neutral" }),
  }));

  it("gives every cell the table can return a press distance", () => {
    for (const cell of CELLS) {
      const className = actionClass(cell).split(" ")[0];
      expect(pressScale(className), className).not.toBeNull();
    }
  });

  /**
   * The assertion the glyph cell exists for, and the one that fails when
   * somebody tidies its 0.95 down to 0.98 because the capsule beside it is 0.98.
   *
   * A third of a pixel, and the band is that wide for a measured reason rather
   * than for comfort: a two-decimal factor is the finest step CSS is being
   * written in here, and the `real` rung is reached from both 100px and 352px,
   * where one factor each lands 3.00 and 3.52. Anything tighter would be
   * demanding a third decimal to express a difference no reader can see inside
   * a 70ms press.
   */
  const BAND_PX = 0.35;

  it("lands every sized shape on the rung it claims, in pixels rather than in factors", () => {
    for (const shape of SIZED) {
      const scale = Number(pressScale(shape.className));
      const travel = shape.widthPx * (1 - scale);
      expect(Math.abs(travel - RUNG[shape.rung]), `${shape.className} travels ${travel.toFixed(2)}px`).toBeLessThan(
        BAND_PX,
      );
    }
  });

  /**
   * And that the rungs are still a ladder after all that arithmetic, which the
   * assertion above does not check: three shapes could each land perfectly on
   * three rungs that had been edited into the wrong order.
   */
  it("keeps the three rungs in order, loud furthest and repeat shortest", () => {
    expect(RUNG.loud).toBeGreaterThan(RUNG.real);
    expect(RUNG.real).toBeGreaterThan(RUNG.repeat);
  });

  /**
   * And that the glyph cell reaches the capsule's rung by spending a different
   * factor rather than by being quietly left off the ladder. Stated as the
   * inequality as well as the arithmetic above, because the arithmetic still
   * passes if both numbers drift together and this does not.
   */
  it("spends a smaller factor on the glyph cell than on the capsule it sits beside", () => {
    expect(Number(pressScale("icon-btn"))).toBeLessThan(Number(pressScale("button-pearl-capsule")));
  });

  /**
   * The factor lives beside the width, for the two pills a container stretches.
   * It was one rule naming both containers, which is two lists kept in step by
   * hand: a third stretched pill would have taken a width from its own new rule
   * and kept 0.97 from the pill, which is the inversion this ladder exists to
   * remove, arriving by the one route nothing here could see.
   */
  it("declares a stretched pill's factor in the rule that stretches it", () => {
    for (const container of [".rail-foot", ".slot-day-panel"]) {
      const stretch = RULES.find(
        (rule) =>
          rule.atRules.length === 0 && rule.selector === `.beta-root ${container} > .button-secondary-pill`,
      );
      expect(declaration(stretch as Rule, "width"), container).toBe("100%");
      expect(declaration(stretch as Rule, "--press-scale"), container).toBe("0.99");
    }
  });

  /**
   * And the calendar cell takes a second factor at the width where its own
   * drops out of the rung. At 40px of column the desktop 0.995 is 0.2px, which
   * is the `movedPx 0` this whole change was written to remove, on the one
   * control /slots exists for, at the width most people hold.
   */
  it("re-rungs the calendar cell at the width where its own changes", () => {
    const phone = RULES.find(
      (rule) => rule.atRules.some((at) => at.includes("479px")) && rule.selector === ".beta-root .slot-day",
    );
    const scale = Number(declaration(phone as Rule, "--press-scale"));
    expect(Math.abs(40 * (1 - scale) - RUNG.repeat)).toBeLessThan(BAND_PX);
  });

  it("gives the three prominences three distances, ordered by how loud they are", () => {
    const byProminence = Object.fromEntries(
      shapes.map((shape) => [shape.prominence, Number(pressScale(shape.className))]),
    );
    expect(new Set(Object.values(byProminence)).size).toBe(3);
    // A smaller scale is a longer travel, so the loudest prominence has the
    // smallest number and the one that repeats per row has the largest.
    expect(byProminence.primary).toBeLessThan(byProminence.secondary);
    expect(byProminence.secondary).toBeLessThan(byProminence.quiet);
  });

  it("lets tone change how long the press takes to settle and nothing else", () => {
    const danger = RULES.find((rule) => rule.atRules.length === 0 && rule.selector === ".beta-root .action-danger");
    expect(danger?.body.replace(/\s+/g, " ").trim()).toBe("--motion-settle: var(--motion-costly);");
  });
});

describe("prefers-reduced-motion", () => {
  const inside = RULES.filter((rule) => rule.atRules.includes(REDUCED));

  it("holds every duration token at zero", () => {
    const tokens = inside.find((rule) => rule.selector === ".beta-root");
    for (const name of ["--motion-quick", "--motion-settle", "--motion-costly"]) {
      expect(declaration(tokens as Rule, name), name).toBe("0ms");
    }
  });

  /**
   * Zero duration alone leaves the jump cut, which is the press this surface
   * already had and the harsher of the two. The displacement has to go as well.
   *
   * Every rule in the block that touches `transform`, rather than every rule
   * whose selector says `:active`. Keyed on `:active` this asserted only the
   * press, so the spine's swell was added inside the block and no assertion in
   * this file could see it: deleting it left a nine-pixel jump under the
   * preference and eight green tests.
   */
  it("takes the displacement away too, not only the easing", () => {
    const displaced = inside.filter((rule) => declaration(rule, "transform") !== null);
    expect(displaced.length).toBeGreaterThan(1);
    expect(displaced.map((rule) => declaration(rule, "transform"))).toEqual(displaced.map(() => "none"));
  });

  /**
   * And that each thing the surface moves is actually named in there. A class
   * on MAY_MOVE whose displacement the block never cancels is the same defect
   * one step earlier: the motion is listed, the opt-out is not.
   */
  it("cancels the displacement of every class that moves by transform", () => {
    const byTransform = MOVING.filter((rule) =>
      (declaration(rule, "transition") ?? "").includes("transform"),
    ).flatMap((rule) => classesIn(rule.selector));
    const cancelled = new Set(
      inside.filter((rule) => declaration(rule, "transform") === "none").flatMap((rule) => classesIn(rule.selector)),
    );
    expect([...new Set(byTransform)].filter((name) => !cancelled.has(name))).toEqual([]);
  });

  /**
   * EVERY ROTATION THAT SURVIVES THE PREFERENCE, named, because a rotation is
   * an orientation rather than a displacement and the reduce block is about
   * displacement.
   *
   * The first version of this assertion collected the reduce block's own rules
   * that cancel an svg transform and required there to be none, with a
   * docstring saying it made a second exemption get written down. It did the
   * opposite: it failed when somebody correctly cancelled one and passed for
   * any number of new ones. A second reader caught it, and caught the second
   * exemption it had let through, which is the nav tray's chevron. That one had
   * been there since R7, with this same argument spelled out in its own comment
   * and with D89's measurement column naming it by hand. Claiming the caret was
   * the only one was wrong on the day it was written.
   *
   * So the list is the artifact and the assertion is an equality against it.
   * Two of these turn under a transition and three are a glyph drawn at an
   * angle, and the reduce block leaves all five alone on the same grounds: the
   * reader still has to be told which way the thing points.
   */
  const SURVIVES_REDUCE: Readonly<Record<string, string>> = {
    ".beta-root:has(.global-nav-tray:popover-open) .global-nav-tray-toggle > svg":
      "the bar's chevron saying the tray is open",
    '.beta-root :is(.button-disclosure, .slot-pick-row-name)[aria-expanded="false"] svg':
      "the caret saying a disclosure, or a row of the slot picker, is shut",
    '.beta-root :is(.button-disclosure, .slot-pick-row-name)[aria-expanded="true"] svg':
      "the caret saying a disclosure, or a row of the slot picker, is open",
    ".beta-root .notice-move-up svg": "one chevron glyph drawn pointing up, which nothing animates",
    ".beta-root .notice-move-down svg": "the same glyph pointing down, which nothing animates",
  };

  it("names every rotation that survives the preference", () => {
    const turned = RULES.filter(
      (rule) => !rule.atRules.includes(REDUCED) && /rotate\(/.test(declaration(rule, "transform") ?? ""),
    );
    expect(turned.map((rule) => rule.selector).sort()).toEqual(Object.keys(SURVIVES_REDUCE).sort());
  });

  /**
   * And that the duration still goes, which is what keeps the moving-group
   * count at zero under the preference: `drive motion` reads a resolved
   * duration and 0ms is not motion. Both rotations that are transitioned read
   * their duration from a token the block above zeroes.
   */
  it("takes the duration off the rotations that are transitioned", () => {
    for (const selector of [".beta-root .global-nav-tray-toggle > svg", ".beta-root .button-disclosure svg"]) {
      const rule = RULES.find((item) => item.atRules.length === 0 && item.selector === selector);
      expect(declaration(rule as Rule, "transition"), selector).toContain("var(--motion-settle)");
    }
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fieldMarkup } from "./field-markup";
import {
  FIELD_ACTION,
  FIELD_PACK,
  FIELD_WIDTHS,
  MEASURED_FIELD_WIDTHS,
  type FieldWidth,
} from "./field-width";
import { STEP_FIELDS, widthOf } from "./flow-fields";

const STYLESHEET = readFileSync(
  path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
  "utf8",
);

const defines = (name: string) => new RegExp(`\\.${name}[\\s,:.{]`).test(STYLESHEET);

/**
 * A width's class, which only field-markup.ts hands out: a width and a class
 * with no name beside them is the second entry point D310 removed, so this test
 * asks the same question a label does.
 */
const classOf = (width: FieldWidth) =>
  fieldMarkup({ base: "box", caption: "값", width, drawn: {} }).className;

describe("a box's class, as a function of the value it holds", () => {
  it("gives the six widths six different classes", () => {
    expect(new Set(FIELD_WIDTHS.map(classOf)).size).toBe(FIELD_WIDTHS.length);
    expect(FIELD_WIDTHS.length).toBe(6);
  });

  it("carries the base class with every width, so no call site can get one without the other", () => {
    for (const width of FIELD_WIDTHS) expect(classOf(width).split(" ")[0], width).toBe("field");
  });

  it("names only classes the stylesheet actually defines", () => {
    for (const name of [...FIELD_WIDTHS.flatMap((w) => classOf(w).split(" ")), FIELD_PACK, FIELD_ACTION]) {
      expect(defines(name), name).toBe(true);
    }
  });

  const measureOf = (name: string) =>
    STYLESHEET.match(new RegExp(`\\.${name}\\s*\\{[^}]*--field-measure:\\s*([^;]+);`))?.[1].trim();

  it("resolves each measured class to a width token of its own", () => {
    const measures = MEASURED_FIELD_WIDTHS.map((width) => measureOf(classOf(width).split(" ")[1]));
    expect(measures).toEqual([
      "var(--field-digits)",
      "var(--field-code)",
      "var(--field-name)",
      "var(--field-prose)",
    ]);
  });

  /**
   * The member with no figure must not acquire one quietly. A `--field-measure`
   * on `.field-catalog` would put the box back under a length, which is the
   * state D22 records, and nothing else in this file would notice.
   */
  it("leaves the catalog class without a width token and sizes it by its content", () => {
    expect(measureOf("field-catalog")).toBeUndefined();
    expect(/\.field\.field-catalog\s*>\s*select\s*\{[^}]*inline-size:\s*max-content/.test(STYLESHEET)).toBe(
      true,
    );
    expect(/\.field\.field-catalog\s*>\s*select\s*\{[^}]*max-inline-size:\s*100%/.test(STYLESHEET)).toBe(
      true,
    );
  });

  /**
   * THE MEMBER FOR A CONTROL WITH NO BOX MUST NOT ACQUIRE A CLASS, which is the
   * other way D331 could come undone. `widget` is the base class alone, so a
   * `.field-widget` rule added later would size a checkbox and a clipped file
   * input from a token, and the two reasons the stylesheet keeps its sizing rule
   * off both of those are written on the member itself.
   */
  it("gives the control-shaped member no class and no rule of its own", () => {
    expect(classOf("widget")).toBe("field");
    expect(defines("field-widget")).toBe(false);
  });

  /**
   * The ordering is the whole claim: four widths that do not increase are four
   * names for one width. The figures themselves are measured, and
   * field-width.ts carries which value each was measured from. The fifth member
   * carries no figure and so cannot be placed in this order, which is what the
   * test above holds it to instead.
   */
  it("orders the four tokens from narrowest to widest", () => {
    const pxOf = (token: string) =>
      Number(STYLESHEET.match(new RegExp(`--field-${token}:\\s*(\\d+)px`))?.[1]);
    const widths = ["digits", "code", "name", "prose"].map(pxOf);
    expect(widths.every(Number.isFinite), String(widths)).toBe(true);
    expect([...widths].sort((a, b) => a - b)).toEqual(widths);
    expect(new Set(widths).size).toBe(4);
  });

  it("keeps the equal-halves grid a step's boxes used to divide out of the stylesheet", () => {
    expect(defines("flow-grid-2")).toBe(false);
  });
});

describe("the width every step parameter's box takes", () => {
  it("gives every field of every step type that renders a box one of the widths", () => {
    for (const [stepType, fields] of Object.entries(STEP_FIELDS)) {
      for (const field of fields) {
        const width = widthOf(field.kind);
        if (width === null) continue;
        expect(FIELD_WIDTHS, `${stepType}.${field.key}`).toContain(width);
      }
    }
  });

  it("sends a number to digits and words to prose, which is the whole point of the derivation", () => {
    expect(widthOf("integer")).toBe("digits");
    expect(widthOf("decimal")).toBe("digits");
    expect(widthOf("text")).toBe("name");
    expect(widthOf("longText")).toBe("prose");
  });

  /**
   * A width for a kind the field table does not draw would be a claim about
   * pixels nothing renders. The one remaining null says that and nothing else
   * since D331, which moved the tick onto `widget`.
   */
  it("answers null for the two kinds that render no box of their own", () => {
    expect(widthOf("recipeStages")).toBeNull();
    expect(widthOf("exposureLayers")).toBeNull();
  });

  it("sends a named answer to the width a recognised token takes", () => {
    expect(widthOf("pick")).toBe("code");
  });

  /** A checkbox is the control that has no value to measure, which is the member rather than an absence. */
  it("sends a tick to the member for a control with no box", () => {
    expect(widthOf("flag")).toBe("widget");
  });
});

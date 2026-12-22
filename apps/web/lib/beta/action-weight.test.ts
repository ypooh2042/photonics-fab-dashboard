import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CELLS, FORMS, PROMINENCES, TONES, actionClass } from "./action-weight";

const STYLESHEET = readFileSync(
  path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
  "utf8",
);

describe("an action's class, as a function of its weight", () => {
  /**
   * Nine, in five silhouettes. Three prominences against two tones, plus the
   * glyph cell at each tone, plus the disclosure.
   *
   * The figure is asserted rather than derived so that growing the table is a
   * line somebody edits here on purpose. design-review.md counts "distinct
   * button grammars whose prominence differs inside one viewport" and is
   * explicit that the count going up is not by itself the improvement, so a new
   * cell appearing without a reader noticing is the failure mode this guards.
   */
  it("gives every cell of the scale a class, and has nine of them", () => {
    expect(CELLS).toHaveLength(9);
    expect(new Set(CELLS.map(actionClass)).size).toBe(9);
    expect(new Set(CELLS.map((cell) => actionClass(cell).split(" ")[0])).size).toBe(5);
  });

  /** Every arm of the union is reachable, so no form is in the type and out of the table. */
  it("reaches every form", () => {
    const forms = new Set(CELLS.map((cell) => cell.form ?? "labelled"));
    expect([...forms].sort()).toEqual([...FORMS].sort());
  });

  it("changes only the colour between a tone and its sibling, never the shape", () => {
    for (const prominence of PROMINENCES) {
      const neutral = actionClass({ form: "labelled", prominence, tone: "neutral" });
      const danger = actionClass({ form: "labelled", prominence, tone: "danger" });
      expect(danger.split(" ")[0], prominence).toBe(neutral);
    }
    expect(actionClass({ form: "glyph", tone: "danger" }).split(" ")[0]).toBe(
      actionClass({ form: "glyph", tone: "neutral" }),
    );
  });

  it("gives a destructive action no shape it could use alone", () => {
    for (const prominence of PROMINENCES) {
      expect(actionClass({ form: "labelled", prominence, tone: "danger" }).split(" ")).toHaveLength(2);
    }
    expect(actionClass({ form: "glyph", tone: "danger" }).split(" ")).toHaveLength(2);
  });

  /**
   * THE GLYPH CELL IS THE QUIET RUNG AND THE TYPE IS WHAT SAYS SO. A 20px cell
   * cannot be the loudest thing on a screen, so there is no spelling that asks
   * it to be, and the stylesheet's decision to spend the danger hue on its
   * border and ink rather than as a fill follows from that rather than from
   * taste. A `prominence` here would make the fill an argument again.
   */
  it("offers the glyph form no prominence to pick", () => {
    const glyphs = CELLS.filter((cell) => cell.form === "glyph");
    expect(glyphs).toHaveLength(TONES.length);
    for (const cell of glyphs) {
      expect(Object.keys(cell).sort()).toEqual(["form", "tone"]);
    }
  });

  /** And a disclosure no tone, because revealing something takes nothing away. */
  it("offers the disclosure form neither a prominence nor a tone", () => {
    const disclosures = CELLS.filter((cell) => cell.form === "disclosure");
    expect(disclosures).toHaveLength(1);
    expect(Object.keys(disclosures[0])).toEqual(["form"]);
    expect(actionClass(disclosures[0]).split(" ")).toHaveLength(1);
  });

  /**
   * The one neither tsc nor eslint can see. A class naming a token pair that
   * has no rule of its own compiles, lints, ships, and renders at whatever it
   * inherited; three classes on this surface did exactly that before anybody
   * noticed.
   */
  it("names only classes the stylesheet actually defines", () => {
    for (const cell of CELLS) {
      for (const name of actionClass(cell).split(" ")) {
        expect(STYLESHEET, `${name} (${JSON.stringify(cell)})`).toMatch(new RegExp(`\\.${name}[\\s,:.{]`));
      }
    }
  });

  /**
   * `layout-users-toggle` and `slot-notice-toggle` joined this list when the
   * disclosure got a name. They were the same control under two spellings, and
   * a reader fixing one of them in six months would otherwise find the other
   * one's rule still standing and conclude that the surface has two.
   */
  it("keeps the retired grammars out of the stylesheet, so no call site can reach them", () => {
    for (const gone of ["button-danger", "rail-btn", "layout-users-toggle", "slot-notice-toggle", "slot-open-bar"]) {
      expect(STYLESHEET, gone).not.toMatch(new RegExp(`\\.${gone}[\\s,:.{]`));
    }
  });
});

import { describe, expect, it } from "vitest";
import { STEP_GLYPHS } from "./step-glyph";
import { STEP_TYPES } from "./step-registry";

/**
 * The one claim the compiler cannot make. `satisfies Record<StepType, string>`
 * proves every step type has a picture and that no picture is named for a type
 * that does not exist. It says nothing about two types sharing one picture,
 * which is the mistake this record invites: eleven entries copied down a list
 * and two of them left on the same name reads as a drawing error nowhere.
 */
describe("the picture each step type gets", () => {
  it("gives each of the eleven its own, so no two cards can draw the same thing", () => {
    const names = STEP_TYPES.map((type) => STEP_GLYPHS[type]);
    expect(new Set(names).size).toBe(STEP_TYPES.length);
  });

  it("names each one in the kebab case the markup carries", () => {
    for (const type of STEP_TYPES) {
      expect(STEP_GLYPHS[type], type).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    }
  });
});

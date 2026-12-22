import { describe, expect, it } from "vitest";
import { seededTargetFilm } from "./etch-target-film";

const FILMS = [
  { id: 11, label: "SiN", labelEn: null, details: {} },
  { id: 12, label: "SiO2", labelEn: "Silicon dioxide", details: { hardMask: true } },
];
const RECIPES = [
  { id: 21, details: { etches: " sin " } },
  { id: 22, details: { etches: "LiNbO3" } },
  { id: 23, details: {} },
  { id: 24, details: { etches: "x".repeat(70) } },
];

describe("picking an etch recipe fills 식각 대상 막", () => {
  it("with the listed film whose name folds equal to the recipe's 식각 대상", () => {
    expect(seededTargetFilm({ durationS: 60 }, RECIPES, 21, FILMS)).toEqual({
      durationS: 60,
      targetFilm: { kind: "listed", optionId: 11 },
    });
  });

  it("with the recipe's words, typed, when no film is listed under that name", () => {
    expect(seededTargetFilm({}, RECIPES, 22, FILMS)).toEqual({ targetFilm: { kind: "typed", text: "LiNbO3" } });
  });

  it("never over a box the designer already filled", () => {
    const filled = { targetFilm: { kind: "typed", text: "SiO2" } };
    expect(seededTargetFilm(filled, RECIPES, 21, FILMS)).toBe(filled);
  });

  it("with nothing when the recipe names no target, the box is cleared or the recipe is unknown", () => {
    const params = { durationS: 60 };
    expect(seededTargetFilm(params, RECIPES, 23, FILMS)).toBe(params);
    expect(seededTargetFilm(params, RECIPES, undefined, FILMS)).toBe(params);
    expect(seededTargetFilm(params, RECIPES, 99, FILMS)).toBe(params);
  });

  it("with nothing when the recipe's words are too long to store as a typed answer", () => {
    const params = {};
    expect(seededTargetFilm(params, RECIPES, 24, FILMS)).toBe(params);
  });
});

import { describe, expect, it } from "vitest";
import { etchMaterialTicks } from "@/app/(beta)/equipment/equipment-form-values";
import { etchMaterialCandidates } from "./equipment-facts";
import { etchTargetMaterials, materialOnList, seededTargetFilm } from "./etch-target-film";

const SUBSTRATES = [
  { details: { subMaterial: "Si", lowerOxideThicknessUm: 2, topMaterial: "Si3N4", topThicknessNm: 300 } },
];
const machine = (...etchable: readonly string[]) => ({ capabilities: { etchable } });

describe("the materials 식각 대상 막 offers", () => {
  it("are the ones a machine's own 식각 가능 물질 boxes offer", () => {
    const held = ["Si", "LiNbO3"];
    expect(etchTargetMaterials(SUBSTRATES, [machine(...held)])).toEqual(
      etchMaterialTicks(etchMaterialCandidates(SUBSTRATES), held),
    );
  });

  it("are the substrates' materials and after them what any etch machine names, each once", () => {
    expect(etchTargetMaterials(SUBSTRATES, [])).toEqual(["Si", "Si3N4", "SiO2"]);
    expect(etchTargetMaterials(SUBSTRATES, [machine("si", "LiNbO3"), machine("linbo3", "Al2O3")])).toEqual([
      "Si",
      "Si3N4",
      "SiO2",
      "LiNbO3",
      "Al2O3",
    ]);
  });

  it("leave out a name too long for the step to store", () => {
    expect(etchTargetMaterials([{ details: { topMaterial: "x".repeat(65) } }], [])).toEqual([]);
  });
});

describe("a stored target on that list", () => {
  it("is the entry of the same material, the entry spelled the same first", () => {
    expect(materialOnList("si3n4 ", ["Si", "Si3N4"])).toBe("Si3N4");
    expect(materialOnList("SiN", ["Si", "Si3N4"])).toBe("Si3N4");
    expect(materialOnList("SiN", ["Si3N4", "SiN"])).toBe("SiN");
    expect(materialOnList("Si O2", ["Si", "SiO2"])).toBe("SiO2");
    expect(materialOnList("Ti Au", ["Ti", "Au"])).toBeNull();
    expect(materialOnList("SiN (LPCVD)", ["Si", "Si3N4 (LPCVD)"])).toBe("Si3N4 (LPCVD)");
  });

  it("is none for a material the list lacks, a longer name that holds one included", () => {
    expect(materialOnList("SiC", ["Si", "Si3N4"])).toBeNull();
    expect(materialOnList("SiO", ["SiO2"])).toBeNull();
    expect(materialOnList("PE SiO2", ["SiO2"])).toBeNull();
  });
});

const MATERIALS = ["Si", "Si3N4", "SiO2"];
const RECIPES = [
  { id: 21, details: { etches: " sin " } },
  { id: 22, details: { etches: "LiNbO3" } },
  { id: 23, details: {} },
  { id: 24, details: { etches: "x".repeat(70) } },
];

describe("picking an etch recipe fills 식각 대상 막", () => {
  it("with the list's own name for the material the recipe says, so SiN fills Si3N4", () => {
    expect(seededTargetFilm({ durationS: 60 }, RECIPES, 21, MATERIALS)).toEqual({
      durationS: 60,
      targetFilm: { kind: "typed", text: "Si3N4" },
    });
  });

  it("with the recipe's words, when the list has no such material", () => {
    expect(seededTargetFilm({}, RECIPES, 22, MATERIALS)).toEqual({ targetFilm: { kind: "typed", text: "LiNbO3" } });
  });

  it("never over a box the designer already filled", () => {
    const filled = { targetFilm: { kind: "typed", text: "SiO2" } };
    expect(seededTargetFilm(filled, RECIPES, 21, MATERIALS)).toBe(filled);
  });

  it("never over a film an older step names by its catalog id", () => {
    const filled = { targetFilm: { kind: "listed", optionId: 11 } };
    expect(seededTargetFilm(filled, RECIPES, 21, MATERIALS)).toBe(filled);
  });

  it("with nothing when the recipe names no target, the box is cleared or the recipe is unknown", () => {
    const params = { durationS: 60 };
    expect(seededTargetFilm(params, RECIPES, 23, MATERIALS)).toBe(params);
    expect(seededTargetFilm(params, RECIPES, undefined, MATERIALS)).toBe(params);
    expect(seededTargetFilm(params, RECIPES, 99, MATERIALS)).toBe(params);
  });

  it("with nothing when the recipe's words are too long to store as a typed answer", () => {
    const params = {};
    expect(seededTargetFilm(params, RECIPES, 24, MATERIALS)).toBe(params);
  });
});

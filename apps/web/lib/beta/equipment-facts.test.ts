import { describe, expect, it } from "vitest";
import { etchMaterialCandidates, etchesTarget, foldMaterial, keptMaterials, namesMaterial, sameMaterial } from "./equipment-facts";

describe("an etch machine's candidate materials", () => {
  it("are every substrate's 기판 and 상부 필름 materials, SiO2 where a lower oxide is there, each once whatever its case", () => {
    expect(
      etchMaterialCandidates([
        { details: { subMaterial: "Si", lowerOxideThicknessUm: 2, topMaterial: "Si3N4", topThicknessNm: 300 } },
        { details: { subMaterial: "si", lowerOxideThicknessUm: 0, topMaterial: "LiNbO3" } },
        { details: { subMaterial: "Sapphire" } },
        { details: {} },
      ]),
    ).toEqual(["LiNbO3", "Sapphire", "Si", "Si3N4", "SiO2"]);
  });

  it("keep the spelling with capitals when two entries spell one name differently", () => {
    expect(etchMaterialCandidates([{ details: { subMaterial: "si" } }, { details: { subMaterial: "Si" } }])).toEqual(["Si"]);
  });

  it("leave out an empty material and an oxide of no thickness", () => {
    expect(etchMaterialCandidates([{ details: { subMaterial: "  ", topMaterial: "", lowerOxideThicknessUm: 0 } }])).toEqual([]);
  });
});

describe("the names a machine is saved with", () => {
  it("are trimmed, each once by the fold, the first spelling kept", () => {
    expect(keptMaterials([" Si3N4 ", "si3n4", "SiO2", ""])).toEqual(["Si3N4", "SiO2"]);
  });
});

describe("whether an etch machine etches a step's 식각 대상 막", () => {
  it("folds case, spaces and subscript digits before comparing", () => {
    expect(foldMaterial(" Si₃N₄ ")).toBe(foldMaterial("si3n4"));
    expect(etchesTarget(["Si3N4"], "si3 n4")).toBe(true);
    expect(etchesTarget(["SiO2"], "Si3N4")).toBe(false);
  });

  it("treats a machine with no material as 제한 없음", () => {
    expect(etchesTarget([], "anything")).toBe(true);
  });

  it("reads the material a film's label names, whatever process or thickness it carries", () => {
    expect(etchesTarget(["SiO2"], "LP SiO2 500nm")).toBe(true);
    expect(etchesTarget(["Si3N4"], "PE SiO2")).toBe(false);
  });

  it("needs a word of the target to equal the material, not to begin with it", () => {
    expect(etchesTarget(["SiO2"], "Si")).toBe(false);
    expect(etchesTarget(["Si"], "SiO2")).toBe(false);
  });

  it("reads this lab's SiN as Si3N4", () => {
    expect(etchesTarget(["Si3N4"], "SiN")).toBe(true);
    expect(etchesTarget(["Si3N4"], "LP SiN")).toBe(true);
  });
});

describe("the one comparison of two material names", () => {
  it("takes SiN for Si3N4 and keeps every other formula's digits", () => {
    expect(sameMaterial("SiN", "si₃n₄")).toBe(true);
    expect(sameMaterial("SiO", "SiO2")).toBe(false);
    expect(sameMaterial("", "")).toBe(false);
  });

  it("finds a material among the words of a film's name", () => {
    expect(namesMaterial("PE SiO2", "SiO2")).toBe(true);
    expect(namesMaterial("PE SiO2", "Si")).toBe(false);
    expect(namesMaterial("LP SiN 300nm", "Si3N4")).toBe(true);
  });
});

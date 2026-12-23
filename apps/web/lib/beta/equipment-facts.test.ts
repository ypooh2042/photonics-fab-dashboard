import { describe, expect, it } from "vitest";
import { etchMaterialCandidates, etchesTarget, foldMaterial, keptMaterials, namesMaterial, sameMaterial, sameName } from "./equipment-facts";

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

/** Two names, whether they are one material, and whether the first as a film's name holds the second. */
const NAMES: readonly (readonly [string, string, boolean, boolean])[] = [
  // An oxygen or a nitrogen standing alone after a space belongs to the element before.
  ["Si O2", "SiO2", true, true],
  ["Si O2", "Si", false, false],
  ["Si₃ N₄", "Si3N4", true, true],
  ["Si₃ N₄", "Si", false, false],
  ["Al 2O3", "Al2O3", true, true],
  ["PE Si O2", "SiO2", true, true],
  ["PE Si O2", "Si", false, false],
  ["Nb N", "NbN", true, true],
  ["Nb N", "Nb", false, false],
  // After a whole formula, or with a hyphen behind it, it is a gas or a doping.
  ["SiO2 N2 anneal", "SiO2", true, true],
  ["SiO2 O2 plasma", "SiO2", true, true],
  ["Si N-type", "Si", true, true],
  ["Si N-type", "Si3N4", false, false],
  // Any other space parts two materials.
  ["Ti Au", "Au", true, true],
  ["Ti Au", "Ti", true, true],
  ["Cr Au", "Au", true, true],
  ["Cr Au", "Cr", true, true],
  ["Ti Pt Au", "Pt", true, true],
  ["Ti Pt Au", "Au", true, true],
  ["Al Cu", "Al", true, true],
  ["Al Cu", "Cu", true, true],
  ["Si Ge", "Si", true, true],
  ["Si Ge", "Ge", true, true],
  ["Nb Ti", "Nb", true, true],
  ["Ti/Au", "Ti", true, true],
  ["Ti/Au", "Au", true, true],
  ["Ti Au", "Al", false, false],
  // A process, a form and a thickness around the material.
  ["poly Si", "Si", true, true],
  ["a-Si", "Si", true, true],
  ["PE SiO2", "SiO2", true, true],
  ["PE SiO2", "Si", false, false],
  ["LP SiO2 500nm", "SiO2", true, true],
  ["LP SiO2 500nm", "PE SiO2", false, false],
  ["PE SiN 300", "Si3N4", true, true],
  ["BF33 glass", "BF33", true, true],
  ["BF33 glass", "SiO2", false, false],
  // SiN is Si3N4 in any word, and only there.
  ["SiN", "si₃n₄", true, true],
  ["SiN (LPCVD)", "Si3N4 (LPCVD)", true, true],
  ["SiO2 (LPCVD)", "Si3N4 (LPCVD)", false, false],
  ["Si3N4 (LPCVD)", "Si3N4", true, true],
  // The bare name is the one held, whichever side it is on.
  ["Si3N4", "Si3N4 (LPCVD)", true, false],
  // Digits count.
  ["SiO", "SiO2", false, false],
  ["", "", false, false],
];

describe("the one comparison of two material names", () => {
  it.each(NAMES)("%j and %j: one material %s, held by the first %s", (left, right, same, holds) => {
    expect(sameMaterial(left, right)).toBe(same);
    expect(sameMaterial(right, left)).toBe(same);
    expect(namesMaterial(left, right)).toBe(holds);
  });

  it("takes two whole names for one only when their process and thickness agree", () => {
    expect(sameName("PE Si O2", "pe SiO2")).toBe(true);
    expect(sameName("SiN (LPCVD)", "Si3N4 (LPCVD)")).toBe(true);
    expect(sameName("PE SiO2", "LP SiO2 500nm")).toBe(false);
    expect(sameName("SiO2 1.5um", "SiO2 15um")).toBe(false);
    expect(sameName("PE SiO2", "SiO2")).toBe(false);
  });

  it("lets a machine etch a stack written with spaces when it etches one of its films", () => {
    for (const stack of ["Ti Au", "Cr Au", "Ti Pt Au", "Ti/Au"]) expect(etchesTarget(["Au"], stack)).toBe(true);
    expect(etchesTarget(["Si"], "Si Ge")).toBe(true);
    expect(etchesTarget(["Al"], "Al Cu")).toBe(true);
    expect(etchesTarget(["Nb"], "Nb Ti")).toBe(true);
  });

  it.each([
    ["si3 n4", "PE SiN 300"],
    ["si3 n4", "Si-rich SiN"],
    ["si o2", "LP SiO2 500nm"],
  ])("lets a machine whose material is written %j etch %j", (material, target) => {
    expect(etchesTarget([material], target)).toBe(true);
  });

  it("still warns of Si O2 on a machine that etches only Si", () => {
    expect(etchesTarget(["Si"], "Si O2")).toBe(false);
  });

  it("warns by the material the box shows, whatever spaces or process its name carries", () => {
    expect(etchesTarget(["Si", "Si3N4"], "Si O2")).toBe(false);
    expect(etchesTarget(["SiO2"], "Si O2")).toBe(true);
    expect(etchesTarget(["Si3N4 (LPCVD)"], "Si3N4")).toBe(true);
    expect(etchesTarget(["SiO2 (LPCVD)"], "Si3N4 (LPCVD)")).toBe(false);
  });
});

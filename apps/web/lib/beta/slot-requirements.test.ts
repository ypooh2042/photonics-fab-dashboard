import { describe, expect, it } from "vitest";
import { requirementSet, REQUIREMENT_SET_NAMES, type SlotRequirementSet } from "./slot-requirements";

const kanc = requirementSet("kanc_ebeam_v1");

describe("the KANC e-beam requirement set", () => {
  it("is the chip, the pattern square, the field pitch and the markers", () => {
    expect(kanc).toEqual({
      name: "kanc_ebeam_v1",
      chipSquareMm: 22,
      patternSquareMm: 15,
      patternCentredOnOrigin: true,
      fieldBlockPitchMm: 1,
      alignMarkers: { layer: 99, datatype: 0 },
      fieldBlocks: { layer: 100, datatype: 0 },
    });
  });

  it("keeps the pattern square inside the chip", () => {
    expect(kanc.patternSquareMm).toBeLessThan(kanc.chipSquareMm);
  });

  it("fills the pattern square with whole field blocks", () => {
    expect(kanc.patternSquareMm % kanc.fieldBlockPitchMm).toBe(0);
  });
});

/**
 * Marks are made and placed differently by different people, so the set says
 * which layer they are drawn on and nothing about where they sit: an aligned
 * e-beam step carries the centres its designer typed.
 */
describe("the align marks", () => {
  it("are a layer and nothing else", () => {
    expect(Object.keys(kanc.alignMarkers).sort()).toEqual(["datatype", "layer"]);
  });

  it("names the field block layer, so an exposure is not priced against the template", () => {
    expect(kanc.fieldBlocks).toEqual({ layer: 100, datatype: 0 });
  });
});

describe("looking a set up by the name a slot row stores", () => {
  it("answers for every name in the list the column's CHECK allows", () => {
    for (const name of REQUIREMENT_SET_NAMES) {
      const set: SlotRequirementSet = requirementSet(name);
      expect(set.name).toBe(name);
    }
  });
});

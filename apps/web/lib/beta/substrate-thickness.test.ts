import { describe, expect, it } from "vitest";
import { listedSubstrateForStep } from "./catalog-details";
import { mixedWindows, prepThicknessUm, sameThickness, thicknessGroups } from "./substrate-thickness";

const grouped = (...thicknesses: readonly (number | null)[]) =>
  thicknessGroups(thicknesses, (thickness) => thickness);

describe("which chips one window can hold down together", () => {
  it("takes a difference of 15 µm and refuses one past it", () => {
    expect(sameThickness([525, 540])).toBe(true);
    expect(sameThickness([525, 540.1])).toBe(false);
    expect(sameThickness([525, 725])).toBe(false);
  });

  it("measures the widest pair, so a run of small steps does not add up to one thickness", () => {
    expect(sameThickness([525, 537, 549])).toBe(false);
    expect(grouped(549, 525, 537)).toEqual([[525, 537], [549]]);
  });

  it("puts a chip of unknown thickness with nobody, another unknown one included", () => {
    expect(sameThickness([525, null])).toBe(false);
    expect(sameThickness([null, null])).toBe(false);
    expect(sameThickness([null])).toBe(true);
    expect(grouped(null, 525, null, 525)).toEqual([[525, 525], [null], [null]]);
  });
});

describe("the windows JobMaker warns about", () => {
  const chip = (letter: string, thicknessUm: number | null) => ({ window: { letter }, thicknessUm });

  it("names each window holding two thicknesses, with the figures in it", () => {
    expect(
      mixedWindows([chip("D", 725), chip("B", 525), chip("D", 525), chip("B", 528), chip("D", 525)]),
    ).toEqual([{ letter: "D", thicknesses: [525, 725] }]);
  });

  it("does not judge a chip whose thickness nobody has said", () => {
    expect(mixedWindows([chip("B", 525), chip("B", null)])).toEqual([]);
  });
});

describe("whose figure a prep step's thickness is", () => {
  it("is the listed substrate's, and the typed one where the list says none", () => {
    expect(prepThicknessUm({ substrateThicknessUm: 500 }, { subThicknessUm: 725 })).toBe(725);
    expect(prepThicknessUm({ substrateThicknessUm: 500 }, {})).toBe(500);
    expect(prepThicknessUm({}, null)).toBeNull();
  });

  it("is read for a prep step naming a listed substrate and for nothing else", () => {
    const details = new Map([[4, { subThicknessUm: 725 }]]);
    const listed = { kind: "listed", optionId: 4 } as const;
    expect(listedSubstrateForStep("chip_prep", listed, details)).toBe(725);
    expect(listedSubstrateForStep("chip_prep", { kind: "listed", optionId: 9 }, details)).toBeNull();
    expect(listedSubstrateForStep("chip_prep", { kind: "typed", text: "glass" }, details)).toBeNull();
    expect(listedSubstrateForStep("cvd", listed, details)).toBeNull();
  });
});

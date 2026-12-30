import { describe, expect, it } from "vitest";
import { fixedChipSizeOf, stepAsShown, type ShownFacts, type StoredStep } from "./step-as-shown";
import { DEHYDRATION_KEYS, type CatalogOption } from "./step-registry";

/** A stored step read back as its pane shows it: what is shut, what is hidden and what opens answered. Every figure is made up. */

const option = (id: number, catalogKey: string, details: Record<string, unknown>, retiredAt: string | null = null) =>
  ({ id, catalogKey, label: `항목 ${id}`, labelEn: null, details, retiredAt }) as unknown as CatalogOption;
const FILM = option(1, "film", { fixedThicknessNm: 444 });
const OLD_FILM = option(2, "film", { fixedThicknessNm: 444 }, "2026-01-01 00:00:00");
const WAFER = option(3, "substrate", { subThicknessUm: 777 });
const PROTECTANT = option(4, "resist", { coatClass: "protectant" });
const listed = (one: CatalogOption) => ({ kind: "listed" as const, optionId: one.id });

const facts = (over: Partial<ShownFacts> = {}): ShownFacts => ({
  commissionedChip: false,
  fixedChipSizeMm: null,
  slotBeamCurrentNa: null,
  named: new Map([FILM, OLD_FILM, WAFER, PROTECTANT].map((one) => [one.id, one])),
  flow: [],
  ...over,
});
const step = (stepType: StoredStep["stepType"], over: Partial<StoredStep> = {}): StoredStep => ({
  position: 1,
  stepType,
  plannedParams: {},
  plannedMaterials: {},
  actualParams: null,
  ...over,
});
const paramsOf = (one: StoredStep, over: Partial<ShownFacts> = {}) => stepAsShown(one, facts(over)).plannedParams;

describe("a box something else decides", () => {
  it("shows the decided figure over the stored one and over none", () => {
    const size = { commissionedChip: true, fixedChipSizeMm: 22 };
    const cut = { chipWidthMm: 22, chipHeightMm: 22 };
    expect(paramsOf(step("chip_prep", { plannedParams: { chipWidthMm: 20, chipHeightMm: 21 } }), size)).toMatchObject(cut);
    expect(paramsOf(step("chip_prep"), size)).toMatchObject(cut);
  });

  it("keeps the stored figure while nothing has decided", () => {
    const stored = step("chip_prep", { plannedParams: { chipWidthMm: 20 } });
    expect(paramsOf(stored, { commissionedChip: true })).toEqual({ chipWidthMm: 20 });
  });

  it("shows a listed film's and a listed substrate's thickness, and the step's own over a withdrawn film", () => {
    const film = (one: CatalogOption) =>
      paramsOf(step("cvd", { plannedParams: { thicknessNm: 222 }, plannedMaterials: { film: listed(one) } as never }));
    expect(film(FILM)).toMatchObject({ thicknessNm: 444 });
    expect(film(OLD_FILM)).toMatchObject({ thicknessNm: 222 });
    const prep = step("chip_prep", {
      plannedParams: { substrateThicknessUm: 555 },
      plannedMaterials: { substrate: listed(WAFER) } as never,
    });
    expect(paramsOf(prep)).toMatchObject({ substrateThicknessUm: 777 });
  });

  it("shows the slot's current on any booked exposure", () => {
    const planned = step("ebeam_litho", { plannedParams: { beamCurrentNa: 2 } });
    expect(paramsOf(planned, { slotBeamCurrentNa: 5 })).toMatchObject({ beamCurrentNa: 5 });
    expect(paramsOf(planned)).toMatchObject({ beamCurrentNa: 2 });
  });
});

describe("a box the pane does not draw", () => {
  it("loses what it used to hold, by the answer the pane opens at where none is stored", () => {
    expect(paramsOf(step("photolitho", { plannedParams: { peb: "no", pebC: 110, pebS: 60 } }))).toEqual({ peb: "no" });
    expect(paramsOf(step("photolitho", { plannedParams: { peb: "yes", pebC: 110 } }))).toEqual({ peb: "yes", pebC: 110 });
    expect(paramsOf(step("resist_coating", { plannedParams: { [DEHYDRATION_KEYS.temperature]: 180 } }))).not.toHaveProperty(
      DEHYDRATION_KEYS.temperature,
    );
  });

  it("loses the material of a catalog its answers withdrew", () => {
    const plain = step("metal_deposition", {
      plannedParams: { kind: "plain" },
      plannedMaterials: { cleaning_chemistry: { kind: "typed", text: "용액" } } as never,
    });
    expect(stepAsShown(plain, facts()).plannedMaterials).toEqual({});
  });

  it("loses a protectant's target and measured thickness, and only those", () => {
    const stage = (resist: unknown, rpm: number) => ({ resist, rpm, thicknessNm: 400 });
    const typed = { kind: "typed", text: "레지스트" };
    const coat = step("resist_coating", {
      plannedParams: { stages: [stage(listed(PROTECTANT), 3000), stage(typed, 5000)] },
      actualParams: {
        resistThicknesses: [
          { resist: listed(PROTECTANT), rpm: 3000, thicknessNm: 90 },
          { resist: typed, rpm: 5000, thicknessNm: 402 },
        ],
      },
    });
    const shown = stepAsShown(coat, facts());
    expect(shown.plannedParams.stages).toEqual([{ resist: listed(PROTECTANT), rpm: 3000 }, stage(typed, 5000)]);
    expect(shown.actualParams?.resistThicknesses).toEqual([{ resist: typed, rpm: 5000, thicknessNm: 402 }]);
  });
});

describe("the size a booked slot cuts a chip to", () => {
  const booked = (...rules: readonly (string | null)[]) =>
    ({ commissions: new Map(rules.map((requirementSet, at) => [at, { slot: { requirementSet } }])) }) as never;

  it("is the first slot's with rules, and only for a commissioned chip", () => {
    expect(fixedChipSizeOf("commissioned", booked(null, "kanc_ebeam_v1"))).toBe(22);
    expect(fixedChipSizeOf("commissioned", booked(null))).toBeNull();
    expect(fixedChipSizeOf("self_run", booked("kanc_ebeam_v1"))).toBeNull();
  });
});

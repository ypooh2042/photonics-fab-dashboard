import { describe, expect, it } from "vitest";
import {
  mismatchesOf,
  pinnedRecipesOf,
  soleMachineForRecipe,
  stepChoicesOf,
  type MachineCapabilities,
  type Mismatch,
  type StepChoices,
} from "./equipment-fit";
import { EQUIPMENT_GROUPS, equipmentGroupOf, type EquipmentGroup } from "./equipment-groups";
import { CATALOG_ROLES, paramChoiceCatalogsOf, pickedCatalogsOf, type StepType } from "./step-registry";

function group(key: string): EquipmentGroup {
  const found = equipmentGroupOf(key);
  if (found === null) throw new Error(key);
  return found;
}

const ETCH = group("etch");
const CVD = group("cvd");
const METAL = group("metal_deposition");

const SIN = 11;
const SIO2 = 12;
const CF4 = 21;
const SF6 = 22;
const TI = 31;
const AU = 32;
const LIFTOFF_EBEAM = 41;

const OPEN: MachineCapabilities = { links: {}, method: null, etchable: [] };
const RIE_A: MachineCapabilities = { links: { etch_chemistry: [CF4] }, method: null, etchable: [] };
const PECVD_A: MachineCapabilities = { links: { film: [SIN] }, method: null, etchable: [] };
const RIE_B: MachineCapabilities = { links: {}, method: null, etchable: [] };
const EVAPORATOR: MachineCapabilities = { links: { metal: [AU] }, method: "ebeam", etchable: [] };
const SPUTTER: MachineCapabilities = { links: {}, method: "sputter", etchable: [] };

function etchChoices(recipe: number): StepChoices {
  return { picks: [{ catalogKey: "etch_chemistry", optionId: recipe }], method: null, target: null };
}

function cvdChoices(film: number): StepChoices {
  return { picks: [{ catalogKey: "film", optionId: film }], method: null, target: null };
}

function metalChoices(metals: readonly number[], method: string | null): StepChoices {
  return {
    picks: [
      { catalogKey: "deposition_recipe", optionId: LIFTOFF_EBEAM },
      ...metals.map((optionId) => ({ catalogKey: "metal" as const, optionId })),
    ],
    method,
    target: null,
  };
}

const etchPins = pinnedRecipesOf(ETCH, [RIE_A, RIE_B]);
const metalPins = pinnedRecipesOf(METAL, [EVAPORATOR, SPUTTER]);

describe("whether a step's choices fit a machine", () => {
  it.each<[string, EquipmentGroup, MachineCapabilities, ReadonlySet<number>, StepChoices, readonly Mismatch[]]>([
    ["a generic recipe fits any machine", ETCH, RIE_B, etchPins, etchChoices(SF6), []],
    ["a pinned recipe fits its own machine", ETCH, RIE_A, etchPins, etchChoices(CF4), []],
    [
      "a pinned recipe does not fit another machine",
      ETCH,
      RIE_B,
      etchPins,
      etchChoices(CF4),
      [{ kind: "recipe_pinned_elsewhere", catalogKey: "etch_chemistry", optionId: CF4 }],
    ],
    [
      "a film the machine does not list is flagged",
      CVD,
      PECVD_A,
      new Set<number>(),
      cvdChoices(SIO2),
      [{ kind: "material_unsupported", catalogKey: "film", optionId: SIO2 }],
    ],
    ["a listed film fits", CVD, PECVD_A, new Set<number>(), cvdChoices(SIN), []],
    ["an empty film list fits every film", CVD, OPEN, new Set<number>(), cvdChoices(SIO2), []],
    [
      "a recipe's metal the machine does not list is flagged once, however many stages name it",
      METAL,
      EVAPORATOR,
      metalPins,
      metalChoices([TI, AU, TI], "ebeam"),
      [{ kind: "material_unsupported", catalogKey: "metal", optionId: TI }],
    ],
    ["a NULL method fits either method", METAL, OPEN, metalPins, metalChoices([TI], "sputter"), []],
    ["a step that states no method fits", METAL, SPUTTER, metalPins, metalChoices([TI], null), []],
    [
      "an e-beam recipe on a sputter machine is flagged",
      METAL,
      SPUTTER,
      metalPins,
      metalChoices([TI], "ebeam"),
      [{ kind: "method_mismatch", machine: "sputter", step: "ebeam" }],
    ],
    ["a method token nobody knows is not a mismatch", METAL, SPUTTER, metalPins, metalChoices([], "thermal"), []],
  ])("%s", (_name, of, machine, pinned, choices, expected) => {
    expect(mismatchesOf(of, machine, pinned, choices)).toEqual(expected);
  });

  it("asks only about the catalogs the group lists", () => {
    const resistPick: StepChoices = { picks: [{ catalogKey: "resist", optionId: 99 }], method: null, target: null };
    expect(mismatchesOf(ETCH, { links: { resist: [1] }, method: null, etchable: [] }, new Set([99]), resistPick)).toEqual([]);
  });
});

describe("an etch step's 식각 대상 막 against the machine's 식각 가능 물질", () => {
  const RIE_SIN: MachineCapabilities = { links: {}, method: null, etchable: ["Si3N4"] };
  const pins = pinnedRecipesOf(ETCH, [RIE_SIN]);
  const listed = (optionId: number) => ({ kind: "listed", optionId });
  const names = new Map([
    [SIN, "si3n4"],
    [SIO2, "SiO2"],
  ]);
  const fitOf = (
    machine: MachineCapabilities,
    materials: Readonly<Record<string, unknown>>,
    params: Readonly<Record<string, unknown>>,
  ) => mismatchesOf(ETCH, machine, pins, stepChoicesOf("etch", materials, params, (id) => names.get(id)));

  it("warns when the listed target film's name is not a material the machine etches", () => {
    expect(fitOf(RIE_SIN, {}, { targetFilm: listed(SIO2) })).toEqual([{ kind: "target_not_etchable", target: "SiO2" }]);
  });

  it("fits a target film whose name folds equal to one the machine etches", () => {
    expect(fitOf(RIE_SIN, {}, { targetFilm: listed(SIN) })).toEqual([]);
  });

  it("compares a typed target by its words", () => {
    expect(fitOf(RIE_SIN, {}, { targetFilm: { kind: "typed", text: "Si3N4 " } })).toEqual([]);
    expect(fitOf(RIE_SIN, {}, { targetFilm: { kind: "typed", text: "SiN" } })).toEqual([]);
    expect(fitOf(RIE_SIN, {}, { targetFilm: { kind: "typed", text: "SiO2" } })).toEqual([
      { kind: "target_not_etchable", target: "SiO2" },
    ]);
  });

  it("fits a listed film whose label names the material among its process and thickness", () => {
    const RIE_OXIDE: MachineCapabilities = { links: {}, method: null, etchable: ["SiO2"] };
    const labels = new Map([[SIO2, "LP SiO2 500nm"]]);
    const fit = (machine: MachineCapabilities) =>
      mismatchesOf(ETCH, machine, pins, stepChoicesOf("etch", {}, { targetFilm: listed(SIO2) }, (id) => labels.get(id)));
    expect(fit(RIE_OXIDE)).toEqual([]);
    expect(fit(RIE_SIN)).toEqual([{ kind: "target_not_etchable", target: "LP SiO2 500nm" }]);
  });

  it("never compares the hard mask, whatever it is", () => {
    expect(fitOf(RIE_SIN, { film: listed(SIO2) }, { maskType: "hardmask", targetFilm: listed(SIN) })).toEqual([]);
    expect(fitOf(RIE_SIN, { film: listed(SIO2) }, { maskType: "hardmask" })).toEqual([]);
  });

  it("fits every target on a machine that names no material", () => {
    expect(fitOf(OPEN, {}, { targetFilm: listed(SIO2) })).toEqual([]);
  });

  it("reads a listed target nobody can name as no target", () => {
    expect(fitOf(RIE_SIN, {}, { targetFilm: listed(99) })).toEqual([]);
  });
});

describe("the sole machine a pinned recipe names", () => {
  const machines = [
    { id: 1, capabilities: RIE_A },
    { id: 2, capabilities: RIE_B },
  ];

  it("is the one machine pinning it", () => {
    expect(soleMachineForRecipe(ETCH, machines, "etch_chemistry", CF4)).toBe(1);
  });

  it("is nobody for a generic recipe, a material, or a recipe two machines pin", () => {
    expect(soleMachineForRecipe(ETCH, machines, "etch_chemistry", SF6)).toBeNull();
    expect(soleMachineForRecipe(ETCH, machines, "film", SIN)).toBeNull();
    const both = [...machines, { id: 3, capabilities: { links: { etch_chemistry: [CF4] }, method: null, etchable: [] } }];
    expect(soleMachineForRecipe(ETCH, both, "etch_chemistry", CF4)).toBeNull();
  });
});

describe("a step's choices, read off its boxes", () => {
  it("takes the listed answers of the boxes it picks and leaves a typed one out", () => {
    expect(
      stepChoicesOf("cvd", { film: { kind: "listed", optionId: SIN }, resist: { kind: "typed", text: "PMMA" } }, {}, () => "SiN"),
    ).toEqual({ picks: [{ catalogKey: "film", optionId: SIN }], method: null, target: null });
  });

  it("reads an etch step's film off its target film and not off its hard mask box", () => {
    expect(
      stepChoicesOf(
        "etch",
        { film: { kind: "listed", optionId: SIO2 }, etch_chemistry: { kind: "listed", optionId: CF4 } },
        { targetFilm: { kind: "listed", optionId: SIN } },
        () => undefined,
      ).picks,
    ).toEqual([
      { catalogKey: "etch_chemistry", optionId: CF4 },
      { catalogKey: "film", optionId: SIN },
    ]);
  });

  it("takes a deposition's metals out of its stages and its method out of its parameters", () => {
    const params = {
      method: "ebeam",
      stages: [
        { metal: { kind: "listed", optionId: TI }, thicknessNm: 5 },
        { metal: { kind: "listed", optionId: AU }, thicknessNm: 100 },
      ],
    };
    expect(
      stepChoicesOf("metal_deposition", { deposition_recipe: { kind: "listed", optionId: LIFTOFF_EBEAM } }, params, () => undefined),
    ).toEqual({
      picks: [
        { catalogKey: "deposition_recipe", optionId: LIFTOFF_EBEAM },
        { catalogKey: "metal", optionId: TI },
        { catalogKey: "metal", optionId: AU },
      ],
      method: "ebeam",
      target: null,
    });
  });
});

describe("the catalogs a group lists", () => {
  it("are catalogs a step of that process names, directly, in a stage or in a parameter", () => {
    for (const entry of EQUIPMENT_GROUPS) {
      if (entry.key === "measurement") {
        expect(entry.lists).toEqual([]);
        continue;
      }
      const stepType = entry.key as StepType;
      const named = [...pickedCatalogsOf(stepType), ...paramChoiceCatalogsOf(stepType)];
      for (const catalogKey of entry.lists) expect(named, `${entry.key} ${catalogKey}`).toContain(catalogKey);
    }
  });

  it("hold at most one recipe catalog, which the pane's 전용 레시피 reads as one line", () => {
    for (const entry of EQUIPMENT_GROUPS) {
      expect(entry.lists.filter((catalogKey) => CATALOG_ROLES[catalogKey] === "recipe").length).toBeLessThanOrEqual(1);
    }
  });

  it("give only a metal deposition machine a method", () => {
    expect(EQUIPMENT_GROUPS.filter((entry) => entry.statesMethod).map((entry) => entry.key)).toEqual([
      "metal_deposition",
    ]);
  });
});

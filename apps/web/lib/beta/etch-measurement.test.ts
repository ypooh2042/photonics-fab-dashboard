import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { listedChoice, typedChoice, type Choice } from "./choice";
import {
  deriveEtch,
  etchMeasurementOf,
  etchMeasurementsOf,
  etchResultLine,
  type EtchLookup,
  type MeasuredStep,
} from "./etch-measurement";
import { etchFitGroupsOf } from "./etch-fit";
import { NBSP } from "./fact-run";
import type { CatalogDetails } from "./step-registry";

/**
 * What one etch measured, worked out by hand.
 *
 * Every figure is invented. Rates are nm per minute, so a 120 s etch divides by
 * two; each expected value below is the arithmetic written next to it.
 */

const ZEP: Choice = listedChoice(7);
const MAN: Choice = listedChoice(8);
const SI: Choice = listedChoice(21);
const SIN: Choice = listedChoice(22);
const SIO2: Choice = listedChoice(23);
const SOI: Choice = listedChoice(31);
const RECIPE: Choice = listedChoice(41);
const PE_OXIDE: Choice = listedChoice(24);
const LP_OXIDE: Choice = listedChoice(25);

const NAMES = new Map<number, readonly string[]>([
  [21, ["Si"]],
  [22, ["SiN", "Silicon nitride"]],
  [23, ["SiO2"]],
  [24, ["PE SiO2"]],
  [25, ["LP SiO2 500nm"]],
]);
const DETAILS = new Map<number, CatalogDetails>([
  [31, { subMaterial: "Si", lowerOxideThicknessUm: 2, topMaterial: "Si", topThicknessNm: 220 }],
  [32, { subMaterial: "Si", lowerOxideThicknessUm: 10, topMaterial: "Si3N4", topThicknessNm: 300 }],
  [33, { subMaterial: "Si", topMaterial: "Si3N4 (LPCVD)", topThicknessNm: 200 }],
]);
const lookup: EtchLookup = {
  detailsOf: (optionId) => DETAILS.get(optionId),
  namesOf: (choice) => (choice.kind === "typed" ? [choice.text] : (NAMES.get(choice.optionId) ?? [])),
  chipSubstrate: null,
};

function prep(substrate: Choice = SOI): MeasuredStep {
  return {
    position: 1,
    stepType: "chip_prep",
    plannedParams: { chipWidthMm: 10, chipHeightMm: 12 },
    plannedMaterials: { substrate },
    actualParams: null,
  };
}

function coat(position: number, stages: readonly Record<string, unknown>[], measured?: unknown): MeasuredStep {
  return {
    position,
    stepType: "resist_coating",
    plannedParams: { stages },
    plannedMaterials: {},
    actualParams: measured === undefined ? null : { resistThicknesses: measured },
  };
}

function cvd(position: number, film: Choice, planned: number | undefined, measured?: number): MeasuredStep {
  return {
    position,
    stepType: "cvd",
    plannedParams: planned === undefined ? {} : { thicknessNm: planned },
    plannedMaterials: { film },
    actualParams: measured === undefined ? null : { thicknessNm: measured },
  };
}

function etch(
  position: number,
  params: Record<string, unknown>,
  measured: Record<string, unknown> | null,
  materials: Record<string, unknown> = { resist: ZEP, etch_chemistry: RECIPE },
): MeasuredStep {
  return {
    position,
    stepType: "etch",
    plannedParams: { targetFilm: SI, ...params },
    plannedMaterials: materials,
    actualParams: measured,
  };
}

const zepAt4000 = [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }];

function measure(steps: readonly MeasuredStep[], at: number) {
  const found = etchMeasurementOf(steps, at, lookup);
  if (found === null) throw new Error(`no etch at ${at}`);
  return found;
}

describe("an etch inside its film", () => {
  it("gives the film rate, the resist rate and the selectivity from the two step heights", () => {
    const flow = [
      prep(),
      coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }]),
      etch(3, { durationS: 120 }, { stepHeightBeforeStripNm: 400, stepHeightAfterStripNm: 150 }),
    ];
    const result = measure(flow, 3);
    expect(result.readings).toEqual({
      durationS: 120,
      beforeStripNm: 400,
      afterStripNm: 150,
      maskStart: { nm: 300, from: "measured" },
      filmThickness: { nm: 220, from: "substrate" },
    });
    // depth 150 in 2 min; mask left 400 - 150 = 250, so 300 - 250 = 50 consumed.
    expect(result.derivation).toEqual({
      kind: "partial",
      basis: "withinFilm",
      filmRateNmPerMin: 75,
      mask: { kind: "eroded", remainingNm: 250, consumedNm: 50, rateNmPerMin: 25, selectivity: 3 },
    });
  });

  it("says so in its basis when nothing gives the film's thickness", () => {
    const flow = [
      prep(),
      coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 400 }]),
      etch(3, { durationS: 60, targetFilm: SIO2 }, { stepHeightBeforeStripNm: 500, stepHeightAfterStripNm: 200 }),
    ];
    // depth 200 in 1 min; 400 - (500 - 200) = 100 consumed.
    expect(measure(flow, 3).derivation).toEqual({
      kind: "partial",
      basis: "filmThicknessUnknown",
      filmRateNmPerMin: 200,
      mask: { kind: "eroded", remainingNm: 300, consumedNm: 100, rateNmPerMin: 100, selectivity: 2 },
    });
  });
});

describe("an etch that went through its film", () => {
  it("reports lower bounds for the film rate and the selectivity and keeps the mask rate", () => {
    const flow = [
      prep(),
      coat(2, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }], [{ resist: ZEP, rpm: 4000, thicknessNm: 290 }]),
      etch(3, { durationS: 120 }, { stepHeightBeforeStripNm: 480, stepHeightAfterStripNm: 300 }),
    ];
    // 300 nm etched past a 220 nm film. Mask left 180, so 290 - 180 = 110
    // consumed in 2 min. The film cleared within the 2 min: rate >= 220 / 2,
    // selectivity >= 220 / 110.
    expect(measure(flow, 3).derivation).toEqual({
      kind: "throughEtch",
      filmRateAtLeastNmPerMin: 110,
      mask: { kind: "eroded", remainingNm: 180, consumedNm: 110, rateNmPerMin: 55, selectivityAtLeast: 2 },
    });
  });

  it("takes the film's thickness from the nearest CVD that put it down, measured before planned", () => {
    const steps = (measured: number | undefined) => [
      prep(),
      cvd(2, SIN, 500, 100),
      cvd(3, SIN, 300, measured),
      coat(4, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }]),
      etch(5, { durationS: 120, targetFilm: SIN }, { stepHeightBeforeStripNm: 400, stepHeightAfterStripNm: 250 }),
      cvd(6, SIN, 50, 50),
    ];
    expect(measure(steps(280), 5).readings.filmThickness).toEqual({ nm: 280, from: "measured" });
    expect(measure(steps(undefined), 5).readings.filmThickness).toEqual({ nm: 300, from: "planned" });
    expect(measure(steps(200), 5).derivation.kind).toBe("throughEtch");
    expect(measure(steps(undefined), 5).derivation.kind).toBe("partial");
  });

  it("matches the substrate's top layer by name, ignoring case and reading SiN as Si3N4", () => {
    const flow = [
      prep(listedChoice(32)),
      coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }]),
      etch(3, { durationS: 120, targetFilm: SIN }, { stepHeightBeforeStripNm: 500, stepHeightAfterStripNm: 320 }),
    ];
    expect(measure(flow, 3).readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
    expect(measure(flow, 3).derivation.kind).toBe("throughEtch");
    const typed = [prep(), etch(2, { durationS: 60, targetFilm: typedChoice("si") }, null)];
    expect(measure(typed, 2).readings.filmThickness).toEqual({ nm: 220, from: "substrate" });
  });
});

/**
 * Which film an etch went into, which is what keeps one recipe's figures on two
 * films apart. A named target film is that film; with none named, it is the top
 * of the stack at the etch: the nearest earlier deposited film that is not the
 * hard mask, else the substrate's own top layer.
 */
describe("the film an etch went into", () => {
  const depth = { stepHeightAfterStripNm: 320 };
  const untargeted = (position: number, params: Record<string, unknown> = {}, materials?: Record<string, unknown>) =>
    etch(position, { durationS: 120, targetFilm: undefined, ...params }, depth, materials);

  it("is the target film when one is named, deposited or not", () => {
    const deposited = measure([prep(), cvd(2, SIN, 300), etch(3, { durationS: 120, targetFilm: SIN }, depth)], 3);
    expect(deposited.context.etchedFilm).toEqual({ kind: "film", film: SIN });
    const nowhere = measure([prep(), etch(2, { durationS: 120, targetFilm: SIO2 }, depth)], 2);
    expect(nowhere.context.etchedFilm).toEqual({ kind: "film", film: SIO2 });
    expect(nowhere.readings.filmThickness).toBeNull();
  });

  it("is the substrate's top layer when the named target is that layer", () => {
    const found = measure([prep(listedChoice(32)), etch(2, { durationS: 120, targetFilm: SIN }, depth)], 2);
    expect(found.context.etchedFilm).toEqual({ kind: "substrateTop", substrate: listedChoice(32), material: "Si3N4" });
  });

  it("is the deposited film whose name holds the target material, in one fit with an etch that names none", () => {
    const flow = (params: Record<string, unknown>) => [prep(), cvd(2, PE_OXIDE, 500, 300), untargeted(3, params)];
    const named = measure(flow({ targetFilm: typedChoice("SiO2") }), 3);
    expect(named.context.etchedFilm).toEqual({ kind: "film", film: PE_OXIDE });
    expect(named.readings.filmThickness).toEqual({ nm: 300, from: "measured" });
    expect(named.derivation.kind).toBe("throughEtch");
    const none = measure(flow({}), 3);
    expect(named).toEqual(none);
    const record = (measurement: typeof named) => ({ measurement, fitChoice: null });
    expect(etchFitGroupsOf([record(named), record(none)])).toHaveLength(1);
  });

  it("is not a deposited film of another material, SiO2 for a target of Si", () => {
    const found = measure([prep(), cvd(2, PE_OXIDE, 500), untargeted(3, { targetFilm: typedChoice("Si") })], 3);
    expect(found.context.etchedFilm).toEqual({ kind: "substrateTop", substrate: SOI, material: "Si" });
  });

  it("passes over the etch's own hard mask to the substrate's top layer", () => {
    const masked = { maskType: "hardmask", hardMaskThicknessNm: 100 };
    const materials = { film: PE_OXIDE, etch_chemistry: RECIPE };
    const over = (target: string) =>
      measure(
        [
          prep(listedChoice(32)),
          cvd(2, PE_OXIDE, 100),
          untargeted(3, { ...masked, targetFilm: typedChoice(target) }, materials),
        ],
        3,
      );
    expect(over("Si3N4").context.etchedFilm).toEqual({
      kind: "substrateTop",
      substrate: listedChoice(32),
      material: "Si3N4",
    });
    expect(over("Si3N4").readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
    expect(over("SiO2").context.etchedFilm).toEqual({ kind: "film", film: typedChoice("SiO2") });
  });

  it.each([
    ["a listed film, the mask typed", PE_OXIDE, typedChoice("PE SiO2")],
    ["a listed film, the mask typed with a space in the formula", PE_OXIDE, typedChoice("pe Si O2")],
    ["a typed film, the mask listed", typedChoice("PE SiO2"), PE_OXIDE],
  ])("passes over its own hard mask stored the other way: %s", (_, film, mask) => {
    const params = { maskType: "hardmask", hardMaskThicknessNm: 100, targetFilm: typedChoice("SiO2") };
    const flow = [prep(listedChoice(32)), cvd(2, film, 100), untargeted(3, params, { film: mask, etch_chemistry: RECIPE })];
    const found = measure(flow, 3);
    expect(found.context.etchedFilm).toEqual({ kind: "film", film: typedChoice("SiO2") });
    expect(found.readings.filmThickness).toBeNull();
  });

  it.each([
    ["a listed film, the mask typed", PE_OXIDE, typedChoice("PE SiO2")],
    ["a typed film, the mask listed", typedChoice("PE SiO2"), PE_OXIDE],
  ])("passes over that mask with no target named too: %s", (_, film, mask) => {
    const params = { maskType: "hardmask", hardMaskThicknessNm: 100 };
    const flow = [prep(listedChoice(32)), cvd(2, film, 100), untargeted(3, params, { film: mask, etch_chemistry: RECIPE })];
    const found = measure(flow, 3);
    expect(found.context.etchedFilm).toMatchObject({ kind: "substrateTop", material: "Si3N4" });
    expect(found.readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
  });

  it("does not pass over another film of the hard mask's material", () => {
    const params = { maskType: "hardmask", hardMaskThicknessNm: 100, targetFilm: typedChoice("SiO2") };
    const materials = { film: typedChoice("PE SiO2"), etch_chemistry: RECIPE };
    const found = measure([prep(), cvd(2, LP_OXIDE, 500), cvd(3, PE_OXIDE, 100), untargeted(4, params, materials)], 4);
    expect(found.context.etchedFilm).toEqual({ kind: "film", film: LP_OXIDE });
    expect(found.readings.filmThickness).toEqual({ nm: 500, from: "planned" });
  });

  it("passes over its own hard mask for an older target that names that film by id", () => {
    const params = { maskType: "hardmask", hardMaskThicknessNm: 100, targetFilm: PE_OXIDE };
    const flow = [prep(), cvd(2, PE_OXIDE, 100), untargeted(3, params, { film: PE_OXIDE, etch_chemistry: RECIPE })];
    expect(measure(flow, 3).readings.filmThickness).toBeNull();
  });

  it("reads a formula with a space in it as one material, in a target and in a film", () => {
    const onSilicon = measure([prep(), untargeted(2, { targetFilm: typedChoice("Si O2") })], 2);
    expect(onSilicon.context.etchedFilm).toEqual({ kind: "film", film: typedChoice("Si O2") });
    expect(onSilicon.derivation.kind).toBe("partial");
    const spaced = typedChoice("PE Si O2");
    const over = (target: string) =>
      measure([prep(), cvd(2, PE_OXIDE, 500), cvd(3, spaced, 100), untargeted(4, { targetFilm: typedChoice(target) })], 4);
    expect(over("SiO2").context.etchedFilm).toEqual({ kind: "film", film: spaced });
    expect(over("Si").context.etchedFilm).toEqual({ kind: "substrateTop", substrate: SOI, material: "Si" });
  });

  it.each(["SiN (LPCVD)", "Si3N4", "SiN", "Si3N4 (LPCVD)"])(
    "is the substrate's Si3N4 (LPCVD) top layer for a target of %s",
    (target) => {
      const found = measure([prep(listedChoice(33)), untargeted(2, { targetFilm: typedChoice(target) })], 2);
      expect(found.context.etchedFilm).toMatchObject({ kind: "substrateTop", substrate: listedChoice(33) });
      expect(found.derivation.kind).toBe("throughEtch");
    },
  );

  it("is not that layer for another material under the same process", () => {
    const found = measure([prep(listedChoice(33)), untargeted(2, { targetFilm: typedChoice("SiO2 (LPCVD)") })], 2);
    expect(found.readings.filmThickness).toBeNull();
  });

  it("does not take SiO for SiO2", () => {
    const found = measure([prep(), cvd(2, PE_OXIDE, 300), untargeted(3, { targetFilm: typedChoice("SiO") })], 3);
    expect(found.context.etchedFilm).toEqual({ kind: "film", film: typedChoice("SiO") });
  });

  it("with none named, is the nearest film deposited before it, with that film's thickness", () => {
    const found = measure([prep(), cvd(2, SIO2, 100), cvd(3, SIN, 300, 280), untargeted(4)], 4);
    expect(found.context.etchedFilm).toEqual({ kind: "film", film: SIN });
    expect(found.readings.filmThickness).toEqual({ nm: 280, from: "measured" });
    expect(found.derivation.kind).toBe("throughEtch");
  });

  it("with none named, passes over the film that is its own hard mask", () => {
    const found = measure(
      [
        prep(),
        cvd(2, SIN, 300),
        cvd(3, SIO2, 100),
        untargeted(4, { maskType: "hardmask", hardMaskThicknessNm: 100 }, { film: SIO2, etch_chemistry: RECIPE }),
      ],
      4,
    );
    expect(found.context.etchedFilm).toEqual({ kind: "film", film: SIN });
  });

  it("with none named and nothing deposited, is the substrate's top layer, whose thickness tells a full etch", () => {
    const found = measure([prep(listedChoice(32)), untargeted(2)], 2);
    expect(found.context.etchedFilm).toEqual({ kind: "substrateTop", substrate: listedChoice(32), material: "Si3N4" });
    expect(found.readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
    expect(found.derivation.kind).toBe("throughEtch");
  });

  it("is a typed substrate under its own name, of a thickness nothing gives", () => {
    const typed = typedChoice("PE nitride on glass");
    const found = measure([prep(typed), untargeted(2)], 2);
    expect(found.context.etchedFilm).toEqual({ kind: "substrateTop", substrate: typed, material: null });
    expect(found.readings.filmThickness).toBeNull();
    expect(found.derivation).toMatchObject({ kind: "partial", basis: "filmThicknessUnknown" });
  });

  it("is unknown with no target, no deposition and no substrate", () => {
    const found = measure([untargeted(1)], 1);
    expect(found.context.etchedFilm).toBeNull();
  });
});

describe("an etch whose figures cannot be right", () => {
  const flow = (measured: Record<string, unknown> | null, params: Record<string, unknown> = { durationS: 120 }) => [
    prep(),
    coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 200 }]),
    etch(3, params, measured),
  ];

  it("carries no rate when the step height after the strip is above the one before it", () => {
    expect(
      measure(flow({ stepHeightBeforeStripNm: 100, stepHeightAfterStripNm: 150 }), 3).derivation,
    ).toEqual({ kind: "notComputable", reason: "beforeBelowAfter" });
  });

  /**
   * The film rate is A / t and reads neither B nor M0, so a mask that came out
   * no thinner than it went in (a planned M0 a few nm under the real one, on a
   * very selective etch) costs the mask figures and not the etch rate.
   */
  it("keeps the film rate and gives no mask figures when the mask came out no thinner than it went in", () => {
    // 200 - (400 - 150) = -50, and 200 - (350 - 150) = 0.
    for (const before of [400, 350]) {
      expect(measure(flow({ stepHeightBeforeStripNm: before, stepHeightAfterStripNm: 150 }), 3).derivation).toEqual({
        kind: "partial",
        basis: "withinFilm",
        filmRateNmPerMin: 75,
        mask: { kind: "unknown", reason: "maskNotConsumed" },
      });
    }
  });

  it("carries no rate without a time or without the depth", () => {
    expect(measure(flow({ stepHeightBeforeStripNm: 300, stepHeightAfterStripNm: 150 }, {}), 3).derivation).toEqual({
      kind: "notComputable",
      reason: "noDuration",
    });
    expect(measure(flow({ stepHeightBeforeStripNm: 300 }), 3).derivation).toEqual({
      kind: "notComputable",
      reason: "noDepth",
    });
    expect(measure(flow(null), 3).derivation).toEqual({ kind: "notComputable", reason: "noDepth" });
  });

  it("keeps the film rate and drops the mask half when the step height before the strip is missing", () => {
    expect(measure(flow({ stepHeightAfterStripNm: 150 }), 3).derivation).toEqual({
      kind: "partial",
      basis: "withinFilm",
      filmRateNmPerMin: 75,
      mask: { kind: "unknown", reason: "noBeforeStrip" },
    });
  });

  /**
   * A second etch on the same resist, with no coat between: its mask is what
   * the first etch left and its step may already hold the first etch's depth,
   * so neither M0 nor A belongs to its own time.
   */
  it("carries no rate for an etch whose resist an earlier etch already used", () => {
    const shared = [
      prep(),
      coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }]),
      etch(3, { durationS: 60 }, { stepHeightAfterStripNm: 80 }),
      etch(4, { durationS: 60 }, { stepHeightBeforeStripNm: 300, stepHeightAfterStripNm: 150 }),
    ];
    expect(measure(shared, 4).derivation).toEqual({ kind: "notComputable", reason: "sharedMask" });
    expect(measure(shared, 3).derivation.kind).toBe("partial");
    const recoated = [...shared.slice(0, 3), coat(4, zepAt4000), { ...shared[3], position: 5 }];
    expect(measure(recoated, 5).derivation.kind).toBe("partial");
  });
});

describe("where the mask's starting thickness comes from", () => {
  const measured = { stepHeightBeforeStripNm: 400, stepHeightAfterStripNm: 150 };

  it("is the coat's measured thickness of the etch's own resist, over any planned figure", () => {
    const bilayer = [
      { resist: MAN, rpm: 3000, thicknessNm: 200 },
      { resist: ZEP, rpm: 4000, thicknessNm: 300 },
    ];
    const points = [
      { resist: MAN, rpm: 3000, thicknessNm: 210 },
      { resist: ZEP, rpm: 4000, thicknessNm: 320 },
    ];
    const zep = measure([prep(), coat(2, bilayer, points), etch(3, { durationS: 120, resistThicknessNm: 300 }, measured)], 3);
    expect(zep.readings.maskStart).toEqual({ nm: 320, from: "measured" });
    const man = measure(
      [prep(), coat(2, bilayer, points), etch(3, { durationS: 120 }, measured, { resist: MAN })],
      3,
    );
    expect(man.readings.maskStart).toEqual({ nm: 210, from: "measured" });
  });

  it("falls back to the etch's own resist thickness, then to the coat's target", () => {
    expect(
      measure([prep(), coat(2, zepAt4000), etch(3, { durationS: 120, resistThicknessNm: 280 }, measured)], 3)
        .readings.maskStart,
    ).toEqual({ nm: 280, from: "planned" });
    expect(measure([prep(), coat(2, zepAt4000), etch(3, { durationS: 120 }, measured)], 3).readings.maskStart).toEqual({
      nm: 300,
      from: "planned",
    });
    expect(
      measure([prep(), coat(2, zepAt4000), etch(3, { durationS: 120 }, measured, { resist: MAN })], 3).readings
        .maskStart,
    ).toBeNull();
  });

  it("leaves the mask half out when nothing gives a starting thickness", () => {
    const result = measure([prep(), etch(2, { durationS: 120 }, measured)], 2);
    expect(result.derivation).toEqual({
      kind: "partial",
      basis: "withinFilm",
      filmRateNmPerMin: 75,
      mask: { kind: "unknown", reason: "noMaskStart" },
    });
  });

  it("is the planned hard-mask thickness on a hard mask", () => {
    const flow = [
      prep(),
      coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 300 }]),
      etch(
        3,
        { durationS: 600, maskType: "hardmask", hardMaskThicknessNm: 100 },
        { stepHeightBeforeStripNm: 280, stepHeightAfterStripNm: 200 },
        { film: SIO2, etch_chemistry: RECIPE },
      ),
    ];
    const result = measure(flow, 3);
    expect(result.readings.maskStart).toEqual({ nm: 100, from: "planned" });
    expect(result.context.mask).toEqual({ kind: "hardmask", material: SIO2 });
    // depth 200 in 10 min; 100 - (280 - 200) = 20 consumed.
    expect(result.derivation).toEqual({
      kind: "partial",
      basis: "withinFilm",
      filmRateNmPerMin: 20,
      mask: { kind: "eroded", remainingNm: 80, consumedNm: 20, rateNmPerMin: 2, selectivity: 10 },
    });
  });
});

describe("what a measurement carries besides its figures", () => {
  it("names the chip size, the substrate, the recipe, the film it etched and the mask", () => {
    const flow = [prep(), coat(2, zepAt4000), etch(3, { durationS: 120 }, null)];
    expect(measure(flow, 3).context).toEqual({
      chipSizeMm: { width: 10, height: 12 },
      substrate: SOI,
      recipe: RECIPE,
      etchedFilm: { kind: "substrateTop", substrate: SOI, material: "Si" },
      mask: { kind: "resist", material: ZEP },
    });
  });

  it("reads the chip's own substrate when the flow has no 칩 준비 step", () => {
    const flow = [etch(1, { durationS: 120, targetFilm: undefined }, { stepHeightAfterStripNm: 320 })];
    const found = etchMeasurementOf(flow, 1, { ...lookup, chipSubstrate: listedChoice(32) });
    expect(found?.context.substrate).toEqual(listedChoice(32));
    expect(found?.readings.filmThickness).toEqual({ nm: 300, from: "substrate" });
    expect(found?.derivation.kind).toBe("throughEtch");
  });

  it("is one record per etch of the flow, and none for a position that is not an etch", () => {
    const flow = [
      prep(),
      coat(2, zepAt4000),
      etch(3, { durationS: 120 }, null),
      etch(4, { durationS: 60 }, { stepHeightAfterStripNm: 100 }),
    ];
    expect(etchMeasurementsOf(flow, lookup).map((record) => record.position)).toEqual([3, 4]);
    expect(etchMeasurementOf(flow, 2, lookup)).toBeNull();
  });
});

describe("the arithmetic alone", () => {
  const readings = {
    durationS: 120,
    beforeStripNm: 400,
    afterStripNm: 150,
    maskStart: { nm: 300, from: "measured" },
    filmThickness: { nm: 220, from: "substrate" },
  } as const;

  /** It is exported for raw readings, so it holds its own inputs rather than trusting the flow reader's. */
  it("refuses a reading no instrument gives, rather than dividing by it", () => {
    expect(deriveEtch({ ...readings, durationS: 0 })).toEqual({ kind: "notComputable", reason: "noDuration" });
    expect(deriveEtch({ ...readings, durationS: Number.NaN })).toEqual({ kind: "notComputable", reason: "noDuration" });
    expect(deriveEtch({ ...readings, afterStripNm: -1 })).toEqual({ kind: "notComputable", reason: "noDepth" });
    expect(deriveEtch({ ...readings, beforeStripNm: Number.NaN })).toMatchObject({
      mask: { kind: "unknown", reason: "noBeforeStrip" },
    });
    expect(deriveEtch({ ...readings, maskStart: { nm: 0, from: "planned" } })).toMatchObject({
      mask: { kind: "unknown", reason: "noMaskStart" },
    });
    expect(deriveEtch({ ...readings, filmThickness: { nm: 0, from: "planned" } })).toMatchObject({
      kind: "partial",
      basis: "filmThicknessUnknown",
    });
  });

  it("is what the flow reading feeds, so u323 can fit raw readings without a flow", () => {
    expect(
      deriveEtch({
        durationS: 120,
        beforeStripNm: 480,
        afterStripNm: 300,
        maskStart: { nm: 290, from: "measured" },
        filmThickness: { nm: 220, from: "substrate" },
      }).kind,
    ).toBe("throughEtch");
  });
});

describe("the line under the two boxes", () => {
  const t = (key: Parameters<typeof translate>[0]) => translate(key, "ko");
  const line = (steps: readonly MeasuredStep[], at: number) =>
    etchResultLine(measure(steps, at), t)?.replaceAll(NBSP, " ") ?? null;

  it("reads the three figures, with a bound and the owner's marker on a full etch", () => {
    const coated = coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 290 }]);
    expect(
      line([prep(), coated, etch(3, { durationS: 120 }, { stepHeightBeforeStripNm: 340, stepHeightAfterStripNm: 150 })], 3),
    ).toBe("식각률 75 nm/min · 레지스트 식각률 50 nm/min · 선택비 1.5");
    expect(
      line([prep(), coated, etch(3, { durationS: 120 }, { stepHeightBeforeStripNm: 480, stepHeightAfterStripNm: 300 })], 3),
    ).toBe("식각률 ≥ 110 nm/min · 레지스트 식각률 55 nm/min · 선택비 ≥ 2 · full etch");
  });

  it("names a hard mask's rate as the hard mask's, and rounds", () => {
    const flow = [
      prep(),
      etch(
        2,
        { durationS: 90, maskType: "hardmask", hardMaskThicknessNm: 100 },
        { stepHeightBeforeStripNm: 260, stepHeightAfterStripNm: 200 },
        { film: SIO2 },
      ),
    ];
    // 200 / 1.5 = 133.33; 100 - 60 = 40 consumed, 40 / 1.5 = 26.67; 200 / 40 = 5.
    expect(line(flow, 2)).toBe("식각률 133.3 nm/min · 하드마스크 식각률 26.7 nm/min · 선택비 5");
  });

  it("gives the etch rate alone when the mask figures cannot be had", () => {
    const coated = coat(2, zepAt4000, [{ resist: ZEP, rpm: 4000, thicknessNm: 200 }]);
    expect(
      line([prep(), coated, etch(3, { durationS: 120 }, { stepHeightBeforeStripNm: 400, stepHeightAfterStripNm: 150 })], 3),
    ).toBe("식각률 75 nm/min");
  });

  it("says nothing when no rate can be given", () => {
    expect(line([prep(), etch(2, { durationS: 120 }, null)], 2)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice, type Choice } from "./choice";
import {
  etchFitGroupsOf,
  fitEtchRate,
  fitExclusionOf,
  fitFor,
  isInFit,
  etchTimeForDepthS,
  predictedDepthNm,
  predictionRateOf,
  predictionSelectivityOf,
  type EtchFitSummary,
  type FitRecord,
} from "./etch-fit";
import { deriveEtch, type EtchedFilm } from "./etch-measurement";

/**
 * The lab's own fit of a recipe's etch rate and resist selectivity, worked out
 * by hand. Every figure is invented. Times are seconds in and minutes in the
 * arithmetic, so 60 s is t = 1.
 */

const ZEP: Choice = listedChoice(7);
const MAN: Choice = listedChoice(8);
const RECIPE: Choice = listedChoice(41);
const OTHER_RECIPE: Choice = listedChoice(42);
const FILM_A: EtchedFilm = { kind: "substrateTop", substrate: listedChoice(31), material: "Si3N4" };
const FILM_B: EtchedFilm = { kind: "substrateTop", substrate: typedChoice("nitride B on glass"), material: null };

interface Spec {
  readonly durationS: number | null;
  readonly after: number | null;
  readonly before?: number;
  readonly maskStart?: number;
  readonly filmNm?: number;
  readonly recipe?: Choice | null;
  readonly film?: EtchedFilm | null;
  readonly resist?: Choice;
  readonly choice?: boolean;
}

function record(spec: Spec): FitRecord {
  const readings = {
    durationS: spec.durationS,
    beforeStripNm: spec.before ?? null,
    afterStripNm: spec.after,
    maskStart: spec.maskStart === undefined ? null : { nm: spec.maskStart, from: "measured" as const },
    filmThickness: spec.filmNm === undefined ? null : { nm: spec.filmNm, from: "substrate" as const },
  };
  return {
    fitChoice: spec.choice ?? null,
    measurement: {
      position: 1,
      context: {
        chipSizeMm: null,
        substrate: null,
        recipe: spec.recipe === undefined ? RECIPE : spec.recipe,
        etchedFilm: spec.film === undefined ? FILM_A : spec.film,
        mask: { kind: "resist", material: spec.resist ?? ZEP },
      },
      readings,
      derivation: deriveEtch(readings),
    },
  };
}

describe("the etch rate fit", () => {
  it("goes through the origin when every record has one time: Σ A·t / Σ t²", () => {
    // t = 2, 2; Σ A·t = 2·190 + 2·210 = 800; Σ t² = 8.
    expect(
      fitEtchRate([
        { durationS: 120, depthNm: 190 },
        { durationS: 120, depthNm: 210 },
      ]),
    ).toEqual({ rateNmPerMin: 100, deadTimeS: 0, n: 2 });
  });

  it("fits a dead time by least squares when the records span two or more times", () => {
    // t = 1, 2, 3; A = 50, 150, 250. Slope 100, intercept -50, so t0 = 0.5 min.
    expect(
      fitEtchRate([
        { durationS: 60, depthNm: 50 },
        { durationS: 120, depthNm: 150 },
        { durationS: 180, depthNm: 250 },
      ]),
    ).toEqual({ rateNmPerMin: 100, deadTimeS: 30, n: 3 });
  });

  it("refits through the origin when the dead time comes out negative", () => {
    // t = 1, 2; A = 150, 250: slope 100, intercept +50, t0 = -0.5 min.
    // Through the origin: (150 + 500) / (1 + 4) = 130.
    expect(
      fitEtchRate([
        { durationS: 60, depthNm: 150 },
        { durationS: 120, depthNm: 250 },
      ]),
    ).toEqual({ rateNmPerMin: 130, deadTimeS: 0, n: 2 });
  });

  it("refits through the origin when a longer etch read shallower", () => {
    // t = 1, 2; A = 200, 100: slope negative. (200 + 200) / 5 = 80.
    expect(
      fitEtchRate([
        { durationS: 60, depthNm: 200 },
        { durationS: 120, depthNm: 100 },
      ]),
    ).toEqual({ rateNmPerMin: 80, deadTimeS: 0, n: 2 });
  });

  it("has no answer with no records", () => {
    expect(fitEtchRate([])).toBeNull();
  });
});

describe("which records a fit leaves out, and why", () => {
  it("leaves out a full etch, whose figures are bounds the overetch distorted", () => {
    expect(fitExclusionOf(record({ durationS: 120, after: 320, filmNm: 300 }).measurement)).toBe("fullEtch");
  });

  it("leaves out a record with no rate", () => {
    expect(fitExclusionOf(record({ durationS: 120, after: 150, before: 100 }).measurement)).toBe("notComputable");
  });

  it("leaves out a record whose mask cleared completely, which makes its figures bounds", () => {
    // B = A: nothing of the 300 nm mask is left.
    expect(fitExclusionOf(record({ durationS: 120, after: 150, before: 150, maskStart: 300 }).measurement)).toBe(
      "maskCleared",
    );
  });

  it("keeps an etch inside its film, and one whose film thickness nothing gives", () => {
    expect(fitExclusionOf(record({ durationS: 120, after: 150, filmNm: 300 }).measurement)).toBeNull();
    expect(fitExclusionOf(record({ durationS: 120, after: 150 }).measurement)).toBeNull();
  });
});

describe("whether a record is in the fit", () => {
  const partial: Spec = { durationS: 120, after: 150, filmNm: 300 };
  const fullEtch: Spec = { durationS: 120, after: 320, filmNm: 300 };
  const notComputable: Spec = { durationS: 120, after: 150, before: 100 };
  const maskCleared: Spec = { durationS: 120, after: 150, before: 150, maskStart: 300 };
  const noTime: Spec = { durationS: null, after: 150 };
  const noDepth: Spec = { durationS: 120, after: null, before: 400 };

  it.each<[string, Spec, boolean, boolean, boolean]>([
    // name, record, nobody decided, put in, taken out
    ["an etch inside its film", partial, true, true, false],
    ["a full etch", fullEtch, false, true, false],
    ["a record with no rate", notComputable, false, true, false],
    ["a record whose mask cleared", maskCleared, false, true, false],
    ["a record with no time", noTime, false, false, false],
    ["a record with no depth", noDepth, false, false, false],
  ])("%s", (_name, spec, undecided, putIn, takenOut) => {
    expect(isInFit(record(spec))).toBe(undecided);
    expect(isInFit(record({ ...spec, choice: true }))).toBe(putIn);
    expect(isInFit(record({ ...spec, choice: false }))).toBe(takenOut);
  });

  it("gives the fit its dead time back when two long etches read near the film are taken out", () => {
    // 100 nm/min after 30 s, then two long ones that stopped just short of a 300 nm film.
    const short = [
      record({ durationS: 60, after: 50, filmNm: 300 }),
      record({ durationS: 120, after: 150, filmNm: 300 }),
      record({ durationS: 180, after: 250, filmNm: 300 }),
    ];
    const long = (choice?: boolean) => [
      record({ durationS: 300, after: 290, filmNm: 300, choice }),
      record({ durationS: 330, after: 285, filmNm: 300, choice }),
    ];
    expect(etchFitGroupsOf([...short, ...long()])[0].rate).toMatchObject({ deadTimeS: 0, n: 5 });
    const [group] = etchFitGroupsOf([...short, ...long(false)]);
    expect(group.rate).toEqual({ rateNmPerMin: 100, deadTimeS: 30, n: 3 });
    expect(group.records).toHaveLength(5);
  });

  it("takes a record out of the selectivity with the rate", () => {
    // 300 - (400 - 150) = 50 consumed for 150; the other alone would be 100 / 50.
    const [group] = etchFitGroupsOf([
      record({ durationS: 120, after: 150, before: 400, maskStart: 300 }),
      record({ durationS: 120, after: 100, before: 350, maskStart: 300, choice: false }),
    ]);
    expect(group.selectivities).toEqual([{ mask: ZEP, ratio: 3, n: 1 }]);
    expect(group.rate?.n).toBe(1);
  });

  it("puts a full etch or a cleared mask in the rate at its measured depth, and never in the selectivity", () => {
    const [group] = etchFitGroupsOf([
      record({ durationS: 120, after: 320, before: 500, maskStart: 300, filmNm: 300, choice: true }),
      record({ durationS: 120, after: 280, before: 280, maskStart: 300, filmNm: 300, choice: true }),
    ]);
    // (320·2 + 280·2) / 8.
    expect(group.rate).toEqual({ rateNmPerMin: 150, deadTimeS: 0, n: 2 });
    expect(group.selectivities).toEqual([]);
  });
});

describe("the fit, per recipe and film", () => {
  it("keeps two films of one recipe apart, and a record of unknown film in a group of its own", () => {
    const groups = etchFitGroupsOf([
      record({ durationS: 120, after: 200 }),
      record({ durationS: 120, after: 100, film: FILM_B }),
      record({ durationS: 120, after: 160, film: null }),
      record({ durationS: 120, after: 300, recipe: OTHER_RECIPE }),
    ]);
    expect(groups.map((group) => [group.recipe, group.film, group.rate?.rateNmPerMin, group.records.length])).toEqual([
      [RECIPE, FILM_A, 100, 1],
      [RECIPE, FILM_B, 50, 1],
      [RECIPE, null, 80, 1],
      [OTHER_RECIPE, FILM_A, 150, 1],
    ]);
  });

  it("fits the rate over the records it keeps and lists every record, kept or not", () => {
    const groups = etchFitGroupsOf([
      record({ durationS: 120, after: 190 }),
      record({ durationS: 120, after: 210 }),
      record({ durationS: 120, after: 320, filmNm: 300 }),
      record({ durationS: 120, after: 150, before: 100 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].rate).toEqual({ rateNmPerMin: 100, deadTimeS: 0, n: 2 });
    expect(groups[0].records).toHaveLength(4);
  });

  it("fits the selectivity per mask resist as Σ A / Σ consumed over eroded masks", () => {
    const groups = etchFitGroupsOf([
      // 300 - (400 - 150) = 50 consumed, and 300 - (350 - 100) = 50.
      record({ durationS: 120, after: 150, before: 400, maskStart: 300 }),
      record({ durationS: 120, after: 100, before: 350, maskStart: 300 }),
      // The other resist: 200 - (250 - 120) = 70 consumed; 120 / 70.
      record({ durationS: 120, after: 120, before: 250, maskStart: 200, resist: MAN }),
      // Cleared mask and full etch stay out of both.
      record({ durationS: 120, after: 150, before: 150, maskStart: 300 }),
      record({ durationS: 120, after: 320, before: 500, maskStart: 300, filmNm: 300 }),
    ]);
    expect(groups[0].selectivities).toEqual([
      { mask: ZEP, ratio: 2.5, n: 2 },
      { mask: MAN, ratio: 120 / 70, n: 1 },
    ]);
    expect(groups[0].rate?.n).toBe(3);
  });

  it("has no rate fit for a group whose every record is left out", () => {
    const groups = etchFitGroupsOf([record({ durationS: 120, after: 320, filmNm: 300 })]);
    expect(groups[0].rate).toBeNull();
    expect(groups[0].selectivities).toEqual([]);
  });
});

describe("what the prediction is computed from", () => {
  const recipe = { etchRateNmPerMin: 70, selectivities: [{ resist: ZEP, ratio: 0.7 }] };
  const fit: EtchFitSummary = {
    recipe: RECIPE,
    film: FILM_A,
    rate: { rateNmPerMin: 75, deadTimeS: 6, n: 4 },
    selectivities: [{ mask: ZEP, ratio: 0.8, n: 3 }],
  };

  it("finds the fit of the same recipe on the same film, and none on another film", () => {
    expect(fitFor([fit], RECIPE, FILM_A)).toBe(fit);
    expect(fitFor([fit], RECIPE, FILM_B)).toBeNull();
    expect(fitFor([fit], RECIPE, null)).toBeNull();
    expect(fitFor([fit], null, FILM_A)).toBeNull();
  });

  it("prefers the fitted rate and dead time, and says so", () => {
    expect(predictionRateOf(recipe, fit)).toEqual({ from: "fit", rateNmPerMin: 75, deadTimeS: 6, n: 4 });
    // 75 × (126 - 6) / 60 = 150.
    expect(predictedDepthNm(predictionRateOf(recipe, fit), 126)).toBe(150);
  });

  it("falls back to the recipe's own rate with no fit", () => {
    expect(predictionRateOf(recipe, null)).toEqual({ from: "recipe", rateNmPerMin: 70 });
    expect(predictedDepthNm(predictionRateOf(recipe, null), 120)).toBe(140);
    expect(predictionRateOf({}, null)).toBeNull();
    expect(predictedDepthNm(null, 120)).toBeNull();
  });

  it("predicts no depth for an etch shorter than the dead time, and none without a time", () => {
    expect(predictedDepthNm(predictionRateOf(recipe, fit), 5)).toBe(0);
    expect(predictedDepthNm(predictionRateOf(recipe, fit), undefined)).toBeNull();
  });

  it("gives back the time whose predicted depth is the target, and none without a depth or a rate", () => {
    const rate = { rateNmPerMin: 75, deadTimeS: 6, n: 4 };
    expect(etchTimeForDepthS(rate, 150)).toBe(126);
    expect(predictedDepthNm({ from: "fit", ...rate }, etchTimeForDepthS(rate, 150))).toBe(150);
    for (const depthNm of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) expect(etchTimeForDepthS(rate, depthNm)).toBeNull();
    expect(etchTimeForDepthS({ ...rate, rateNmPerMin: 0 }, 150)).toBeNull();
  });

  it("prefers the fitted selectivity for the mask's own resist, else the recipe's", () => {
    expect(predictionSelectivityOf(recipe, fit, ZEP)).toEqual({ from: "fit", ratio: 0.8, n: 3 });
    expect(predictionSelectivityOf(recipe, null, ZEP)).toEqual({ from: "recipe", ratio: 0.7 });
    expect(predictionSelectivityOf(recipe, fit, MAN)).toBeNull();
  });
});

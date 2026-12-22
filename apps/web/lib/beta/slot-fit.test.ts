import { describe, expect, it } from "vitest";
import type { LayoutLayer } from "./layout-analysis";
import { requirementSet, type SlotRequirementSet } from "./slot-requirements";
import {
  CENTRE_TOLERANCE_MM,
  FIT_RULE_KEYS,
  boundedLayers,
  checkLayoutFit,
  exposedGroupLayers,
  exposedGroups,
  markerLayers,
  patternLayers,
  reserveExposure,
  unionBBox,
  writableLayers,
  type FitCheck,
  type FitRuleName,
  type GdsLayerId,
} from "./slot-fit";

/**
 * Every layer here is built by hand in micrometres, which is the unit the
 * analyzer answers and the layouts table stores, so each answer is known by
 * construction rather than read off a file.
 *
 * No figure in this file comes from the lab's own uploads. The repository is
 * public and a fixture is a published number.
 */

const SET = requirementSet("kanc_ebeam_v1");

/** A layer with a square bounding box centred on (cx, cy), sized in micrometres. */
function layerAt({
  layer,
  datatype = 0,
  cxUm = 0,
  cyUm = 0,
  widthUm,
  heightUm = widthUm,
  areaUm2 = 1000,
}: {
  layer: number;
  datatype?: number;
  cxUm?: number;
  cyUm?: number;
  widthUm: number;
  heightUm?: number;
  areaUm2?: number;
}): LayoutLayer {
  return {
    layer,
    datatype,
    area_um2: areaUm2,
    bbox: {
      xmin: cxUm - widthUm / 2,
      xmax: cxUm + widthUm / 2,
      ymin: cyUm - heightUm / 2,
      ymax: cyUm + heightUm / 2,
    },
  };
}

/** A marker layer drawn outside the pattern square: one layer whose box reaches past it on every side. */
function correctMarkers(): LayoutLayer {
  return layerAt({ layer: 99, widthUm: 21_000, heightUm: 15_000, areaUm2: 400 });
}

/** A pattern that fills the stated square exactly and is centred on the origin. */
function correctPattern(): LayoutLayer {
  return layerAt({ layer: 1, widthUm: 15_000, areaUm2: 1_000_000 });
}

function ruleOf(checks: readonly FitCheck[], rule: FitRuleName): FitCheck {
  const found = checks.find((check) => check.rule === rule);
  if (!found) throw new Error(`no verdict for ${rule}, which means checkLayoutFit stopped naming it`);
  return found;
}

function failed(checks: readonly FitCheck[]): FitRuleName[] {
  return checks.filter((check) => !check.satisfied).map((check) => check.rule);
}

describe("the rule list itself", () => {
  it("names every rule in both languages", () => {
    // Exhaustive over the union by construction: the record's type is
    // Record<FitRuleName, DictKey>, so this walks exactly the rules that exist.
    for (const [rule, key] of Object.entries(FIT_RULE_KEYS)) {
      expect(key, `${rule} has no dictionary key`).toMatch(/^betaBookFit/);
    }
    expect(Object.keys(FIT_RULE_KEYS)).toHaveLength(3);
  });

  it("returns a verdict for every rule whether it passed or failed", () => {
    const allWrong = checkLayoutFit([layerAt({ layer: 1, cxUm: 9000, widthUm: 30_000 })], SET, "aligned");
    expect(allWrong.map((check) => check.rule)).toEqual([
      "marker_layer",
      "pattern_extent",
      "pattern_centre",
    ]);
    expect(failed(allWrong)).toHaveLength(3);
  });

  /**
   * Marks are made and placed differently by different people, so where they
   * sit is not a rule of the slot's. An aligned exposure is still asked for
   * something on the marker layer, as a warning, and a plain one is not.
   */
  it("judges the marker layer only for an aligned exposure", () => {
    const plain = checkLayoutFit([layerAt({ layer: 1, cxUm: 9000, widthUm: 30_000 })], SET, "plain");
    expect(plain.map((check) => check.rule)).toEqual(["pattern_extent", "pattern_centre"]);
  });
});

describe("a layout that satisfies the set", () => {
  it("passes every rule", () => {
    const checks = checkLayoutFit([correctPattern(), correctMarkers()], SET, "aligned");
    expect(failed(checks)).toEqual([]);
  });

  it("reads the pattern square and the pattern's own width as the same number", () => {
    const extent = ruleOf(checkLayoutFit([correctPattern(), correctMarkers()], SET, "aligned"), "pattern_extent");
    expect(extent.required).toBe(15);
    expect(extent.measured).toBe(15);
    expect(extent.unit).toBe("mm");
  });
});

describe("the align markers", () => {
  it("refuses a layout with no marker layer, and says one was wanted", () => {
    const checks = checkLayoutFit([correctPattern()], SET, "aligned");
    expect(ruleOf(checks, "marker_layer")).toMatchObject({
      required: 1,
      measured: 0,
      satisfied: false,
      unit: "count",
    });
  });

  it("asks a plain exposure nothing about the marker layer", () => {
    expect(failed(checkLayoutFit([correctPattern()], SET, "plain"))).toEqual([]);
  });

  it("does not count a marker layer the file declares and draws nothing on", () => {
    const empty = { ...correctMarkers(), area_um2: 0 };
    expect(markerLayers([correctPattern(), empty], SET)).toEqual([]);
    expect(ruleOf(checkLayoutFit([correctPattern(), empty], SET, "aligned"), "marker_layer").measured).toBe(0);
  });

});

describe("the pattern's extent and centre", () => {
  it("refuses a pattern wider than the square and reports how wide it is", () => {
    const wide = layerAt({ layer: 1, widthUm: 16_400, areaUm2: 1_000_000 });
    const extent = ruleOf(checkLayoutFit([wide, correctMarkers()], SET, "aligned"), "pattern_extent");
    expect(extent).toMatchObject({ required: 15, measured: 16.4, satisfied: false });
  });

  it("fails on the wider edge, because a square has one bound", () => {
    const tall = layerAt({ layer: 1, widthUm: 3_000, heightUm: 18_000, areaUm2: 1_000_000 });
    expect(ruleOf(checkLayoutFit([tall, correctMarkers()], SET, "aligned"), "pattern_extent").measured).toBe(18);
  });

  it("refuses a pattern off the origin and reports how far off it is", () => {
    const shifted = layerAt({ layer: 1, cxUm: 2_000, widthUm: 10_000, areaUm2: 1_000_000 });
    const centre = ruleOf(checkLayoutFit([shifted, correctMarkers()], SET, "aligned"), "pattern_centre");
    expect(centre).toMatchObject({ required: 0, measured: 2, satisfied: false });
  });

  it("admits the asymmetry a tolerance exists for and refuses the offset past it", () => {
    const withinUm = CENTRE_TOLERANCE_MM * 1000 * 2;
    const within = layerAt({ layer: 1, cxUm: withinUm / 2, widthUm: 10_000, areaUm2: 1_000_000 });
    const past = layerAt({ layer: 1, cxUm: withinUm / 2 + 20, widthUm: 10_000, areaUm2: 1_000_000 });
    expect(ruleOf(checkLayoutFit([within, correctMarkers()], SET, "aligned"), "pattern_centre").satisfied).toBe(true);
    expect(ruleOf(checkLayoutFit([past, correctMarkers()], SET, "aligned"), "pattern_centre").satisfied).toBe(false);
  });

  it("takes the union of every pattern layer, so one stray layer fails the extent", () => {
    const stray = layerAt({ layer: 2, cxUm: 9_000, widthUm: 1_000, areaUm2: 10 });
    const checks = checkLayoutFit([correctPattern(), stray, correctMarkers()], SET, "aligned");
    expect(ruleOf(checks, "pattern_extent").measured).toBe(17);
    expect(failed(checks)).toContain("pattern_extent");
  });

  it("holds the marker layer out of the pattern's extent, or every correct file would fail it", () => {
    const checks = checkLayoutFit([correctPattern(), correctMarkers()], SET, "aligned");
    expect(ruleOf(checks, "pattern_extent").measured).toBe(15);
    expect(patternLayers([correctPattern(), correctMarkers()], SET)).toHaveLength(1);
  });
});

describe("a layout with nothing drawn on it", () => {
  it("has no extent and no centre rather than a perfectly centred point", () => {
    expect(unionBBox([])).toBeNull();
  });

  /**
   * The dimensional rules pass vacuously and the marker rules do not, which is
   * the honest reading: a file with nothing in it breaks no bound and still has
   * no markers, so it is refused for the reason it is actually wrong.
   */
  it("is refused for its markers and not for its dimensions", () => {
    expect(failed(checkLayoutFit([], SET, "aligned"))).toEqual(["marker_layer"]);
    expect(failed(checkLayoutFit([], SET, "plain"))).toEqual([]);
  });
});

/**
 * One exposure written at one dose, which is what every test in the next two
 * blocks is about: a single group, whose layers are the designer's own choice
 * and whose absent list is every layer the slot allows.
 *
 * A step may name several doses, and the block after those two is where that
 * arithmetic is checked. These two are the reservation's other properties, each
 * of which has to hold whether there is one dose or eight: the marker layer out
 * of the area, the top of the dose band reserved, the rounding, the slot's own
 * current, and a choice that may only narrow what the set allows.
 */
function reserveOneDose({
  layers,
  set,
  chosen,
  doseUcCm2,
  beamCurrentNa,
}: {
  readonly layers: readonly LayoutLayer[];
  readonly set: SlotRequirementSet | null;
  readonly chosen?: readonly GdsLayerId[];
  readonly doseUcCm2: number;
  readonly beamCurrentNa: number;
}) {
  return reserveExposure({
    layers,
    set,
    exposures: [{ doseUcCm2, layers: chosen ?? null }],
    beamCurrentNa,
  });
}

describe("the exposure reservation", () => {
  const DOSE = 300;
  const CURRENT = 5;

  it("sums the measured per-layer area and counts the layers it summed", () => {
    const reservation = reserveOneDose({
      layers: [
        layerAt({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
        layerAt({ layer: 2, widthUm: 15_000, areaUm2: 400_000 }),
        correctMarkers(),
      ],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(reservation.patternAreaUm2).toBe(1_000_000);
    expect(reservation.patternLayerCount).toBe(2);
  });

  it("leaves the marker layer out of the area and the layer count", () => {
    const withMarkers = reserveOneDose({
      layers: [correctPattern(), correctMarkers()],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    const without = reserveOneDose({
      layers: [correctPattern()],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(withMarkers).toEqual(without);
  });

  it("reserves the top of the dose band rather than the midpoint", () => {
    const reservation = reserveOneDose({
      layers: [correctPattern()],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(reservation.maxSeconds).toBeGreaterThan(reservation.calculatedSeconds);
    expect(reservation.reservedMinutes).toBe(Math.ceil(reservation.maxSeconds / 60));
  });

  it("rounds up, so a slot is never oversubscribed by the rounding", () => {
    const reservation = reserveOneDose({
      layers: [layerAt({ layer: 1, widthUm: 1_000, areaUm2: 1 })],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    // Area of one square micrometre contributes under a millisecond of write
    // time, so this is the fixed calibration and one Job's setup alone,
    // two and a half minutes, rounded up to three.
    expect(reservation.reservedMinutes).toBe(3);
    expect(reservation.maxSeconds).toBeCloseTo(150, 2);
  });

  /**
   * THE REGRESSION THIS WHOLE UNIT TURNS ON. A measured waveguide layout draws
   * a thin fraction of its own square, so its exposure is minutes. A figure
   * derived from a typed percentage of the square is the full square times that
   * percentage, which is a different order of magnitude.
   *
   * Both figures below are built here from the set's own 15 mm square, so this
   * test states the gap in arithmetic rather than quoting anybody's upload. The
   * ratio of minutes is smaller than the ratio of areas, because the fixed
   * calibration overhead is added to both and compresses it.
   */
  it("prices a measured area in minutes where a typed fraction of the square would price it in hours", () => {
    const squareUm2 = (SET.patternSquareMm * 1000) ** 2;
    const measured = reserveOneDose({
      layers: [layerAt({ layer: 1, widthUm: 15_000, areaUm2: squareUm2 / 200 })],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    const fromTypedFraction = reserveOneDose({
      layers: [layerAt({ layer: 1, widthUm: 15_000, areaUm2: squareUm2 * 0.1 })],
      set: SET,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });

    expect(measured.reservedMinutes).toBeLessThan(30);
    expect(fromTypedFraction.reservedMinutes).toBeGreaterThan(60 * 4);
    expect(fromTypedFraction.reservedMinutes / measured.reservedMinutes).toBeGreaterThan(15);
  });

  it("scales with the slot's current, which is the number the opener fixed", () => {
    const layers = [correctPattern()];
    const slow = reserveOneDose({ layers, set: SET, doseUcCm2: DOSE, beamCurrentNa: 1 });
    const fast = reserveOneDose({ layers, set: SET, doseUcCm2: DOSE, beamCurrentNa: 10 });
    expect(slow.reservedMinutes).toBeGreaterThan(fast.reservedMinutes);
  });

  it("counts every layer with area when the slot names no marker layer", () => {
    const reservation = reserveOneDose({
      layers: [correctPattern(), correctMarkers()],
      set: null,
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(reservation.patternLayerCount).toBe(2);
  });
});

/**
 * The designer's own choice of layers, which is the half of the exposure the
 * slot does not decide. Every figure here is built in micrometres as above, so
 * the arithmetic is checkable by hand.
 */
describe("the layers a designer chose to expose", () => {
  const DOSE = 300;
  const CURRENT = 5;
  const FIELD_BLOCKS = layerAt({ layer: 100, widthUm: 15_000, areaUm2: 225_000_000 });

  function twoPatterns(): readonly LayoutLayer[] {
    return [
      layerAt({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      layerAt({ layer: 2, widthUm: 15_000, areaUm2: 400_000 }),
      correctMarkers(),
    ];
  }

  it("prices only the chosen layer, and a null choice prices every allowed one", () => {
    const every = reserveOneDose({ layers: twoPatterns(), set: SET, doseUcCm2: DOSE, beamCurrentNa: CURRENT });
    const one = reserveOneDose({
      layers: twoPatterns(),
      set: SET,
      chosen: [{ layer: 1, datatype: 0 }],
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(every.patternAreaUm2).toBe(1_000_000);
    expect(every.patternLayerCount).toBe(2);
    expect(one.patternAreaUm2).toBe(600_000);
    expect(one.patternLayerCount).toBe(1);
    expect(one.reservedMinutes).toBeLessThanOrEqual(every.reservedMinutes);
  });

  /**
   * ONE DOSE, AND IT IS THE STEP'S. 1개 dose에 여러 개 레이어를 지정하는 식으로
   * 가야 함, so the only thing that can raise the write time is the dose box.
   * Ticking three layers at one dose is the same arithmetic as one layer whose
   * area is their sum, and one dose is one Job, so the overhead does not move
   * with the layers.
   */
  it("charges the summed area of every chosen layer at the step's one dose", () => {
    const both = reserveOneDose({
      layers: twoPatterns(),
      set: SET,
      chosen: [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ],
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    // 1000000 um^2 at 300 uC/cm^2 is 1000000e-8 * 300 = 3 uC, over 5 nA =
    // 0.005 uA, which is 600 s of write time. One Job of overhead is
    // 120 + 30 = 150 s.
    expect(both.patternAreaUm2).toBe(1_000_000);
    expect(both.calculatedSeconds).toBeCloseTo(600 + 150, 6);
  });

  it("raises the minutes with the step's dose and with nothing a designer ticks", () => {
    const chosen = [
      { layer: 1, datatype: 0 },
      { layer: 2, datatype: 0 },
    ];
    const cool = reserveOneDose({ layers: twoPatterns(), set: SET, chosen, doseUcCm2: 300, beamCurrentNa: CURRENT });
    const hot = reserveOneDose({ layers: twoPatterns(), set: SET, chosen, doseUcCm2: 600, beamCurrentNa: CURRENT });
    // Same layers and the same overhead, so twice the dose is twice the write
    // time and nothing else: 600 s becomes 1200 s.
    expect(hot.patternAreaUm2).toBe(cool.patternAreaUm2);
    expect(hot.patternLayerCount).toBe(cool.patternLayerCount);
    expect(hot.calculatedSeconds - cool.calculatedSeconds).toBeCloseTo(600, 6);
    // Narrowing the choice can only hold the price down, which is the other
    // half of the same statement.
    const one = reserveOneDose({
      layers: twoPatterns(),
      set: SET,
      chosen: [{ layer: 1, datatype: 0 }],
      doseUcCm2: 300,
      beamCurrentNa: CURRENT,
    });
    expect(one.reservedMinutes).toBeLessThanOrEqual(cool.reservedMinutes);
  });

  it("prices a choice of every allowed layer the same as stating none", () => {
    const silent = reserveOneDose({ layers: twoPatterns(), set: SET, doseUcCm2: DOSE, beamCurrentNa: CURRENT });
    const spelt = reserveOneDose({
      layers: twoPatterns(),
      set: SET,
      chosen: [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ],
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(spelt).toEqual(silent);
  });

  /**
   * THE RULE THIS FEATURE TURNS ON, AND THE OWNER HAS SINCE SPLIT IT. A designer
   * naming the field blocks still gets nothing: counted, they are 225 mm2 and no
   * window would take the booking. The align markers are now theirs to ask for
   * and the block at the foot of this file holds both halves.
   */
  it("cannot expose the field blocks, which the slot's requirement set reserves", () => {
    const layers = [...twoPatterns(), FIELD_BLOCKS];
    const greedy = reserveOneDose({
      layers,
      set: SET,
      chosen: [
        { layer: 1, datatype: 0 },
        { layer: 100, datatype: 0 },
      ],
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(greedy.patternAreaUm2).toBe(600_000);
    expect(greedy.patternLayerCount).toBe(1);
  });

  it("bounds nothing when the choice meets the pattern layers nowhere", () => {
    expect(
      boundedLayers([...twoPatterns(), FIELD_BLOCKS], SET, [{ layer: 100, datatype: 0 }]),
    ).toEqual([]);
    // A layer number the file does not draw, which is what a layout swapped
    // under a stored choice leaves behind.
    expect(boundedLayers(twoPatterns(), SET, [{ layer: 7, datatype: 0 }])).toEqual([]);
  });

  it("tells a datatype apart from a layer, so 1/0 and 1/1 are two choices", () => {
    const layers = [
      layerAt({ layer: 1, datatype: 0, widthUm: 15_000, areaUm2: 600_000 }),
      layerAt({ layer: 1, datatype: 1, widthUm: 15_000, areaUm2: 400_000 }),
    ];
    const narrowed = reserveOneDose({
      layers,
      set: SET,
      chosen: [{ layer: 1, datatype: 1 }],
      doseUcCm2: DOSE,
      beamCurrentNa: CURRENT,
    });
    expect(narrowed.patternAreaUm2).toBe(400_000);
    expect(narrowed.patternLayerCount).toBe(1);
  });

  /**
   * The behaviour change worth knowing about: a layout with one good layer and
   * one that overruns the pattern square used to be refused outright, and a
   * designer who exposes only the good one now books.
   */
  it("judges the extent and the centre over the chosen layers only", () => {
    const layers = [correctPattern(), layerAt({ layer: 2, cxUm: 4_000, widthUm: 30_000 }), correctMarkers()];
    expect(failed(checkLayoutFit(layers, SET, "aligned"))).toEqual(["pattern_extent", "pattern_centre"]);
    expect(failed(checkLayoutFit(layers, SET, "aligned", [{ layer: 1, datatype: 0 }]))).toEqual([]);
    expect(failed(checkLayoutFit(layers, SET, "aligned", [{ layer: 2, datatype: 0 }]))).toEqual([
      "pattern_extent",
      "pattern_centre",
    ]);
  });

  it("leaves the marker rules alone, because markers are nobody's choice", () => {
    const noMarkers = [correctPattern()];
    expect(failed(checkLayoutFit(noMarkers, SET, "aligned", [{ layer: 1, datatype: 0 }]))).toEqual([
      "marker_layer",
    ]);
  });
});

/**
 * The doses one exposure writes, which is what an e-beam step says and what the
 * minutes are a sum over. 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고
 * 각 도즈마다 레이어 지정해주는 식으로.
 *
 * Every figure is built in micrometres as above and every expected time is
 * computed here from the requirement rather than from a run, so each one is
 * checkable by hand. The two layers are 600000 and 400000 um^2 and the current
 * is 5 nA, which is 0.005 uA, so a charge of Q uC takes Q / 0.005 seconds.
 */
describe("the doses one exposure writes", () => {
  const CURRENT = 5;

  function twoPatterns(): readonly LayoutLayer[] {
    return [
      layerAt({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      layerAt({ layer: 2, widthUm: 15_000, areaUm2: 400_000 }),
      correctMarkers(),
    ];
  }

  const FINE = { doseUcCm2: 6_000, layers: [{ layer: 1, datatype: 0 }] };
  const COARSE = { doseUcCm2: 300, layers: [{ layer: 2, datatype: 0 }] };

  /**
   * THE WHOLE POINT OF THE SHAPE. One dose for everything cannot reach this
   * number from either end: the hot dose over both layers is 12150 s and the
   * cool dose over both is 750 s, and the two groups are 7620 s.
   */
  it("sums each dose over its own layers rather than folding them into one dose", () => {
    const grouped = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [FINE, COARSE],
      beamCurrentNa: CURRENT,
    });
    // 600000 * 6000 + 400000 * 300 = 3.72e9 um^2 uC/cm^2, which is 37.2 uC,
    // which is 7440 s at 0.005 uA. Two Jobs of overhead is 120 + 30 * 2.
    expect(grouped.calculatedSeconds).toBeCloseTo(7_440 + 180, 6);
    expect(grouped.patternAreaUm2).toBe(1_000_000);
    expect(grouped.patternLayerCount).toBe(2);
    // The max is the write time banded by +20 per cent with the overhead left
    // alone, and the reservation is the ceiling of it in minutes.
    expect(grouped.maxSeconds).toBeCloseTo(7_440 * 1.2 + 180, 6);
    expect(grouped.reservedMinutes).toBe(152);

    const allHot = reserveOneDose({ layers: twoPatterns(), set: SET, doseUcCm2: 6_000, beamCurrentNa: CURRENT });
    const allCool = reserveOneDose({ layers: twoPatterns(), set: SET, doseUcCm2: 300, beamCurrentNa: CURRENT });
    expect(allHot.calculatedSeconds).toBeCloseTo(12_000 + 150, 6);
    expect(allCool.calculatedSeconds).toBeCloseTo(600 + 150, 6);
  });

  /**
   * A DOSE'S LAYERS ARE ITS OWN AND NO OTHER DOSE MOVES THEM. A dose that names
   * none writes every pattern layer, layer 1 included, though the dose beside it
   * names layer 1 too. Both orders are written out, because resolving each group
   * against the ones before it would pass one of them.
   */
  it("gives a group that states no layers every pattern layer, whatever the others name", () => {
    const resolved = (exposures: readonly { doseUcCm2: number; layers: readonly GdsLayerId[] | null }[]) =>
      exposedGroups(twoPatterns(), SET, exposures).map((group) => ({
        doseUcCm2: group.doseUcCm2,
        layers: group.layers.map((layer) => layer.layer),
      }));
    const EVERY = { doseUcCm2: 300, layers: null };
    expect(resolved([FINE, EVERY])).toEqual([
      { doseUcCm2: 6_000, layers: [1] },
      { doseUcCm2: 300, layers: [1, 2] },
    ]);
    expect(resolved([EVERY, FINE])).toEqual([
      { doseUcCm2: 300, layers: [1, 2] },
      { doseUcCm2: 6_000, layers: [1] },
    ]);
  });

  it("gives one group that states no layers every layer the slot allows", () => {
    const alone = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [{ doseUcCm2: 300, layers: null }],
      beamCurrentNa: CURRENT,
    });
    expect(alone.patternAreaUm2).toBe(1_000_000);
    expect(alone.patternLayerCount).toBe(2);
    expect(alone.calculatedSeconds).toBeCloseTo(600 + 150, 6);
  });

  /**
   * THE BEAM WRITES THE LAYER ONCE PER DOSE, SO THE TIME IS THE SUM. Layer 1 is
   * 600000 um^2: at 300 that is 1.8 uC and 360 s, at 6000 it is 36 uC and 7200 s,
   * and each dose is a Job of its own.
   */
  it("charges a layer several doses name once per dose", () => {
    const layers = [{ layer: 1, datatype: 0 }];
    const twice = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [
        { doseUcCm2: 300, layers },
        { doseUcCm2: 6_000, layers },
      ],
      beamCurrentNa: CURRENT,
    });
    expect(twice.calculatedSeconds).toBeCloseTo(360 + 7_200 + 180, 6);
    expect(twice.patternAreaUm2).toBe(1_200_000);
    expect(twice.patternLayerCount).toBe(2);
    expect(twice.dosesUcCm2).toEqual([300, 6_000]);
  });

  /** The state a dose test on a one-layer layout is typed in, with no layer list opened: every dose writes everything. */
  it("charges every dose that states no layers for the whole pattern", () => {
    const two = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [
        { doseUcCm2: 300, layers: null },
        { doseUcCm2: 6_000, layers: null },
      ],
      beamCurrentNa: CURRENT,
    });
    expect(two.calculatedSeconds).toBeCloseTo(600 + 12_000 + 120 + 30 * 2, 6);
    expect(two.dosesUcCm2).toEqual([300, 6_000]);
  });

  /** `Job 1개당 dose 1개 원칙`: two groups at one dose are one Job, and a dose that writes nothing is none. */
  it("sets up once for a dose two groups share", () => {
    const shared = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [
        { doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] },
        { doseUcCm2: 300, layers: [{ layer: 2, datatype: 0 }] },
      ],
      beamCurrentNa: CURRENT,
    });
    expect(shared.calculatedSeconds).toBeCloseTo(600 + 150, 6);
  });

  it("charges no setup for a dose that writes nothing", () => {
    const stale = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [
        { doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] },
        // A layer number the file does not draw, which is what a layout swapped
        // under a stored choice leaves behind. It writes nothing, so it costs
        // neither write time nor its 30 s of setup.
        { doseUcCm2: 6_000, layers: [{ layer: 7, datatype: 0 }] },
      ],
      beamCurrentNa: CURRENT,
    });
    expect(stale.patternLayerCount).toBe(1);
    expect(stale.calculatedSeconds).toBeCloseTo(360 + 150, 6);
  });

  it("cannot buy a group the layers the requirement set excludes", () => {
    const greedy = reserveExposure({
      layers: [...twoPatterns(), layerAt({ layer: 100, widthUm: 15_000, areaUm2: 225_000_000 })],
      set: SET,
      exposures: [
        { doseUcCm2: 300, layers: [{ layer: 1, datatype: 0 }] },
        { doseUcCm2: 6_000, layers: [{ layer: 100, datatype: 0 }] },
      ],
      beamCurrentNa: CURRENT,
    });
    expect(greedy.patternAreaUm2).toBe(600_000);
    expect(greedy.patternLayerCount).toBe(1);
  });

  it("reports every layer written across the groups, and none for an exposure that writes nothing", () => {
    expect(
      exposedGroupLayers(twoPatterns(), SET, [FINE, COARSE]).map((layer) => layer.layer),
    ).toEqual([1, 2]);
    expect(
      exposedGroupLayers(twoPatterns(), SET, [{ doseUcCm2: 300, layers: [{ layer: 7, datatype: 0 }] }]),
    ).toEqual([]);
  });

  /**
   * D130. THE RESERVATION HAS TO BE ABLE TO EXPLAIN ITS OWN MINUTES, and the
   * area and the layer count alone cannot: these two reservations agree on
   * both figures and are 12150 s and 750 s, which is what the row
   * measured on two real chips reading `7.400 mm²` and `2`.
   */
  it("reports the doses it priced the minutes at, which the area and the layer count cannot tell apart", () => {
    const hot = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [{ doseUcCm2: 6_000, layers: null }],
      beamCurrentNa: CURRENT,
    });
    const cool = reserveExposure({
      layers: twoPatterns(),
      set: SET,
      exposures: [{ doseUcCm2: 300, layers: null }],
      beamCurrentNa: CURRENT,
    });
    expect(hot.patternAreaUm2).toBe(cool.patternAreaUm2);
    expect(hot.patternLayerCount).toBe(cool.patternLayerCount);
    expect(hot.reservedMinutes).not.toBe(cool.reservedMinutes);
    expect(hot.dosesUcCm2).toEqual([6_000]);
    expect(cool.dosesUcCm2).toEqual([300]);
  });

  it("reports one dose per group, in the order the step names them", () => {
    expect(
      reserveExposure({
        layers: twoPatterns(),
        set: SET,
        exposures: [FINE, COARSE],
        beamCurrentNa: CURRENT,
      }).dosesUcCm2,
    ).toEqual([6_000, 300]);
    expect(
      reserveExposure({
        layers: twoPatterns(),
        set: SET,
        exposures: [COARSE, FINE],
        beamCurrentNa: CURRENT,
      }).dosesUcCm2,
    ).toEqual([300, 6_000]);
  });

  /**
   * A dose that priced nothing is not a dose the minutes came from, so naming
   * it would hand a reader a figure they cannot reconcile with the estimate.
   * The second group here names a layer the file does not draw.
   */
  it("leaves out a dose whose group resolved to no layer", () => {
    expect(
      reserveExposure({
        layers: twoPatterns(),
        set: SET,
        exposures: [
          { doseUcCm2: 300, layers: null },
          { doseUcCm2: 6_000, layers: [{ layer: 7, datatype: 0 }] },
        ],
        beamCurrentNa: CURRENT,
      }).dosesUcCm2,
    ).toEqual([300]);
  });
});

/**
 * THE TWO ROLES THE LAB'S TEMPLATE DRAWS, PINNED, because they were one category
 * and the owner split them.
 *
 * `필드 블록인 100/0 레이어는 아예 선택을 할 수 없도록 하는거지 ... 그리고 99/0
 * 레이어는 마커 레이어인데, 노광 시간에 포함이 될 수도 안 될 수도 있으니까, 고를 수
 * 있게 하고 ... 노광 시간 계산식에도 넣어서 포함 여부도 정할 수 있도록하는거지.`
 *
 * Three of these four cases are the owner's decision stated as arithmetic, and
 * the fourth is the one a later change would undo by accident. Each is a figure
 * a designer reads off a screen -- the minutes' own area and layer count, and
 * which fit rules fail -- so none of them survives an edit that keeps the
 * internals and breaks the answer.
 */
describe("the two roles the lab's template draws", () => {
  const DOSE = 300;
  const CURRENT = 5;
  const MARKERS_AREA_UM2 = 400;
  const FIELD_BLOCKS = layerAt({ layer: 100, widthUm: 15_000, areaUm2: 225_000_000 });

  /** One pattern layer, the markers as a correct file draws them, and the template's field blocks. */
  function merged(): readonly LayoutLayer[] {
    return [
      layerAt({ layer: 1, widthUm: 15_000, areaUm2: 600_000 }),
      correctMarkers(),
      FIELD_BLOCKS,
    ];
  }

  function priced(chosen?: readonly GdsLayerId[]) {
    return reserveExposure({
      layers: merged(),
      set: SET,
      exposures: [{ doseUcCm2: DOSE, layers: chosen ?? null }],
      beamCurrentNa: CURRENT,
    });
  }

  it("never counts the field blocks in the time, ticked or not", () => {
    // 225 mm2 against the pattern layer's 0.6, so a minute of difference is not
    // the failure mode: this is the whole estimate or a thirty-second one.
    expect(priced([{ layer: 1, datatype: 0 }, { layer: 100, datatype: 0 }])).toEqual(
      priced([{ layer: 1, datatype: 0 }]),
    );
    expect(priced().patternAreaUm2).toBe(600_000);
  });

  it("counts the align markers in the time once a dose names them", () => {
    const withMarkers = priced([{ layer: 1, datatype: 0 }, { layer: 99, datatype: 0 }]);
    expect(withMarkers.patternAreaUm2).toBe(600_000 + MARKERS_AREA_UM2);
    expect(withMarkers.patternLayerCount).toBe(2);
    expect(withMarkers.calculatedSeconds).toBeGreaterThan(
      priced([{ layer: 1, datatype: 0 }]).calculatedSeconds,
    );
  });

  /**
   * The case a later change undoes by accident. Every e-beam step stored before
   * the markers became choosable names no layers at all, so an empty list read
   * from the wider list would start pricing the markers of all of them with
   * nobody having ticked a box.
   */
  it("leaves the align markers out of what a dose with no list writes", () => {
    expect(priced().patternLayerCount).toBe(1);
    expect(priced().patternAreaUm2).toBe(600_000);
  });

  /**
   * THE TRAP, now that a marker can be chosen. Marks drawn outside the pattern
   * square sit there on purpose, so a ticked marker reaching `pattern_extent`
   * would refuse such a file, and `correctMarkers` spans 21 mm, which is what
   * that refusal would read.
   */
  it("keeps a ticked marker out of the pattern extent and centre", () => {
    const ticked = checkLayoutFit(merged(), SET, "aligned", [
      { layer: 1, datatype: 0 },
      { layer: 99, datatype: 0 },
    ]);
    expect(failed(ticked)).toEqual([]);
    expect(ruleOf(ticked, "pattern_extent").measured).toBe(15);
  });

  /**
   * The two lists the branches of `exposedGroups` read, asserted where their
   * difference is the whole point: a dose may be given a marker and may never be
   * given a field block.
   */
  it("offers a named dose the markers and never the field blocks", () => {
    expect(writableLayers(merged(), SET).map((layer) => layer.layer)).toEqual([1, 99]);
    expect(patternLayers(merged(), SET).map((layer) => layer.layer)).toEqual([1]);
  });
});

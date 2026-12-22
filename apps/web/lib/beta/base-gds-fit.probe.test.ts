import { describe, expect, it } from "vitest";
import { checkLayoutFit, reserveExposure } from "./slot-fit";
import { requirementSet } from "./slot-requirements";

/**
 * What the lab's own base.gds does against the lab's own slot requirements.
 *
 * The layers below are not invented. They are the shape the running analyzer
 * stores, and they agree to the micron with klayout run over the file: four
 * 3.000 by 3.000 mm marker clusters centred at (+-9.000, +-6.000) on layer 99,
 * and 225 solid 1 mm boxes on layer 100 merging into one 15 by 15 mm square.
 *
 * This was a probe recording three collisions between the rules the owner
 * published and the checks this surface already ran. He settled all three: the
 * field blocks are meant to be solid and to state each field's boundary
 * exactly, the allotted area is +-7500 rather than +-8000, and the marks were
 * then judged against base.gds's centres. The last one is gone: marks are made
 * and placed differently by different people, so no rule asks where they sit.
 * It is a gate now, and what it holds is that a layout merged with the template
 * is one this surface accepts.
 */
const MARKERS = {
  layer: 99,
  datatype: 0,
  area_um2: 593_100,
  bbox: { xmin: -10_500, ymin: -7_500, xmax: 10_500, ymax: 7_500 },
};

const FIELD_BLOCKS = {
  layer: 100,
  datatype: 0,
  area_um2: 225_000_000,
  bbox: { xmin: -7_500, ymin: -7_500, xmax: 7_500, ymax: 7_500 },
};

/** A designer's own pattern, inside the allotted square, on a layer of its own. */
const DESIGN = {
  layer: 1,
  datatype: 0,
  area_um2: 1_480_000,
  bbox: { xmin: -7_500, ymin: -7_500, xmax: 7_500, ymax: 7_500 },
};

const MERGED = [MARKERS, FIELD_BLOCKS, DESIGN];

describe("a layout merged with base.gds, which the published rules recommend", () => {
  const checks = checkLayoutFit(MERGED, requirementSet("kanc_ebeam_v1"), "aligned");
  const by = (rule: string) => checks.find((check) => check.rule === rule)!;

  it("satisfies every rule the slot asks for", () => {
    expect(checks.filter((check) => !check.satisfied)).toEqual([]);
  });

  it("carries its marks on the layer an aligned exposure is asked about", () => {
    expect(by("marker_layer")).toMatchObject({ required: 1, measured: 1, satisfied: true });
  });

  it("measures the pattern against the allotted square", () => {
    expect(by("pattern_extent")).toMatchObject({ required: 15, measured: 15, satisfied: true });
  });
});

/**
 * The second half of the same settlement, and the one no fit check would have
 * caught. The field blocks are 225 mm2 of solid fill. Counted as pattern they
 * price an exposure against 152 times the 1.48 mm2 the bookings recipe records
 * as 21 minutes, on every commissioned layout, because the rules tell designers
 * to merge with the template.
 */
describe("the exposure estimate", () => {
  const estimate = (layers: readonly (typeof MARKERS)[]) =>
    reserveExposure({
      layers,
      set: requirementSet("kanc_ebeam_v1"),
      exposures: [{ doseUcCm2: 300, layers: null }],
      beamCurrentNa: 20,
    });

  it("prices the designer's own pattern and not the template's field blocks", () => {
    const merged = estimate(MERGED);
    expect(merged.patternAreaUm2).toBe(DESIGN.area_um2);
    expect(merged.patternLayerCount).toBe(1);
    expect(merged.reservedMinutes).toBe(estimate([MARKERS, DESIGN]).reservedMinutes);
  });
});

import { describe, expect, it } from "vitest";
import { EBEAM_MODES, ebeamModeSchema } from "./commissions";
import {
  ALIGNMENT_KEYS,
  EXPOSURE_KINDS,
  EXPOSURE_KIND_RULES,
  MIN_ALIGN_MARKS,
  alignMarksOf,
  alignMarksSchema,
  alignmentOf,
  exposureKindOf,
  exposureKindOfStored,
  exposureKindSchema,
} from "./exposure-alignment";

/**
 * Whether one e-beam step is an aligned exposure, read off the step itself.
 *
 * The designer answers per step and types the mark centres by hand, because
 * marks are made and placed differently by different people. Every reader of
 * the seat rule asks this module, so these scenes are the answers a booking, a
 * slot card and the step's own form all have to agree on.
 */

describe("a step that says nothing about alignment", () => {
  it("is a plain exposure", () => {
    expect(alignmentOf({})).toEqual({ kind: "plain" });
    expect(exposureKindOf("ebeam_litho", {})).toBe("plain");
  });

  it("reads an answer no version wrote as plain rather than throwing", () => {
    expect(alignmentOf({ [ALIGNMENT_KEYS.kind]: "diagonal" })).toEqual({ kind: "plain" });
  });
});

describe("an aligned step", () => {
  it("carries the marks it was given, any two of the four", () => {
    const params = {
      [ALIGNMENT_KEYS.kind]: "aligned",
      [ALIGNMENT_KEYS.marks]: { Q: { xUm: 4000, yUm: 2500 }, S: { xUm: -4000, yUm: -2500 } },
    };
    expect(alignmentOf(params)).toEqual({
      kind: "aligned",
      marks: { Q: { xUm: 4000, yUm: 2500 }, S: { xUm: -4000, yUm: -2500 } },
    });
    expect(exposureKindOf("ebeam_litho", params)).toBe("aligned");
  });

  it("is still aligned with fewer marks than it needs, which is a debt and not a different kind", () => {
    const params = { [ALIGNMENT_KEYS.kind]: "aligned", [ALIGNMENT_KEYS.marks]: { P: { xUm: 1, yUm: 2 } } };
    expect(exposureKindOf("ebeam_litho", params)).toBe("aligned");
  });
});

describe("a plain step holding marks somebody stored by hand", () => {
  it("is plain and the marks are not part of its answer", () => {
    const params = {
      [ALIGNMENT_KEYS.kind]: "plain",
      [ALIGNMENT_KEYS.marks]: { P: { xUm: 1, yUm: 2 }, Q: { xUm: 3, yUm: 4 } },
    };
    expect(alignmentOf(params)).toEqual({ kind: "plain" });
  });
});

describe("the marks a bag holds", () => {
  it("counts a mark only once both of its centres are typed", () => {
    const marks = alignMarksOf({ P: { xUm: 1 }, Q: { xUm: 3, yUm: 4 }, R: {}, S: { xUm: 5, yUm: Number.NaN } });
    expect(marks).toEqual({ Q: { xUm: 3, yUm: 4 } });
  });

  it("reads nothing out of something that is not a bag of marks", () => {
    expect(alignMarksOf(undefined)).toEqual({});
    expect(alignMarksOf([1, 2])).toEqual({});
    expect(alignMarksOf({ T: { xUm: 1, yUm: 1 } })).toEqual({});
  });

  it("needs two of them", () => {
    expect(MIN_ALIGN_MARKS).toBe(2);
  });
});

describe("the marks as a save sends them", () => {
  it("takes any two of the four, with no symmetry asked", () => {
    expect(alignMarksSchema.safeParse({ P: { xUm: -1, yUm: 7 }, R: { xUm: 300, yUm: -2 } }).success).toBe(true);
  });

  it("refuses a fifth letter and a half-typed mark", () => {
    expect(alignMarksSchema.safeParse({ T: { xUm: 1, yUm: 1 } }).success).toBe(false);
    expect(alignMarksSchema.safeParse({ P: { xUm: 1 } }).success).toBe(false);
  });
});

describe("a step that is not an electron-beam exposure", () => {
  it("asks for no kind of exposure, so it takes no seat", () => {
    expect(exposureKindOf("etch", { [ALIGNMENT_KEYS.kind]: "aligned" })).toBeNull();
  });
});

describe("the kind a booking's e-beam step stores", () => {
  it("is null where the booking names no e-beam step", () => {
    expect(exposureKindOfStored(null)).toBeNull();
  });

  it("is read off the stored parameters, silence being plain", () => {
    expect(exposureKindOfStored("{}")).toBe("plain");
    expect(exposureKindOfStored(JSON.stringify({ [ALIGNMENT_KEYS.kind]: "aligned" }))).toBe("aligned");
  });
});

describe("what each kind is", () => {
  it("names both kinds with the owner's two labels", () => {
    expect(EXPOSURE_KIND_RULES.aligned.labelKey).toBe("betaFlowExposureAligned");
    expect(EXPOSURE_KIND_RULES.plain.labelKey).toBe("betaFlowExposurePlain");
  });

  it("seats an aligned chip in two of a loading's four seats and a plain chip in all four", () => {
    expect(EXPOSURE_KIND_RULES.aligned.seatsPerLoading).toBe(2);
    expect(EXPOSURE_KIND_RULES.plain.seatsPerLoading).toBe(4);
    expect(Object.keys(EXPOSURE_KIND_RULES).sort()).toEqual([...EXPOSURE_KINDS].sort());
  });
});

describe("the two answers", () => {
  it("parses only the kinds the rules name", () => {
    for (const kind of EXPOSURE_KINDS) {
      expect(exposureKindSchema.safeParse(kind).success).toBe(true);
    }
    for (const wrong of ["", "ALIGNED", "align", "normal", null, 1, true]) {
      expect(exposureKindSchema.safeParse(wrong).success).toBe(false);
    }
  });

  /**
   * `commissioned` and `aligned` answer different questions, who runs the beam
   * and what one exposure has to find, so no value may parse as both.
   */
  it("shares no value with the chip's answer about its electron beam", () => {
    for (const kind of EXPOSURE_KINDS) {
      expect(ebeamModeSchema.safeParse(kind).success).toBe(false);
    }
    for (const mode of EBEAM_MODES) {
      expect(exposureKindSchema.safeParse(mode).success).toBe(false);
    }
  });
});

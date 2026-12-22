/**
 * What a slot requires of a layout booked into it. A named constant per set,
 * never a rule stored as data and never a rules engine: the only thing a slot
 * row holds is the set's name, and this file is what that name means.
 *
 * MARKERS ARE JUDGED HERE AND NOT IN THE ANALYZER. The analyzer measures
 * per-layer area and an overall bounding box and judges nothing. A set says
 * which layer the marks are drawn on and nothing about where they sit or what
 * one looks like: marks are made and placed differently by different people,
 * so an aligned e-beam step carries the centres its designer typed.
 */

export const REQUIREMENT_SET_NAMES = ["kanc_ebeam_v1"] as const;
export type RequirementSetName = (typeof REQUIREMENT_SET_NAMES)[number];

/** The layer the align marks are drawn on, which an aligned exposure is asked to carry something on. */
export interface AlignMarkerRequirement {
  readonly layer: number;
  readonly datatype: number;
}

export interface SlotRequirementSet {
  readonly name: RequirementSetName;
  /** The diced piece the designer hands over. */
  readonly chipSquareMm: number;
  /** The usable area inside the chip. Everything drawn for exposure lives in here. */
  readonly patternSquareMm: number;
  /** Centred on the origin, so the machine's coordinates and the layout's agree with no offset to pass around. */
  readonly patternCentredOnOrigin: true;
  /**
   * The e-beam field. One number, not a block count: the blocks fill
   * patternSquareMm, so a stored count would be a second copy of 15/1 that
   * could disagree with it.
   */
  readonly fieldBlockPitchMm: number;
  /** The layer the field blocks are drawn on, which an exposure does not write. */
  readonly fieldBlocks: { readonly layer: number; readonly datatype: number };
  readonly alignMarkers: AlignMarkerRequirement;
}

const KANC_EBEAM_V1: SlotRequirementSet = {
  name: "kanc_ebeam_v1",
  chipSquareMm: 22,
  patternSquareMm: 15,
  patternCentredOnOrigin: true,
  fieldBlockPitchMm: 1,
  alignMarkers: { layer: 99, datatype: 0 },

  /**
   * Where the field blocks are drawn, so the exposure estimate can leave them
   * out. They are solid 1 mm squares tiling the whole allotted area, which is
   * the owner's intent: 필드 블록을 1mmx1mm 사이즈로 정확히 경계를 명시해줘야 하는거라.
   *
   * Measured: 225 boxes merging into one solid 15 by 15 mm square, 225 mm2.
   * A layout merged with base.gds, which the design rules recommend, carries
   * all of that. Counted as pattern it would price an exposure against 225 mm2
   * where the bookings recipe records 1.48 mm2 as 21 minutes.
   */
  fieldBlocks: { layer: 100, datatype: 0 },
};

const BY_NAME: Readonly<Record<RequirementSetName, SlotRequirementSet>> = {
  kanc_ebeam_v1: KANC_EBEAM_V1,
};

export function requirementSet(name: RequirementSetName): SlotRequirementSet {
  return BY_NAME[name];
}

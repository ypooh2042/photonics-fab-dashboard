import type { StepType } from "./step-registry";

/**
 * Which picture stands for each step type.
 *
 * THIS MODULE NAMES THE ELEVEN PICTURES AND DRAWS NONE OF THEM. The drawings
 * are in app/(beta)/steps/StepGlyph.tsx and their motion in
 * step-glyph.css beside it.
 *
 * It is the only join between a step type and its art. A label and a sentence
 * are dictionary keys that move when somebody renames a step; a GlyphName moves
 * when somebody draws a different picture. Nothing that draws reads a label.
 *
 * Its own module rather than a field on StepTypeSpec, for the reason
 * flow-fields.ts is its own module. The registry's readers are the write
 * boundary, the flow editor and the condition form, and not one of them draws a
 * picture; a field there is one every one of them steps past. `about` is in the
 * registry and this is not, because the registry already owns what a step type
 * is called and what it is in words, and a picture is neither.
 *
 * `satisfies Readonly<Record<StepType, string>>` is the exhaustiveness check
 * and it fires in both directions: a twelfth step type with no picture fails
 * tsc, and a picture named for a type the union does not have fails too. A card
 * with an empty picture box is the outcome it exists to prevent.
 *
 * Each value stays its own literal type, so GlyphName below is the eleven names
 * and not `string`. That is the key StepGlyph.tsx holds its eleven drawings
 * under, so a name with no drawing fails tsc there the same way a type with no
 * name fails it here.
 */
export const STEP_GLYPHS = {
  chip_prep: "wafer-cut",
  cleaning: "beaker",
  resist_coating: "spinner",
  ebeam_litho: "beam-column",
  etch: "trench",
  cvd: "film-stack",
  photolitho: "mask-light",
  metal_deposition: "crucible-plume",
  cmp: "polish-pad",
  dicing: "blade",
  /**
   * Lettering and not a furnace. Anneal lives in this type, so a furnace is the
   * picture it would be easiest to reach for, and it would say that custom
   * means anneal. It means the step the other ten do not name.
   *
   * It was `pencil` until the art arrived, and nothing was ever drawn as a
   * pencil. A name that promises an object the picture does not contain is
   * worse than no name, because the next reader believes it.
   */
  custom: "etc-letters",
} as const satisfies Readonly<Record<StepType, string>>;

export type GlyphName = (typeof STEP_GLYPHS)[StepType];

import { z } from "zod";
import type { DictKey } from "@/lib/i18n";
import { MARKER_LETTERS, markerPosSchema, type MarkerLetter, type MarkerPos } from "./alignment-markers";
import type { StepType } from "./step-registry";

/**
 * WHETHER ONE ELECTRON-BEAM EXPOSURE IS ALIGNED, AND WHERE ITS MARKS ARE, AS A
 * FACT ABOUT THE E-BEAM STEP.
 *
 * Alignment marks are made and placed differently by different people: marks
 * written beforehand by photolithography, etch marks exposed together with the
 * pattern, chips cut from a wafer that already carries marks. They sit wherever
 * suits the layout, and a small layout wastes space if its marks must sit at one
 * fixed far-out position. So nothing here assumes a template's marks. The
 * designer says per e-beam step whether it is aligned, 기본은 일반 노광, and an
 * aligned step carries the centres of its marks P, Q, R and S as typed, in
 * micrometres of the layout with the origin at the layout's centre.
 *
 * ON THE STEP AND NOT ON THE COMMISSION, which is where 0026 put it and 0060
 * took it off. A commission's three members are one booking, and the exposure
 * member is the one whose conditions price it; whether the exposure has to find
 * a pattern already written is one of those conditions.
 *
 * Imports zod and the marker vocabulary and nothing else at run time, so the
 * flow editor, the slot cards and the booking gate all read the same answer.
 */

/**
 * The two kinds, as a union rather than a boolean, so a third later is a row in
 * EXPOSURE_KIND_RULES rather than a sweep of every `!isAligned`.
 */
export const EXPOSURE_KINDS = ["aligned", "plain"] as const;
export type ExposureKind = (typeof EXPOSURE_KINDS)[number];

export const exposureKindSchema = z.enum(EXPOSURE_KINDS);

/** 기본은 일반 노광. The answer silence stands for, read by the step's box, its gate, its save and every stored reader. */
export const EXPOSURE_KIND_DEFAULT: ExposureKind = "plain";

/** The step the answer lives on. */
export const ALIGNED_STEP_TYPE = "ebeam_litho" satisfies StepType;

/**
 * The two parameter keys the answer is, named once. The kind is the one a gate
 * reads, so the marks box is offered only on `aligned`.
 */
export const ALIGNMENT_KEYS = {
  kind: "alignment",
  marks: "alignMarks",
} as const;

/** At least two filled marks, which any two of the four may be. */
export const MIN_ALIGN_MARKS = 2;

/**
 * One step's mark centres, by letter. A letter with no entry is a mark the
 * designer is not using, so `Partial` is the meaning rather than a gap: which
 * two are filled is free, and nothing derives one from another.
 */
export type AlignMarks = Readonly<Partial<Record<MarkerLetter, MarkerPos>>>;

/** The marks as a save sends them: a whole centre per letter or no entry. */
export const alignMarksSchema = z.strictObject({
  P: markerPosSchema.optional(),
  Q: markerPosSchema.optional(),
  R: markerPosSchema.optional(),
  S: markerPosSchema.optional(),
});

function finiteOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * The whole marks a bag holds, from a stored row or from a draft alike.
 *
 * A mark counts once both of its centres are numbers. A half-typed one is a box
 * somebody is still filling, not a mark, so it is left out rather than refused:
 * the draft keeps it, and a save sends what this answers.
 */
export function alignMarksOf(value: unknown): AlignMarks {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const bag = value as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    MARKER_LETTERS.flatMap((letter) => {
      const entry = bag[letter];
      if (typeof entry !== "object" || entry === null) return [];
      const xUm = finiteOf((entry as Record<string, unknown>).xUm);
      const yUm = finiteOf((entry as Record<string, unknown>).yUm);
      return xUm === null || yUm === null ? [] : [[letter, { xUm, yUm }]];
    }),
  );
}

/** The marks read off a stored row: the shape enforced, no bounds, and a half mark dropped. */
export const storedAlignMarksSchema = z.unknown().transform(alignMarksOf);

/** The kind read off a stored row, silence and an unlisted answer both being the default. */
export const storedExposureKindSchema = exposureKindSchema.catch(EXPOSURE_KIND_DEFAULT);

/**
 * One step's alignment as the domain has it. A plain step has no marks to hold,
 * so a plain row carrying marks somebody stored by hand reads as plain.
 */
export type Alignment =
  | { readonly kind: "plain" }
  | { readonly kind: "aligned"; readonly marks: AlignMarks };

export function alignmentOf(params: Readonly<Record<string, unknown>>): Alignment {
  const kind = storedExposureKindSchema.parse(params[ALIGNMENT_KEYS.kind]);
  return kind === "plain" ? { kind } : { kind, marks: alignMarksOf(params[ALIGNMENT_KEYS.marks]) };
}

/**
 * Which kind of exposure one step asks for, or null for a step that is not an
 * electron-beam exposure and so takes no seat.
 *
 * THE ONE FUNCTION EVERY SEAT AND BOOKING READER USES. A booking reads its own
 * e-beam step, which for a commission is its exposure member.
 */
export function exposureKindOf(
  stepType: StepType,
  params: Readonly<Record<string, unknown>>,
): ExposureKind | null {
  return stepType === ALIGNED_STEP_TYPE ? alignmentOf(params).kind : null;
}

/** The same answer off a row's stored JSON, for a statement that joined the e-beam step's parameters, or null where it joined none. */
export function exposureKindOfStored(plannedParams: string | null): ExposureKind | null {
  return plannedParams === null
    ? null
    : exposureKindOf(ALIGNED_STEP_TYPE, z.record(z.string(), z.unknown()).parse(JSON.parse(plannedParams)));
}

export interface ExposureKindRule {
  /** How the answer reads, in the step's own box and wherever a seat is counted. */
  readonly labelKey: DictKey;
  /**
   * How many of one loading's four seats will take this kind of exposure.
   *
   * `정렬 노광 칩 2칸은 일반 노광 칩도 들어갈 수 있음. 즉, 정렬 노광 칩은 로딩당
   * 최대 2개, 일반 노광 칩은 1로딩당 최대 4개임.` Two of the four seats take
   * only a plain exposure and the other two take either kind, so an aligned
   * request can reach two of them and a plain request can reach all four.
   *
   * A PROPERTY OF THE COLUMN'S HOLDER AND NOT OF THE REQUEST. Nothing a designer
   * asks for changes this figure; it is how many places in the holder a chip of
   * this kind can physically be mounted. lib/beta/loading-seats.ts is the one
   * place the arithmetic over it lives.
   */
  readonly seatsPerLoading: number;
}

/**
 * Exhaustive over ExposureKind, so a third kind fails tsc here until somebody
 * says what to call it and how many seats it reaches.
 */
export const EXPOSURE_KIND_RULES: Readonly<Record<ExposureKind, ExposureKindRule>> = {
  aligned: { labelKey: "betaFlowExposureAligned", seatsPerLoading: 2 },
  plain: { labelKey: "betaFlowExposurePlain", seatsPerLoading: 4 },
};

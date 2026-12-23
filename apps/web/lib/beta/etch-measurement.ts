import type { DictKey } from "@/lib/i18n";
import { readStoredChoice, sameChoice, type Choice } from "./choice";
import { namesMaterial, sameMaterial, sameName } from "./equipment-facts";
import { maskSeedForEtch } from "./etch-prediction";
import { factRun } from "./fact-run";
import { labelled } from "./flow-fields";
import { coatRowsOf, resistThicknessesIn, rowThicknesses } from "./measured-fields";
import {
  MASK_MATERIAL_CATALOGS,
  MASK_THICKNESS_KEYS,
  TARGET_FILM_KEY,
  maskTypeOf,
  type CatalogDetails,
  type MaskType,
  type StepType,
} from "./step-registry";

/**
 * What one etch measured: its rate, its mask's rate and its selectivity, out of
 * the two step heights the profilometer reads before and after the strip.
 *
 * The owner, 2026-12-21: 식각 시간에 따른 레지스트 strip 전 단차와 strip 후 단차를
 * 잴 수 있음. 이 값이 있으면 해당 레시피의 resist selectivity와 식각률을 알 수
 * 있음. 다만 full etch인 경우 보통 overetch를 하기 때문에 단차 측정값에 왜곡이
 * 생겨 … 이를 고려한 설계가 필요함.
 *
 * With t the step's planned time, B the height before the strip and A after:
 * the depth is A, the mask left is B - A, the mask consumed is M0 - (B - A),
 * the film rate is A / t, the mask rate is consumed / t and the selectivity is
 * A / consumed. When the etched film's thickness Tf is known and A > Tf, the
 * etch went into the layer below, which etches at its own rate: the film rate
 * and the selectivity are then only bounded below, by Tf / t and Tf / consumed,
 * and the mask rate still holds because the mask eroded for the whole time.
 *
 * The film rate reads neither B nor M0, so a mask figure that cannot be had
 * costs the mask half and not the rate. A second etch on a resist an earlier
 * etch already used gives nothing: its mask and its step are partly the first
 * etch's.
 *
 * Pure, with no database import, so the flow editor runs it on the draft and a
 * reader of many flows runs it on stored rows.
 */

/** One step of a flow, as much as the reading needs. A stored `FlowStep` is one. */
export interface MeasuredStep {
  readonly position: number;
  readonly stepType: StepType;
  readonly plannedParams: Readonly<Record<string, unknown>>;
  readonly plannedMaterials: Readonly<Record<string, unknown>>;
  readonly actualParams: Readonly<Record<string, unknown>> | null;
}

/**
 * What the reading asks of the catalog and the chip: a substrate's stack, the
 * names a film goes by, and the chip's own substrate (0046), which stands in for
 * a 칩 준비 step the flow does not have.
 */
export interface EtchLookup {
  readonly detailsOf: (optionId: number) => CatalogDetails | undefined;
  readonly namesOf: (choice: Choice) => readonly string[];
  readonly chipSubstrate: Choice | null;
}

/** M0 and where it was read: a coat's measured box, or a planned figure. */
export interface MaskStart {
  readonly nm: number;
  readonly from: "measured" | "planned";
}

/** Tf and where it was read: a CVD's measured box, its planned one, or the substrate's own stack. */
export interface FilmThickness {
  readonly nm: number;
  readonly from: "measured" | "planned" | "substrate";
}

/** The raw figures, each null when nothing gives it. */
export interface EtchReadings {
  /** The etch step's planned 식각 시간, seconds. */
  readonly durationS: number | null;
  /** B, strip 전 단차. */
  readonly beforeStripNm: number | null;
  /** A, strip 후 단차, which is the depth. */
  readonly afterStripNm: number | null;
  /** M0, the mask's thickness before the etch. */
  readonly maskStart: MaskStart | null;
  /** Tf, the thickness of the film the etch went into (`EtchContext.etchedFilm`). */
  readonly filmThickness: FilmThickness | null;
}

export interface MaskErosion {
  readonly remainingNm: number;
  readonly consumedNm: number;
  /** Valid on a full etch too: the mask erodes for the whole time whatever is under it. */
  readonly rateNmPerMin: number;
}

/** Why an etch with a rate has no mask figures: B missing, M0 missing, or B - A at least M0. */
export type MaskUnknownReason = "noBeforeStrip" | "noMaskStart" | "maskNotConsumed";

/** The mask half: its erosion with the selectivity in `Ratio`'s shape, or why there is none. */
export type MaskOutcome<Ratio> =
  | ({ readonly kind: "eroded" } & MaskErosion & Ratio)
  | { readonly kind: "unknown"; readonly reason: MaskUnknownReason };

export type EtchDerivation =
  | {
      readonly kind: "partial";
      /** `filmThicknessUnknown` when nothing gives Tf, so a full etch cannot be told apart. */
      readonly basis: "withinFilm" | "filmThicknessUnknown";
      readonly filmRateNmPerMin: number;
      readonly mask: MaskOutcome<{ readonly selectivity: number }>;
    }
  | {
      readonly kind: "throughEtch";
      readonly filmRateAtLeastNmPerMin: number;
      readonly mask: MaskOutcome<{ readonly selectivityAtLeast: number }>;
    }
  | {
      readonly kind: "notComputable";
      readonly reason: "noDuration" | "noDepth" | "beforeBelowAfter" | "sharedMask";
    };

/**
 * The film an etch went into: a film by name (the film a CVD put down, or a
 * target nothing on the chip answers to), or a substrate's own top layer under the substrate's full name.
 *
 * The substrate arm keys on the substrate and not on its `topMaterial`, because
 * one recipe for one time took visibly less off one nitride than off another,
 * and both stacks may say `Si3N4` on top. Two substrates are two films
 * until somebody says otherwise; `material` is there to be read, not grouped by.
 */
export type EtchedFilm =
  | { readonly kind: "film"; readonly film: Choice }
  | { readonly kind: "substrateTop"; readonly substrate: Choice; readonly material: string | null };

/** What the measurement was taken on, read off the flow so a list can group by it. */
export interface EtchContext {
  readonly chipSizeMm: { readonly width: number; readonly height: number } | null;
  readonly substrate: Choice | null;
  readonly recipe: Choice | null;
  /** Null when nothing names a target, nothing was deposited and the chip names no substrate. */
  readonly etchedFilm: EtchedFilm | null;
  readonly mask: { readonly kind: MaskType; readonly material: Choice | null };
}

export interface EtchMeasurement {
  readonly position: number;
  readonly context: EtchContext;
  readonly readings: EtchReadings;
  readonly derivation: EtchDerivation;
}

function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function reading(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function erosionOf(
  before: number | null,
  depth: number,
  maskStart: number | null,
  minutes: number,
): MaskOutcome<unknown> {
  if (before === null) return { kind: "unknown", reason: "noBeforeStrip" };
  if (maskStart === null) return { kind: "unknown", reason: "noMaskStart" };
  const remainingNm = before - depth;
  const consumedNm = maskStart - remainingNm;
  if (consumedNm <= 0) return { kind: "unknown", reason: "maskNotConsumed" };
  return { kind: "eroded", remainingNm, consumedNm, rateNmPerMin: consumedNm / minutes };
}

/**
 * The arithmetic alone, from the five readings.
 *
 * Exported for readings that never passed through a flow, so it holds its own
 * inputs: a time or a thickness that is not a positive number, and a height
 * that is negative or not a number, count as missing rather than divided by.
 */
export function deriveEtch(readings: EtchReadings): EtchDerivation {
  const durationS = positive(readings.durationS);
  const depth = reading(readings.afterStripNm);
  const before = reading(readings.beforeStripNm);
  const filmNm = positive(readings.filmThickness?.nm);
  if (durationS === null) return { kind: "notComputable", reason: "noDuration" };
  if (depth === null) return { kind: "notComputable", reason: "noDepth" };
  if (before !== null && before < depth) return { kind: "notComputable", reason: "beforeBelowAfter" };
  const minutes = durationS / 60;
  const mask = erosionOf(before, depth, positive(readings.maskStart?.nm), minutes);
  if (filmNm !== null && depth > filmNm) {
    return {
      kind: "throughEtch",
      filmRateAtLeastNmPerMin: filmNm / minutes,
      mask: mask.kind === "unknown" ? mask : { ...mask, selectivityAtLeast: filmNm / mask.consumedNm },
    };
  }
  return {
    kind: "partial",
    basis: filmNm === null ? "filmThicknessUnknown" : "withinFilm",
    filmRateNmPerMin: depth / minutes,
    mask: mask.kind === "unknown" ? mask : { ...mask, selectivity: depth / mask.consumedNm },
  };
}

/** The nearest step of a type before a position. */
function nearestBefore(
  steps: readonly MeasuredStep[],
  position: number,
  stepType: StepType,
  where: (step: MeasuredStep) => boolean = () => true,
): MeasuredStep | undefined {
  return steps
    .filter((step) => step.stepType === stepType && step.position < position && where(step))
    .sort((left, right) => right.position - left.position)[0];
}

function choiceIn(bag: Readonly<Record<string, unknown>>, key: string): Choice | null {
  return readStoredChoice(bag[key]);
}

/**
 * M0 for a resist mask: the nearest earlier coat's measured thickness of the
 * etch's resist (the last such stage, the top film), else the etch's own
 * 레지스트 두께, else the coat's target for that resist, which is what the
 * prediction seeds.
 */
function resistMaskStart(
  steps: readonly MeasuredStep[],
  etch: MeasuredStep,
  resist: Choice | null,
): { readonly start: MaskStart | null; readonly material: Choice | null } {
  const coat = nearestBefore(steps, etch.position, "resist_coating");
  if (coat !== undefined) {
    const rows = coatRowsOf(coat.plannedParams);
    const figures = rowThicknesses(rows, resistThicknessesIn(coat.actualParams));
    const measured = rows
      .map((row, index) => ({ row, nm: figures[index] }))
      .filter(({ row, nm }) => nm !== undefined && nm > 0 && (resist === null || sameChoice(row.resist, resist)))
      .at(-1);
    if (measured?.nm !== undefined) {
      return { start: { nm: measured.nm, from: "measured" }, material: resist ?? measured.row.resist };
    }
  }
  const planned = positive(etch.plannedParams[MASK_THICKNESS_KEYS.resist]);
  if (planned !== null) return { start: { nm: planned, from: "planned" }, material: resist };
  const seed = maskSeedForEtch(
    steps.map((step) => ({ position: step.position, stepType: step.stepType, params: step.plannedParams })),
    etch.position,
  );
  if (seed !== null && (resist === null || sameChoice(seed.material, resist))) {
    return { start: { nm: seed.thicknessNm, from: "planned" }, material: resist ?? seed.material };
  }
  return { start: null, material: resist };
}

function depositedThickness(step: MeasuredStep): FilmThickness | null {
  const measured = positive(step.actualParams?.thicknessNm);
  if (measured !== null) return { nm: measured, from: "measured" };
  const planned = positive(step.plannedParams.thicknessNm);
  return planned === null ? null : { nm: planned, from: "planned" };
}

/** Whether two answers are one film: the same answer, or, unless both are catalog ids, the same whole name. */
function sameFilm(left: Choice, right: Choice, lookup: EtchLookup): boolean {
  if (sameChoice(left, right)) return true;
  if (left.kind === "listed" && right.kind === "listed") return false;
  const names = lookup.namesOf(right);
  return lookup.namesOf(left).some((name) => names.some((other) => sameName(name, other)));
}

function substrateTop(
  substrate: Choice,
  lookup: EtchLookup,
): { readonly film: EtchedFilm; readonly thickness: FilmThickness | null } {
  const stack = substrate.kind === "listed" ? lookup.detailsOf(substrate.optionId) : undefined;
  const top = typeof stack?.topMaterial === "string" && stack.topMaterial !== "" ? stack.topMaterial : null;
  const nm = positive(stack?.topThicknessNm);
  return {
    film: { kind: "substrateTop", substrate, material: top },
    thickness: top === null || nm === null ? null : { nm, from: "substrate" },
  };
}

/**
 * The film the etch went into, and Tf.
 *
 * With a target material named: the nearest earlier CVD, this etch's hard mask
 * apart, whose film's name holds the material (measured 두께 before planned);
 * else the substrate's top layer when that is the material; else the target
 * alone, of unknown thickness. The film found is the CVD's own answer and not the
 * target's word, so the etch joins one that named no target in one fit. An older
 * step's target may be a film's catalog id, which finds the CVD of that film.
 *
 * With none named, the top of the stack at the etch: the nearest earlier CVD
 * whose film is not this etch's hard mask, else the substrate's top layer. An
 * etch rarely names a target, so this arm is the one that usually tells a full
 * etch apart and keeps two nitrides out of one fit.
 *
 * The hard mask is known by `sameFilm` in every arm, since one box may be picked
 * and the other typed. Another film of the mask's material is not the mask.
 */
function etchedLayerOf(
  steps: readonly MeasuredStep[],
  etch: MeasuredStep,
  target: Choice | null,
  hardMask: Choice | null,
  substrate: Choice | null,
  lookup: EtchLookup,
): { readonly film: EtchedFilm | null; readonly thickness: FilmThickness | null } {
  const filmOf = (step: MeasuredStep) => choiceIn(step.plannedMaterials, "film");
  const isMask = (film: Choice) => hardMask !== null && sameFilm(film, hardMask, lookup);
  if (target !== null) {
    const answers = (film: Choice) =>
      !isMask(film) &&
      (target.kind === "listed"
        ? sameChoice(film, target)
        : lookup.namesOf(film).some((name) => namesMaterial(name, target.text)));
    const deposited = nearestBefore(steps, etch.position, "cvd", (step) => {
      const film = filmOf(step);
      return film !== null && answers(film);
    });
    const film = deposited === undefined ? null : filmOf(deposited);
    if (deposited !== undefined && film !== null) {
      return { film: { kind: "film", film }, thickness: depositedThickness(deposited) };
    }
    if (substrate !== null) {
      const top = substrateTop(substrate, lookup);
      const material = top.film.kind === "substrateTop" ? top.film.material : null;
      if (material !== null && lookup.namesOf(target).some((name) => sameMaterial(name, material))) return top;
    }
    return { film: { kind: "film", film: target }, thickness: null };
  }
  const deposited = nearestBefore(steps, etch.position, "cvd", (step) => {
    const film = filmOf(step);
    return film !== null && !isMask(film);
  });
  const film = deposited === undefined ? null : filmOf(deposited);
  if (deposited !== undefined && film !== null) {
    return { film: { kind: "film", film }, thickness: depositedThickness(deposited) };
  }
  return substrate === null ? { film: null, thickness: null } : substrateTop(substrate, lookup);
}

/** Whether an etch since the nearest coat before this one already worked on its resist. */
function sharesResistMask(steps: readonly MeasuredStep[], etch: MeasuredStep): boolean {
  const since = nearestBefore(steps, etch.position, "resist_coating")?.position ?? -Infinity;
  return nearestBefore(steps, etch.position, "etch", (step) => step.position > since) !== undefined;
}

/** The measurement of the etch at one position, or null when that step is not an etch. */
export function etchMeasurementOf(
  steps: readonly MeasuredStep[],
  position: number,
  lookup: EtchLookup,
): EtchMeasurement | null {
  const etch = steps.find((step) => step.position === position);
  if (etch === undefined || etch.stepType !== "etch") return null;
  const prep = nearestBefore(steps, position, "chip_prep");
  const width = positive(prep?.plannedParams.chipWidthMm);
  const height = positive(prep?.plannedParams.chipHeightMm);
  const substrate = (prep === undefined ? null : choiceIn(prep.plannedMaterials, "substrate")) ?? lookup.chipSubstrate;
  const targetFilm = choiceIn(etch.plannedParams, TARGET_FILM_KEY);
  const maskKind = maskTypeOf(etch.plannedParams);
  const named = choiceIn(etch.plannedMaterials, MASK_MATERIAL_CATALOGS[maskKind]);
  const mask =
    maskKind === "resist"
      ? resistMaskStart(steps, etch, named)
      : {
          start: (() => {
            const nm = positive(etch.plannedParams[MASK_THICKNESS_KEYS.hardmask]);
            return nm === null ? null : { nm, from: "planned" as const };
          })(),
          material: named,
        };
  const layer = etchedLayerOf(steps, etch, targetFilm, maskKind === "hardmask" ? named : null, substrate, lookup);
  const readings: EtchReadings = {
    durationS: positive(etch.plannedParams.durationS),
    beforeStripNm: reading(etch.actualParams?.stepHeightBeforeStripNm),
    afterStripNm: reading(etch.actualParams?.stepHeightAfterStripNm),
    maskStart: mask.start,
    filmThickness: layer.thickness,
  };
  return {
    position,
    context: {
      chipSizeMm: width === null || height === null ? null : { width, height },
      substrate,
      recipe: choiceIn(etch.plannedMaterials, "etch_chemistry"),
      etchedFilm: layer.film,
      mask: { kind: maskKind, material: mask.material },
    },
    readings,
    derivation:
      maskKind === "resist" && sharesResistMask(steps, etch)
        ? { kind: "notComputable", reason: "sharedMask" }
        : deriveEtch(readings),
  };
}

/** Every etch of a flow, in position order. */
export function etchMeasurementsOf(
  steps: readonly MeasuredStep[],
  lookup: EtchLookup,
): readonly EtchMeasurement[] {
  return steps
    .filter((step) => step.stepType === "etch")
    .sort((left, right) => left.position - right.position)
    .flatMap((step) => etchMeasurementOf(steps, step.position, lookup) ?? []);
}

function rate(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function ratio(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * The one line under the two boxes: 식각률, the mask's rate and 선택비, with ≥ on
 * a bound and the owner's own words for a full etch. Null when no rate can be
 * given.
 */
export function etchResultLine(
  measurement: EtchMeasurement,
  t: (key: DictKey) => string,
): string | null {
  const { derivation } = measurement;
  if (derivation.kind === "notComputable") return null;
  const maskRate: DictKey =
    measurement.context.mask.kind === "hardmask"
      ? "betaFlowEtchMeasuredHardMaskRate"
      : "betaFlowEtchMeasuredResistRate";
  const through = derivation.kind === "throughEtch";
  const filmRate = through
    ? `≥ ${rate(derivation.filmRateAtLeastNmPerMin)}`
    : rate(derivation.filmRateNmPerMin);
  const mask = derivation.mask.kind === "eroded" ? derivation.mask : null;
  const selectivity =
    derivation.kind === "throughEtch"
      ? derivation.mask.kind === "eroded"
        ? `≥ ${ratio(derivation.mask.selectivityAtLeast)}`
        : null
      : derivation.mask.kind === "eroded"
        ? ratio(derivation.mask.selectivity)
        : null;
  return factRun([
    labelled(t("betaFlowEtchMeasuredFilmRate"), filmRate),
    mask === null ? "" : labelled(t(maskRate), rate(mask.rateNmPerMin)),
    selectivity === null ? "" : labelled(t("betaFlowEtchMeasuredSelectivity"), selectivity),
    through ? t("betaFlowEtchMeasuredFullEtch") : "",
  ]);
}

import { sameChoice, type Choice } from "./choice";
import { etchRateOf, selectivityFor } from "./etch-prediction";
import type { EtchedFilm, EtchMeasurement } from "./etch-measurement";
import type { CatalogDetails } from "./step-registry";

/**
 * What a recipe actually etches at, fitted from the lab's own measured etches.
 *
 * The owner, 2026-12-21: 이 값이 있으면 해당 레시피의 resist selectivity와 식각률을
 * 알 수 있음 … etch fitting에도 반영됨. 다만 full etch인 경우 보통 overetch를 하기
 * 때문에 단차 측정값에 왜곡이 생겨 … 이를 고려한 설계가 필요함.
 *
 * ONE FIT PER RECIPE AND FILM. The same recipe for the same time took
 * visibly more off one nitride than off another, so a fit across both would
 * describe neither. A record whose film is unknown fits in a group of its own,
 * shown and never blended into a known film's figure.
 *
 * THE RATE CARRIES A DEAD TIME. Short etches read low against long ones on the
 * same recipe, as if the first seconds removed nothing, so depth = r·(t − t0)
 * by ordinary least squares once the kept records span two or more times. One
 * time cannot place a line, so it goes through the origin (Σ A·t / Σ t²); a
 * negative t0 or a slope that is not positive goes back through the origin
 * too, because neither is a plasma that starts late.
 *
 * THE SELECTIVITY IS Σ A / Σ consumed per mask material, over records whose mask
 * eroded and was not cleared.
 *
 * WHICH RECORDS ARE IN is `isInFit`'s answer and nobody else's. Left alone,
 * three kinds of record stay out: a full etch (its figures are lower bounds the
 * overetch distorted), a record with no rate, and a record whose mask cleared (B
 * equals A, so the mask was gone before the time was up and the depth and the
 * mask rate are bounds). A person's choice on the graph outranks that both ways.
 * The owner, 2026-12-22: 따로 규칙을 정해서 하진 말고, fitting 그래프에서 넣을지
 * 뺄 지를 정하게. So a misread height is taken out by hand, never by a rule here.
 *
 * A record put in by hand joins the rate with its measured depth and time. The
 * selectivity still leaves out one of those three kinds, because a bound or a
 * missing figure cannot be averaged whoever put it in. Every record keeps its
 * row on the page.
 *
 * Pure, so the flow editor's prediction and the machine page read one answer.
 */

export interface RateFit {
  readonly rateNmPerMin: number;
  /** t0, seconds. Zero for a fit through the origin. */
  readonly deadTimeS: number;
  readonly n: number;
}

export interface SelectivityFit {
  readonly mask: Choice;
  readonly ratio: number;
  readonly n: number;
}

/** What the fit reads of a record: what was measured, and what a person said about using it, null where nobody has. */
export interface FitRecord {
  readonly measurement: EtchMeasurement;
  readonly fitChoice: boolean | null;
}

/** A record's place on the graph and in the rate fit. */
export interface FitPoint {
  readonly durationS: number;
  readonly depthNm: number;
}

/** Why the automatic judgement leaves a record out, where it does. */
export type FitExclusion = "fullEtch" | "notComputable" | "maskCleared";

/** One recipe on one film: its fits, without the records they came from, which is what crosses to the flow editor. */
export interface EtchFitSummary {
  readonly recipe: Choice | null;
  readonly film: EtchedFilm | null;
  readonly rate: RateFit | null;
  readonly selectivities: readonly SelectivityFit[];
}

export interface EtchFitGroup<R> extends EtchFitSummary {
  /** Every record of the group in the order given, the ones the fit left out included. */
  readonly records: readonly R[];
}

export function fitExclusionOf(measurement: EtchMeasurement): FitExclusion | null {
  const { derivation } = measurement;
  if (derivation.kind === "throughEtch") return "fullEtch";
  if (derivation.kind === "notComputable") return "notComputable";
  return derivation.mask.kind === "eroded" && derivation.mask.remainingNm <= 0 ? "maskCleared" : null;
}

/** Null for a record with no time or no depth, which no choice can put in the fit. */
export function fitPointOf(measurement: EtchMeasurement): FitPoint | null {
  const { durationS, afterStripNm } = measurement.readings;
  return durationS === null || afterStripNm === null ? null : { durationS, depthNm: afterStripNm };
}

export function isInFit({ measurement, fitChoice }: FitRecord): boolean {
  return fitPointOf(measurement) !== null && (fitChoice ?? fitExclusionOf(measurement) === null);
}

function throughOrigin(points: readonly { readonly t: number; readonly depthNm: number }[]): number {
  const sumAt = points.reduce((sum, point) => sum + point.depthNm * point.t, 0);
  const sumTt = points.reduce((sum, point) => sum + point.t * point.t, 0);
  return sumAt / sumTt;
}

export function fitEtchRate(points: readonly FitPoint[]): RateFit | null {
  if (points.length === 0) return null;
  const minutes = points.map((point) => ({ t: point.durationS / 60, depthNm: point.depthNm }));
  const origin = { rateNmPerMin: throughOrigin(minutes), deadTimeS: 0, n: points.length };
  if (new Set(minutes.map((point) => point.t)).size < 2) return origin;
  const meanT = minutes.reduce((sum, point) => sum + point.t, 0) / minutes.length;
  const meanA = minutes.reduce((sum, point) => sum + point.depthNm, 0) / minutes.length;
  const sxy = minutes.reduce((sum, point) => sum + (point.t - meanT) * (point.depthNm - meanA), 0);
  const sxx = minutes.reduce((sum, point) => sum + (point.t - meanT) ** 2, 0);
  const slope = sxy / sxx;
  if (!(slope > 0)) return origin;
  const deadTimeMin = meanT - meanA / slope;
  return deadTimeMin < 0 ? origin : { rateNmPerMin: slope, deadTimeS: deadTimeMin * 60, n: points.length };
}

function choiceKey(choice: Choice | null): string {
  if (choice === null) return "none";
  return choice.kind === "listed" ? `listed:${choice.optionId}` : `typed:${choice.text}`;
}

function filmKey(film: EtchedFilm | null): string {
  if (film === null) return "unknown";
  return film.kind === "film" ? `film:${choiceKey(film.film)}` : `substrate:${choiceKey(film.substrate)}`;
}

function selectivitiesOf(measurements: readonly EtchMeasurement[]): readonly SelectivityFit[] {
  const sums = new Map<string, { mask: Choice; depth: number; consumed: number; n: number }>();
  for (const measurement of measurements) {
    const { derivation } = measurement;
    const mask = measurement.context.mask.material;
    const depth = measurement.readings.afterStripNm;
    if (derivation.kind !== "partial" || derivation.mask.kind !== "eroded" || mask === null || depth === null) continue;
    const key = choiceKey(mask);
    const held = sums.get(key) ?? { mask, depth: 0, consumed: 0, n: 0 };
    sums.set(key, {
      mask,
      depth: held.depth + depth,
      consumed: held.consumed + derivation.mask.consumedNm,
      n: held.n + 1,
    });
  }
  return [...sums.values()].map((sum) => ({ mask: sum.mask, ratio: sum.depth / sum.consumed, n: sum.n }));
}

/** Every record grouped by recipe and film, in the order each group first appears, with each group's fits. */
export function etchFitGroupsOf<R extends FitRecord>(
  records: readonly R[],
): readonly EtchFitGroup<R>[] {
  const groups = new Map<string, { recipe: Choice | null; film: EtchedFilm | null; records: R[] }>();
  for (const record of records) {
    const { recipe, etchedFilm } = record.measurement.context;
    const key = `${choiceKey(recipe)}|${filmKey(etchedFilm)}`;
    const group = groups.get(key) ?? { recipe, film: etchedFilm, records: [] };
    groups.set(key, { ...group, records: [...group.records, record] });
  }
  return [...groups.values()].map((group) => {
    const kept = group.records.filter(isInFit).map((record) => record.measurement);
    return {
      ...group,
      rate: fitEtchRate(kept.flatMap((measurement) => fitPointOf(measurement) ?? [])),
      selectivities: selectivitiesOf(kept.filter((measurement) => fitExclusionOf(measurement) === null)),
    };
  });
}

/** The fit of this recipe on this film, or null. An unknown recipe or film finds none, so a guess never borrows a figure. */
export function fitFor(
  fits: readonly EtchFitSummary[],
  recipe: Choice | null,
  film: EtchedFilm | null,
): EtchFitSummary | null {
  if (recipe === null || film === null) return null;
  return fits.find((fit) => fit.recipe !== null && sameChoice(fit.recipe, recipe) && filmKey(fit.film) === filmKey(film)) ?? null;
}

/**
 * Whether the flow editor predicts from the lab's fit when there is one.
 *
 * The one switch, reported to the owner as a default: true prefers a fit with
 * n ≥ 1 over the recipe's stated figure, false always reads the recipe.
 */
export const PREDICT_FROM_FIT = true;

export type PredictionRate =
  | { readonly from: "fit"; readonly rateNmPerMin: number; readonly deadTimeS: number; readonly n: number }
  | { readonly from: "recipe"; readonly rateNmPerMin: number };

export type PredictionSelectivity =
  | { readonly from: "fit"; readonly ratio: number; readonly n: number }
  | { readonly from: "recipe"; readonly ratio: number };

export function predictionRateOf(details: CatalogDetails, fit: EtchFitSummary | null): PredictionRate | null {
  if (PREDICT_FROM_FIT && fit?.rate != null && fit.rate.n >= 1) return { from: "fit", ...fit.rate };
  const rate = etchRateOf(details);
  return rate === null ? null : { from: "recipe", rateNmPerMin: rate };
}

export function predictionSelectivityOf(
  details: CatalogDetails,
  fit: EtchFitSummary | null,
  mask: Choice,
): PredictionSelectivity | null {
  const fitted = fit?.selectivities.find((held) => sameChoice(held.mask, mask));
  if (PREDICT_FROM_FIT && fitted !== undefined && fitted.n >= 1) {
    return { from: "fit", ratio: fitted.ratio, n: fitted.n };
  }
  const ratio = selectivityFor(details, mask);
  return ratio === null ? null : { from: "recipe", ratio };
}

/** depth = r·(t − t0) / 60, never below zero; null without a rate or a time. */
export function predictedDepthNm(rate: PredictionRate | null, durationS: unknown): number | null {
  if (rate === null) return null;
  if (typeof durationS !== "number" || !Number.isFinite(durationS) || durationS <= 0) return null;
  const deadTimeS = rate.from === "fit" ? rate.deadTimeS : 0;
  return (rate.rateNmPerMin * Math.max(0, durationS - deadTimeS)) / 60;
}

/** The time whose depth on the fitted line is this one, t = t0 + 60·depth / r; null where there is no depth to aim for. */
export function etchTimeForDepthS(rate: RateFit, depthNm: number): number | null {
  const timeS = rate.deadTimeS + (depthNm * 60) / rate.rateNmPerMin;
  return depthNm > 0 && Number.isFinite(timeS) ? timeS : null;
}

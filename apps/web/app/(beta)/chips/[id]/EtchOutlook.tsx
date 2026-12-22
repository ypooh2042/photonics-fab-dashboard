"use client";

import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import {
  predictedDepthNm,
  predictionRateOf,
  predictionSelectivityOf,
  type EtchFitSummary,
  type PredictionRate,
  type PredictionSelectivity,
} from "@/lib/beta/etch-fit";
import { fixedEtchConditions, maskOutlookFor, type EtchMask } from "@/lib/beta/etch-prediction";
import { FACT_SEPARATOR, NBSP, factRun, unbroken } from "@/lib/beta/fact-run";
import type { CatalogDetails, MaskType } from "@/lib/beta/step-registry";

/**
 * What the chosen etch recipe fixes, what this etch is predicted to do, and
 * whether the resist over it survives.
 *
 * Three readings and no control, which is the whole shape of the owner's
 * request: 식각 레시피에 이미 조건들이 다 고정되어 있기 때문에, 수정가능한
 * 파라미터는 식각 시간 외에는 없어야 함. 식각 가스 등의 조건은 레시피 선택에
 * 따라서 그냥 고정되는 수정불가능한 란으로 사용자가 확인만 할 수 있도록 하는게
 * 맞을 듯함.
 *
 * NOTHING HERE IS A DISABLED BOX, AND THAT IS THE DESIGN RATHER THAN A
 * SHORTCUT. The surface's rule for a control something else decides is
 * `aria-disabled` and never `disabled`, because a native `disabled` drops
 * keyboard focus to the document mid-press; D132 holds the measurement. The
 * rule has nothing to answer here, because a condition the recipe fixes is not
 * a control at all. A greyed number box still reads as a box, still lands in
 * the tab order of anything that walks inputs, and still cannot say 적혀 있지
 * 않음 for a recipe silent about one of the three: an empty disabled box is
 * exactly the thing that looks fillable. So these are text, each with its own
 * name in front of it, and FieldBoxes draws one box on this step, for the time.
 *
 * EVERY NUMBER IS LABELLED A PREDICTION. The recipe's rate was measured once on
 * the lab's own film and what this etch removes is a fact nobody has yet, so the
 * line under each figure says what it was computed from. The arithmetic is
 * printed rather than described, because a designer who can see the rate and the
 * seconds can check the depth themselves, and the one figure on this card that
 * decides whether a chip survives should not be one they have to trust.
 *
 * THE MASK READING IS A VERDICT ON EITHER ANSWER NOW. 여기서 설정한 레지스트와
 * 레지스트 두께를 기반으로 예상 식각 깊이와 마스크가 충분히 버티는지 여부를
 * 계산함, and the step records a thickness for a hard mask as well, so the card
 * no longer has a third shape where it reports the consumed figure and hands the
 * comparison back. What the mask type still decides is which words are used, and
 * `hard` below is the whole of that.
 *
 * THE TWO NOTICES ARE TOLD APART BY LIGHTNESS AND NOT BY HUE. A mask that will
 * not survive is `notice-error`, the surface's darkest notice ink, because it is
 * the one thing on the pane that says this plan is wrong. Not knowing is
 * `notice-warn`, which design-system.css reserves for a plan that is unfinished
 * rather than refused and argues should not be spent on a refusal. The two
 * tokens sit about eleven units of L* apart, so the pair survives being read by
 * somebody who cannot separate the hues.
 */

/**
 * A nanometre figure as a person reads one.
 *
 * One decimal and no trailing zero, because 11.766666666666667 is a float
 * artefact rather than a measurement and a lab quotes a depth to the nanometre.
 * Display only: maskOutlookFor compares the unrounded figures, so rounding can
 * never flip the verdict it renders.
 */
function nm(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** `실측 피팅 n건` or `레시피 값`: which figure a prediction was computed from, beside it. */
function sourceOf(basis: PredictionRate | PredictionSelectivity, t: (key: DictKey) => string): string {
  return basis.from === "fit" ? t("betaEtchFromFit").replace("{n}", String(basis.n)) : t("betaEtchFromRecipe");
}

/** The arithmetic as printed: `r × t / 60`, or `r × (t − t0) / 60` when the fit carries a dead time. */
function arithmeticOf(rate: PredictionRate, durationS: unknown, depthNm: number): string {
  const deadTimeS = rate.from === "fit" ? Math.round(rate.deadTimeS) : 0;
  const time = deadTimeS > 0 ? `(${String(durationS)} − ${String(deadTimeS)})` : String(durationS);
  return `${nm(rate.rateNmPerMin)} × ${time} / 60 = ${nm(depthNm)}`;
}

export default function EtchOutlook({
  recipe,
  recipeName,
  durationS,
  maskType,
  mask,
  fit,
}: {
  /** The recipe the draft names, resolved. Null when none is chosen, which is when this whole card is absent. */
  recipe: CatalogDetails;
  /** That recipe's own name, which the conditions heading is built out of: [식각 레시피 이름] 조건. Always a published name, because the card is absent for every answer that resolves to no entry. */
  recipeName: string;
  /** The step's own etch time, off the draft so the depth answers the seconds being typed rather than the ones last saved. */
  durationS: unknown;
  /**
   * What the step says is over it, off the draft the same way the seconds are.
   *
   * THE CARD READS IT ONLY TO CHOOSE WORDS. Which figures there are to show is
   * `maskOutlookFor`'s answer and the mask it was given carries its own kind;
   * this is what names the fact a `unknownMask` is missing, which is the one
   * sentence that has to be written for a mask nothing has named yet.
   */
  maskType: MaskType;
  /** What is masking this etch, worked out by the editor because only it sees the whole flow and this step's own boxes. */
  mask: EtchMask | null;
  /**
   * The lab's fit of this recipe on the film this etch goes into, or null.
   * etch-fit.ts decides whether it or the recipe's own figure is used, and the
   * card says which beside each figure.
   */
  fit: EtchFitSummary | null;
}) {
  const { t } = useLanguage();
  const conditions = fixedEtchConditions(recipe, t);
  const rate = predictionRateOf(recipe, fit);
  const depthNm = predictedDepthNm(rate, durationS);
  const selectivity = mask === null ? null : predictionSelectivityOf(recipe, fit, mask.material);
  const outlook = maskOutlookFor(depthNm, selectivity?.ratio ?? null, mask);
  const hard = maskType === "hardmask";

  return (
    <>
      <div className="flow-card">
        <div className="flow-card-head">
          {/* The recipe's own name in front of the word, assembled here because
              the dictionary holds no format strings: "이 레시피가 고정한 조건" ->
              "[식각 레시피 이름] 조건". `stepName` in StepDetail is the same
              shape of assembly and the precedent for it.

              `unbroken` on the pair, so a 400px column cannot end a line on the
              name and start the next on 조건. The run is two short tokens, which
              is what `withUnit`'s own entry says is safe to make unbreakable. */}
          <span className="caption-strong">
            {`${recipeName}${NBSP}${t("betaFlowEtchFixedConditionsOf")}`}
          </span>
        </div>
        {/* Every condition the recipe can fix, including the ones this recipe
            states nothing for. A reading that skipped those would say the
            recipe fixes two conditions when it fixes three. */}
        {conditions.map((condition) => (
          <p className="step-sum" key={condition.key}>
            {t(condition.label)}
            {FACT_SEPARATOR}
            {condition.said ?? t("betaFlowEtchConditionUnset")}
          </p>
        ))}
        <p className="step-sum">{t("betaFlowEtchFixedNote")}</p>
      </div>

      <div className="flow-card">
        <div className="flow-card-head">
          <span className="caption-strong">{t("betaFlowEtchDepthHeading")}</span>
          <span className="step-sum">
            {depthNm === null || rate === null ? "" : factRun([nm(depthNm), sourceOf(rate, t)])}
          </span>
        </div>
        {depthNm === null ? (
          <p className="step-sum">
            {t(rate === null ? "betaFlowEtchDepthNoRate" : "betaFlowEtchDepthNoTime")}
          </p>
        ) : (
          /* THE ARITHMETIC IS ONE FACT AND THE SENTENCE IN FRONT OF IT IS NOT,
             which is why this is `FACT_SEPARATOR` plus one `unbroken` rather
             than `factRun` over the pair. Measured at 320 in both themes before
             this: `60 × 170 / 60 = 170` came back `lines: 2`, so the page showed
             a designer half of an equation on one line and half on the next.
             The sentence is a sentence and stays breakable; `unbroken`'s own
             docblock says a phrase longer than its line is broken somewhere
             worse rather than kept whole. */
          <p className="step-sum">
            {t(rate?.from === "fit" ? "betaFlowEtchDepthNoteFit" : "betaFlowEtchDepthNote")}
            {FACT_SEPARATOR}
            {rate === null ? null : unbroken(arithmeticOf(rate, durationS, depthNm))}
          </p>
        )}

        {outlook.kind === "noDepth" ? null : (
          <>
            <p className="step-sum">
              {t(hard ? "betaFlowHardMaskHeading" : "betaFlowMaskHeading")}
            </p>
            {outlook.kind === "unknownMask" ? (
              <p className="notice notice-warn">
                {t(hard ? "betaFlowHardMaskUnnamed" : "betaFlowMaskUnknown")}
              </p>
            ) : null}
            {/* The owner's own sentence, which is why it is one dictionary entry
                with nothing joined onto it. The hard mask's is its sibling and
                sends the designer to the same recipe for the same figure. */}
            {outlook.kind === "unknownSelectivity" ? (
              <p className="notice notice-warn">
                {t(hard ? "betaFlowHardMaskNoSelectivity" : "betaFlowMaskNoSelectivity")}
              </p>
            ) : null}
            {/* THE SAME TWO VERDICTS ON BOTH ANSWERS, which is what the hard
                mask's own thickness box bought. This card used to print the
                consumed figure for a hard mask and then a sentence saying the
                comparison was the designer's to make, because nothing recorded
                how thick that film was. It is recorded now, so the page answers
                the one question it exists to answer on either answer, and the
                words are the only thing the mask type still chooses. */}
            {outlook.kind === "survives" || outlook.kind === "fails" ? (
              <p className="step-sum">
                {/* THE ONE LINE ON THIS SURFACE A READING CAUGHT BEGINNING WITH
                    THE MARK. Measured at 320 in both themes on two chips before
                    this: `marksBeginningALine: 1`, so a phone reader got a line
                    that opened with a `·`. Four short facts, each of which fits
                    the 250px line this card has at 320, so `factRun` is the
                    whole fix. */}
                {factRun([
                  t(hard ? "betaFlowHardMaskConsumed" : "betaFlowMaskConsumed"),
                  nm(outlook.consumedNm),
                  t(hard ? "betaFlowHardMaskTarget" : "betaFlowMaskTarget"),
                  nm(outlook.targetNm),
                  selectivity === null ? "" : `${t("betaFlowEtchMeasuredSelectivity")} ${String(Math.round(selectivity.ratio * 100) / 100)}`,
                  selectivity === null ? "" : sourceOf(selectivity, t),
                ])}
              </p>
            ) : null}
            {/* BOTH FIGURES IN THE WARNING ITSELF. Whether to coat thicker, etch
                shorter or pick another recipe is the designer's decision and it
                cannot be made from the word 버티지 못합니다 alone, so the
                sentence carries the pair it was decided on rather than leaving
                them to the line above. */}
            {outlook.kind === "fails" ? (
              <p className="notice notice-error">
                {/* The sentence, then the pair, and the pair is where the
                    figures are bound to the words they are figures of. Measured
                    at 320 through 480 in both themes before this: one of the two
                    name-and-figure facts came back `lines: 2` at every width, so
                    the notice that says the mask will not survive ended a line
                    on `(nm)` and began the next on the number. The sentence is
                    the owner's own and stays breakable, which is why it is
                    joined with `FACT_SEPARATOR` rather than made a fact. */}
                {t(hard ? "betaFlowHardMaskFails" : "betaFlowMaskFails")}
                {FACT_SEPARATOR}
                {factRun([
                  `${t(hard ? "betaFlowHardMaskConsumed" : "betaFlowMaskConsumed")} ${nm(outlook.consumedNm)}`,
                  `${t(hard ? "betaFlowHardMaskTarget" : "betaFlowMaskTarget")} ${nm(outlook.targetNm)}`,
                ])}
              </p>
            ) : null}
            {outlook.kind === "survives" ? (
              <p className="step-sum">
                {t(hard ? "betaFlowHardMaskSurvives" : "betaFlowMaskSurvives")}
              </p>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}

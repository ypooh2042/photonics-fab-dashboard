"use client";

import { useLanguage } from "@/components/LanguageContext";
import type { BatchExposureEstimate } from "@/lib/beta/batch-exposure";
import { unbroken, withUnit } from "@/lib/beta/fact-run";
import type { DictKey } from "@/lib/i18n";

/**
 * How long the Batch would take to write. One figure, in the top band, and
 * nothing else on the page.
 *
 * THE BREAKDOWN IS GONE AND THAT IS THE OWNER'S SECOND ASKING. `그 JobMaker에
 * Job 쪽에 뜨는 노광 관련 잡다한 정보들 없애달라니깐.` The Job card carried the
 * Batch's four inputs (charged Job count, patterns, area, layers) and the
 * selected Job's write time with four more under it, and unit 245 read `맨 위에
 * 시간만 딱 뜨게` as a move rather than as a deletion, so the two blocks stayed
 * where the owner was pointing. They are what this page is for -- a Job is built
 * by dragging patterns into windows, not by auditing the arithmetic behind a
 * figure -- and the arithmetic is still in `lib/beta/batch-exposure.ts` with its
 * own tests, where a reader who wants it has it.
 *
 * SO THE REFUSAL SENTENCE CAME UP WITH THE DELETION. The row read `계산 불가
 * (아래 참고)` and the block below held the reason; with no block below, the
 * pointer was a dead end and the placeholder said nothing a reader could act on.
 * The row carries the arm's own sentence now, and `REFUSAL_KEYS` lives here
 * rather than in the block that went.
 *
 * `data-exposure-answer` IS /layouts' OWN ATTRIBUTE AND NOT A SECOND ONE,
 * so one probe reads the answer on three surfaces. It marks the row, which is
 * the answer in both arms, and the page carries it exactly once: a verb here
 * takes the first match, and a second element wearing it would hand that verb
 * whichever one the document order put first.
 */

/**
 * The sentence a refusal is, per arm.
 *
 * A TABLE AND NOT FOUR BRANCHES, so a fifth arm on `BatchExposureEstimate` is a
 * type error here rather than a kind that renders nothing. It is
 * `ExposureTimeDialog`'s own `REFUSAL_KEYS` shape and `BOOKING_BLOCK_KEYS`' on
 * the booking side.
 */
const REFUSAL_KEYS: Readonly<
  Record<Exclude<BatchExposureEstimate["kind"], "estimated">, DictKey>
> = {
  current_missing: "betaLoadingJobExposureNoCurrent",
  dose_missing: "betaLoadingJobExposureNoDose",
  no_pattern: "betaLoadingBatchExposureNoPattern",
  no_exposed_layer: "betaLoadingBatchExposureNoLayer",
};

/** The minutes and the top of the dose band. */
function minutesWithBand(calculated: number, max: number, t: (key: DictKey) => string): string {
  return `${withUnit(String(calculated), t("betaSlotsMinutes"))} ${unbroken(
    `(${t("betaBookEstimatePecMax")} ${withUnit(String(max), t("betaSlotsMinutes"))})`,
  )}`;
}

/**
 * THE ONE FIGURE THE TOP BAND CARRIES. `Batch 예상 노광시간만 딱.`
 *
 * ONE ROW AND ONE SHAPE FOR BOTH ARMS. A refusal keeps the row and the arm's
 * own sentence is its value, so `data-exposure-answer` is on the same element
 * whichever the answer is and a band that is one line tall with a Batch and
 * nothing at all with another cannot happen.
 *
 * A PARAGRAPH UNDER THE ROW WAS BUILT FIRST AND MEASURED WORSE. It set the
 * sentence to the card's whole measure, which costs a second element and 20px of
 * card at 1440, where the value cell takes all four sentences in ONE line
 * (measured: card 90px as the value, 110px as a paragraph, every arm). The
 * paragraph only pays at 400, where the value cell gives the sentence 221px
 * against 316px and the longest arm folds to five lines rather than three; the
 * card there is 210px against 174px. The owner reads this page at desk width and
 * is complaining about clutter, so the shape that adds no element and no height
 * there is the one that shipped.
 *
 * ITS OWN COMPONENT FOR `ExposureTimeAnswer`'S REASON. `renderToStaticMarkup`
 * runs no effect and presses no control, so the card around this can only be
 * rendered in the state a fresh mount picks; a band fed an answer the test built
 * is how the printed minutes get asserted against `reserveExposedJobs`' own,
 * which is the one claim no screenshot of this page could make.
 */
export function BatchExposureHeadline({ answer }: { readonly answer: BatchExposureEstimate }) {
  const { t } = useLanguage();
  return (
    <dl className="slot-facts" data-exposure-answer={answer.kind}>
      <dt>{t("betaBookEstimate")}</dt>
      <dd>
        {answer.kind === "estimated"
          ? minutesWithBand(
              answer.reservation.calculatedMinutes,
              answer.reservation.reservedMinutes,
              t,
            )
          : t(REFUSAL_KEYS[answer.kind])}
      </dd>
    </dl>
  );
}

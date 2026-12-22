import { BOOKING_WARNING_KEYS, doseRun, type BookingWarning } from "@/lib/beta/booking-verdict";
import { FACT_SEPARATOR, withUnit } from "@/lib/beta/fact-run";
import type { DictKey } from "@/lib/i18n";
import type { ReactNode } from "react";
import UnmetRules from "./UnmetRules";

/**
 * One thing wrong with a booking that did not stop it, with the figures behind
 * it.
 *
 * ONE RENDERING, THREE SURFACES, which is UnmetRules's own argument one level
 * up. The designer reads a warning twice, once on the verdict before they commit
 * and once on the panel of a booking they already hold, and the operator reads
 * the same answer on the holding they opened. The warning used to be one kind
 * and the box was written out at each of those places; a second kind made that
 * three copies of a switch over a union, and the copy that drifted would have
 * been the one the operator reads.
 *
 * WHAT STAYS PER SURFACE IS THE SECOND SENTENCE, AND IT IS `children`. What a
 * broken rule means is the same fact whoever is reading; what the reader should
 * do about it is not. `그래도 예약은 접수됩니다` is true only before the booking
 * exists, and `위의 예상 노광 시간은 이 위반을 그대로 두고 계산한 값입니다` is about a
 * figure only the operator's page prints. So the warning's own sentence is here
 * and the one after it is the caller's, which is the line UnmetRules draws
 * between the list and the paragraph above it.
 *
 * No `"use client"` and no hooks, so it renders inside the booking panel's
 * client tree and on the server for the holding page. The translator arrives as
 * a prop for that reason.
 */
export default function BookingWarningBox({
  warning,
  t,
  children,
}: {
  readonly warning: BookingWarning;
  readonly t: (key: DictKey) => string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="notice notice-warn book-block">
      {/* Both sentences in one paragraph, which is also the only shape that
          needs no new rule: `.book-block > p + *` spaces whatever follows the
          first paragraph, and that is whichever figure block follows. */}
      <p>
        {t(BOOKING_WARNING_KEYS[warning.kind])}
        {children}
      </p>
      {warning.kind === "requirements_unmet" ? (
        <UnmetRules failed={warning.failed} t={t} />
      ) : null}
      {/* The pair, in the order the owner asked it in: `확보한 시간 103분, 지금
          조건으로는 N분`, with the dose that moved them after. His words, left as
          he said them. The first label is no
          longer 확보한 시간, because on 11-23 he renamed it: 전자빔 예약된 슬롯
          정보에 "확보한 시간" -> "예상 노광 시간". The order and the reason for it
          are what he asked for and did not change. The booked figure first
          because it is what the window gave up, and today's second because it
          is what the row now says. `hold_unpriceable` has no second figure,
          which its own comment says why. */}
      {warning.kind === "hold_outgrown" ? (
        <p className="book-figures">
          {t("betaBookEstimate")} {withUnit(String(warning.reservedMinutes), t("betaSlotsMinutes"))}
          {FACT_SEPARATOR}
          {t("betaBookEstimateNow")} {withUnit(String(warning.estimatedMinutes), t("betaSlotsMinutes"))}
          {/* D130's follow-up row. The pair says the minutes moved and the
              docblock on `hold_outgrown` says a raised dose is what moves
              them, so the one figure that explains the second number was the
              one missing. After 지금 조건 and not before it, because these are
              today's doses: the row froze minutes and never a dose, so there is
              no booked dose to put beside the booked minutes.

              Three surfaces get it from this one rendering, which is why it is
              here rather than in the designer's panel: the operator reading a
              holding is the reader that row names. */}
          {FACT_SEPARATOR}
          {t("betaBookDose")} {doseRun(warning.dosesUcCm2)}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { fieldMarkup } from "@/lib/beta/field-markup";
import type { ExposureReservation } from "@/lib/beta/slot-fit";

/**
 * 예상 노광 시간 (분), beside the e-beam step's beam current.
 *
 * `빔 전류 오른쪽에 수정 불가능한 표시란 하나 추가해서 "예상 노광 시간 (분)"
 * 보여주면 좋을 듯. 비어 있다가 레이어/도즈/전류 입력되면 값이 나타나고.` A
 * disabled box rather than a line of text, so it reads as one of the step's
 * figures and wears the locked-box plate design-system.css already gives a
 * value nobody types.
 *
 * Whole minutes, the reservation's own, because every other minute on this
 * surface is one and the booking panel below prints this same figure.
 */
export default function ExposureTimeBox({
  reservation,
}: {
  /** `estimateStepExposure`'s answer, null while any input is missing. */
  readonly reservation: ExposureReservation | null;
}) {
  const { t } = useLanguage();
  const box = fieldMarkup({
    base: useId(),
    caption: t("betaFlowEstimatedExposureMinutes"),
    width: "digits",
    drawn: {},
  });
  return (
    <label className={box.className}>
      <span>{t("betaFlowEstimatedExposureMinutes")}</span>
      <input
        name="estimatedExposureMinutes"
        type="text"
        disabled
        value={reservation === null ? "" : String(reservation.reservedMinutes)}
        {...box.control}
      />
    </label>
  );
}

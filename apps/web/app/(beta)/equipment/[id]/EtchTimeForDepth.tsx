"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { etchTimeForDepthS, type RateFit } from "@/lib/beta/etch-fit";
import { unbroken, withUnit } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";

/**
 * How long to etch for a depth, off the line drawn above it. The owner: 목표
 * 식각 깊이에 대한 식각 시간을 계산해주는 기능 … 피팅 그래프 아래에 두면 딱.
 *
 * Anybody who can read the graph can ask, and nothing is stored. The answer is
 * whole seconds, because that is what the machine is set in.
 */
export default function EtchTimeForDepth({
  rate,
  fittedTimesS,
}: {
  readonly rate: RateFit;
  /** The etch time of every record in the fit. Outside their span the line is a guess, and the page says so. */
  readonly fittedTimesS: readonly number[];
}) {
  const { t } = useLanguage();
  const boxId = useId();
  const [depth, setDepth] = useState("");
  const exact = etchTimeForDepthS(rate, Number(depth));
  const timeS = exact === null ? null : Math.round(exact);
  const shortest = Math.min(...fittedTimesS);
  const longest = Math.max(...fittedTimesS);
  const span = shortest === longest ? String(shortest) : `${shortest}–${longest}`;
  const box = fieldMarkup({
    base: `${boxId}-targetDepthNm`,
    caption: t("betaEquipmentEtchTargetDepth"),
    width: "digits",
    drawn: {},
  });

  return (
    <>
      <div className={`${FIELD_PACK} etch-fit-time`}>
        <label className={box.className}>
          <span>{t("betaEquipmentEtchTargetDepth")}</span>
          <input
            name="targetDepthNm"
            type="number"
            min={0}
            step="any"
            value={depth}
            onChange={(event) => setDepth(event.target.value)}
            {...box.control}
          />
        </label>
        <output className={timeS === null ? "meta" : "body-strong"}>
          {timeS === null
            ? t("betaEquipmentEtchTimeAsk")
            : unbroken(`${t("betaEquipmentEtchTimeAnswer")} ${withUnit(String(timeS), "s")}`)}
        </output>
      </div>
      {timeS === null || (timeS >= shortest && timeS <= longest) ? null : (
        <p className="meta">{t("betaEquipmentEtchTimeOutside").replace("{span}", withUnit(span, "s"))}</p>
      )}
    </>
  );
}

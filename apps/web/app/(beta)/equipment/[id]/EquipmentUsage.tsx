import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { UsageRecord } from "@/lib/beta/equipment-usage";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { RECORD, RECORD_FACTS, RECORD_LIST, RECORD_NAME } from "@/lib/beta/record-shape";

/**
 * A machine's 사용 이력: one record per use, newest first, read off finished
 * flows by equipment-usage.ts.
 *
 * The day names the record; the chip, its owner and the step follow it; the
 * machine's facts and then the 실측값 are lines under it, in the register the
 * slot holdings page prints a step's facts in. The chip is plain text and not a
 * link, because most readers of this page cannot open another person's chip.
 *
 * An etch on its etcher adds the line its two step heights derive, and every
 * use ends with the step's 메모 in the facts' own fine print, wrapping where it must and never
 * cut short: 해당 공정 스텝 메모도 함께 표시함.
 */
export default function EquipmentUsage({ records, lang }: { records: readonly UsageRecord[]; lang: Lang }) {
  const t = (key: DictKey) => translate(key, lang);
  return (
    <div className="equipment-section">
      <h2 className="body-strong">{t("betaEquipmentUsage")}</h2>
      {records.length === 0 ? (
        <p className="notice">{t("betaEquipmentUsageEmpty")}</p>
      ) : (
        <div className={RECORD_LIST}>
          {records.map((use) => (
            <article className={RECORD} key={use.stepId}>
              <h3 className={RECORD_NAME}>{use.day}</h3>
              <p className={`${RECORD_FACTS} meta`}>{factRun([use.chipName, use.owner, use.step])}</p>
              {use.facts.length === 0 && use.measured.length === 0 && use.etchLine === null ? null : (
                <div>
                  {use.facts.length === 0 ? null : <p className="step-sum">{factRun(use.facts)}</p>}
                  {use.measured.length === 0 ? null : (
                    <p className="step-sum">{`${t("betaFlowMeasured")}: ${factRun(use.measured)}`}</p>
                  )}
                  {use.etchLine === null ? null : <p className="step-sum">{use.etchLine}</p>}
                </div>
              )}
              {use.note === null ? null : (
                <p className="step-sum step-memo">{`${t("betaEquipmentUsageNote")}${FACT_SEPARATOR}${use.note}`}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

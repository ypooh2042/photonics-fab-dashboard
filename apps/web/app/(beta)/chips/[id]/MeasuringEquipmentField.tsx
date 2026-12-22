"use client";

import { useLanguage } from "@/components/LanguageContext";
import { listedChoice } from "@/lib/beta/choice";
import { machineOptionLabel, type MachineView } from "@/lib/beta/equipment-pick";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { FIELD_PACK } from "@/lib/beta/field-width";
import ChoiceField from "../../ChoiceField";

/**
 * The 측정 장비 box under a step's 실측값: 선택 안 함 or one machine of the
 * `measurement` group. `측정 장비로 넣으면 될듯. 실측값 입력에도 장비가 반영되면
 * 편하겠네.`
 *
 * The 장비 box's shape without its fit check, because a measuring machine runs
 * no recipe. It never opens at a machine: the lab holds several and none is
 * the obvious one. A machine marked 사용 불가 stays pickable and, once picked,
 * says why under the box, exactly as the 장비 box does.
 */
export default function MeasuringEquipmentField({
  machines,
  picked,
  stored,
  editable,
  busy,
  onPick,
}: {
  /** Every machine of the `measurement` group. */
  readonly machines: readonly MachineView[];
  readonly picked: number | null;
  /** The machine the row holds, which the box keeps showing if it has left the group since. */
  readonly stored: MachineView | null;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onPick: (equipmentId: number | null) => void;
}) {
  const { t } = useLanguage();
  const unavailable = t("betaEquipmentUnavailable");
  const kept = stored !== null && !machines.some((machine) => machine.id === stored.id) ? stored : null;
  const current = [...machines, ...(kept === null ? [] : [kept])].find((machine) => machine.id === picked);

  return (
    <>
      <div className={FIELD_PACK}>
        <ChoiceField
          name="measuredEquipment"
          label="betaFlowMeasuringEquipment"
          value={picked === null ? undefined : listedChoice(picked)}
          options={machines.map((machine) => ({
            id: machine.id,
            label: machineOptionLabel(machine, unavailable),
            labelEn: null,
          }))}
          kept={kept === null ? undefined : { id: kept.id, label: machineOptionLabel(kept, unavailable) }}
          offersTyped={false}
          editable={editable}
          busy={busy}
          onChange={(next) => onPick(next !== undefined && next.kind === "listed" ? next.optionId : null)}
        />
      </div>
      {current?.unavailableReason == null ? null : (
        <p className="step-sum">
          <span className="fact-warn">{`${unavailable}${FACT_SEPARATOR}${current.unavailableReason}`}</span>
        </p>
      )}
    </>
  );
}

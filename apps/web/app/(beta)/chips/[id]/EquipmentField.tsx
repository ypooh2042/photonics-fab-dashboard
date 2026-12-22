"use client";

import { useLanguage } from "@/components/LanguageContext";
import { listedChoice } from "@/lib/beta/choice";
import {
  DEPOSITION_METHOD_LABELS,
  mismatchesOf,
  pinnedRecipesOf,
  type Mismatch,
  type StepChoices,
} from "@/lib/beta/equipment-fit";
import { machineGroupOfStep } from "@/lib/beta/equipment-groups";
import { machineOptionLabel, type MachineView } from "@/lib/beta/equipment-pick";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { CATALOG_LABELS, type StepType } from "@/lib/beta/step-registry";
import ChoiceField from "../../ChoiceField";

/**
 * The 장비 box: 선택 안 함 or one machine of the step's group. Nothing on a step
 * type that picks no machine.
 *
 * A machine marked 사용 불가 stays pickable and says so on its option; once it
 * is picked the line under the box gives the reason, and nothing refuses it.
 * The same holds for a machine the step's choices do not fit (equipment-fit.ts):
 * its option says 맞지 않음 and each mismatch is a line under the box. The
 * designer may pick the machine or the recipe first, so neither hides the other.
 */
export default function EquipmentField({
  stepType,
  machines,
  picked,
  stored,
  choices,
  optionNames,
  editable,
  busy,
  onPick,
}: {
  readonly stepType: StepType;
  /** Every machine of this step's group. */
  readonly machines: readonly MachineView[];
  readonly picked: number | null;
  /** The machine the row holds, which the box keeps showing if it has left the group since. */
  readonly stored: MachineView | null;
  /** What the step's boxes hold now, its draft rather than its row. */
  readonly choices: StepChoices;
  /** What each option id the choices name is called, which a mismatch line names. */
  readonly optionNames: ReadonlyMap<number, string>;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly onPick: (equipmentId: number | null) => void;
}) {
  const { t } = useLanguage();
  const group = machineGroupOfStep(stepType);
  if (group === null) return null;

  const unavailable = t("betaEquipmentUnavailable");
  const pinned = pinnedRecipesOf(
    group,
    machines.map((machine) => machine.capabilities),
  );
  const misfits = (machine: MachineView) => mismatchesOf(group, machine.capabilities, pinned, choices);
  const optionLabel = (machine: MachineView) =>
    machineOptionLabel(machine, unavailable, misfits(machine).length === 0 ? null : t("betaEquipmentMismatch"));
  const kept = stored !== null && !machines.some((machine) => machine.id === stored.id) ? stored : null;
  const current = [...machines, ...(kept === null ? [] : [kept])].find((machine) => machine.id === picked);

  function sentence(mismatch: Mismatch): string {
    switch (mismatch.kind) {
      case "recipe_pinned_elsewhere":
        return t("betaEquipmentFitRecipeElsewhere");
      case "material_unsupported":
        return t("betaEquipmentFitUnsupported")
          .replace("{catalog}", t(CATALOG_LABELS[mismatch.catalogKey]))
          .replace("{name}", optionNames.get(mismatch.optionId) ?? "");
      case "method_mismatch":
        return t("betaEquipmentFitMethod")
          .replace("{machine}", t(DEPOSITION_METHOD_LABELS[mismatch.machine]))
          .replace("{step}", t(DEPOSITION_METHOD_LABELS[mismatch.step]));
      case "target_not_etchable":
        return t("betaEquipmentFitUnsupported")
          .replace("{catalog}", t("betaFlowFieldTargetFilm"))
          .replace("{name}", mismatch.target);
    }
  }

  const warnings = [
    ...(current?.unavailableReason == null ? [] : [`${unavailable}${FACT_SEPARATOR}${current.unavailableReason}`]),
    ...(current === undefined ? [] : misfits(current).map(sentence)),
  ];

  return (
    <>
      <div className={FIELD_PACK}>
        <ChoiceField
          name="equipment"
          label="betaFlowEquipment"
          value={picked === null ? undefined : listedChoice(picked)}
          options={machines.map((machine) => ({
            id: machine.id,
            label: optionLabel(machine),
            labelEn: null,
          }))}
          kept={kept === null ? undefined : { id: kept.id, label: optionLabel(kept) }}
          offersTyped={false}
          editable={editable}
          busy={busy}
          onChange={(next) => onPick(next !== undefined && next.kind === "listed" ? next.optionId : null)}
        />
      </div>
      {warnings.map((warning) => (
        <p className="step-sum" key={warning}>
          <span className="fact-warn">{warning}</span>
        </p>
      ))}
    </>
  );
}
